import { Types } from "mongoose";
import { decodeCursor, encodeCursor } from "../../shared/cursor.js";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "../../shared/errors.js";
import type { PageMeta } from "../../shared/response.js";
import type { StudentProfileDto } from "../users/users.dto.js";
import type { ConversationDoc, MessageDoc } from "./messaging.models.js";
import { MessagingRepository } from "./messaging.repository.js";
import type {
  ListConversationsQueryInput,
  ListMessagesQueryInput,
  SendMessageInput,
} from "./messaging.schemas.js";

export interface MessageDto {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  clientMessageId: string;
  cursor: string;
  createdAt: string;
  editedAt: string | null;
}

export interface ConversationDto {
  id: string;
  participantIds: string[];
  peerProfile: StudentProfileDto | null;
  lastMessage: MessageDto | null;
  lastMessageAt: string;
  unreadCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MessagingRealtimePublisher {
  emitNewMessage(participantIds: string[], conversationId: string, message: MessageDto): void;
  emitMessageRead(
    participantIds: string[],
    conversationId: string,
    payload: {
      conversationId: string;
      userId: string;
      lastReadMessageId: string | null;
      readAt: string;
    },
  ): void;
  emitConversationUpdated(
    participantIds: string[],
    payload: { conversationId: string; lastMessageAt: string },
  ): void;
}

export interface MessagingExternalReaders {
  userExistsAndActive(userId: string): Promise<boolean>;
  isBlockedEitherWay(userA: string, userB: string): Promise<boolean>;
  getBlockedPeerIds(userId: string): Promise<string[]>;
  getConnectedUserIds(userId: string): Promise<string[]>;
  findProfilesByUserIds(
    userIds: string[],
    relationshipMap?: Map<string, "connection" | "public">,
  ): Promise<Map<string, StudentProfileDto>>;
  areReadReceiptsEnabled?(userId: string): Promise<boolean>;
}

function toMessageDto(doc: MessageDoc): MessageDto {
  return {
    id: doc._id.toString(),
    conversationId: doc.conversationId.toString(),
    senderId: doc.senderId.toString(),
    body: doc.body,
    clientMessageId: doc.clientMessageId,
    cursor: encodeCursor(doc.createdAt, doc._id),
    createdAt: doc.createdAt.toISOString(),
    editedAt: doc.editedAt ? doc.editedAt.toISOString() : null,
  };
}

/**
 * Application service for 1:1 conversations, durable idempotent messages, read cursors, and socket room authorization.
 */
export class MessagingService {
  private realtimePublisher?: MessagingRealtimePublisher;

  constructor(
    private readonly repo: MessagingRepository,
    private readonly external: MessagingExternalReaders,
  ) {}

  setRealtimePublisher(publisher: MessagingRealtimePublisher): void {
    this.realtimePublisher = publisher;
  }

  async createOrFindConversation(actorId: string, participantId: string): Promise<ConversationDto> {
    if (actorId === participantId) {
      throw new ValidationError("Cannot start a conversation with yourself");
    }

    const active = await this.external.userExistsAndActive(participantId);
    if (!active) {
      throw new NotFoundError("Participant user not found");
    }

    const blocked = await this.external.isBlockedEitherWay(actorId, participantId);
    if (blocked) {
      throw new ForbiddenError("Cannot message a blocked user");
    }

    const conv = await this.repo.findOrCreateOneToOne(actorId, participantId);
    const [dto] = await this.hydrateConversations([conv], actorId);
    return dto!;
  }

  async listConversations(
    actorId: string,
    query: ListConversationsQueryInput,
  ): Promise<{ items: ConversationDto[]; page: PageMeta }> {
    const cursorPoint = query.cursor ? decodeCursor(query.cursor) : undefined;
    const rawDocs = await this.repo.listConversationsForUser(actorId, cursorPoint, query.limit);

    const hasMore = rawDocs.length > query.limit;
    const pageDocs = hasMore ? rawDocs.slice(0, query.limit) : rawDocs;
    const lastDoc = pageDocs[pageDocs.length - 1];
    const nextCursor = hasMore && lastDoc ? encodeCursor(lastDoc.lastMessageAt, lastDoc._id) : null;

    return {
      items: await this.hydrateConversations(pageDocs, actorId),
      page: { nextCursor, hasMore },
    };
  }

