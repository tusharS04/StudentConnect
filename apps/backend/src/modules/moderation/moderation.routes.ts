import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { reportRateLimiter } from "../../middleware/rateLimit.js";
import { validateRequest } from "../../middleware/validate.js";
import { sendPaginated, sendSuccess } from "../../shared/response.js";
import {
  blockedUserParamSchema,
  createBlockSchema,
  createReportSchema,
  listAuditLogsQuerySchema,
  listReportsQuerySchema,
  reportIdParamSchema,
  reviewReportSchema,
  type ListAuditLogsQueryInput,
  type ListReportsQueryInput,
} from "./moderation.schemas.js";
import type { ModerationService } from "./moderation.service.js";

/**
 * Creates routes mounted at /api/v1/reports.
 */
export function createReportsRouter(
  moderationService: ModerationService,
  authenticate: RequestHandler,
): Router {
  const router = Router();

  router.use(authenticate);

  router.post(
    "/",
    reportRateLimiter,
    validateRequest({ body: createReportSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const report = await moderationService.createReport(req.auth!.userId, req.body);
        sendSuccess(res, { report }, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

/**
 * Creates routes mounted at /api/v1/blocks.
 */
export function createBlocksRouter(
  moderationService: ModerationService,
  authenticate: RequestHandler,
): Router {
  const router = Router();

  router.use(authenticate);

  router.get("/", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const blocks = await moderationService.listBlockedUsers(req.auth!.userId);
      sendSuccess(res, { blocks });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/",
    reportRateLimiter,
    validateRequest({ body: createBlockSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const block = await moderationService.blockUser(req.auth!.userId, req.body);
        sendSuccess(res, { block }, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    "/:blockedUserId",
    validateRequest({ params: blockedUserParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await moderationService.unblockUser(
          req.auth!.userId,
          req.params.blockedUserId!,
        );
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

/**
 * Creates admin moderation routes mounted at /api/v1/admin.
 */
export function createAdminModerationRouter(
  moderationService: ModerationService,
  authenticate: RequestHandler,
): Router {
  const router = Router();

  router.use(authenticate);

  router.get(
    "/reports",
    validateRequest({ query: listReportsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = req.query as unknown as ListReportsQueryInput;
        const result = await moderationService.listReports(req.auth!.role, query);
        sendPaginated(res, result.items, result.page);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    "/reports/:id",
    validateRequest({ params: reportIdParamSchema, body: reviewReportSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const report = await moderationService.reviewReport(
          req.params.id!,
          req.auth!.userId,
          req.auth!.role,
          req.body,
        );
        sendSuccess(res, { report });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    "/audit-logs",
    validateRequest({ query: listAuditLogsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = req.query as unknown as ListAuditLogsQueryInput;
        const result = await moderationService.listAuditLogs(req.auth!.role, query);
        sendPaginated(res, result.items, result.page);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
