import { z } from "zod";

const emailField = z
  .string()
  .trim()
  .email("Valid email address is required")
  .max(254)
  .toLowerCase();
const passwordField = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters");

export const registerSchema = z
  .object({
    email: emailField,
    password: passwordField,
    displayName: z.string().trim().min(2).max(80),
    institutionId: z.string().trim().max(120).optional(),
    course: z.string().trim().max(120).optional(),
    studyYear: z.number().int().min(1).max(10).nullable().optional(),
    city: z.string().trim().max(80).optional(),
  })
  .strict();

export const loginSchema = z
  .object({
    email: emailField,
    password: z.string().min(1, "Password is required").max(128),
  })
  .strict();

export const refreshSchema = z
  .object({
    refreshToken: z.string().min(1).max(256).optional(),
  })
  .strict();

export const verifyEmailSchema = z
  .object({
    token: z.string().trim().min(1, "Verification token is required").max(256),
  })
  .strict();

export const forgotPasswordSchema = z
  .object({
    email: emailField,
  })
  .strict();

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(1, "Reset token is required").max(256),
    newPassword: passwordField,
  })
  .strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
