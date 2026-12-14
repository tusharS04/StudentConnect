import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { metricsRegistry } from "../infrastructure/metrics.js";
import { logger } from "../shared/logger.js";

const REQUEST_ID_HEADER = "x-request-id";
const SAFE_REQUEST_ID_RE = /^[a-zA-Z0-9._-]{1,64}$/;

/**
 * Attaches a unique request ID to each incoming request and echoes it on the response header.
 */
export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header(REQUEST_ID_HEADER);
  const requestId = incoming && SAFE_REQUEST_ID_RE.test(incoming) ? incoming : randomUUID();

  res.locals.requestId = requestId;
  res.setHeader(REQUEST_ID_HEADER, requestId);
  next();
}

/**
 * Logs structured HTTP request completion details with latency and request ID.
 */
export function requestLoggerMiddleware(req: Request, res: Response, next: NextFunction): void {
  const startNs = process.hrtime.bigint();

  res.on("finish", () => {
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
    const roundedDuration = Math.round(durationMs * 100) / 100;
    const routePath = req.route?.path ? `${req.baseUrl}${String(req.route.path)}` : req.path;
    metricsRegistry.recordHttpRequest(req.method, routePath, res.statusCode, roundedDuration);

    const logPayload = {
      requestId: res.locals.requestId,
      method: req.method,
      path: req.originalUrl,
      statusCode: res.statusCode,
      durationMs: roundedDuration,
    };

    if (res.statusCode >= 500) {
      logger.error(logPayload, "request completed with server error");
    } else if (res.statusCode >= 400) {
      logger.warn(logPayload, "request completed with client error");
    } else {
      logger.info(logPayload, "request completed");
    }
  });

  next();
}
