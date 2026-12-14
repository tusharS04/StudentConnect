import { Types } from "mongoose";
import {
  ActionTokenModel,
  RefreshSessionModel,
  UserModel,
  type ActionTokenDoc,
  type ActionTokenType,
  type RefreshSessionDoc,
  type UserDoc,
} from "./auth.models.js";

export interface CreateUserRecordInput {
  email: string;
  passwordHash: string;
}

export interface CreateRefreshSessionInput {
  userId: string;
  tokenHash: string;
  familyId: string;
  expiresAt: Date;
}

export interface CreateActionTokenInput {
  userId: string;
  type: ActionTokenType;
  tokenHash: string;
  expiresAt: Date;
}

/**
 * Persistence repository for authentication users, refresh sessions, and one-time action tokens.
 */
export class AuthRepository {
  async createUser(input: CreateUserRecordInput): Promise<UserDoc> {
    return UserModel.create({
      email: input.email.toLowerCase().trim(),
      passwordHash: input.passwordHash,
    });
  }

  async findUserByEmail(email: string): Promise<UserDoc | null> {
    return UserModel.findOne({ email: email.toLowerCase().trim() }).exec();
  }

  async findUserById(userId: string): Promise<UserDoc | null> {
    if (!Types.ObjectId.isValid(userId)) {
      return null;
    }
    return UserModel.findById(userId).exec();
  }

  async markEmailVerified(userId: string, verifiedAt: Date): Promise<UserDoc | null> {
    if (!Types.ObjectId.isValid(userId)) {
      return null;
    }
    return UserModel.findByIdAndUpdate(
      userId,
      { $set: { emailVerifiedAt: verifiedAt } },
      { new: true },
    ).exec();
  }

  async updatePasswordHash(userId: string, passwordHash: string): Promise<void> {
    await UserModel.findByIdAndUpdate(userId, { $set: { passwordHash } }).exec();
  }

  async suspendUser(userId: string): Promise<void> {
    if (!Types.ObjectId.isValid(userId)) {
      return;
    }
    await UserModel.findByIdAndUpdate(userId, { $set: { status: "suspended" } }).exec();
  }

  async softDeleteUser(userId: string): Promise<void> {
    if (!Types.ObjectId.isValid(userId)) {
      return;
    }
    await UserModel.findByIdAndUpdate(userId, {
      $set: {
        status: "deleted",
        email: `deleted_${userId}@deleted.local`,
        passwordHash: "DELETED",
        emailVerifiedAt: null,
      },
    }).exec();
  }

  async createRefreshSession(input: CreateRefreshSessionInput): Promise<RefreshSessionDoc> {
    return RefreshSessionModel.create({
      userId: new Types.ObjectId(input.userId),
      tokenHash: input.tokenHash,
      familyId: input.familyId,
      expiresAt: input.expiresAt,
    });
  }

  async findRefreshSessionByHash(tokenHash: string): Promise<RefreshSessionDoc | null> {
    return RefreshSessionModel.findOne({ tokenHash }).exec();
  }

  async rotateRefreshSession(
    sessionId: Types.ObjectId,
    revokedAt: Date,
    replacedByTokenHash: string,
  ): Promise<void> {
    await RefreshSessionModel.findByIdAndUpdate(sessionId, {
      $set: { revokedAt, replacedByTokenHash },
    }).exec();
  }

  async revokeRefreshSessionByHash(tokenHash: string, revokedAt: Date): Promise<void> {
    await RefreshSessionModel.updateOne(
      { tokenHash, revokedAt: null },
      { $set: { revokedAt } },
    ).exec();
  }

  async revokeRefreshFamily(familyId: string, revokedAt: Date): Promise<void> {
    await RefreshSessionModel.updateMany(
      { familyId, revokedAt: null },
      { $set: { revokedAt } },
    ).exec();
  }

  async revokeAllUserRefreshSessions(userId: string, revokedAt: Date): Promise<void> {
    if (!Types.ObjectId.isValid(userId)) {
      return;
    }
    await RefreshSessionModel.updateMany(
      { userId: new Types.ObjectId(userId), revokedAt: null },
      { $set: { revokedAt } },
    ).exec();
  }

  async createActionToken(input: CreateActionTokenInput): Promise<ActionTokenDoc> {
    // Invalidate previous unconsumed tokens of the same type for this user.
    await ActionTokenModel.updateMany(
      {
        userId: new Types.ObjectId(input.userId),
        type: input.type,
        consumedAt: null,
      },
      { $set: { consumedAt: new Date() } },
    ).exec();

    return ActionTokenModel.create({
      userId: new Types.ObjectId(input.userId),
      type: input.type,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
    });
  }

  async findValidActionToken(
    tokenHash: string,
    type: ActionTokenType,
    now: Date,
  ): Promise<ActionTokenDoc | null> {
    return ActionTokenModel.findOne({
      tokenHash,
      type,
      consumedAt: null,
      expiresAt: { $gt: now },
    }).exec();
  }

  async findActionTokenByHash(
    tokenHash: string,
    type: ActionTokenType,
  ): Promise<ActionTokenDoc | null> {
    return ActionTokenModel.findOne({ tokenHash, type }).exec();
  }

  async consumeActionToken(tokenId: Types.ObjectId, consumedAt: Date): Promise<void> {
    await ActionTokenModel.findByIdAndUpdate(tokenId, { $set: { consumedAt } }).exec();
  }
}
