import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { validateRequest } from "../../middleware/validate.js";
import { sendPaginated, sendSuccess } from "../../shared/response.js";
import {
  listFailedJobsQuerySchema,
  listNotificationsQuerySchema,
  notificationIdParamSchema,
  type ListFailedJobsQueryInput,
  type ListNotificationsQueryInput,
} from "./notifications.schemas.js";
import type { NotificationsService } from "./notifications.service.js";

/**
 * Creates routes mounted at /api/v1/notifications.
 */
export function createNotificationsRouter(
  notificationsService: NotificationsService,
  authenticate: RequestHandler,
): Router {
  const router = Router();

  router.use(authenticate);

  router.get(
    "/",
    validateRequest({ query: listNotificationsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = req.query as unknown as ListNotificationsQueryInput;
        const result = await notificationsService.listMyNotifications(req.auth!.userId, query);
        res.status(200).json({
          data: result.items,
          unreadCount: result.unreadCount,
          page: result.page,
          meta: {
            requestId: res.locals.requestId ?? "unknown",
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post("/read-all", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await notificationsService.markAllAsRead(req.auth!.userId);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/:id/read",
    validateRequest({ params: notificationIdParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const notification = await notificationsService.markAsRead(
          req.params.id!,
          req.auth!.userId,
        );
        sendSuccess(res, { notification });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    "/failed-jobs",
    validateRequest({ query: listFailedJobsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = req.query as unknown as ListFailedJobsQueryInput;
        const result = await notificationsService.listFailedJobs(req.auth!.role, query);
        sendPaginated(res, result.items, result.page);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
