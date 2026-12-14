import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { searchRateLimiter } from "../../middleware/rateLimit.js";
import { validateRequest } from "../../middleware/validate.js";
import { sendPaginated, sendSuccess } from "../../shared/response.js";
import {
  createCommentSchema,
  createPostSchema,
  listCommentsQuerySchema,
  listPostsQuerySchema,
  postCommentParamSchema,
  postIdParamSchema,
  updatePostSchema,
  type ListCommentsQueryInput,
  type ListPostsQueryInput,
} from "./posts.schemas.js";
import type { PostsService } from "./posts.service.js";

/**
 * Creates routes mounted at /api/v1/posts.
 */
export function createPostsRouter(
  postsService: PostsService,
  authenticate: RequestHandler,
  optionalAuthenticate: RequestHandler,
): Router {
  const router = Router();

  router.get(
    "/",
    optionalAuthenticate,
    searchRateLimiter,
    validateRequest({ query: listPostsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = req.query as unknown as ListPostsQueryInput;
        const result = await postsService.listPosts(query, req.auth?.userId);
        sendPaginated(res, result.items, result.page);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    "/:id",
    optionalAuthenticate,
    validateRequest({ params: postIdParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const post = await postsService.getPostById(req.params.id!, req.auth);
        sendSuccess(res, { post });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/",
    authenticate,
    validateRequest({ body: createPostSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const post = await postsService.createPost(req.auth!.userId, req.body);
        sendSuccess(res, { post }, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    "/:id",
    authenticate,
    validateRequest({ params: postIdParamSchema, body: updatePostSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const post = await postsService.updatePost(req.params.id!, req.auth!.userId, req.body);
        sendSuccess(res, { post });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/:id/helpful",
    authenticate,
    validateRequest({ params: postIdParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await postsService.toggleHelpful(req.params.id!, req.auth!.userId);
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/:id/bookmark",
    authenticate,
    validateRequest({ params: postIdParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await postsService.toggleBookmark(req.params.id!, req.auth!.userId);
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    "/:id/comments",
    optionalAuthenticate,
    validateRequest({ params: postIdParamSchema, query: listCommentsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = req.query as unknown as ListCommentsQueryInput;
        const result = await postsService.listComments(req.params.id!, query, req.auth?.userId);
        sendPaginated(res, result.items, result.page);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/:id/comments",
    authenticate,
    validateRequest({ params: postIdParamSchema, body: createCommentSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const comment = await postsService.createComment(
          req.params.id!,
          req.auth!.userId,
          req.body,
        );
        sendSuccess(res, { comment }, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/:id/comments/:commentId/accept",
    authenticate,
    validateRequest({ params: postCommentParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const comment = await postsService.acceptComment(
          req.params.id!,
          req.params.commentId!,
          req.auth!.userId,
        );
        sendSuccess(res, { comment });
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    "/:id/comments/:commentId",
    authenticate,
    validateRequest({ params: postCommentParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await postsService.deleteComment(
          req.params.id!,
          req.params.commentId!,
          req.auth!.userId,
        );
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
