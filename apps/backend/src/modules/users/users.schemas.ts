import { z } from "zod";

export const updateProfileSchema = z
  .object({
    displayName: z.string().trim().min(2).max(80).optional(),
    institutionId: z.string().trim().max(120).optional(),
    course: z.string().trim().max(120).optional(),
    studyYear: z.number().int().min(1).max(10).nullable().optional(),
    city: z.string().trim().max(80).optional(),
    interests: z
      .array(
        z
          .string()
          .trim()
          .min(1)
          .max(40)
          .transform((val) => val.toLowerCase()),
      )
      .max(20)
      .transform((items) => [...new Set(items)])
      .optional(),
    bio: z.string().trim().max(500).optional(),
    avatarKey: z
      .string()
      .trim()
      .min(8)
      .max(256)
      .refine((key) => key.startsWith("public/avatar/"), "Invalid avatar storage key")
      .nullable()
      .optional(),
    visibility: z
      .object({
        city: z.enum(["public", "connections", "private"]),
      })
      .strict()
      .optional(),
  })
  .strict();

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const discoverStudentsQuerySchema = z
  .object({
    institutionId: z.string().trim().min(1).max(120).optional(),
    course: z.string().trim().min(1).max(120).optional(),
    studyYear: z.coerce.number().int().min(1).max(10).optional(),
    city: z.string().trim().min(1).max(80).optional(),
    interest: z.string().trim().min(1).max(40).optional(),
    q: z.string().trim().min(1).max(80).optional(),
    cursor: z.string().trim().min(1).max(256).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export const updatePreferencesSchema = z
  .object({
    showOnlineStatus: z.boolean().optional(),
    readReceiptsEnabled: z.boolean().optional(),
    emailNotificationsEnabled: z.boolean().optional(),
  })
  .strict();

export const submitVerificationSchema = z
  .object({
    evidenceKey: z
      .string()
      .trim()
      .min(10)
      .max(256)
      .refine(
        (key) => key.startsWith("private/verification_doc/"),
        "Verification evidence must be uploaded to private verification_doc storage",
      ),
    institutionEmail: z.string().trim().email().max(254).optional(),
  })
  .strict();

export const reviewVerificationParamSchema = z
  .object({
    userId: z
      .string()
      .trim()
      .refine((v) => /^[0-9a-fA-F]{24}$/.test(v), "Invalid user ID"),
  })
  .strict();

export const reviewVerificationSchema = z
  .object({
    status: z.enum(["verified", "rejected"]),
    reviewNote: z.string().trim().min(3).max(500),
  })
  .strict();

export const listVerificationsQuerySchema = z
  .object({
    status: z.enum(["pending", "verified", "rejected"]).optional(),
    cursor: z.string().trim().min(1).max(256).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export type UpdatePreferencesInput = z.infer<typeof updatePreferencesSchema>;
export type SubmitVerificationInput = z.infer<typeof submitVerificationSchema>;
export type ReviewVerificationInput = z.infer<typeof reviewVerificationSchema>;
export type ListVerificationsQueryInput = z.infer<typeof listVerificationsQuerySchema>;
export type DiscoverStudentsQueryInput = z.infer<typeof discoverStudentsQuerySchema>;
