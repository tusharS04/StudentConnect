import { Types } from "mongoose";
import { z } from "zod";

const objectIdSchema = z
  .string()
  .trim()
  .refine((val) => Types.ObjectId.isValid(val), "Invalid post ID");

const topicTagSchema = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .transform((tag) => tag.toLowerCase());

const postTypeSchema = z.enum(["experience", "guide", "question", "resource", "opportunity"]);

export const postIdParamSchema = z
  .object({
    id: objectIdSchema,
  })
  .strict();

export const postCommentParamSchema = z
  .object({
    id: objectIdSchema,
    commentId: objectIdSchema,
  })
  .strict();

export const createCommentSchema = z
  .object({
    body: z.string().trim().min(2).max(2000),
  })
  .strict();

export const listCommentsQuerySchema = z
  .object({
    cursor: z.string().trim().min(1).max(256).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export const createPostSchema = z
  .object({
    type: postTypeSchema,
    title: z.string().trim().min(3).max(160),
    body: z.string().trim().min(10).max(10000),
    topicTags: z
      .array(topicTagSchema)
      .max(10)
      .transform((tags) => [...new Set(tags)])
      .optional(),
    institutionId: z.string().trim().max(120).optional(),
    attachmentKeys: z.array(z.string().trim().min(1).max(256)).max(5).optional(),
  })
  .strict();

export const updatePostSchema = z
  .object({
    type: postTypeSchema.optional(),
    title: z.string().trim().min(3).max(160).optional(),
    body: z.string().trim().min(10).max(10000).optional(),
    topicTags: z
      .array(topicTagSchema)
      .max(10)
      .transform((tags) => [...new Set(tags)])
      .optional(),
    institutionId: z.string().trim().max(120).optional(),
    attachmentKeys: z.array(z.string().trim().min(1).max(256)).max(5).optional(),
  })
  .strict();

export const listPostsQuerySchema = z
  .object({
    type: postTypeSchema.optional(),
    topic: topicTagSchema.optional(),
    institutionId: z.string().trim().max(120).optional(),
    authorId: objectIdSchema.optional(),
    q: z.string().trim().min(1).max(120).optional(),
    bookmarked: z
      .enum(["true", "false"])
      .transform((v) => v === "true")
      .optional(),
    cursor: z.string().trim().min(1).max(256).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export type CreatePostInput = z.infer<typeof createPostSchema>;
export type UpdatePostInput = z.infer<typeof updatePostSchema>;
export type ListPostsQueryInput = z.infer<typeof listPostsQuerySchema>;
export type CreateCommentInput = z.infer<typeof createCommentSchema>;
export type ListCommentsQueryInput = z.infer<typeof listCommentsQuerySchema>;
