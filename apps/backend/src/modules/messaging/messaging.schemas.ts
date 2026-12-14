import { Types } from "mongoose";
import { z } from "zod";

const objectIdSchema = z
  .string()
  .trim()
  .refine((val) => Types.ObjectId.isValid(val), "Invalid identifier format");

export const conversationIdParamSchema = z
  .object({
    id: objectIdSchema,
  })
  .strict();

export const createConversationSchema = z
  .object({
    participantId: objectIdSchema,
  })
  .strict();

export const listConversationsQuerySchema = z
  .object({
    cursor: z.string().trim().min(1).max(256).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export const listMessagesQuerySchema = z
  .object({
    cursor: z.string().trim().min(1).max(256).optional(),
    afterCursor: z.string().trim().min(1).max(256).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.cursor && data.afterCursor) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["afterCursor"],
        message: "Cannot specify both cursor and afterCursor",
      });
    }
  });

export const sendMessageSchema = z
  .object({
    body: z.string().trim().min(1, "Message body is required").max(4000),
    clientMessageId: z.string().trim().min(1, "clientMessageId is required").max(128),
  })
  .strict();

export const markConversationReadSchema = z
  .object({
    lastReadMessageId: objectIdSchema.optional(),
  })
  .strict();

export type CreateConversationInput = z.infer<typeof createConversationSchema>;
export type ListConversationsQueryInput = z.infer<typeof listConversationsQuerySchema>;
export type ListMessagesQueryInput = z.infer<typeof listMessagesQuerySchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
export type MarkConversationReadInput = z.infer<typeof markConversationReadSchema>;