  async listMessages(
    conversationId: string,
    actorId: string,
    query: ListMessagesQueryInput,
  ): Promise<{ items: MessageDto[]; page: PageMeta }> {
    await this.requireAuthorizedParticipant(conversationId, actorId);

    if (query.afterCursor) {
      const afterPoint = decodeCursor(query.afterCursor);
      const missedDocs = await this.repo.listMissedMessagesAfter(
        conversationId,
        afterPoint,
        query.limit,
      );
      const hasMore = missedDocs.length > query.limit;
      const pageDocs = hasMore ? missedDocs.slice(0, query.limit) : missedDocs;
      const lastDoc = pageDocs[pageDocs.length - 1];
      const nextCursor = hasMore && lastDoc ? encodeCursor(lastDoc.createdAt, lastDoc._id) : null;

      return {
        items: pageDocs.map(toMessageDto),
        page: { nextCursor, hasMore },
      };
    }

    const cursorPoint = query.cursor ? decodeCursor(query.cursor) : undefined;
    const rawDocs = await this.repo.listMessagesHistory(conversationId, cursorPoint, query.limit);
    const hasMore = rawDocs.length > query.limit;
    const pageDocs = hasMore ? rawDocs.slice(0, query.limit) : rawDocs;
    const lastDoc = pageDocs[pageDocs.length - 1];
    const nextCursor = hasMore && lastDoc ? encodeCursor(lastDoc.createdAt, lastDoc._id) : null;

    return {
      items: pageDocs.map(toMessageDto),
      page: { nextCursor, hasMore },
    };
  }

  async sendMessage(
    conversationId: string,
    actorId: string,
    input: SendMessageInput,
  ): Promise<{ message: MessageDto; created: boolean }> {
    const conv = await this.requireAuthorizedParticipant(conversationId, actorId);
    const peerId = this.getPeerId(conv, actorId);

    const blocked = await this.external.isBlockedEitherWay(actorId, peerId);
    if (blocked) {
      throw new ForbiddenError("Cannot message a blocked user");
    }

    const { message, created } = await this.repo.createMessageIdempotent(
      conversationId,
      actorId,
      input.body,
      input.clientMessageId,
    );

    if (message.conversationId.toString() !== conversationId) {
      throw new ConflictError("clientMessageId was already used in another conversation");
    }

    if (created) {
      await this.repo.updateConversationOnNewMessage(
        conversationId,
        actorId,
        message._id,
        message.createdAt,
      );

      const dto = toMessageDto(message);
      const participantIds = conv.participantIds.map((id) => id.toString());
      this.realtimePublisher?.emitNewMessage(participantIds, conversationId, dto);
      this.realtimePublisher?.emitConversationUpdated(participantIds, {
        conversationId,
        lastMessageAt: message.createdAt.toISOString(),
      });
      return { message: dto, created: true };
    }

    return { message: toMessageDto(message), created: false };
  }

  async markRead(
    conversationId: string,
    actorId: string,
    requestedMessageId?: string,
  ): Promise<{ conversationId: string; lastReadMessageId: string | null; readAt: string }> {
    const conv = await this.requireAuthorizedParticipant(conversationId, actorId);

    let targetMessageId = conv.lastMessageId;
    if (requestedMessageId) {
      const msg = await this.repo.findMessageInConversation(conversationId, requestedMessageId);
      if (!msg) {
        throw new NotFoundError("Message not found in this conversation");
      }
      targetMessageId = msg._id;
    } else if (!targetMessageId) {
      const latest = await this.repo.findLatestMessageInConversation(conversationId);
      targetMessageId = latest?._id ?? null;
    }

    const readAt = new Date();
    await this.repo.updateReadCursor(conversationId, actorId, targetMessageId, readAt);

    const payload = {
      conversationId,
      userId: actorId,
      lastReadMessageId: targetMessageId ? targetMessageId.toString() : null,
      readAt: readAt.toISOString(),
    };
    const readReceiptsEnabled = this.external.areReadReceiptsEnabled
      ? await this.external.areReadReceiptsEnabled(actorId)
      : true;
    const participantIds = conv.participantIds.map((id) => id.toString());
    if (readReceiptsEnabled) {
      this.realtimePublisher?.emitMessageRead(participantIds, conversationId, payload);
    }
    this.realtimePublisher?.emitConversationUpdated(participantIds, {
      conversationId,
      lastMessageAt: conv.lastMessageAt.toISOString(),
    });

    return {
      conversationId,
      lastReadMessageId: payload.lastReadMessageId,
      readAt: payload.readAt,
    };
  }

