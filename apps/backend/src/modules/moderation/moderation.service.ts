import { decodeCursor, encodeCursor } from "../../shared/cursor.js";
import { ForbiddenError, NotFoundError, ValidationError } from "../../shared/errors.js";
import { logger } from "../../shared/logger.js";
import type { PageMeta } from "../../shared/response.js";
import type { UserRole } from "../auth/auth.models.js";
import type { AuditLogDoc, ReportDoc, ReportTargetType } from "./moderation.models.js";
import { ModerationRepository } from "./moderation.repository.js";
import type {
  CreateBlockInput,
  CreateReportInput,
  ListAuditLogsQueryInput,
  ListReportsQueryInput,
  ReviewReportInput,
} from "./moderation.schemas.js";

export interface ReportDto {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: string;
  details: string;
  status: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  resolutionNote: string | null;
  createdAt: string;
}

export interface AuditLogDto {
  id: string;
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface BlockDto {
  id: string;
  blockedUserId: string;
  createdAt: string;
}

export interface ModerationTargetChecker {
  userExists(userId: string): Promise<boolean>;
  postExists?(postId: string): Promise<boolean>;
  commentExists?(commentId: string): Promise<boolean>;
  accommodationExists?(listingId: string): Promise<boolean>;
  setPostModerationStatus?(postId: string, status: "visible" | "hidden" | "removed"): Promise<void>;
  setAccommodationModerationStatus?(
    listingId: string,
    status: "visible" | "hidden" | "removed",
  ): Promise<void>;
  suspendUser?(userId: string): Promise<void>;
}

function toReportDto(report: ReportDoc): ReportDto {
  return {
    id: report._id.toString(),
    targetType: report.targetType,
    targetId: report.targetId.toString(),
    reason: report.reason,
    details: report.details,
    status: report.status,
    reviewedBy: report.reviewedBy ? report.reviewedBy.toString() : null,
    reviewedAt: report.reviewedAt ? report.reviewedAt.toISOString() : null,
    resolutionNote: report.resolutionNote,
    createdAt: report.createdAt.toISOString(),
  };
}

function toAuditLogDto(doc: AuditLogDoc): AuditLogDto {
  return {
    id: doc._id.toString(),
    actorId: doc.actorId.toString(),
    action: doc.action,
    targetType: doc.targetType,
    targetId: doc.targetId.toString(),
    details: doc.details,
    createdAt: doc.createdAt.toISOString(),
  };
}

/**
 * Application service for abuse reporting and user blocking.
 */
export class ModerationService {
  constructor(
    private readonly repo: ModerationRepository,
    private readonly targetChecker: ModerationTargetChecker,
  ) {}

  async createReport(reporterId: string, input: CreateReportInput): Promise<ReportDto> {
    if (input.targetType === "user") {
      if (input.targetId === reporterId) {
        throw new ValidationError("You cannot report yourself");
      }
      const exists = await this.targetChecker.userExists(input.targetId);
      if (!exists) {
        throw new NotFoundError("Reported user not found");
      }
    } else if (input.targetType === "post" && this.targetChecker.postExists) {
      const exists = await this.targetChecker.postExists(input.targetId);
      if (!exists) {
        throw new NotFoundError("Reported post not found");
      }
    } else if (input.targetType === "comment" && this.targetChecker.commentExists) {
      const exists = await this.targetChecker.commentExists(input.targetId);
      if (!exists) {
        throw new NotFoundError("Reported comment not found");
      }
    } else if (input.targetType === "accommodation" && this.targetChecker.accommodationExists) {
      const exists = await this.targetChecker.accommodationExists(input.targetId);
      if (!exists) {
        throw new NotFoundError("Reported accommodation listing not found");
      }
    }

    const report = await this.repo.createReport({
      reporterId,
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason,
      details: input.details,
      evidenceKeys: input.evidenceKeys,
    });

    return toReportDto(report);
  }

  async listReports(
    actorRole: UserRole,
    query: ListReportsQueryInput,
  ): Promise<{ items: ReportDto[]; page: PageMeta }> {
    if (actorRole !== "admin") {
      throw new ForbiddenError("Administrator access required to review reports");
    }

    const cursorPoint = query.cursor ? decodeCursor(query.cursor) : undefined;
    const rawDocs = await this.repo.listReports(query.status, cursorPoint, query.limit);

    const hasMore = rawDocs.length > query.limit;
    const pageDocs = hasMore ? rawDocs.slice(0, query.limit) : rawDocs;
    const lastDoc = pageDocs[pageDocs.length - 1];
    const nextCursor = hasMore && lastDoc ? encodeCursor(lastDoc.createdAt, lastDoc._id) : null;

    return {
      items: pageDocs.map(toReportDto),
      page: { nextCursor, hasMore },
    };
  }

