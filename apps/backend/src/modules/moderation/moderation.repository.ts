import { Types, type FilterQuery } from "mongoose";
import type { CursorPoint } from "../../shared/cursor.js";
import {
  AuditLogModel,
  BlockModel,
  ReportModel,
  type AuditAction,
  type AuditLogDoc,
  type BlockDoc,
  type ReportDoc,
  type ReportStatus,
  type ReportTargetType,
} from "./moderation.models.js";

export interface CreateReportRecordInput {
  reporterId: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: string;
  details?: string;
  evidenceKeys?: string[];
}

/**
 * Persistence repository for abuse reports and user blocks.
 */
export class ModerationRepository {
  async createReport(input: CreateReportRecordInput): Promise<ReportDoc> {
    return ReportModel.create({
      reporterId: new Types.ObjectId(input.reporterId),
      targetType: input.targetType,
      targetId: new Types.ObjectId(input.targetId),
      reason: input.reason,
      details: input.details ?? "",
      evidenceKeys: input.evidenceKeys ?? [],
    });
  }

  async createBlock(blockerId: string, blockedId: string): Promise<BlockDoc> {
    const blockerObj = new Types.ObjectId(blockerId);
    const blockedObj = new Types.ObjectId(blockedId);

    const existing = await BlockModel.findOne({
      blockerId: blockerObj,
      blockedId: blockedObj,
    }).exec();
    if (existing) {
      return existing;
    }

    return BlockModel.create({
      blockerId: blockerObj,
      blockedId: blockedObj,
    });
  }

  async deleteBlock(blockerId: string, blockedId: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(blockerId) || !Types.ObjectId.isValid(blockedId)) {
      return false;
    }
    const result = await BlockModel.deleteOne({
      blockerId: new Types.ObjectId(blockerId),
      blockedId: new Types.ObjectId(blockedId),
    }).exec();
    return result.deletedCount > 0;
  }

  async listBlockedByUser(blockerId: string): Promise<BlockDoc[]> {
    if (!Types.ObjectId.isValid(blockerId)) {
      return [];
    }
    return BlockModel.find({ blockerId: new Types.ObjectId(blockerId) })
      .sort({ createdAt: -1 })
      .exec();
  }

  /**
   * Returns all user IDs involved in a block relationship with the given user (either direction).
   */
  async getAllBlockedPeerIds(userId: string): Promise<string[]> {
    if (!Types.ObjectId.isValid(userId)) {
      return [];
    }
    const userObj = new Types.ObjectId(userId);
    const docs = await BlockModel.find({
      $or: [{ blockerId: userObj }, { blockedId: userObj }],
    })
      .select({ blockerId: 1, blockedId: 1 })
      .lean()
      .exec();

    const peers = new Set<string>();
    for (const doc of docs) {
      const blocker = doc.blockerId.toString();
      const blocked = doc.blockedId.toString();
      if (blocker !== userId) peers.add(blocker);
      if (blocked !== userId) peers.add(blocked);
    }
    return [...peers];
  }

  async isBlockedEitherWay(userA: string, userB: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(userA) || !Types.ObjectId.isValid(userB)) {
      return false;
    }
    const objA = new Types.ObjectId(userA);
    const objB = new Types.ObjectId(userB);
    const hit = await BlockModel.exists({
      $or: [
        { blockerId: objA, blockedId: objB },
        { blockerId: objB, blockedId: objA },
      ],
    });
    return hit !== null;
  }

  async findReportById(reportId: string): Promise<ReportDoc | null> {
    if (!Types.ObjectId.isValid(reportId)) {
      return null;
    }
    return ReportModel.findById(reportId).exec();
  }

  async listReports(
    status: ReportStatus | undefined,
    cursor: CursorPoint | undefined,
    limit: number,
  ): Promise<ReportDoc[]> {
    const query: FilterQuery<ReportDoc> = {};
    if (status) query.status = status;
    if (cursor) {
      query.$or = [
        { createdAt: { $lt: cursor.createdAt } },
        { createdAt: cursor.createdAt, _id: { $lt: cursor.id } },
      ];
    }

    return ReportModel.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .exec();
  }

  async updateReportReview(
    reportId: string,
    reviewerId: string,
    status: ReportStatus,
    resolutionNote: string,
  ): Promise<ReportDoc | null> {
    return ReportModel.findByIdAndUpdate(
      reportId,
      {
        $set: {
          status,
          reviewedBy: new Types.ObjectId(reviewerId),
          reviewedAt: new Date(),
          resolutionNote,
        },
      },
      { new: true },
    ).exec();
  }

  async createAuditLog(input: {
    actorId: string;
    action: AuditAction;
    targetType: string;
    targetId: string;
    details: Record<string, unknown>;
  }): Promise<AuditLogDoc> {
    return AuditLogModel.create({
      actorId: new Types.ObjectId(input.actorId),
      action: input.action,
      targetType: input.targetType,
      targetId: new Types.ObjectId(input.targetId),
      details: input.details,
    });
  }

  async listAuditLogs(cursor: CursorPoint | undefined, limit: number): Promise<AuditLogDoc[]> {
    const query: FilterQuery<AuditLogDoc> = {};
    if (cursor) {
      query.$or = [
        { createdAt: { $lt: cursor.createdAt } },
        { createdAt: cursor.createdAt, _id: { $lt: cursor.id } },
      ];
    }

    return AuditLogModel.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .exec();
  }
}
