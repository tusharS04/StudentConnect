import { Types, type FilterQuery } from "mongoose";
import type { CursorPoint } from "../../shared/cursor.js";
import {
  buildConversationPairKey,
  ConversationModel,
  MessageModel,
  type ConversationDoc,
  type MessageDoc,
} from "./messaging.models.js";

function isMongoDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: number }).code === 11000
  );
}

/**
 * Persistence repository for 1:1 conversations and durable messages.
 */
export class MessagingRepository {
  async findConversationById(conversationId: string): Promise<ConversationDoc | null> {
    if (!Types.ObjectId.isValid(conversationId)) {
      return null;
    }
    return ConversationModel.findById(conversationId).exec();
  }

  async findOrCreateOneToOne(userA: string, userB: string): Promise<ConversationDoc> {
    const pairKey = buildConversationPairKey(userA, userB);
    const existing = await ConversationModel.findOne({ pairKey }).exec();
    if (existing) {
      return existing;
    }

    const sortedIds = [userA, userB].sort().map((id) => new Types.ObjectId(id));
    try {
      return await ConversationModel.create({
        participantIds: sortedIds,
        pairKey,
        lastMessageAt: new Date(),
        readCursors: sortedIds.map((uid) => ({
          userId: uid,
          lastReadMessageId: null,
          lastReadAt: null,
        })),
      });
    } catch (err) {
      if (isMongoDuplicateKeyError(err)) {
        const retry = await ConversationModel.findOne({ pairKey }).exec();
        if (retry) {
          return retry;
        }
      }
      throw err;
    }
  }

  async listConversationsForUser(
    userId: string,
    cursor: CursorPoint | undefined,
    limit: number,
  ): Promise<ConversationDoc[]> {
    const query: FilterQuery<ConversationDoc> = {
      participantIds: new Types.ObjectId(userId),
    };
    if (cursor) {
      query.$or = [
        { lastMessageAt: { $lt: cursor.createdAt } },
        { lastMessageAt: cursor.createdAt, _id: { $lt: cursor.id } },
      ];
    }

    return ConversationModel.find(query)
      .sort({ lastMessageAt: -1, _id: -1 })
      .limit(limit + 1)
      .exec();
  }

  async findMessagesByIds(ids: Types.ObjectId[]): Promise<Map<string, MessageDoc>> {
    const map = new Map<string, MessageDoc>();
    if (ids.length === 0) {
      return map;
    }
    const docs = await MessageModel.find({ _id: { $in: ids } }).exec();
    for (const doc of docs) {
      map.set(doc._id.toString(), doc);
    }
    return map;
  }

  async findMessageInConversation(
    conversationId: string,
    messageId: string,
  ): Promise<MessageDoc | null> {
    if (!Types.ObjectId.isValid(conversationId) || !Types.ObjectId.isValid(messageId)) {
      return null;
    }
    return MessageModel.findOne({
      _id: new Types.ObjectId(messageId),
      conversationId: new Types.ObjectId(conversationId),
    }).exec();
  }

  async findLatestMessageInConversation(conversationId: string): Promise<MessageDoc | null> {
    return MessageModel.findOne({ conversationId: new Types.ObjectId(conversationId) })
      .sort({ createdAt: -1, _id: -1 })
      .exec();
  }

  async listMessagesHistory(
    conversationId: string,
    cursor: CursorPoint | undefined,
    limit: number,
  ): Promise<MessageDoc[]> {
    const query: FilterQuery<MessageDoc> = {
      conversationId: new Types.ObjectId(conversationId),
      deletedAt: null,
    };
    if (cursor) {
      query.$or = [
        { createdAt: { $lt: cursor.createdAt } },
        { createdAt: cursor.createdAt, _id: { $lt: cursor.id } },
      ];
    }

    return MessageModel.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .exec();
  }

