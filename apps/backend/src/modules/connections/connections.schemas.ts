import { Types } from "mongoose";
import { z } from "zod";

const objectIdSchema = z
  .string()
  .trim()
  .refine((val) => Types.ObjectId.isValid(val), "Invalid identifier format");

export const sendConnectionRequestSchema = z
  .object({
    recipientId: objectIdSchema,
  })
  .strict();

export const connectionRequestParamSchema = z
  .object({
    id: objectIdSchema,
  })
  .strict();

export const listConnectionsQuerySchema = z
  .object({
    cursor: z.string().trim().min(1).max(256).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export type SendConnectionRequestInput = z.infer<typeof sendConnectionRequestSchema>;
export type ListConnectionsQueryInput = z.infer<typeof listConnectionsQuerySchema>;
