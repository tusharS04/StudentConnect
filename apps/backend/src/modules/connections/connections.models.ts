import mongoose, { Schema, type Document, type Types } from "mongoose";

export type ConnectionStatus = "pending" | "accepted" | "rejected" | "cancelled";

export interface ConnectionRequestDoc extends Document {
  _id: Types.ObjectId;
  requesterId: Types.ObjectId;
  recipientId: Types.ObjectId;
  pairKey: string;
  status: ConnectionStatus;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Builds a deterministic canonical key for a pair of user IDs regardless of direction.
 */
export function buildPairKey(userIdA: string, userIdB: string): string {
  return userIdA < userIdB ? `${userIdA}:${userIdB}` : `${userIdB}:${userIdA}`;
}

const connectionRequestSchema = new Schema<ConnectionRequestDoc>(
  {
    requesterId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    recipientId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    pairKey: {
      type: String,
      required: true,
      unique: true,
    },
    status: {
      type: String,
      enum: ["pending", "accepted", "rejected", "cancelled"],
      default: "pending",
    },
  },
  {
    collection: "connectionRequests",
    timestamps: true,
  },
);

connectionRequestSchema.index({ recipientId: 1, status: 1, createdAt: -1, _id: -1 });
connectionRequestSchema.index({ requesterId: 1, status: 1, createdAt: -1, _id: -1 });

export const ConnectionRequestModel = mongoose.model<ConnectionRequestDoc>(
  "ConnectionRequest",
  connectionRequestSchema,
);
