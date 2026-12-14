import { Types, type FilterQuery } from "mongoose";
import type { CursorPoint } from "../../shared/cursor.js";
import {
  KnowledgePostModel,
  PostBookmarkModel,
  PostCommentModel,
  PostHelpfulModel,
  type KnowledgePostDoc,
  type PostCommentDoc,
  type PostType,
} from "./posts.models.js";
import type { UpdatePostInput } from "./posts.schemas.js";

export interface CreatePostRecordInput {
  authorId: string;
  type: PostType;
  title: string;
  body: string;
  topicTags: string[];
  institutionId: string;
  attachmentKeys: string[];
}

export interface ListPostsRepoFilter {
  type?: PostType;
  topic?: string;
  institutionId?: string;
  authorId?: string;
  q?: string;
  bookmarkedPostIds?: Types.ObjectId[];
  excludedAuthorIds?: string[];
  cursor?: CursorPoint;
  limit: number;
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: number }).code === 11000
  );
}

/**
 * Persistence repository for Knowledge Hub posts, helpful marks, and bookmarks.
 */
export class PostsRepository {
  async create(input: CreatePostRecordInput): Promise<KnowledgePostDoc> {
    return KnowledgePostModel.create({
      authorId: new Types.ObjectId(input.authorId),
      type: input.type,
      title: input.title,
      body: input.body,
      topicTags: input.topicTags,
      institutionId: input.institutionId,
      attachmentKeys: input.attachmentKeys,
    });
  }

  async findById(postId: string): Promise<KnowledgePostDoc | null> {
    if (!Types.ObjectId.isValid(postId)) {
      return null;
    }
    return KnowledgePostModel.findById(postId).exec();
  }

