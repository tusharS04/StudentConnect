import { decodeCursor, encodeCursor } from "../../shared/cursor.js";
import { ForbiddenError, NotFoundError } from "../../shared/errors.js";
import type { PageMeta } from "../../shared/response.js";
import type { UserRole } from "../auth/auth.models.js";
import type {
  FailedJobDoc,
  FailedJobStatus,
  NotificationDoc,
  NotificationEntityType,
  NotificationType,
} from "./notifications.models.js";
import {
  NotificationsRepository,
  type CreateNotificationRecordInput,
  type RecordFailedJobInput,
} from "./notifications.repository.js";
import type {
  ListFailedJobsQueryInput,
  ListNotificationsQueryInput,
} from "./notifications.schemas.js";

export interface NotificationDto {
  id: string;
  recipientId: string;
  type: NotificationType;
  actorId: string | null;
  entityType: NotificationEntityType | null;
  entityId: string | null;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export interface FailedJobDto {
  id: string;
  queueName: string;
  jobName: string;
  jobId: string;
  dedupeKey: string;
  payloadSummary: Record<string, unknown>;
  errorMessage: string;
  attemptsMade: number;
  status: FailedJobStatus;
  failedAt: string;
}

function toNotificationDto(doc: NotificationDoc): NotificationDto {
  return {
    id: doc._id.toString(),
    recipientId: doc.recipientId.toString(),
    type: doc.type,
    actorId: doc.actorId ? doc.actorId.toString() : null,
    entityType: doc.entityType,
    entityId: doc.entityId ? doc.entityId.toString() : null,
    title: doc.title,
    body: doc.body,
    readAt: doc.readAt ? doc.readAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
  };
}

function toFailedJobDto(doc: FailedJobDoc): FailedJobDto {
  return {
    id: doc._id.toString(),
    queueName: doc.queueName,
    jobName: doc.jobName,
    jobId: doc.jobId,
    dedupeKey: doc.dedupeKey,
    payloadSummary: doc.payloadSummary,
    errorMessage: doc.errorMessage,
    attemptsMade: doc.attemptsMade,
    status: doc.status,
    failedAt: doc.failedAt.toISOString(),
  };
}

/**
 * Application service for deduplicated in-app notifications and failed-job visibility.
 */
export class NotificationsService {
  constructor(private readonly repo: NotificationsRepository) {}

  async createNotificationIdempotent(
    input: CreateNotificationRecordInput,
  ): Promise<{ notification: NotificationDto; created: boolean }> {
    const result = await this.repo.createIdempotent(input);
    return {
      notification: toNotificationDto(result.notification),
      created: result.created,
    };
  }

  async listMyNotifications(
    userId: string,
    query: ListNotificationsQueryInput,
  ): Promise<{ items: NotificationDto[]; unreadCount: number; page: PageMeta }> {
    const cursorPoint = query.cursor ? decodeCursor(query.cursor) : undefined;
    const [rawDocs, unreadCount] = await Promise.all([
      this.repo.listForRecipient(userId, query.unreadOnly, cursorPoint, query.limit),
      this.repo.countUnread(userId),
    ]);

    const hasMore = rawDocs.length > query.limit;
    const pageDocs = hasMore ? rawDocs.slice(0, query.limit) : rawDocs;
    const lastDoc = pageDocs[pageDocs.length - 1];
    const nextCursor = hasMore && lastDoc ? encodeCursor(lastDoc.createdAt, lastDoc._id) : null;

    return {
      items: pageDocs.map(toNotificationDto),
      unreadCount,
      page: { nextCursor, hasMore },
    };
  }

  async markAsRead(notificationId: string, actorId: string): Promise<NotificationDto> {
    const existing = await this.repo.findById(notificationId);
    if (!existing) {
      throw new NotFoundError("Notification not found");
    }
    if (existing.recipientId.toString() !== actorId) {
      throw new ForbiddenError("You can only manage your own notifications");
    }

    if (existing.readAt !== null) {
      return toNotificationDto(existing);
    }

    const updated = await this.repo.markAsRead(notificationId, new Date());
    return toNotificationDto(updated ?? existing);
  }

  async markAllAsRead(actorId: string): Promise<{ updatedCount: number }> {
    const updatedCount = await this.repo.markAllAsRead(actorId, new Date());
    return { updatedCount };
  }

  async recordFailedJob(input: RecordFailedJobInput): Promise<FailedJobDto> {
    const doc = await this.repo.recordFailedJob(input);
    return toFailedJobDto(doc);
  }

  async listFailedJobs(
    actorRole: UserRole,
    query: ListFailedJobsQueryInput,
  ): Promise<{ items: FailedJobDto[]; page: PageMeta }> {
    if (actorRole !== "admin") {
      throw new ForbiddenError("Administrator access required to inspect failed jobs");
    }

    const cursorPoint = query.cursor ? decodeCursor(query.cursor) : undefined;
    const rawDocs = await this.repo.listFailedJobs(query.status, cursorPoint, query.limit);

    const hasMore = rawDocs.length > query.limit;
    const pageDocs = hasMore ? rawDocs.slice(0, query.limit) : rawDocs;
    const lastDoc = pageDocs[pageDocs.length - 1];
    const nextCursor = hasMore && lastDoc ? encodeCursor(lastDoc.failedAt, lastDoc._id) : null;

    return {
      items: pageDocs.map(toFailedJobDto),
      page: { nextCursor, hasMore },
    };
  }
}
