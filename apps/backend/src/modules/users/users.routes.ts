import { Router, type NextFunction, type Request, type Response } from "express";
import type { RequestHandler } from "express";
import { searchRateLimiter } from "../../middleware/rateLimit.js";
import { validateRequest } from "../../middleware/validate.js";
import { sendPaginated, sendSuccess } from "../../shared/response.js";
import {
  discoverStudentsQuerySchema,
  listVerificationsQuerySchema,
  reviewVerificationParamSchema,
  reviewVerificationSchema,
  submitVerificationSchema,
  updatePreferencesSchema,
  updateProfileSchema,
  type DiscoverStudentsQueryInput,
  type ListVerificationsQueryInput,
} from "./users.schemas.js";
import type { UsersService } from "./users.service.js";

/**
 * Creates routes mounted at /api/v1/me for self-account, profile, preferences, verification, and export/deletion.
 */
export function createMeRouter(usersService: UsersService, authenticate: RequestHandler): Router {
  const router = Router();

  router.use(authenticate);

  router.get("/", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const me = await usersService.getMe(req.auth!.userId);
      sendSuccess(res, me);
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    "/profile",
    validateRequest({ body: updateProfileSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const profile = await usersService.updateMyProfile(req.auth!.userId, req.body);
        sendSuccess(res, { profile });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get("/preferences", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const preferences = await usersService.getPreferences(req.auth!.userId);
      sendSuccess(res, { preferences });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    "/preferences",
    validateRequest({ body: updatePreferencesSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const preferences = await usersService.updatePreferences(req.auth!.userId, req.body);
        sendSuccess(res, { preferences });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get("/verification", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const verification = await usersService.getMyVerification(req.auth!.userId);
      sendSuccess(res, { verification });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/verification",
    validateRequest({ body: submitVerificationSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const verification = await usersService.submitVerification(req.auth!.userId, req.body);
        sendSuccess(res, { verification }, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post("/export", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const exportData = await usersService.exportMyData(req.auth!.userId);
      sendSuccess(res, exportData);
    } catch (err) {
      next(err);
    }
  });

  router.delete("/", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await usersService.deleteMyAccount(req.auth!.userId);
      res.clearCookie("sc_refresh_token", { path: "/api/v1/auth" });
      res.clearCookie("sc_csrf_token", { path: "/" });
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

/**
 * Creates routes mounted at /api/v1/students for filtered student discovery.
 */
export function createStudentsRouter(
  usersService: UsersService,
  authenticate: RequestHandler,
): Router {
  const router = Router();

  router.use(authenticate);

  router.get(
    "/",
    searchRateLimiter,
    validateRequest({ query: discoverStudentsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = req.query as unknown as DiscoverStudentsQueryInput;
        const result = await usersService.discoverStudents(req.auth!.userId, query);
        sendPaginated(res, result.items, result.page);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

/**
 * Creates admin verification routes mounted at /api/v1/admin/verifications.
 */
export function createAdminVerificationsRouter(
  usersService: UsersService,
  authenticate: RequestHandler,
): Router {
  const router = Router();

  router.use(authenticate);

  router.get(
    "/",
    validateRequest({ query: listVerificationsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = req.query as unknown as ListVerificationsQueryInput;
        const result = await usersService.listVerificationsForAdmin(req.auth!.role, query);
        sendPaginated(res, result.items, result.page);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    "/:userId",
    validateRequest({
      params: reviewVerificationParamSchema,
      body: reviewVerificationSchema,
    }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const verification = await usersService.reviewVerification(
          req.params.userId!,
          req.auth!.userId,
          req.auth!.role,
          req.body,
        );
        sendSuccess(res, { verification });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
