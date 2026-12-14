import type { Response } from "express";

export interface PageMeta {
  nextCursor: string | null;
  hasMore: boolean;
}

/**
 * Sends a standard API success envelope matching API_CONTRACT.md.
 */
export function sendSuccess<T>(res: Response, data: T, statusCode = 200): void {
  res.status(statusCode).json({
    data,
    meta: {
      requestId: res.locals.requestId ?? "unknown",
    },
  });
}

/**
 * Sends a standard cursor-paginated API response envelope matching API_CONTRACT.md.
 */
export function sendPaginated<T>(
  res: Response,
  items: T[],
  page: PageMeta,
  statusCode = 200,
): void {
  res.status(statusCode).json({
    data: items,
    page,
    meta: {
      requestId: res.locals.requestId ?? "unknown",
    },
  });
}
