import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { messageRateLimiter } from "../../middleware/rateLimit.js";
import { validateRequest } from "../../middleware/validate.js";
import { sendPaginated, sendSuccess } from "../../shared/response.js";
import {
  conversationIdParamSchema,
  createConversationSchema,
  listConversationsQuerySchema,
  listMessagesQuerySchema,
  markConversationReadSchema,
  sendMessageSchema,
  type ListConversationsQueryInput,
  type ListMessagesQueryInput,
} from "./messaging.schemas.js";
import type { MessagingService } from "./messaging.service.js";

/**
 * Creates routes mounted at /api/v1/conversations.
 */
export function createMessagingRouter(
  messagingService: MessagingService,
  authenticate: RequestHandler,
): Router {
  const router = Router();

  router.use(authenticate);

  router.get(
    "/",
    validateRequest({ query: listConversationsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = req.query as unknown as ListConversationsQueryInput;
        const result = await messagingService.listConversations(req.auth!.userId, query);
        sendPaginated(res, result.items, result.page);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/",
    validateRequest({ body: createConversationSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const conversation = await messagingService.createOrFindConversation(
          req.auth!.userId,
          req.body.participantId,
        );
        sendSuccess(res, { conversation }, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    "/:id/messages",
    validateRequest({ params: conversationIdParamSchema, query: listMessagesQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = req.query as unknown as ListMessagesQueryInput;
        const result = await messagingService.listMessages(req.params.id!, req.auth!.userId, query);
        sendPaginated(res, result.items, result.page);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/:id/messages",
    messageRateLimiter,
    validateRequest({ params: conversationIdParamSchema, body: sendMessageSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await messagingService.sendMessage(
          req.params.id!,
          req.auth!.userId,
          req.body,
        );
        sendSuccess(
          res,
          { message: result.message, deduplicated: !result.created },
          result.created ? 201 : 200,
        );
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/:id/read",
    validateRequest({ params: conversationIdParamSchema, body: markConversationReadSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await messagingService.markRead(
          req.params.id!,
          req.auth!.userId,
          req.body.lastReadMessageId,
        );
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
