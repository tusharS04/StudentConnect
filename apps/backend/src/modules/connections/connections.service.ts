import { decodeCursor, encodeCursor } from "../../shared/cursor.js";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "../../shared/errors.js";
import type { PageMeta } from "../../shared/response.js";
import type { StudentProfileDto } from "../users/users.dto.js";
import {
  buildPairKey,
  type ConnectionRequestDoc,
  type ConnectionStatus,
} from "./connections.models.js";
import { ConnectionsRepository } from "./connections.repository.js";
import type { ListConnectionsQueryInput } from "./connections.schemas.js";

export interface ConnectionRequestDto {
  id: string;
  requesterId: string;
  recipientId: string;
  status: ConnectionStatus;
  peerProfile: StudentProfileDto | null;
  createdAt: string;
  updatedAt: string;
}

export interface AcceptedConnectionDto {
  connectionId: string;
  peerUserId: string;
  profile: StudentProfileDto | null;
  connectedAt: string;
}

export interface ConnectionsExternalReaders {
  userExistsAndActive(userId: string): Promise<boolean>;
  isBlockedEitherWay(userA: string, userB: string): Promise<boolean>;
  getBlockedPeerIds(userId: string): Promise<string[]>;
  findProfilesByUserIds(
    userIds: string[],
    relationshipMap?: Map<string, "connection" | "public">,
  ): Promise<Map<string, StudentProfileDto>>;
  notifyConnectionEvent?(event: {
    recipientId: string;
    actorId: string;
    type: "connection_request" | "connection_accepted";
    requestId: string;
    dedupeKey: string;
  }): Promise<void>;
}

function isMongoDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: number }).code === 11000
  );
}

/**
 * Application service governing connection requests, canonical uniqueness, and block boundaries.
 */
export class ConnectionsService {
  constructor(
    private readonly repo: ConnectionsRepository,
    private readonly external: ConnectionsExternalReaders,
  ) {}

  async sendRequest(requesterId: string, recipientId: string): Promise<ConnectionRequestDto> {
    if (requesterId === recipientId) {
      throw new ValidationError("Cannot send a connection request to yourself");
    }

    const recipientActive = await this.external.userExistsAndActive(recipientId);
    if (!recipientActive) {
      throw new NotFoundError("Recipient user not found");
    }

    const blocked = await this.external.isBlockedEitherWay(requesterId, recipientId);
    if (blocked) {
      throw new ForbiddenError("Cannot interact with a blocked user");
    }

    const pairKey = buildPairKey(requesterId, recipientId);
    const existing = await this.repo.findByPairKey(pairKey);

    let saved: ConnectionRequestDoc;
    if (!existing) {
      try {
        saved = await this.repo.createPending(requesterId, recipientId);
      } catch (err) {
        if (isMongoDuplicateKeyError(err)) {
          throw new ConflictError("A connection or request already exists between these users");
        }
        throw err;
      }
    } else if (existing.status === "pending" || existing.status === "accepted") {
      throw new ConflictError("A connection or request already exists between these users");
    } else {
      const reopened = await this.repo.reopenPairAsPending(pairKey, requesterId, recipientId);
      if (!reopened) {
        throw new ConflictError("A connection or request already exists between these users");
      }
      saved = reopened;
    }

    const [dto] = await this.hydrateRequests([saved], requesterId, "public");
    if (this.external.notifyConnectionEvent) {
      await this.external.notifyConnectionEvent({
        recipientId,
        actorId: requesterId,
        type: "connection_request",
        requestId: saved._id.toString(),
        dedupeKey: `conn_req_${saved._id.toString()}_${saved.updatedAt.getTime()}`,
      });
    }
    return dto!;
  }

  async acceptRequest(requestId: string, actorId: string): Promise<ConnectionRequestDto> {
    const existing = await this.repo.findById(requestId);
    if (!existing) {
      throw new NotFoundError("Connection request not found");
    }
    if (existing.recipientId.toString() !== actorId) {
      throw new ForbiddenError("Only the recipient can accept this connection request");
    }
    const blocked = await this.external.isBlockedEitherWay(
      existing.requesterId.toString(),
      actorId,
    );
    if (blocked) {
      throw new ForbiddenError("Cannot accept request from a blocked user");
    }

    const updated = await this.repo.transitionPendingStatus(requestId, "accepted");
    if (!updated) {
      throw new ConflictError("Connection request is no longer pending");
    }

    const [dto] = await this.hydrateRequests([updated], actorId, "connection");
    if (this.external.notifyConnectionEvent) {
      await this.external.notifyConnectionEvent({
        recipientId: existing.requesterId.toString(),
        actorId,
        type: "connection_accepted",
        requestId: updated._id.toString(),
        dedupeKey: `conn_acc_${updated._id.toString()}_${updated.updatedAt.getTime()}`,
      });
    }
    return dto!;
  }

  async rejectRequest(requestId: string, actorId: string): Promise<ConnectionRequestDto> {
    const existing = await this.repo.findById(requestId);
    if (!existing) {
      throw new NotFoundError("Connection request not found");
    }
    if (existing.recipientId.toString() !== actorId) {
      throw new ForbiddenError("Only the recipient can reject this connection request");
    }

    const updated = await this.repo.transitionPendingStatus(requestId, "rejected");
    if (!updated) {
      throw new ConflictError("Connection request is no longer pending");
    }

    const [dto] = await this.hydrateRequests([updated], actorId, "public");
    return dto!;
  }