  /**
   * Fetches missed messages strictly newer than afterCursor in chronological ascending order.
   */
  async listMissedMessagesAfter(
    conversationId: string,
    afterCursor: CursorPoint,
    limit: number,
  ): Promise<MessageDoc[]> {
    const query: FilterQuery<MessageDoc> = {
      conversationId: new Types.ObjectId(conversationId),
      deletedAt: null,
      $or: [
        { createdAt: { $gt: afterCursor.createdAt } },
        { createdAt: afterCursor.createdAt, _id: { $gt: afterCursor.id } },
      ],
    };

    return MessageModel.find(query)
      .sort({ createdAt: 1, _id: 1 })
      .limit(limit + 1)
      .exec();
  }

  async createMessageIdempotent(
    conversationId: string,
    senderId: string,
    body: string,
    clientMessageId: string,
  ): Promise<{ message: MessageDoc; created: boolean }> {
    try {
      const createdDoc = await MessageModel.create({
        conversationId: new Types.ObjectId(conversationId),
        senderId: new Types.ObjectId(senderId),
        body,
        clientMessageId,
      });
      return { message: createdDoc, created: true };
    } catch (err) {
      if (isMongoDuplicateKeyError(err)) {
        const existing = await MessageModel.findOne({
          senderId: new Types.ObjectId(senderId),
          clientMessageId,
        }).exec();
        if (existing) {
          return { message: existing, created: false };
        }
      }
      throw err;
    }
  }

  async updateConversationOnNewMessage(
    conversationId: string,
    senderId: string,
    messageId: Types.ObjectId,
    sentAt: Date,
  ): Promise<ConversationDoc | null> {
    const convObj = new Types.ObjectId(conversationId);
    const senderObj = new Types.ObjectId(senderId);

    const updated = await ConversationModel.findOneAndUpdate(
      { _id: convObj, "readCursors.userId": senderObj },
      {
        $set: {
          lastMessageId: messageId,
          lastMessageAt: sentAt,
          "readCursors.$.lastReadMessageId": messageId,
          "readCursors.$.lastReadAt": sentAt,
        },
      },
      { new: true },
    ).exec();

    if (updated) {
      return updated;
    }

    return ConversationModel.findByIdAndUpdate(
      convObj,
      {
        $set: { lastMessageId: messageId, lastMessageAt: sentAt },
        $push: {
          readCursors: {
            userId: senderObj,
            lastReadMessageId: messageId,
            lastReadAt: sentAt,
          },
        },
      },
      { new: true },
    ).exec();
  }

  async updateReadCursor(
    conversationId: string,
    userId: string,
    lastReadMessageId: Types.ObjectId | null,
    readAt: Date,
  ): Promise<ConversationDoc | null> {
    const convObj = new Types.ObjectId(conversationId);
    const userObj = new Types.ObjectId(userId);

    const updated = await ConversationModel.findOneAndUpdate(
      { _id: convObj, "readCursors.userId": userObj },
      {
        $set: {
          "readCursors.$.lastReadMessageId": lastReadMessageId,
          "readCursors.$.lastReadAt": readAt,
        },
      },
      { new: true },
    ).exec();

    if (updated) {
      return updated;
    }

    return ConversationModel.findByIdAndUpdate(
      convObj,
      {
        $push: {
          readCursors: {
            userId: userObj,
            lastReadMessageId,
            lastReadAt: readAt,
          },
        },
      },
      { new: true },
    ).exec();
  }

  async countUnreadForConversation(
    conversation: ConversationDoc,
    viewerUserId: string,
    lastReadMessage: MessageDoc | null,
  ): Promise<number> {
    const query: FilterQuery<MessageDoc> = {
      conversationId: conversation._id,
      senderId: { $ne: new Types.ObjectId(viewerUserId) },
      deletedAt: null,
    };

    if (lastReadMessage) {
      query.$or = [
        { createdAt: { $gt: lastReadMessage.createdAt } },
        { createdAt: lastReadMessage.createdAt, _id: { $gt: lastReadMessage._id } },
      ];
    }

    return MessageModel.countDocuments(query).exec();
  }
}