  async reviewReport(
    reportId: string,
    actorId: string,
    actorRole: UserRole,
    input: ReviewReportInput,
  ): Promise<ReportDto> {
    if (actorRole !== "admin") {
      throw new ForbiddenError("Administrator access required to review reports");
    }

    const existing = await this.repo.findReportById(reportId);
    if (!existing) {
      throw new NotFoundError("Report not found");
    }

    const targetId = existing.targetId.toString();
    if (
      input.enforcement === "hide" ||
      input.enforcement === "remove" ||
      input.enforcement === "restore"
    ) {
      const nextModStatus =
        input.enforcement === "hide"
          ? "hidden"
          : input.enforcement === "remove"
            ? "removed"
            : "visible";
      if (existing.targetType === "post" && this.targetChecker.setPostModerationStatus) {
        await this.targetChecker.setPostModerationStatus(targetId, nextModStatus);
      } else if (
        existing.targetType === "accommodation" &&
        this.targetChecker.setAccommodationModerationStatus
      ) {
        await this.targetChecker.setAccommodationModerationStatus(targetId, nextModStatus);
      }
    } else if (
      input.enforcement === "suspend_user" &&
      existing.targetType === "user" &&
      this.targetChecker.suspendUser
    ) {
      await this.targetChecker.suspendUser(targetId);
    }

    const updated = await this.repo.updateReportReview(
      reportId,
      actorId,
      input.status,
      input.resolutionNote,
    );

    await this.repo.createAuditLog({
      actorId,
      action: input.enforcement === "suspend_user" ? "user_suspended" : "report_reviewed",
      targetType: existing.targetType,
      targetId,
      details: {
        reportId,
        status: input.status,
        enforcement: input.enforcement,
        resolutionNote: input.resolutionNote,
      },
    });

    logger.info(
      {
        actorId,
        reportId,
        targetType: existing.targetType,
        targetId,
        enforcement: input.enforcement,
      },
      "Admin reviewed moderation report",
    );

    return toReportDto(updated ?? existing);
  }

  async listAuditLogs(
    actorRole: UserRole,
    query: ListAuditLogsQueryInput,
  ): Promise<{ items: AuditLogDto[]; page: PageMeta }> {
    if (actorRole !== "admin") {
      throw new ForbiddenError("Administrator access required to inspect audit logs");
    }

    const cursorPoint = query.cursor ? decodeCursor(query.cursor) : undefined;
    const rawDocs = await this.repo.listAuditLogs(cursorPoint, query.limit);
    const hasMore = rawDocs.length > query.limit;
    const pageDocs = hasMore ? rawDocs.slice(0, query.limit) : rawDocs;
    const lastDoc = pageDocs[pageDocs.length - 1];
    const nextCursor = hasMore && lastDoc ? encodeCursor(lastDoc.createdAt, lastDoc._id) : null;

    return {
      items: pageDocs.map(toAuditLogDto),
      page: { nextCursor, hasMore },
    };
  }

  async recordVerificationAuditLog(input: {
    actorId: string;
    targetUserId: string;
    status: "verified" | "rejected";
    reviewNote: string;
  }): Promise<void> {
    await this.repo.createAuditLog({
      actorId: input.actorId,
      action: "verification_reviewed",
      targetType: "user",
      targetId: input.targetUserId,
      details: {
        status: input.status,
        reviewNote: input.reviewNote,
      },
    });
  }

  async blockUser(blockerId: string, input: CreateBlockInput): Promise<BlockDto> {
    if (input.blockedUserId === blockerId) {
      throw new ValidationError("You cannot block yourself");
    }

    const exists = await this.targetChecker.userExists(input.blockedUserId);
    if (!exists) {
      throw new NotFoundError("Target user not found");
    }

    const block = await this.repo.createBlock(blockerId, input.blockedUserId);
    return {
      id: block._id.toString(),
      blockedUserId: block.blockedId.toString(),
      createdAt: block.createdAt.toISOString(),
    };
  }

  async unblockUser(blockerId: string, blockedUserId: string): Promise<{ unblocked: boolean }> {
    const removed = await this.repo.deleteBlock(blockerId, blockedUserId);
    if (!removed) {
      throw new NotFoundError("Block relationship not found");
    }
    return { unblocked: true };
  }

  async listBlockedUsers(blockerId: string): Promise<BlockDto[]> {
    const blocks = await this.repo.listBlockedByUser(blockerId);
    return blocks.map((b) => ({
      id: b._id.toString(),
      blockedUserId: b.blockedId.toString(),
      createdAt: b.createdAt.toISOString(),
    }));
  }

  async getAllBlockedPeerIds(userId: string): Promise<string[]> {
    return this.repo.getAllBlockedPeerIds(userId);
  }

  async isBlockedEitherWay(userA: string, userB: string): Promise<boolean> {
    return this.repo.isBlockedEitherWay(userA, userB);
  }
}