  async existsById(postId: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(postId)) {
      return false;
    }
    const hit = await KnowledgePostModel.exists({ _id: new Types.ObjectId(postId) });
    return hit !== null;
  }

  async setModerationStatus(
    postId: string,
    moderationStatus: "visible" | "hidden" | "removed",
  ): Promise<void> {
    if (!Types.ObjectId.isValid(postId)) {
      return;
    }
    await KnowledgePostModel.findByIdAndUpdate(postId, { $set: { moderationStatus } }).exec();
  }

  async updateById(postId: string, input: UpdatePostInput): Promise<KnowledgePostDoc | null> {
    const updateSet: Record<string, unknown> = {};
    if (input.type !== undefined) updateSet.type = input.type;
    if (input.title !== undefined) updateSet.title = input.title;
    if (input.body !== undefined) updateSet.body = input.body;
    if (input.topicTags !== undefined) updateSet.topicTags = input.topicTags;
    if (input.institutionId !== undefined) updateSet.institutionId = input.institutionId;
    if (input.attachmentKeys !== undefined) updateSet.attachmentKeys = input.attachmentKeys;

    return KnowledgePostModel.findByIdAndUpdate(
      postId,
      { $set: updateSet },
      { new: true, runValidators: true },
    ).exec();
  }

  async listFeed(filter: ListPostsRepoFilter): Promise<KnowledgePostDoc[]> {
    const query: FilterQuery<KnowledgePostDoc> = {
      moderationStatus: "visible",
    };

    if (filter.type) {
      query.type = filter.type;
    }
    if (filter.topic) {
      query.topicTags = filter.topic;
    }
    if (filter.institutionId) {
      query.institutionId = filter.institutionId;
    }
    if (filter.authorId && Types.ObjectId.isValid(filter.authorId)) {
      query.authorId = new Types.ObjectId(filter.authorId);
    }
    if (filter.excludedAuthorIds && filter.excludedAuthorIds.length > 0) {
      const excludedObjIds = filter.excludedAuthorIds
        .filter((id) => Types.ObjectId.isValid(id))
        .map((id) => new Types.ObjectId(id));
      if (excludedObjIds.length > 0) {
        if (query.authorId instanceof Types.ObjectId) {
          if (excludedObjIds.some((ex) => ex.equals(query.authorId as Types.ObjectId))) {
            return [];
          }
        } else {
          query.authorId = { $nin: excludedObjIds };
        }
      }
    }
    if (filter.bookmarkedPostIds) {
      if (filter.bookmarkedPostIds.length === 0) {
        return [];
      }
      query._id = { $in: filter.bookmarkedPostIds };
    }
    if (filter.q) {
      query.$text = { $search: filter.q };
    }
    if (filter.cursor) {
      query.$or = [
        { createdAt: { $lt: filter.cursor.createdAt } },
        {
          createdAt: filter.cursor.createdAt,
          _id: { $lt: filter.cursor.id },
        },
      ];
    }

    return KnowledgePostModel.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(filter.limit + 1)
      .exec();
  }

  async findBookmarkedPostIds(userId: string): Promise<Types.ObjectId[]> {
    if (!Types.ObjectId.isValid(userId)) {
      return [];
    }
    const docs = await PostBookmarkModel.find({ userId: new Types.ObjectId(userId) })
      .select({ postId: 1 })
      .lean()
      .exec();
    return docs.map((d) => d.postId);
  }

  async toggleHelpful(
    postId: string,
    userId: string,
  ): Promise<{ helpful: boolean; helpfulCount: number }> {
    const postObj = new Types.ObjectId(postId);
    const userObj = new Types.ObjectId(userId);

    const deleted = await PostHelpfulModel.deleteOne({
      postId: postObj,
      userId: userObj,
    }).exec();

    if (deleted.deletedCount > 0) {
      const updated = await KnowledgePostModel.findOneAndUpdate(
        { _id: postObj, helpfulCount: { $gt: 0 } },
        { $inc: { helpfulCount: -1 } },
        { new: true },
      ).exec();
      const post = updated ?? (await KnowledgePostModel.findById(postObj).exec());
      return {
        helpful: false,
        helpfulCount: post?.helpfulCount ?? 0,
      };
    }

    try {
      await PostHelpfulModel.create({ postId: postObj, userId: userObj });
      const updated = await KnowledgePostModel.findByIdAndUpdate(
        postObj,
        { $inc: { helpfulCount: 1 } },
        { new: true },
      ).exec();
      return {
        helpful: true,
        helpfulCount: updated?.helpfulCount ?? 1,
      };
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        const post = await KnowledgePostModel.findById(postObj).exec();
        return {
          helpful: true,
          helpfulCount: post?.helpfulCount ?? 0,
        };
      }
      throw err;
    }
  }

  async toggleBookmark(postId: string, userId: string): Promise<{ bookmarked: boolean }> {
    const postObj = new Types.ObjectId(postId);
    const userObj = new Types.ObjectId(userId);

    const deleted = await PostBookmarkModel.deleteOne({
      postId: postObj,
      userId: userObj,
    }).exec();

    if (deleted.deletedCount > 0) {
      return { bookmarked: false };
    }

    try {
      await PostBookmarkModel.create({ postId: postObj, userId: userObj });
      return { bookmarked: true };
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        return { bookmarked: true };
      }
      throw err;
    }
  }

  async getViewerReactionSets(
    userId: string | undefined,
    postIds: Types.ObjectId[],
  ): Promise<{ helpfulSet: Set<string>; bookmarkSet: Set<string> }> {
    const helpfulSet = new Set<string>();
    const bookmarkSet = new Set<string>();
    if (!userId || !Types.ObjectId.isValid(userId) || postIds.length === 0) {
      return { helpfulSet, bookmarkSet };
    }

    const userObj = new Types.ObjectId(userId);
    const [helpfulDocs, bookmarkDocs] = await Promise.all([
      PostHelpfulModel.find({ userId: userObj, postId: { $in: postIds } })
        .select({ postId: 1 })
        .lean()
        .exec(),
      PostBookmarkModel.find({ userId: userObj, postId: { $in: postIds } })
        .select({ postId: 1 })
        .lean()
        .exec(),
    ]);

    for (const d of helpfulDocs) helpfulSet.add(d.postId.toString());
    for (const d of bookmarkDocs) bookmarkSet.add(d.postId.toString());
    return { helpfulSet, bookmarkSet };
  }

  async createComment(input: {
    postId: string;
    authorId: string;
    body: string;
  }): Promise<PostCommentDoc> {
    return PostCommentModel.create({
      postId: new Types.ObjectId(input.postId),
      authorId: new Types.ObjectId(input.authorId),
      body: input.body,
    });
  }

  async findCommentById(commentId: string): Promise<PostCommentDoc | null> {
    if (!Types.ObjectId.isValid(commentId)) {
      return null;
    }
    return PostCommentModel.findById(commentId).exec();
  }

  async commentExistsById(commentId: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(commentId)) {
      return false;
    }
    const hit = await PostCommentModel.exists({ _id: new Types.ObjectId(commentId) });
    return hit !== null;
  }

  async listComments(
    postId: string,
    excludedAuthorIds: string[],
    cursor: CursorPoint | undefined,
    limit: number,
  ): Promise<PostCommentDoc[]> {
    const query: FilterQuery<PostCommentDoc> = {
      postId: new Types.ObjectId(postId),
      moderationStatus: "visible",
    };

    if (excludedAuthorIds.length > 0) {
      const excludedObjIds = excludedAuthorIds
        .filter((id) => Types.ObjectId.isValid(id))
        .map((id) => new Types.ObjectId(id));
      if (excludedObjIds.length > 0) {
        query.authorId = { $nin: excludedObjIds };
      }
    }

    if (cursor) {
      query.$or = [
        { createdAt: { $gt: cursor.createdAt } },
        { createdAt: cursor.createdAt, _id: { $gt: cursor.id } },
      ];
    }

    return PostCommentModel.find(query)
      .sort({ createdAt: 1, _id: 1 })
      .limit(limit + 1)
      .exec();
  }

  async acceptComment(postId: string, commentId: string): Promise<PostCommentDoc | null> {
    const postObj = new Types.ObjectId(postId);
    const commentObj = new Types.ObjectId(commentId);

    await PostCommentModel.updateMany(
      { postId: postObj, isAccepted: true },
      { $set: { isAccepted: false } },
    ).exec();

    const accepted = await PostCommentModel.findOneAndUpdate(
      { _id: commentObj, postId: postObj, moderationStatus: "visible" },
      { $set: { isAccepted: true } },
      { new: true },
    ).exec();

    if (accepted) {
      await KnowledgePostModel.updateOne(
        { _id: postObj },
        { $set: { acceptedCommentId: commentObj } },
      ).exec();
    }
    return accepted;
  }

  async deleteComment(postId: string, commentId: string): Promise<void> {
    const postObj = new Types.ObjectId(postId);
    const commentObj = new Types.ObjectId(commentId);
    await PostCommentModel.updateOne(
      { _id: commentObj, postId: postObj },
      { $set: { moderationStatus: "removed", isAccepted: false } },
    ).exec();
    await KnowledgePostModel.updateOne(
      { _id: postObj, acceptedCommentId: commentObj },
      { $set: { acceptedCommentId: null } },
    ).exec();
  }
}
