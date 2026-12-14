import { randomBytes, timingSafeEqual } from "node:crypto";
import { Router, type NextFunction, type Request, type Response } from "express";
import { env } from "../../config/env.js";
import { authRateLimiter } from "../../middleware/rateLimit.js";
import { validateRequest } from "../../middleware/validate.js";
import { ForbiddenError } from "../../shared/errors.js";
import { sendSuccess } from "../../shared/response.js";
import {
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from "./auth.schemas.js";
import type { AuthService } from "./auth.service.js";

const REFRESH_COOKIE_NAME = "sc_refresh_token";
const CSRF_COOKIE_NAME = "sc_csrf_token";
const CSRF_HEADER_NAME = "x-csrf-token";

function setSessionCookies(res: Response, refreshToken: string, expiresAt: Date): string {
  const csrfToken = randomBytes(24).toString("hex");
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/v1/auth",
    expires: expiresAt,
  });
  res.cookie(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
  return csrfToken;
}

function clearSessionCookies(res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/v1/auth",
  });
  res.clearCookie(CSRF_COOKIE_NAME, {
    httpOnly: false,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
}

function verifyDoubleSubmitCsrf(req: Request): void {
  const cookieCsrf = req.cookies?.[CSRF_COOKIE_NAME];
  const headerCsrf = req.header(CSRF_HEADER_NAME);
  if (typeof cookieCsrf !== "string" || typeof headerCsrf !== "string" || cookieCsrf.length === 0) {
    throw new ForbiddenError("Missing CSRF token for cookie-authenticated session request");
  }
  const expectedBuf = Buffer.from(cookieCsrf, "utf8");
  const providedBuf = Buffer.from(headerCsrf.trim(), "utf8");
  if (expectedBuf.length !== providedBuf.length || !timingSafeEqual(expectedBuf, providedBuf)) {
    throw new ForbiddenError("Invalid CSRF token");
  }
}

function extractRefreshToken(req: Request): string | undefined {
  const bodyToken = (req.body as { refreshToken?: unknown } | undefined)?.refreshToken;
  if (typeof bodyToken === "string" && bodyToken.length > 0) {
    return bodyToken;
  }
  const cookieToken = req.cookies?.[REFRESH_COOKIE_NAME];
  if (typeof cookieToken === "string" && cookieToken.length > 0) {
    // Require double-submit CSRF token when using cookie-based refresh/logout
    verifyDoubleSubmitCsrf(req);
    return cookieToken;
  }
  return undefined;
}

/**
 * Creates routes mounted at /api/v1/auth.
 */
export function createAuthRouter(authService: AuthService): Router {
  const router = Router();

  router.post(
    "/register",
    authRateLimiter,
    validateRequest({ body: registerSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await authService.register(req.body);
        const csrfToken = setSessionCookies(res, result.refreshToken, result.refreshExpiresAt);
        sendSuccess(
          res,
          {
            accessToken: result.accessToken,
            csrfToken,
            user: result.user,
            profile: result.profile,
          },
          201,
        );
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/login",
    authRateLimiter,
    validateRequest({ body: loginSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await authService.login(req.body);
        const csrfToken = setSessionCookies(res, result.refreshToken, result.refreshExpiresAt);
        sendSuccess(res, {
          accessToken: result.accessToken,
          csrfToken,
          user: result.user,
          profile: result.profile,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/refresh",
    authRateLimiter,
    validateRequest({ body: refreshSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await authService.refresh(extractRefreshToken(req));
        const csrfToken = setSessionCookies(res, result.refreshToken, result.refreshExpiresAt);
        sendSuccess(res, {
          accessToken: result.accessToken,
          csrfToken,
          user: result.user,
        });
      } catch (err) {
        if (!(err instanceof ForbiddenError)) {
          clearSessionCookies(res);
        }
        next(err);
      }
    },
  );

  router.post(
    "/logout",
    validateRequest({ body: refreshSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        await authService.logout(extractRefreshToken(req));
        clearSessionCookies(res);
        sendSuccess(res, { loggedOut: true });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/verify-email",
    authRateLimiter,
    validateRequest({ body: verifyEmailSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await authService.verifyEmail(req.body);
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/forgot-password",
    authRateLimiter,
    validateRequest({ body: forgotPasswordSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await authService.forgotPassword(req.body);
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/reset-password",
    authRateLimiter,
    validateRequest({ body: resetPasswordSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await authService.resetPassword(req.body);
        clearSessionCookies(res);
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
