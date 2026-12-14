import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { reportRateLimiter, searchRateLimiter } from "../../middleware/rateLimit.js";
import { validateRequest } from "../../middleware/validate.js";
import { sendPaginated, sendSuccess } from "../../shared/response.js";
import {
  accommodationIdParamSchema,
  createAccommodationEnquirySchema,
  createAccommodationSchema,
  listAccommodationQuerySchema,
  updateAccommodationSchema,
  type ListAccommodationQueryInput,
} from "./accommodation.schemas.js";
import type { AccommodationService } from "./accommodation.service.js";

/**
 * Creates routes mounted at /api/v1/accommodation.
 */
export function createAccommodationRouter(
  accommodationService: AccommodationService,
  authenticate: RequestHandler,
  optionalAuthenticate: RequestHandler,
): Router {
  const router = Router();

  router.get(
    "/",
    optionalAuthenticate,
    searchRateLimiter,
    validateRequest({ query: listAccommodationQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = req.query as unknown as ListAccommodationQueryInput;
        const result = await accommodationService.listListings(query, req.auth?.userId);
        sendPaginated(res, result.items, result.page);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    "/:id",
    optionalAuthenticate,
    validateRequest({ params: accommodationIdParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const listing = await accommodationService.getListingById(req.params.id!, req.auth);
        sendSuccess(res, { listing });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/",
    authenticate,
    validateRequest({ body: createAccommodationSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const listing = await accommodationService.createListing(req.auth!.userId, req.body);
        sendSuccess(res, { listing }, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    "/:id",
    authenticate,
    validateRequest({ params: accommodationIdParamSchema, body: updateAccommodationSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const listing = await accommodationService.updateListing(
          req.params.id!,
          req.auth!.userId,
          req.body,
        );
        sendSuccess(res, { listing });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/:id/enquiries",
    authenticate,
    reportRateLimiter,
    validateRequest({ params: accommodationIdParamSchema, body: createAccommodationEnquirySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const enquiry = await accommodationService.createEnquiry(
          req.params.id!,
          req.auth!.userId,
          req.body,
        );
        sendSuccess(res, { enquiry }, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
