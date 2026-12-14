import { Types, type FilterQuery } from "mongoose";
import type { CursorPoint } from "../../shared/cursor.js";
import {
  buildPairKey,
  ConnectionRequestModel,
  type ConnectionRequestDoc,
  type ConnectionStatus,
} from "./connections.models.js";

function applyCursor(
  query: FilterQuery<ConnectionRequestDoc>,
  cursor?: CursorPoint,
): FilterQuery<ConnectionRequestDoc> {
  if (!cursor) {
    return query;
  }
  return {
    ...query,
    $or: [
      { createdAt: { $lt: cursor.createdAt } },
      { createdAt: cursor.createdAt, _id: { $lt: cursor.id } },
    ],
  };
}

/**
 * Persistence repository for connection requests and accepted peer pairs.
 */
export class ConnectionsRepository {
  async findById(requestId: string): Promise<ConnectionRequestDoc | null> {
    if (!Types.ObjectId.isValid(requestId)) {
      return null;
    }
    return ConnectionRequestModel.findById(requestId).exec();
  }

  async findByPairKey(pairKey: string): Promise<ConnectionRequestDoc | null> {
    return ConnectionRequestModel.findOne({ pairKey }).exec();
  }

  async createPending(requesterId: string, recipientId: string): Promise<ConnectionRequestDoc> {
    return ConnectionRequestModel.create({
      requesterId: new Types.ObjectId(requesterId),
      recipientId: new Types.ObjectId(recipientId),
      pairKey: buildPairKey(requesterId, recipientId),
      status: "pending",
    });
  }

  /**
   * Atomically re-opens a previously rejected or cancelled pair into a pending request.
   */
  async reopenPairAsPending(
    pairKey: string,
    requesterId: string,
    recipientId: string,
  ): Promise<ConnectionRequestDoc | null> {
    return ConnectionRequestModel.findOneAndUpdate(
      {
        pairKey,
        status: { $in: ["rejected", "cancelled"] },
      },
      {
        $set: {
          requesterId: new Types.ObjectId(requesterId),
          recipientId: new Types.ObjectId(recipientId),
          status: "pending",
        },
      },
      { new: true },
    ).exec();
  }

  async transitionPendingStatus(
    requestId: string,
    nextStatus: Extract<ConnectionStatus, "accepted" | "rejected" | "cancelled">,
  ): Promise<ConnectionRequestDoc | null> {
    if (!Types.ObjectId.isValid(requestId)) {
      return null;
    }
    return ConnectionRequestModel.findOneAndUpdate(
      { _id: new Types.ObjectId(requestId), status: "pending" },
      { $set: { status: nextStatus } },
      { new: true },
    ).exec();
  }

  async listIncomingPending(
    recipientId: string,
    excludedUserIds: string[],
    cursor: CursorPoint | undefined,
    limit: number,
  ): Promise<ConnectionRequestDoc[]> {
    const query: FilterQuery<ConnectionRequestDoc> = {
      recipientId: new Types.ObjectId(recipientId),
      status: "pending",
    };
    if (excludedUserIds.length > 0) {
      query.requesterId = {
        $nin: excludedUserIds
          .filter((id) => Types.ObjectId.isValid(id))
          .map((id) => new Types.ObjectId(id)),
      };
    }

    return ConnectionRequestModel.find(applyCursor(query, cursor))
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .exec();
  }

  async listOutgoingPending(
    requesterId: string,
    excludedUserIds: string[],
    cursor: CursorPoint | undefined,
    limit: number,
  ): Promise<ConnectionRequestDoc[]> {
    const query: FilterQuery<ConnectionRequestDoc> = {
      requesterId: new Types.ObjectId(requesterId),
      status: "pending",
    };
    if (excludedUserIds.length > 0) {
      query.recipientId = {
        $nin: excludedUserIds
          .filter((id) => Types.ObjectId.isValid(id))
          .map((id) => new Types.ObjectId(id)),
      };
    }

    return ConnectionRequestModel.find(applyCursor(query, cursor))
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .exec();
  }

  async listAcceptedForUser(
    userId: string,
    excludedUserIds: string[],
    cursor: CursorPoint | undefined,
    limit: number,
  ): Promise<ConnectionRequestDoc[]> {
    const userObj = new Types.ObjectId(userId);
    const excludedObjIds = excludedUserIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));

    const andClauses: FilterQuery<ConnectionRequestDoc>[] = [
      { status: "accepted" },
      { $or: [{ requesterId: userObj }, { recipientId: userObj }] },
    ];

    if (excludedObjIds.length > 0) {
      andClauses.push({ requesterId: { $nin: excludedObjIds } });
      andClauses.push({ recipientId: { $nin: excludedObjIds } });
    }

    const baseQuery: FilterQuery<ConnectionRequestDoc> = { $and: andClauses };
    if (cursor) {
      andClauses.push({
        $or: [
          { createdAt: { $lt: cursor.createdAt } },
          { createdAt: cursor.createdAt, _id: { $lt: cursor.id } },
        ],
      });
    }

    return ConnectionRequestModel.find(baseQuery)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .exec();
  }

  async getConnectedUserIds(userId: string): Promise<string[]> {
    if (!Types.ObjectId.isValid(userId)) {
      return [];
    }
    const userObj = new Types.ObjectId(userId);
    const docs = await ConnectionRequestModel.find({
      status: "accepted",
      $or: [{ requesterId: userObj }, { recipientId: userObj }],
    })
      .select({ requesterId: 1, recipientId: 1 })
      .lean()
      .exec();

    return docs.map((doc) =>
      doc.requesterId.toString() === userId
        ? doc.recipientId.toString()
        : doc.requesterId.toString(),
    );
  }
}
