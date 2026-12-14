import mongoose, { Schema, type Document, type Types } from "mongoose";

export type NotificationType =
  "connection_request" | "connection_accepted" | "post_helpful" | "system";

export type NotificationEntityType = "connection_request" | "post" | "user";

export interface NotificationDoc extends Document {
  _id: Types.ObjectId;
  recipientId: Types.ObjectId;
  type: NotificationType;
  actorId: Types.ObjectId | null;
  entityType: NotificationEntityType | null;
  entityId: Types.ObjectId | null;
  title: string;
  body: string;
  readAt: Date | null;
  dedupeKey: string;
  createdAt: Date;
  updatedAt: Date;
}

const notificationSchema = new Schema<NotificationDoc>(
  {
    recipientId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    type: {
      type: String,
      enum: ["connection_request", "connection_accepted", "post_helpful", "system"],
      required: true,
    },
    actorId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    entityType: {
      type: String,
      enum: ["connection_request", "post", "user"],
      default: null,
    },
    entityId: {
      type: Schema.Types.ObjectId,
      default: null,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    body: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    readAt: {
      type: Date,
      default: null,
    },
    dedupeKey: {
      type: String,
      required: true,
      unique: true,
    },
  },
  {
    collection: "notifications",
    timestamps: true,
  },
);

notificationSchema.index({ recipientId: 1, readAt: 1, createdAt: -1, _id: -1 });

export const NotificationModel = mongoose.model<NotificationDoc>(
  "Notification",
  notificationSchema,
);

export type FailedJobStatus = "failed" | "resolved";

export interface FailedJobDoc extends Document {
  _id: Types.ObjectId;
  queueName: string;
  jobName: string;
  jobId: string;
  dedupeKey: string;
  payloadSummary: Record<string, unknown>;
  errorMessage: string;
  attemptsMade: number;
  status: FailedJobStatus;
  failedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const failedJobSchema = new Schema<FailedJobDoc>(
  {
    queueName: {
      type: String,
      required: true,
    },
    jobName: {
      type: String,
      required: true,
    },
    jobId: {
      type: String,
      required: true,
    },
    dedupeKey: {
      type: String,
      required: true,
    },
    payloadSummary: {
      type: Schema.Types.Mixed,
      default: {},
    },
    errorMessage: {
      type: String,
      required: true,
      maxlength: 1000,
    },
    attemptsMade: {
      type: Number,
      required: true,
      min: 1,
    },
    status: {
      type: String,
      enum: ["failed", "resolved"],
      default: "failed",
    },
    failedAt: {
      type: Date,
      required: true,
    },
  },
  {
    collection: "failedJobs",
    timestamps: true,
  },
);

failedJobSchema.index({ status: 1, failedAt: -1, _id: -1 });

export const FailedJobModel = mongoose.model<FailedJobDoc>("FailedJob", failedJobSchema);
