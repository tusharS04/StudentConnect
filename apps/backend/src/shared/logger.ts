import pino, { type Logger } from "pino";
import { env } from "../config/env.js";

/**
 * Creates a structured Pino logger with sensitive fields redacted.
 */
export function createLogger(level: string = env.LOG_LEVEL): Logger {
  return pino({
    level: env.NODE_ENV === "test" ? "silent" : level,
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        "*.password",
        "*.newPassword",
        "*.passwordHash",
        "*.token",
        "*.tokenHash",
        "*.refreshToken",
        "*.accessToken",
      ],
      censor: "[REDACTED]",
    },
    base: {
      service: "studentconnect-api",
      env: env.NODE_ENV,
    },
  });
}

export const logger = createLogger();
