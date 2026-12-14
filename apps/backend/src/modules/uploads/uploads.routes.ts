import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { reportRateLimiter } from "../../middleware/rateLimit.js";
import { validateRequest } from "../../middleware/validate.js";
import { sendSuccess } from "../../shared/response.js";
import { presignUploadSchema } from "./uploads.schemas.js";
import type { UploadsService } from "./uploads.service.js";

/**
 * Creates routes mounted at /api/v1/uploads.
 */
export function createUploadsRouter(
  uploadsService: UploadsService,
  authenticate: RequestHandler,
): Router {
  const router = Router();

  router.use(authenticate);

  router.post(
    "/presign",
    reportRateLimiter,
    validateRequest({ body: presignUploadSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const upload = await uploadsService.createPresignedUpload(req.auth!.userId, req.body);
        sendSuccess(res, { upload }, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
