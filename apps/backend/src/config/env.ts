import { z } from "zod";

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    MONGODB_URI: z
      .string()
      .min(1, "MONGODB_URI is required")
      .default("mongodb://localhost:27017/studentconnect"),
    REDIS_URL: z.string().optional(),
    CORS_ORIGIN: z.string().default("http://localhost:5173"),
    JWT_ACCESS_SECRET: z
      .string()
      .min(16, "JWT_ACCESS_SECRET must be at least 16 characters")
      .default("dev-access-secret-change-me-in-production"),
    JWT_REFRESH_SECRET: z
      .string()
      .min(16, "JWT_REFRESH_SECRET must be at least 16 characters")
      .default("dev-refresh-secret-change-me-in-production"),
    PAYMENT_WEBHOOK_SECRET: z
      .string()
      .min(16, "PAYMENT_WEBHOOK_SECRET must be at least 16 characters")
      .default("dev-webhook-secret-change-me-in-production"),
    JWT_ACCESS_TTL: z.string().default("15m"),
    JWT_REFRESH_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
    EMAIL_VERIFICATION_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
    PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
    BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).optional(),
    EMAIL_PROVIDER: z.enum(["log", "resend"]).default("log"),
    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().default("StudentConnect <noreply@studentconnect.local>"),
    APP_BASE_URL: z.string().default("http://localhost:5173"),
    PAYMENT_PROVIDER: z.enum(["sandbox", "razorpay", "stripe"]).default("sandbox"),
    RAZORPAY_KEY_ID: z.string().optional(),
    RAZORPAY_KEY_SECRET: z.string().optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
    STRIPE_SECRET_KEY: z.string().optional(),
    STRIPE_WEBHOOK_SECRET: z.string().optional(),
    STORAGE_BUCKET: z.string().optional(),
    STORAGE_REGION: z.string().default("auto"),
    STORAGE_ENDPOINT: z.string().optional(),
    STORAGE_ACCESS_KEY_ID: z.string().optional(),
    STORAGE_SECRET_ACCESS_KEY: z.string().optional(),
    STORAGE_PUBLIC_BASE_URL: z.string().optional(),
    OTEL_SERVICE_NAME: z.string().default("studentconnect-api"),
    OTEL_EXPORTER_OTLP_ENDPOINT: z.string().url().optional(),
    SENTRY_DSN: z.string().url().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.EMAIL_PROVIDER === "resend" && !data.RESEND_API_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["RESEND_API_KEY"],
        message: "RESEND_API_KEY is required when EMAIL_PROVIDER is resend",
      });
    }
    if (
      data.PAYMENT_PROVIDER === "razorpay" &&
      (!data.RAZORPAY_KEY_ID || !data.RAZORPAY_KEY_SECRET || !data.RAZORPAY_WEBHOOK_SECRET)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["RAZORPAY_KEY_ID"],
        message:
          "Razorpay credentials and webhook secret are required when PAYMENT_PROVIDER is razorpay",
      });
    }
    if (
      data.PAYMENT_PROVIDER === "stripe" &&
      (!data.STRIPE_SECRET_KEY || !data.STRIPE_WEBHOOK_SECRET)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["STRIPE_SECRET_KEY"],
        message:
          "Stripe secret key and webhook secret are required when PAYMENT_PROVIDER is stripe",
      });
    }
    if (data.NODE_ENV === "production") {
      if (data.JWT_ACCESS_SECRET.startsWith("dev-")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["JWT_ACCESS_SECRET"],
          message: "Production requires a non-default JWT_ACCESS_SECRET",
        });
      }
      if (data.JWT_REFRESH_SECRET.startsWith("dev-")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["JWT_REFRESH_SECRET"],
          message: "Production requires a non-default JWT_REFRESH_SECRET",
        });
      }
      if (data.JWT_ACCESS_SECRET.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["JWT_ACCESS_SECRET"],
          message: "Production JWT_ACCESS_SECRET must be at least 32 characters",
        });
      }
      if (data.JWT_REFRESH_SECRET.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["JWT_REFRESH_SECRET"],
          message: "Production JWT_REFRESH_SECRET must be at least 32 characters",
        });
      }
      if (data.PAYMENT_WEBHOOK_SECRET.startsWith("dev-")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["PAYMENT_WEBHOOK_SECRET"],
          message: "Production requires a non-default PAYMENT_WEBHOOK_SECRET",
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

/**
 * Validates and parses raw environment variables against the application schema.
 */
export function parseEnv(rawEnv: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(rawEnv);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return result.data;
}

export const env: Env = parseEnv(process.env);
