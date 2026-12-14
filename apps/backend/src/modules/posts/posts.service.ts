import {
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "../../shared/errors.js";
import type { PageMeta } from "../../shared/response.js";
import { decodeCursor, encodeCursor } from "../../shared/cursor.js";
import { toKnowledgePostDto, type KnowledgePostDto } from "./posts.dto.js";
import type { KnowledgePostDoc, PostCommentDoc } from "./posts.models.js";
import { PostsRepository } from "./posts.repository.js";
import type {
  CreateCommentInput,
  CreatePostInput,
  ListCommentsQueryInput,
  ListPostsQueryInput,
  UpdatePostInput,
} from "./posts.schemas.js";

export interface PostCommentDto {
  id: string;
  postId: string;
  authorId: string;
  authorDisplayName: string | null;
  body: string;
  isAccepted: boolean;
  createdAt: string;
  updatedAt: string;
}

function toPostCommentDto(doc: PostCommentDoc, authorDisplayName: string | null): PostCommentDto {
  return {
    id: doc._id.toString(),
    postId: doc.postId.toString(),
    authorId: doc.authorId.toString(),
    authorDisplayName,
    body: doc.body,
    isAccepted: doc.isAccepted,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export interface PostExternalReaders {
  findAuthorNamesByIds(userIds: string[]): Promise<Map<string, string>>;
  getBlockedPeerIds(userId: string): Promise<string[]>;
  isBlockedEitherWay(userA: string, userB: string): Promise<boolean>;
}

/**
 * Application service for Knowledge Hub posts, feed filtering, helpful marks, and bookmarks.
 */
export class PostsService {
  constructor(
    private readonly postsRepo: PostsRepository,
    private readonly external: PostExternalReaders,
  ) {}

  async createPost(authorId: string, input: CreatePostInput): Promise<KnowledgePostDto> {
    const post = await this.postsRepo.create({
      authorId,
      type: input.type,
      title: input.title,
      body: input.body,
      topicTags: input.topicTags ?? [],
      institutionId: input.institutionId ?? "",
      attachmentKeys: input.attachmentKeys ?? [],
    });

    const names = await this.external.findAuthorNamesByIds([authorId]);
    return toKnowledgePostDto(post, {
      authorDisplayName: names.get(authorId) ?? null,
      viewerHasHelpful: false,
      viewerHasBookmarked: false,
    });
  }

  async listPosts(
    query: ListPostsQueryInput,
    viewerUserId?: string,
  ): Promise<{ items: KnowledgePostDto[]; page: PageMeta }> {
    if (query.bookmarked && !viewerUserId) {
      throw new UnauthorizedError("Authentication required to view bookmarked posts");
    }

    const cursorPoint = query.cursor ? decodeCursor(query.cursor) : undefined;
    const excludedAuthorIds = viewerUserId
      ? await this.external.getBlockedPeerIds(viewerUserId)
      : undefined;
    const bookmarkedPostIds =
      query.bookmarked && viewerUserId
        ? await this.postsRepo.findBookmarkedPostIds(viewerUserId)
        : undefined;

    const rawDocs = await this.postsRepo.listFeed({
      type: query.type,
      topic: query.topic,
      institutionId: query.institutionId,
      authorId: query.authorId,
      q: query.q,
      bookmarkedPostIds,
      excludedAuthorIds,
      cursor: cursorPoint,
      limit: query.limit,
    });

    const hasMore = rawDocs.length > query.limit;
    const pageDocs = hasMore ? rawDocs.slice(0, query.limit) : rawDocs;
    const lastDoc = pageDocs[pageDocs.length - 1];
    const nextCursor = hasMore && lastDoc ? encodeCursor(lastDoc.createdAt, lastDoc._id) : null;

    const items = await this.hydratePosts(pageDocs, viewerUserId);
    return {
      items,
      page: {
        nextCursor,
        hasMore,
      },
    };
  }

  async getPostById(
    postId: string,
    viewer?: { userId: string; role: "student" | "admin" },
  ): Promise<KnowledgePostDto> {
    const post = await this.postsRepo.findById(postId);
    if (!post) {
      throw new NotFoundError("Post not found");
    }

    const isAuthor = viewer?.userId === post.authorId.toString();
    const isAdmin = viewer?.role === "admin";
    if (post.moderationStatus !== "visible" && !isAuthor && !isAdmin) {
      throw new NotFoundError("Post not found");
    }

    if (viewer && !isAuthor) {
      const blocked = await this.external.isBlockedEitherWay(
        viewer.userId,
        post.authorId.toString(),
      );
      if (blocked) {
        throw new NotFoundError("Post not found");
      }
    }

    const [hydrated] = await this.hydratePosts([post], viewer?.userId);
    return hydrated!;
  }

  async updatePost(
    postId: string,
    actorId: string,
    input: UpdatePostInput,
  ): Promise<KnowledgePostDto> {
    const existing = await this.postsRepo.findById(postId);
    if (!existing || existing.moderationStatus === "removed") {
      throw new NotFoundError("Post not found");
    }

    if (existing.authorId.toString() !== actorId) {
      throw new ForbiddenError("You can only edit your own posts");
    }

    const updated = await this.postsRepo.updateById(postId, input);
    if (!updated) {
      throw new NotFoundError("Post not found");
    }

    const [hydrated] = await this.hydratePosts([updated], actorId);
    return hydrated!;
  }

  async toggleHelpful(
    postId: string,
    actorId: string,
  ): Promise<{ postId: string; helpful: boolean; helpfulCount: number }> {
    const post = await this.ensureInteractivePost(postId, actorId);
    const result = await this.postsRepo.toggleHelpful(post._id.toString(), actorId);
    return {
      postId: post._id.toString(),
      ...result,
    };
  }

  async toggleBookmark(
    postId: string,
    actorId: string,
  ): Promise<{ postId: string; bookmarked: boolean }> {
    const post = await this.ensureInteractivePost(postId, actorId);
    const result = await this.postsRepo.toggleBookmark(post._id.toString(), actorId);
    return {
      postId: post._id.toString(),
      ...result,
    };
  }

  async existsById(postId: string): Promise<boolean> {
    return this.postsRepo.existsById(postId);
  }

  async commentExistsById(commentId: string): Promise<boolean> {
    return this.postsRepo.commentExistsById(commentId);
  }

  async createComment(
    postId: string,
    authorId: string,
    input: CreateCommentInput,
  ): Promise<PostCommentDto> {
    await this.ensureInteractivePost(postId, authorId);
    const comment = await this.postsRepo.createComment({
      postId,
      authorId,
      body: input.body,
    });
    const names = await this.external.findAuthorNamesByIds([authorId]);
    return toPostCommentDto(comment, names.get(authorId) ?? null);
  }

  async listComments(
    postId: string,
    query: ListCommentsQueryInput,
    viewerUserId?: string,
  ): Promise<{ items: PostCommentDto[]; page: PageMeta }> {
    const post = await this.postsRepo.findById(postId);
    if (!post || post.moderationStatus !== "visible") {
      throw new NotFoundError("Post not found");
    }
    if (viewerUserId && post.authorId.toString() !== viewerUserId) {
      const blocked = await this.external.isBlockedEitherWay(
        viewerUserId,
        post.authorId.toString(),
      );
      if (blocked) {
        throw new NotFoundError("Post not found");
      }
    }

    const cursorPoint = query.cursor ? decodeCursor(query.cursor) : undefined;
    const excludedAuthorIds = viewerUserId
      ? await this.external.getBlockedPeerIds(viewerUserId)
      : [];

    const rawDocs = await this.postsRepo.listComments(
      postId,
      excludedAuthorIds,
      cursorPoint,
      query.limit,
    );
    const hasMore = rawDocs.length > query.limit;
    const pageDocs = hasMore ? rawDocs.slice(0, query.limit) : rawDocs;
    const lastDoc = pageDocs[pageDocs.length - 1];
    const nextCursor = hasMore && lastDoc ? encodeCursor(lastDoc.createdAt, lastDoc._id) : null;

    const authorIds = [...new Set(pageDocs.map((c) => c.authorId.toString()))];
    const authorNames = await this.external.findAuthorNamesByIds(authorIds);

    return {
      items: pageDocs.map((c) =>
        toPostCommentDto(c, authorNames.get(c.authorId.toString()) ?? null),
      ),
      page: { nextCursor, hasMore },
    };
  }

  async acceptComment(postId: string, commentId: string, actorId: string): Promise<PostCommentDto> {
    const post = await this.postsRepo.findById(postId);
    if (!post || post.moderationStatus !== "visible") {
      throw new NotFoundError("Post not found");
    }
    if (post.authorId.toString() !== actorId) {
      throw new ForbiddenError("Only the post author can accept an answer");
    }
    if (post.type !== "question") {
      throw new ValidationError("Accepted answers are only supported on question posts");
    }

    const comment = await this.postsRepo.findCommentById(commentId);
    if (
      !comment ||
      comment.postId.toString() !== postId ||
      comment.moderationStatus !== "visible"
    ) {
      throw new NotFoundError("Comment not found on this post");
    }

    const updated = await this.postsRepo.acceptComment(postId, commentId);
    if (!updated) {
      throw new NotFoundError("Comment not found");
    }

    const names = await this.external.findAuthorNamesByIds([updated.authorId.toString()]);
    return toPostCommentDto(updated, names.get(updated.authorId.toString()) ?? null);
  }

  async deleteComment(
    postId: string,
    commentId: string,
    actorId: string,
  ): Promise<{ deleted: boolean }> {
    const comment = await this.postsRepo.findCommentById(commentId);
    if (
      !comment ||
      comment.postId.toString() !== postId ||
      comment.moderationStatus === "removed"
    ) {
      throw new NotFoundError("Comment not found");
    }
    if (comment.authorId.toString() !== actorId) {
      throw new ForbiddenError("You can only delete your own comments");
    }

    await this.postsRepo.deleteComment(postId, commentId);
    return { deleted: true };
  }

  private async ensureInteractivePost(postId: string, actorId: string): Promise<KnowledgePostDoc> {
    const post = await this.postsRepo.findById(postId);
    if (!post || post.moderationStatus !== "visible") {
      throw new NotFoundError("Post not found");
    }
    if (post.authorId.toString() !== actorId) {
      const blocked = await this.external.isBlockedEitherWay(actorId, post.authorId.toString());
      if (blocked) {
        throw new NotFoundError("Post not found");
      }
    }
    return post;
  }

  private async hydratePosts(
    docs: KnowledgePostDoc[],
    viewerUserId?: string,
  ): Promise<KnowledgePostDto[]> {
    if (docs.length === 0) {
      return [];
    }

    const authorIds = [...new Set(docs.map((d) => d.authorId.toString()))];
    const postIds = docs.map((d) => d._id);

    const [authorNames, reactions] = await Promise.all([
      this.external.findAuthorNamesByIds(authorIds),
      this.postsRepo.getViewerReactionSets(viewerUserId, postIds),
    ]);

    return docs.map((doc) =>
      toKnowledgePostDto(doc, {
        authorDisplayName: authorNames.get(doc.authorId.toString()) ?? null,
        viewerHasHelpful: reactions.helpfulSet.has(doc._id.toString()),
        viewerHasBookmarked: reactions.bookmarkSet.has(doc._id.toString()),
      }),
    );
  }
}