  async cancelRequest(requestId: string, actorId: string): Promise<ConnectionRequestDto> {
    const existing = await this.repo.findById(requestId);
    if (!existing) {
      throw new NotFoundError("Connection request not found");
    }
    if (existing.requesterId.toString() !== actorId) {
      throw new ForbiddenError("Only the requester can cancel this connection request");
    }

    const updated = await this.repo.transitionPendingStatus(requestId, "cancelled");
    if (!updated) {
      throw new ConflictError("Connection request is no longer pending");
    }

    const [dto] = await this.hydrateRequests([updated], actorId, "public");
    return dto!;
  }

  async listIncomingRequests(
    userId: string,
    query: ListConnectionsQueryInput,
  ): Promise<{ items: ConnectionRequestDto[]; page: PageMeta }> {
    const cursorPoint = query.cursor ? decodeCursor(query.cursor) : undefined;
    const blockedPeerIds = await this.external.getBlockedPeerIds(userId);
    const rawDocs = await this.repo.listIncomingPending(
      userId,
      blockedPeerIds,
      cursorPoint,
      query.limit,
    );

    const hasMore = rawDocs.length > query.limit;
    const pageDocs = hasMore ? rawDocs.slice(0, query.limit) : rawDocs;
    const lastDoc = pageDocs[pageDocs.length - 1];
    const nextCursor = hasMore && lastDoc ? encodeCursor(lastDoc.createdAt, lastDoc._id) : null;

    return {
      items: await this.hydrateRequests(pageDocs, userId, "public"),
      page: { nextCursor, hasMore },
    };
  }

  async listOutgoingRequests(
    userId: string,
    query: ListConnectionsQueryInput,
  ): Promise<{ items: ConnectionRequestDto[]; page: PageMeta }> {
    const cursorPoint = query.cursor ? decodeCursor(query.cursor) : undefined;
    const blockedPeerIds = await this.external.getBlockedPeerIds(userId);
    const rawDocs = await this.repo.listOutgoingPending(
      userId,
      blockedPeerIds,
      cursorPoint,
      query.limit,
    );

    const hasMore = rawDocs.length > query.limit;
    const pageDocs = hasMore ? rawDocs.slice(0, query.limit) : rawDocs;
    const lastDoc = pageDocs[pageDocs.length - 1];
    const nextCursor = hasMore && lastDoc ? encodeCursor(lastDoc.createdAt, lastDoc._id) : null;

    return {
      items: await this.hydrateRequests(pageDocs, userId, "public"),
      page: { nextCursor, hasMore },
    };
  }

  async listAcceptedConnections(
    userId: string,
    query: ListConnectionsQueryInput,
  ): Promise<{ items: AcceptedConnectionDto[]; page: PageMeta }> {
    const cursorPoint = query.cursor ? decodeCursor(query.cursor) : undefined;
    const blockedPeerIds = await this.external.getBlockedPeerIds(userId);
    const rawDocs = await this.repo.listAcceptedForUser(
      userId,
      blockedPeerIds,
      cursorPoint,
      query.limit,
    );

    const hasMore = rawDocs.length > query.limit;
    const pageDocs = hasMore ? rawDocs.slice(0, query.limit) : rawDocs;
    const lastDoc = pageDocs[pageDocs.length - 1];
    const nextCursor = hasMore && lastDoc ? encodeCursor(lastDoc.createdAt, lastDoc._id) : null;

    const peerIds = pageDocs.map((doc) =>
      doc.requesterId.toString() === userId
        ? doc.recipientId.toString()
        : doc.requesterId.toString(),
    );
    const relMap = new Map<string, "connection">(peerIds.map((id) => [id, "connection"]));
    const profiles = await this.external.findProfilesByUserIds(peerIds, relMap);

    const items: AcceptedConnectionDto[] = pageDocs.map((doc) => {
      const peerUserId =
        doc.requesterId.toString() === userId
          ? doc.recipientId.toString()
          : doc.requesterId.toString();
      return {
        connectionId: doc._id.toString(),
        peerUserId,
        profile: profiles.get(peerUserId) ?? null,
        connectedAt: doc.updatedAt.toISOString(),
      };
    });

    return {
      items,
      page: { nextCursor, hasMore },
    };
  }

  async getConnectedUserIds(userId: string): Promise<string[]> {
    return this.repo.getConnectedUserIds(userId);
  }

  private async hydrateRequests(
    docs: ConnectionRequestDoc[],
    viewerUserId: string,
    relationship: "connection" | "public",
  ): Promise<ConnectionRequestDto[]> {
    if (docs.length === 0) {
      return [];
    }

    const peerIds = docs.map((doc) =>
      doc.requesterId.toString() === viewerUserId
        ? doc.recipientId.toString()
        : doc.requesterId.toString(),
    );
    const relMap = new Map<string, "connection" | "public">(
      peerIds.map((id) => [id, relationship]),
    );
    const profiles = await this.external.findProfilesByUserIds(peerIds, relMap);

    return docs.map((doc) => {
      const peerId =
        doc.requesterId.toString() === viewerUserId
          ? doc.recipientId.toString()
          : doc.requesterId.toString();
      return {
        id: doc._id.toString(),
        requesterId: doc.requesterId.toString(),
        recipientId: doc.recipientId.toString(),
        status: doc.status,
        peerProfile: profiles.get(peerId) ?? null,
        createdAt: doc.createdAt.toISOString(),
        updatedAt: doc.updatedAt.toISOString(),
      };
    });
  }
}
