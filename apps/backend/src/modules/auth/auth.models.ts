import mongoose, { Schema, type Document, type Types } from "mongoose";

export type UserRole = "student" | "admin";
export type UserStatus = "active" | "suspended" | "deleted";
export type ActionTokenType = "email_verification" | "password_reset";

export interface AuthenticatedActor {
  userId: string;
  role: UserRole;
}

export interface UserDoc extends Document {
  _id: Types.ObjectId;
  email: string;
  passwordHash: string;
  emailVerifiedAt: Date | null;
  role: UserRole;
  status: UserStatus;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserDoc>(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: true,
    },
    emailVerifiedAt: {
      type: Date,
      default: null,
    },
    role: {
      type: String,
      enum: ["student", "admin"],
      default: "student",
    },
    status: {
      type: String,
      enum: ["active", "suspended", "deleted"],
      default: "active",
    },
  },
  {
    collection: "users",
    timestamps: true,
  },
);

export const UserModel = mongoose.model<UserDoc>("User", userSchema);

export interface RefreshSessionDoc extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  tokenHash: string;
  familyId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedByTokenHash: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const refreshSessionSchema = new Schema<RefreshSessionDoc>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    familyId: {
      type: String,
      required: true,
      index: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    replacedByTokenHash: {
      type: String,
      default: null,
    },
  },
  {
    collection: "refreshSessions",
    timestamps: true,
  },
);

refreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RefreshSessionModel = mongoose.model<RefreshSessionDoc>(
  "RefreshSession",
  refreshSessionSchema,
);

export interface ActionTokenDoc extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  type: ActionTokenType;
  tokenHash: string;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const actionTokenSchema = new Schema<ActionTokenDoc>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ["email_verification", "password_reset"],
      required: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    consumedAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: "actionTokens",
    timestamps: true,
  },
);

actionTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const ActionTokenModel = mongoose.model<ActionTokenDoc>("ActionToken", actionTokenSchema);
