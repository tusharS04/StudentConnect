import { Types } from "mongoose";
import { z } from "zod";

const objectIdSchema = z
  .string()
  .trim()
  .refine((val) => Types.ObjectId.isValid(val), "Invalid identifier format");

export const createReportSchema = z
  .object({
    targetType: z.enum(["post", "comment", "user", "listing", "message", "accommodation"]),
    targetId: objectIdSchema,
    reason: z.string().trim().min(3).max(120),
    details: z.string().trim().max(1000).optional(),
    evidenceKeys: z.array(z.string().trim().min(1).max(256)).max(5).optional(),
  })
  .strict();

export const createBlockSchema = z
  .object({
    blockedUserId: objectIdSchema,
  })
  .strict();

export const blockedUserParamSchema = z
  .object({
    blockedUserId: objectIdSchema,
  })
  .strict();

export const reportIdParamSchema = z
  .object({
    id: objectIdSchema,
  })
  .strict();

export const listReportsQuerySchema = z
  .object({
    status: z.enum(["pending", "reviewing", "resolved", "dismissed"]).optional(),
    cursor: z.string().trim().min(1).max(256).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export const reviewReportSchema = z
  .object({
    status: z.enum(["reviewing", "resolved", "dismissed"]),
    resolutionNote: z.string().trim().min(3).max(500),
    enforcement: z.enum(["none", "hide", "remove", "restore", "suspend_user"]).default("none"),
  })
  .strict();

export const listAuditLogsQuerySchema = z
  .object({
    cursor: z.string().trim().min(1).max(256).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export type CreateReportInput = z.infer<typeof createReportSchema>;
export type CreateBlockInput = z.infer<typeof createBlockSchema>;
export type ListReportsQueryInput = z.infer<typeof listReportsQuerySchema>;
export type ReviewReportInput = z.infer<typeof reviewReportSchema>;
export type ListAuditLogsQueryInput = z.infer<typeof listAuditLogsQuerySchema>;
