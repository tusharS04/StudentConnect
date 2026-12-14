import mongoose, { Schema, type Document, type Types } from "mongoose";

export type ReportTargetType =
  "post" | "comment" | "user" | "listing" | "message" | "accommodation";
export type ReportStatus = "pending" | "reviewing" | "resolved" | "dismissed";

export interface ReportDoc extends Document {
  _id: Types.ObjectId;
  reporterId: Types.ObjectId;
  targetType: ReportTargetType;
  targetId: Types.ObjectId;
  reason: string;
  details: string;
  evidenceKeys: string[];
  status: ReportStatus;
  reviewedBy: Types.ObjectId | null;
  reviewedAt: Date | null;
  resolutionNote: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const reportSchema = new Schema<ReportDoc>(
  {
    reporterId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    targetType: {
      type: String,
      enum: ["post", "comment", "user", "listing", "message", "accommodation"],
      required: true,
    },
    targetId: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    reason: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 120,
    },
    details: {
      type: String,
      default: "",
      trim: true,
      maxlength: 1000,
    },
    evidenceKeys: {
      type: [String],
      default: [],
    },
    status: {
      type: String,
      enum: ["pending", "reviewing", "resolved", "dismissed"],
      default: "pending",
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    resolutionNote: {
      type: String,
      default: null,
    },
  },
  {
    collection: "reports",
    timestamps: true,
  },
);

reportSchema.index({ status: 1, createdAt: -1 });
reportSchema.index({ targetType: 1, targetId: 1 });

export const ReportModel = mongoose.model<ReportDoc>("Report", reportSchema);

export interface BlockDoc extends Document {
  _id: Types.ObjectId;
  blockerId: Types.ObjectId;
  blockedId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const blockSchema = new Schema<BlockDoc>(
  {
    blockerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    blockedId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    collection: "blocks",
    timestamps: true,
  },
);

blockSchema.index({ blockerId: 1, blockedId: 1 }, { unique: true });
blockSchema.index({ blockedId: 1 });

export const BlockModel = mongoose.model<BlockDoc>("Block", blockSchema);

export type AuditAction =
  "report_reviewed" | "moderation_status_updated" | "user_suspended" | "verification_reviewed";

export interface AuditLogDoc extends Document {
  _id: Types.ObjectId;
  actorId: Types.ObjectId;
  action: AuditAction;
  targetType: string;
  targetId: Types.ObjectId;
  details: Record<string, unknown>;
  createdAt: Date;
}

const auditLogSchema = new Schema<AuditLogDoc>(
  {
    actorId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    action: {
      type: String,
      enum: [
        "report_reviewed",
        "moderation_status_updated",
        "user_suspended",
        "verification_reviewed",
      ],
      required: true,
    },
    targetType: {
      type: String,
      required: true,
    },
    targetId: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    details: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  {
    collection: "auditLogs",
    timestamps: { createdAt: true, updatedAt: false },
  },
);

auditLogSchema.index({ createdAt: -1, _id: -1 });
auditLogSchema.index({ actorId: 1, createdAt: -1 });

export const AuditLogModel = mongoose.model<AuditLogDoc>("AuditLog", auditLogSchema);
