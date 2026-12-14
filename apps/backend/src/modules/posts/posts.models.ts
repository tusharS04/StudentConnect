import mongoose, { Schema, type Document, type Types } from "mongoose";

export type PostType = "experience" | "guide" | "question" | "resource" | "opportunity";
export type ModerationStatus = "pending" | "visible" | "hidden" | "removed";

export interface KnowledgePostDoc extends Document {
  _id: Types.ObjectId;
  authorId: Types.ObjectId;
  type: PostType;
  title: string;
  body: string;
  topicTags: string[];
  institutionId: string;
  attachmentKeys: string[];
  moderationStatus: ModerationStatus;
  helpfulCount: number;
  acceptedCommentId: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const knowledgePostSchema = new Schema<KnowledgePostDoc>(
  {
    authorId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    type: {
      type: String,
      enum: ["experience", "guide", "question", "resource", "opportunity"],
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 160,
    },
    body: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 10000,
    },
    topicTags: {
      type: [String],
      default: [],
    },
    institutionId: {
      type: String,
      default: "",
      trim: true,
      maxlength: 120,
    },
    attachmentKeys: {
      type: [String],
      default: [],
    },
    moderationStatus: {
      type: String,
      enum: ["pending", "visible", "hidden", "removed"],
      default: "visible",
    },
    helpfulCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    acceptedCommentId: {
      type: Schema.Types.ObjectId,
      ref: "PostComment",
      default: null,
    },
  },
  {
    collection: "knowledgePosts",
    timestamps: true,
  },
);

knowledgePostSchema.index({ moderationStatus: 1, createdAt: -1, _id: -1 });
knowledgePostSchema.index({ moderationStatus: 1, type: 1, createdAt: -1, _id: -1 });
knowledgePostSchema.index({ moderationStatus: 1, topicTags: 1, createdAt: -1, _id: -1 });
knowledgePostSchema.index({ moderationStatus: 1, institutionId: 1, createdAt: -1, _id: -1 });
knowledgePostSchema.index({ authorId: 1, createdAt: -1, _id: -1 });
knowledgePostSchema.index({ title: "text", body: "text", topicTags: "text" });

export const KnowledgePostModel = mongoose.model<KnowledgePostDoc>(
  "KnowledgePost",
  knowledgePostSchema,
);

export interface PostReactionDoc extends Document {
  _id: Types.ObjectId;
  postId: Types.ObjectId;
  userId: Types.ObjectId;
  createdAt: Date;
}

const postHelpfulSchema = new Schema<PostReactionDoc>(
  {
    postId: {
      type: Schema.Types.ObjectId,
      ref: "KnowledgePost",
      required: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    collection: "postHelpful",
    timestamps: { createdAt: true, updatedAt: false },
  },
);

postHelpfulSchema.index({ postId: 1, userId: 1 }, { unique: true });

export const PostHelpfulModel = mongoose.model<PostReactionDoc>("PostHelpful", postHelpfulSchema);

const postBookmarkSchema = new Schema<PostReactionDoc>(
  {
    postId: {
      type: Schema.Types.ObjectId,
      ref: "KnowledgePost",
      required: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    collection: "postBookmarks",
    timestamps: { createdAt: true, updatedAt: false },
  },
);

postBookmarkSchema.index({ postId: 1, userId: 1 }, { unique: true });
postBookmarkSchema.index({ userId: 1, createdAt: -1 });

export const PostBookmarkModel = mongoose.model<PostReactionDoc>(
  "PostBookmark",
  postBookmarkSchema,
);

export interface PostCommentDoc extends Document {
  _id: Types.ObjectId;
  postId: Types.ObjectId;
  authorId: Types.ObjectId;
  body: string;
  isAccepted: boolean;
  moderationStatus: ModerationStatus;
  createdAt: Date;
  updatedAt: Date;
}

const postCommentSchema = new Schema<PostCommentDoc>(
  {
    postId: {
      type: Schema.Types.ObjectId,
      ref: "KnowledgePost",
      required: true,
    },
    authorId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    body: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 2000,
    },
    isAccepted: {
      type: Boolean,
      default: false,
    },
    moderationStatus: {
      type: String,
      enum: ["pending", "visible", "hidden", "removed"],
      default: "visible",
    },
  },
  {
    collection: "postComments",
    timestamps: true,
  },
);

postCommentSchema.index({ postId: 1, moderationStatus: 1, createdAt: 1, _id: 1 });

export const PostCommentModel = mongoose.model<PostCommentDoc>("PostComment", postCommentSchema);
