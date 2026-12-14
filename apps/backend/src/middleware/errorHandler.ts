import type { NextFunction, Request, Response } from "express";
import { captureServerException } from "../infrastructure/telemetry.js";
import { AppError, NotFoundError } from "../shared/errors.js";
import { logger } from "../shared/logger.js";

/**
 * Handles unmatched routes by forwarding a structured 404 AppError.
 */
export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new NotFoundError(`Route not found: ${req.method} ${req.originalUrl}`));
}

/**
 * Centralized Express error handler returning API_CONTRACT.md compliant error payloads.
 */
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const requestId = res.locals.requestId ?? "unknown";

  if (err instanceof SyntaxError && "body" in err) {
    res.status(400).json({
      error: {
        code: "INVALID_JSON",
        message: "Malformed JSON request body",
        details: [],
      },
      meta: { requestId },
    });
    return;
  }

  if (err instanceof AppError) {
    if (!err.isOperational) {
      logger.error({ err, requestId }, "Non-operational AppError encountered");
      captureServerException(err, { requestId, code: err.code });
    }
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details ?? [],
      },
      meta: { requestId },
    });
    return;
  }

  logger.error({ err, requestId }, "Unhandled server error");
  captureServerException(err, { requestId });
  res.status(500).json({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected error occurred",
      details: [],
    },
    meta: { requestId },
  });
}
