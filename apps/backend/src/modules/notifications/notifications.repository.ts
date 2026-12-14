import { Types, type FilterQuery } from "mongoose";
import type { CursorPoint } from "../../shared/cursor.js";
import {
  FailedJobModel,
  NotificationModel,
  type FailedJobDoc,
  type FailedJobStatus,
  type NotificationDoc,
  type NotificationEntityType,
  type NotificationType,
} from "./notifications.models.js";

export interface CreateNotificationRecordInput {
  recipientId: string;
  type: NotificationType;
  actorId?: string;
  entityType?: NotificationEntityType;
  entityId?: string;
  title: string;
  body: string;
  dedupeKey: string;
}

export interface RecordFailedJobInput {
  queueName: string;
  jobName: string;
  jobId: string;
  dedupeKey: string;
  payloadSummary: Record<string, unknown>;
  errorMessage: string;
  attemptsMade: number;
  failedAt: Date;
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
 * Persistence repository for in-app notifications and dead-lettered failed job records.
 */
export class NotificationsRepository {
  async createIdempotent(
    input: CreateNotificationRecordInput,
  ): Promise<{ notification: NotificationDoc; created: boolean }> {
    try {
      const createdDoc = await NotificationModel.create({
        recipientId: new Types.ObjectId(input.recipientId),
        type: input.type,
        actorId: input.actorId ? new Types.ObjectId(input.actorId) : null,
        entityType: input.entityType ?? null,
        entityId: input.entityId ? new Types.ObjectId(input.entityId) : null,
        title: input.title,
        body: input.body,
        dedupeKey: input.dedupeKey,
      });
      return { notification: createdDoc, created: true };
    } catch (err) {
      if (isMongoDuplicateKeyError(err)) {
        const existing = await NotificationModel.findOne({ dedupeKey: input.dedupeKey }).exec();
        if (existing) {
          return { notification: existing, created: false };
        }
      }
      throw err;
    }
  }

  async findById(notificationId: string): Promise<NotificationDoc | null> {
    if (!Types.ObjectId.isValid(notificationId)) {
      return null;
    }
    return NotificationModel.findById(notificationId).exec();
  }

  async markAsRead(notificationId: string, readAt: Date): Promise<NotificationDoc | null> {
    return NotificationModel.findByIdAndUpdate(
      notificationId,
      { $set: { readAt } },
      { new: true },
    ).exec();
  }

  async markAllAsRead(recipientId: string, readAt: Date): Promise<number> {
    const result = await NotificationModel.updateMany(
      { recipientId: new Types.ObjectId(recipientId), readAt: null },
      { $set: { readAt } },
    ).exec();
    return result.modifiedCount;
  }

  async countUnread(recipientId: string): Promise<number> {
    return NotificationModel.countDocuments({
      recipientId: new Types.ObjectId(recipientId),
      readAt: null,
    }).exec();
  }

  async listForRecipient(
    recipientId: string,
    unreadOnly: boolean | undefined,
    cursor: CursorPoint | undefined,
    limit: number,
  ): Promise<NotificationDoc[]> {
    const query: FilterQuery<NotificationDoc> = {
      recipientId: new Types.ObjectId(recipientId),
    };
    if (unreadOnly) {
      query.readAt = null;
    }
    if (cursor) {
      query.$or = [
        { createdAt: { $lt: cursor.createdAt } },
        { createdAt: cursor.createdAt, _id: { $lt: cursor.id } },
      ];
    }

    return NotificationModel.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .exec();
  }

  async recordFailedJob(input: RecordFailedJobInput): Promise<FailedJobDoc> {
    return FailedJobModel.create(input);
  }

  async listFailedJobs(
    status: FailedJobStatus | undefined,
    cursor: CursorPoint | undefined,
    limit: number,
  ): Promise<FailedJobDoc[]> {
    const query: FilterQuery<FailedJobDoc> = {};
    if (status) {
      query.status = status;
    }
    if (cursor) {
      query.$or = [
        { failedAt: { $lt: cursor.createdAt } },
        { failedAt: cursor.createdAt, _id: { $lt: cursor.id } },
      ];
    }

    return FailedJobModel.find(query)
      .sort({ failedAt: -1, _id: -1 })
      .limit(limit + 1)
      .exec();
  }
}
