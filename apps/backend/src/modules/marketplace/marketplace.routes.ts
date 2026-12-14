import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import type { PaymentProviderName } from "../../infrastructure/payments.js";
import { searchRateLimiter } from "../../middleware/rateLimit.js";
import { validateRequest } from "../../middleware/validate.js";
import { ForbiddenError } from "../../shared/errors.js";
import { sendPaginated, sendSuccess } from "../../shared/response.js";
import {
  createListingEnquirySchema,
  createListingSchema,
  createOrderSchema,
  listListingsQuerySchema,
  listOrdersQuerySchema,
  marketplaceIdParamSchema,
  paymentWebhookPayloadSchema,
  reconcileOrdersSchema,
  updateListingSchema,
  webhookProviderParamSchema,
  type ListListingsQueryInput,
  type ListOrdersQueryInput,
} from "./marketplace.schemas.js";
import type { MarketplaceService } from "./marketplace.service.js";

/**
 * Creates routes mounted at /api/v1/listings.
 */
export function createListingsRouter(
  marketplaceService: MarketplaceService,
  authenticate: RequestHandler,
  optionalAuthenticate: RequestHandler,
): Router {
  const router = Router();

  router.get(
    "/",
    optionalAuthenticate,
    searchRateLimiter,
    validateRequest({ query: listListingsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = req.query as unknown as ListListingsQueryInput;
        const result = await marketplaceService.listListings(query, req.auth?.userId);
        sendPaginated(res, result.items, result.page);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    "/:id",
    optionalAuthenticate,
    validateRequest({ params: marketplaceIdParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const listing = await marketplaceService.getListingById(req.params.id!, req.auth);
        sendSuccess(res, { listing });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/",
    authenticate,
    validateRequest({ body: createListingSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const listing = await marketplaceService.createListing(req.auth!.userId, req.body);
        sendSuccess(res, { listing }, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    "/:id",
    authenticate,
    validateRequest({ params: marketplaceIdParamSchema, body: updateListingSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const listing = await marketplaceService.updateListing(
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
    "/:id/archive",
    authenticate,
    validateRequest({ params: marketplaceIdParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const listing = await marketplaceService.archiveListing(req.params.id!, req.auth!.userId);
        sendSuccess(res, { listing });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/:id/enquiries",
    authenticate,
    validateRequest({ params: marketplaceIdParamSchema, body: createListingEnquirySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const enquiry = await marketplaceService.createEnquiry(
          req.params.id!,
          req.auth!.userId,
          req.body.message,
        );
        sendSuccess(res, { enquiry }, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

/**
 * Creates routes mounted at /api/v1/orders.
 */
export function createOrdersRouter(
  marketplaceService: MarketplaceService,
  authenticate: RequestHandler,
): Router {
  const router = Router();

  router.use(authenticate);

  router.get(
    "/",
    validateRequest({ query: listOrdersQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await marketplaceService.listOrders(
          req.auth!.userId,
          req.query as unknown as ListOrdersQueryInput,
        );
        sendPaginated(res, result.items, result.page);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/",
    validateRequest({ body: createOrderSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const headerKey = req.header("idempotency-key");
        const result = await marketplaceService.createOrder(req.auth!.userId, req.body, headerKey);
        sendSuccess(
          res,
          {
            order: result.order,
            checkoutUrl: result.checkoutUrl,
            deduplicated: result.deduplicated,
          },
          result.deduplicated ? 200 : 201,
        );
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/reconcile",
    validateRequest({ body: reconcileOrdersSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (req.auth!.role !== "admin") {
          throw new ForbiddenError("Administrator access required to reconcile orders");
        }
        const summary = await marketplaceService.reconcileStaleOrders(req.body.staleMinutes);
        sendSuccess(res, summary);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    "/:id",
    validateRequest({ params: marketplaceIdParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const order = await marketplaceService.getOrderById(req.params.id!, req.auth!);
        sendSuccess(res, { order });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

/**
 * Creates routes mounted at /api/v1/payments.
 */
export function createPaymentsRouter(marketplaceService: MarketplaceService): Router {
  const router = Router();

  router.post(
    "/webhook/:provider",
    validateRequest({ params: webhookProviderParamSchema, body: paymentWebhookPayloadSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const rawBody =
          (req as Request & { rawBody?: Buffer }).rawBody ??
          Buffer.from(JSON.stringify(req.body), "utf8");
        const signature =
          req.header("x-webhook-signature") ??
          req.header("x-razorpay-signature") ??
          req.header("stripe-signature");
        const result = await marketplaceService.handlePaymentWebhook(
          req.params.provider as PaymentProviderName,
          rawBody,
          signature,
          req.body,
        );
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