  /**
   * Authorizes whether a user may join a conversation's Socket.IO room.
   */
  async authorizeRoomJoin(conversationId: string, actorId: string): Promise<boolean> {
    try {
      const conv = await this.requireAuthorizedParticipant(conversationId, actorId);
      const peerId = this.getPeerId(conv, actorId);
      const blocked = await this.external.isBlockedEitherWay(actorId, peerId);
      return !blocked;
    } catch {
      return false;
    }
  }

  private async requireAuthorizedParticipant(
    conversationId: string,
    actorId: string,
  ): Promise<ConversationDoc> {
    const conv = await this.repo.findConversationById(conversationId);
    if (!conv) {
      throw new NotFoundError("Conversation not found");
    }
    const isParticipant = conv.participantIds.some((id) => id.toString() === actorId);
    if (!isParticipant) {
      throw new ForbiddenError("You are not a participant in this conversation");
    }
    return conv;
  }

  private getPeerId(conv: ConversationDoc, actorId: string): string {
    const peer = conv.participantIds.find((id) => id.toString() !== actorId);
    return peer ? peer.toString() : actorId;
  }

  private async hydrateConversations(
    docs: ConversationDoc[],
    viewerUserId: string,
  ): Promise<ConversationDto[]> {
    if (docs.length === 0) {
      return [];
    }

    const peerIds = docs.map((doc) => this.getPeerId(doc, viewerUserId));
    const messageIdsToLoad = new Set<string>();
    for (const doc of docs) {
      if (doc.lastMessageId) {
        messageIdsToLoad.add(doc.lastMessageId.toString());
      }
      const cursor = doc.readCursors.find((rc) => rc.userId.toString() === viewerUserId);
      if (cursor?.lastReadMessageId) {
        messageIdsToLoad.add(cursor.lastReadMessageId.toString());
      }
    }

    const [connectedIds, messageMap] = await Promise.all([
      this.external.getConnectedUserIds(viewerUserId),
      this.repo.findMessagesByIds([...messageIdsToLoad].map((id) => new Types.ObjectId(id))),
    ]);

    const connectedSet = new Set(connectedIds);
    const relMap = new Map<string, "connection" | "public">(
      peerIds.map((pid) => [pid, connectedSet.has(pid) ? "connection" : "public"]),
    );
    const profiles = await this.external.findProfilesByUserIds(peerIds, relMap);

    const unreadCounts = await Promise.all(
      docs.map((doc) => {
        const cursor = doc.readCursors.find((rc) => rc.userId.toString() === viewerUserId);
        const lastReadMsg = cursor?.lastReadMessageId
          ? (messageMap.get(cursor.lastReadMessageId.toString()) ?? null)
          : null;
        return this.repo.countUnreadForConversation(doc, viewerUserId, lastReadMsg);
      }),
    );

    return docs.map((doc, idx) => {
      const peerId = this.getPeerId(doc, viewerUserId);
      const lastMsg = doc.lastMessageId
        ? (messageMap.get(doc.lastMessageId.toString()) ?? null)
        : null;
      return {
        id: doc._id.toString(),
        participantIds: doc.participantIds.map((id) => id.toString()),
        peerProfile: profiles.get(peerId) ?? null,
        lastMessage: lastMsg ? toMessageDto(lastMsg) : null,
        lastMessageAt: doc.lastMessageAt.toISOString(),
        unreadCount: unreadCounts[idx] ?? 0,
        createdAt: doc.createdAt.toISOString(),
        updatedAt: doc.updatedAt.toISOString(),
      };
    });
  }
}
