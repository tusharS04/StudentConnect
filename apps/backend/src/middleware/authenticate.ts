import type { NextFunction, Request, RequestHandler, Response } from "express";
import jwt from "jsonwebtoken";
import { verifyAccessToken } from "../modules/auth/auth.crypto.js";
import type { AuthenticatedActor } from "../modules/auth/auth.models.js";
import type { AuthRepository } from "../modules/auth/auth.repository.js";
import { AppError, UnauthorizedError } from "../shared/errors.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthenticatedActor;
    }
  }
}

/**
 * Authenticates Bearer JWT access tokens and verifies the underlying user account is active.
 */
export function createAuthenticateMiddleware(authRepo: AuthRepository): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.header("authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      next(new UnauthorizedError("Missing or invalid Authorization header"));
      return;
    }

    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) {
      next(new UnauthorizedError("Missing access token"));
      return;
    }

    try {
      const payload = verifyAccessToken(token);
      const user = await authRepo.findUserById(payload.sub);
      if (!user) {
        next(new UnauthorizedError("Account no longer exists"));
        return;
      }
      if (user.status !== "active") {
        next(new AppError("Account is not active", 403, "ACCOUNT_INACTIVE"));
        return;
      }

      req.auth = {
        userId: user._id.toString(),
        role: user.role,
      };
      next();
    } catch (err) {
      if (err instanceof jwt.TokenExpiredError) {
        next(new AppError("Access token has expired", 401, "TOKEN_EXPIRED"));
        return;
      }
      next(new UnauthorizedError("Invalid access token"));
    }
  };
}

/**
 * Populates req.auth when an Authorization header is present, while allowing anonymous requests.
 */
export function createOptionalAuthenticateMiddleware(authRepo: AuthRepository): RequestHandler {
  const strictAuth = createAuthenticateMiddleware(authRepo);
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.header("authorization")) {
      next();
      return;
    }
    void strictAuth(req, res, next);
  };
}
