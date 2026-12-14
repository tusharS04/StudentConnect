import type { KnowledgePostDoc, ModerationStatus, PostType } from "./posts.models.js";

export interface KnowledgePostDto {
  id: string;
  authorId: string;
  authorDisplayName: string | null;
  type: PostType;
  title: string;
  body: string;
  topicTags: string[];
  institutionId: string;
  attachmentKeys: string[];
  moderationStatus: ModerationStatus;
  helpfulCount: number;
  acceptedCommentId: string | null;
  viewerHasHelpful: boolean;
  viewerHasBookmarked: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PostViewerContext {
  authorDisplayName: string | null;
  viewerHasHelpful: boolean;
  viewerHasBookmarked: boolean;
}

/**
 * Maps a KnowledgePost document into a safe API DTO.
 */
export function toKnowledgePostDto(
  doc: KnowledgePostDoc,
  context: PostViewerContext,
): KnowledgePostDto {
  return {
    id: doc._id.toString(),
    authorId: doc.authorId.toString(),
    authorDisplayName: context.authorDisplayName,
    type: doc.type,
    title: doc.title,
    body: doc.body,
    topicTags: [...doc.topicTags],
    institutionId: doc.institutionId,
    attachmentKeys: [...doc.attachmentKeys],
    moderationStatus: doc.moderationStatus,
    helpfulCount: doc.helpfulCount,
    acceptedCommentId: doc.acceptedCommentId ? doc.acceptedCommentId.toString() : null,
    viewerHasHelpful: context.viewerHasHelpful,
    viewerHasBookmarked: context.viewerHasBookmarked,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}
