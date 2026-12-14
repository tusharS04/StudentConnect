import { Types } from "mongoose";
import { ValidationError } from "./errors.js";

export interface CursorPoint {
  createdAt: Date;
  id: Types.ObjectId;
}

interface RawCursorPayload {
  c: string;
  i: string;
}

/**
 * Encodes a deterministic (createdAt, _id) keyset cursor into an opaque base64url token.
 */
export function encodeCursor(createdAt: Date, id: Types.ObjectId | string): string {
  const payload: RawCursorPayload = {
    c: createdAt.toISOString(),
    i: id.toString(),
  };
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

/**
 * Decodes and validates an opaque base64url keyset cursor.
 */
export function decodeCursor(cursor: string): CursorPoint {
  try {
    const decoded = Buffer.from(cursor, "base64url").toString("utf8");
    const parsed = JSON.parse(decoded) as Partial<RawCursorPayload>;

    if (typeof parsed.c !== "string" || typeof parsed.i !== "string") {
      throw new Error("Missing cursor fields");
    }

    const createdAt = new Date(parsed.c);
    if (Number.isNaN(createdAt.getTime()) || !Types.ObjectId.isValid(parsed.i)) {
      throw new Error("Invalid cursor values");
    }

    return {
      createdAt,
      id: new Types.ObjectId(parsed.i),
    };
  } catch {
    throw new ValidationError("Invalid pagination cursor");
  }
}
