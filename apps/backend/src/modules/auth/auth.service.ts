import { env } from "../../config/env.js";
import { AppError, ConflictError, UnauthorizedError } from "../../shared/errors.js";
import type { AuthUserSummary, StudentProfileDto } from "../users/users.dto.js";
import type { UsersService } from "../users/users.service.js";
import {
  generateOpaqueToken,
  generateTokenFamilyId,
  hashOpaqueToken,
  hashPassword,
  signAccessToken,
  verifyPassword,
} from "./auth.crypto.js";
import type { AuthMailer } from "./auth.mailer.js";
import type { UserDoc } from "./auth.models.js";
import type { AuthRepository } from "./auth.repository.js";
import type {
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
  VerifyEmailInput,
} from "./auth.schemas.js";

export interface AuthSessionResult {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
  user: AuthUserSummary;
  profile: StudentProfileDto;
}

export interface RefreshResult {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
  user: AuthUserSummary;
}

export function toAuthUserSummary(user: UserDoc): AuthUserSummary {
  return {
    id: user._id.toString(),
    email: user.email,
    emailVerifiedAt: user.emailVerifiedAt ? user.emailVerifiedAt.toISOString() : null,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt.toISOString(),
  };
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
 * Application service owning authentication, token rotation, verification, and password resets.
 */
export class AuthService {
  constructor(
    private readonly authRepo: AuthRepository,
    private readonly usersService: UsersService,
    private readonly mailer: AuthMailer,
  ) {}

  async register(input: RegisterInput): Promise<AuthSessionResult> {
    const normalizedEmail = input.email.toLowerCase().trim();
    const existing = await this.authRepo.findUserByEmail(normalizedEmail);
    if (existing) {
      throw new ConflictError("An account with this email already exists");
    }

    const passwordHash = await hashPassword(input.password);

    let user: UserDoc;
    try {
      user = await this.authRepo.createUser({
        email: normalizedEmail,
        passwordHash,
      });
    } catch (err) {
      if (isMongoDuplicateKeyError(err)) {
        throw new ConflictError("An account with this email already exists");
      }
      throw err;
    }

    const profile = await this.usersService.createInitialProfile({
      userId: user._id.toString(),
      displayName: input.displayName,
      institutionId: input.institutionId,
      course: input.course,
      studyYear: input.studyYear,
      city: input.city,
    });

    const rawVerificationToken = generateOpaqueToken();
    const verificationExpiresAt = new Date(
      Date.now() + env.EMAIL_VERIFICATION_TTL_HOURS * 60 * 60 * 1000,
    );
    await this.authRepo.createActionToken({
      userId: user._id.toString(),
      type: "email_verification",
      tokenHash: hashOpaqueToken(rawVerificationToken),
      expiresAt: verificationExpiresAt,
    });
    await this.mailer.sendVerificationEmail(user.email, rawVerificationToken);

    const session = await this.issueSessionTokens(user);
    return {
      ...session,
      user: toAuthUserSummary(user),
      profile,
    };
  }

  async login(input: LoginInput): Promise<AuthSessionResult> {
    const normalizedEmail = input.email.toLowerCase().trim();
    const user = await this.authRepo.findUserByEmail(normalizedEmail);
    if (!user) {
      throw new UnauthorizedError("Invalid email or password");
    }

    const validPassword = await verifyPassword(input.password, user.passwordHash);
    if (!validPassword) {
      throw new UnauthorizedError("Invalid email or password");
    }

    if (user.status !== "active") {
      throw new AppError("Account is not active", 403, "ACCOUNT_INACTIVE");
    }

    const profile = await this.usersService.getProfileByUserId(user._id.toString());
    const session = await this.issueSessionTokens(user);

    return {
      ...session,
      user: toAuthUserSummary(user),
      profile,
    };
  }

  async refresh(rawRefreshToken: string | undefined): Promise<RefreshResult> {
    if (!rawRefreshToken) {
      throw new UnauthorizedError("Refresh token is required");
    }

    const tokenHash = hashOpaqueToken(rawRefreshToken);
    const session = await this.authRepo.findRefreshSessionByHash(tokenHash);
    if (!session) {
      throw new UnauthorizedError("Invalid refresh token");
    }

    const now = new Date();
    if (session.revokedAt !== null) {
      // Reuse of a previously rotated or revoked token revokes the entire token family.
      await this.authRepo.revokeRefreshFamily(session.familyId, now);
      throw new UnauthorizedError("Refresh token has been revoked");
    }

    if (session.expiresAt <= now) {
      throw new AppError("Refresh token has expired", 401, "TOKEN_EXPIRED");
    }

    const user = await this.authRepo.findUserById(session.userId.toString());
    if (!user || user.status !== "active") {
      await this.authRepo.revokeRefreshFamily(session.familyId, now);
      throw new UnauthorizedError("Account is unavailable");
    }

    const newRefreshToken = generateOpaqueToken();
    const newRefreshTokenHash = hashOpaqueToken(newRefreshToken);
    const refreshExpiresAt = this.computeRefreshExpiry();

    await this.authRepo.rotateRefreshSession(session._id, now, newRefreshTokenHash);
    await this.authRepo.createRefreshSession({
      userId: user._id.toString(),
      tokenHash: newRefreshTokenHash,
      familyId: session.familyId,
      expiresAt: refreshExpiresAt,
    });

    return {
      accessToken: signAccessToken(user._id.toString(), user.role),
      refreshToken: newRefreshToken,
      refreshExpiresAt,
      user: toAuthUserSummary(user),
    };
  }

  async logout(rawRefreshToken: string | undefined): Promise<void> {
    if (!rawRefreshToken) {
      return;
    }
    const tokenHash = hashOpaqueToken(rawRefreshToken);
    await this.authRepo.revokeRefreshSessionByHash(tokenHash, new Date());
  }

  async verifyEmail(input: VerifyEmailInput): Promise<{ user: AuthUserSummary }> {
    const tokenHash = hashOpaqueToken(input.token);
    const record = await this.authRepo.findActionTokenByHash(tokenHash, "email_verification");
    if (!record || record.consumedAt !== null) {
      throw new AppError("Invalid verification token", 400, "INVALID_TOKEN");
    }

    const now = new Date();
    if (record.expiresAt <= now) {
      throw new AppError("Verification token has expired", 400, "TOKEN_EXPIRED");
    }

    await this.authRepo.consumeActionToken(record._id, now);
    const updatedUser = await this.authRepo.markEmailVerified(record.userId.toString(), now);
    if (!updatedUser) {
      throw new AppError("Account not found", 404, "NOT_FOUND");
    }

    return { user: toAuthUserSummary(updatedUser) };
  }

  async forgotPassword(input: ForgotPasswordInput): Promise<{ message: string }> {
    const genericMessage =
      "If an account with that email exists, password reset instructions have been sent.";

    const user = await this.authRepo.findUserByEmail(input.email);
    if (!user || user.status !== "active") {
      return { message: genericMessage };
    }

    const rawResetToken = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + env.PASSWORD_RESET_TTL_MINUTES * 60 * 1000);
    await this.authRepo.createActionToken({
      userId: user._id.toString(),
      type: "password_reset",
      tokenHash: hashOpaqueToken(rawResetToken),
      expiresAt,
    });
    await this.mailer.sendPasswordResetEmail(user.email, rawResetToken);

    return { message: genericMessage };
  }

  async resetPassword(input: ResetPasswordInput): Promise<{ message: string }> {
    const tokenHash = hashOpaqueToken(input.token);
    const record = await this.authRepo.findActionTokenByHash(tokenHash, "password_reset");
    if (!record || record.consumedAt !== null) {
      throw new AppError("Invalid password reset token", 400, "INVALID_TOKEN");
    }

    const now = new Date();
    if (record.expiresAt <= now) {
      throw new AppError("Password reset token has expired", 400, "TOKEN_EXPIRED");
    }

    const newHash = await hashPassword(input.newPassword);
    await this.authRepo.updatePasswordHash(record.userId.toString(), newHash);
    await this.authRepo.consumeActionToken(record._id, now);
    await this.authRepo.revokeAllUserRefreshSessions(record.userId.toString(), now);

    return { message: "Password has been reset successfully" };
  }

  async findUserSummaryById(userId: string): Promise<AuthUserSummary | null> {
    const user = await this.authRepo.findUserById(userId);
    return user ? toAuthUserSummary(user) : null;
  }

  private async issueSessionTokens(user: UserDoc): Promise<{
    accessToken: string;
    refreshToken: string;
    refreshExpiresAt: Date;
  }> {
    const refreshToken = generateOpaqueToken();
    const refreshExpiresAt = this.computeRefreshExpiry();
    await this.authRepo.createRefreshSession({
      userId: user._id.toString(),
      tokenHash: hashOpaqueToken(refreshToken),
      familyId: generateTokenFamilyId(),
      expiresAt: refreshExpiresAt,
    });

    return {
      accessToken: signAccessToken(user._id.toString(), user.role),
      refreshToken,
      refreshExpiresAt,
    };
  }

  private computeRefreshExpiry(): Date {
    return new Date(Date.now() + env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);
  }
}
