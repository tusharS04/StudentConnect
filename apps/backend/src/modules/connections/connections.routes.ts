import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { connectionRateLimiter } from "../../middleware/rateLimit.js";
import { validateRequest } from "../../middleware/validate.js";
import { sendPaginated, sendSuccess } from "../../shared/response.js";
import {
  connectionRequestParamSchema,
  listConnectionsQuerySchema,
  sendConnectionRequestSchema,
  type ListConnectionsQueryInput,
} from "./connections.schemas.js";
import type { ConnectionsService } from "./connections.service.js";

/**
 * Creates routes mounted at /api/v1/connections.
 */
export function createConnectionsRouter(
  connectionsService: ConnectionsService,
  authenticate: RequestHandler,
): Router {
  const router = Router();

  router.use(authenticate);

  router.get(
    "/",
    validateRequest({ query: listConnectionsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = req.query as unknown as ListConnectionsQueryInput;
        const result = await connectionsService.listAcceptedConnections(req.auth!.userId, query);
        sendPaginated(res, result.items, result.page);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/requests",
    connectionRateLimiter,
    validateRequest({ body: sendConnectionRequestSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const connectionRequest = await connectionsService.sendRequest(
          req.auth!.userId,
          req.body.recipientId,
        );
        sendSuccess(res, { request: connectionRequest }, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    "/requests/incoming",
    validateRequest({ query: listConnectionsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = req.query as unknown as ListConnectionsQueryInput;
        const result = await connectionsService.listIncomingRequests(req.auth!.userId, query);
        sendPaginated(res, result.items, result.page);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    "/requests/outgoing",
    validateRequest({ query: listConnectionsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = req.query as unknown as ListConnectionsQueryInput;
        const result = await connectionsService.listOutgoingRequests(req.auth!.userId, query);
        sendPaginated(res, result.items, result.page);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/requests/:id/accept",
    validateRequest({ params: connectionRequestParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const connectionRequest = await connectionsService.acceptRequest(
          req.params.id!,
          req.auth!.userId,
        );
        sendSuccess(res, { request: connectionRequest });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/requests/:id/reject",
    validateRequest({ params: connectionRequestParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const connectionRequest = await connectionsService.rejectRequest(
          req.params.id!,
          req.auth!.userId,
        );
        sendSuccess(res, { request: connectionRequest });
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    "/requests/:id",
    validateRequest({ params: connectionRequestParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const connectionRequest = await connectionsService.cancelRequest(
          req.params.id!,
          req.auth!.userId,
        );
        sendSuccess(res, { request: connectionRequest });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
