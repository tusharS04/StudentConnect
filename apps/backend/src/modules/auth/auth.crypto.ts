import { createHash, randomBytes, randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt, { type SignOptions } from "jsonwebtoken";
import { env } from "../../config/env.js";
import type { UserRole } from "./auth.models.js";

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  type: "access";
}

function getBcryptRounds(): number {
  if (env.BCRYPT_ROUNDS !== undefined) {
    return env.BCRYPT_ROUNDS;
  }
  return env.NODE_ENV === "test" ? 4 : 12;
}

/**
 * Hashes a plaintext password using bcrypt.
 */
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, getBcryptRounds());
}

/**
 * Verifies a plaintext password against a stored bcrypt hash.
 */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/**
 * Generates a high-entropy opaque token for refresh sessions, email verification, or password reset.
 */
export function generateOpaqueToken(): string {
  return randomBytes(32).toString("hex");
}

/**
 * Generates a random refresh-token family identifier for reuse detection.
 */
export function generateTokenFamilyId(): string {
  return randomUUID();
}

/**
 * Hashes an opaque token with SHA-256 so plaintext tokens are never persisted.
 */
export function hashOpaqueToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Signs a short-lived JWT access token for an authenticated user.
 */
export function signAccessToken(userId: string, role: UserRole): string {
  const options: SignOptions = {
    expiresIn: env.JWT_ACCESS_TTL as SignOptions["expiresIn"],
  };
  return jwt.sign({ sub: userId, role, type: "access" }, env.JWT_ACCESS_SECRET, options);
}

/**
 * Verifies and decodes a JWT access token.
 */
export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
  if (
    typeof decoded !== "object" ||
    decoded === null ||
    decoded.type !== "access" ||
    typeof decoded.sub !== "string" ||
    (decoded.role !== "student" && decoded.role !== "admin")
  ) {
    throw new Error("Invalid access token payload");
  }

  return {
    sub: decoded.sub,
    role: decoded.role,
    type: "access",
  };
}
