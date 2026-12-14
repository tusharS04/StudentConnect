import { Types } from "mongoose";
import { z } from "zod";

const objectIdSchema = z
  .string()
  .trim()
  .refine((val) => Types.ObjectId.isValid(val), "Invalid identifier format");

export const notificationIdParamSchema = z
  .object({
    id: objectIdSchema,
  })
  .strict();

export const listNotificationsQuerySchema = z
  .object({
    unreadOnly: z
      .enum(["true", "false"])
      .transform((v) => v === "true")
      .optional(),
    cursor: z.string().trim().min(1).max(256).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export const listFailedJobsQuerySchema = z
  .object({
    status: z.enum(["failed", "resolved"]).optional(),
    cursor: z.string().trim().min(1).max(256).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export type ListNotificationsQueryInput = z.infer<typeof listNotificationsQuerySchema>;
export type ListFailedJobsQueryInput = z.infer<typeof listFailedJobsQuerySchema>;
