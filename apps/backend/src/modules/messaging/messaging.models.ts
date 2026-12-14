import mongoose, { Schema, type Document, type Types } from "mongoose";

export interface ReadCursorSubdoc {
  userId: Types.ObjectId;
  lastReadMessageId: Types.ObjectId | null;
  lastReadAt: Date | null;
}

export interface ConversationDoc extends Document {
  _id: Types.ObjectId;
  participantIds: Types.ObjectId[];
  pairKey: string;
  lastMessageId: Types.ObjectId | null;
  lastMessageAt: Date;
  readCursors: ReadCursorSubdoc[];
  createdAt: Date;
  updatedAt: Date;
}

export function buildConversationPairKey(userIdA: string, userIdB: string): string {
  return userIdA < userIdB ? `${userIdA}:${userIdB}` : `${userIdB}:${userIdA}`;
}

const readCursorSchema = new Schema<ReadCursorSubdoc>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    lastReadMessageId: {
      type: Schema.Types.ObjectId,
      default: null,
    },
    lastReadAt: {
      type: Date,
      default: null,
    },
  },
  { _id: false },
);

const conversationSchema = new Schema<ConversationDoc>(
  {
    participantIds: {
      type: [Schema.Types.ObjectId],
      required: true,
      validate: {
        validator: (ids: Types.ObjectId[]) => ids.length === 2,
        message: "One-to-one conversations must have exactly 2 participants",
      },
    },
    pairKey: {
      type: String,
      required: true,
      unique: true,
    },
    lastMessageId: {
      type: Schema.Types.ObjectId,
      ref: "Message",
      default: null,
    },
    lastMessageAt: {
      type: Date,
      default: () => new Date(),
    },
    readCursors: {
      type: [readCursorSchema],
      default: [],
    },
  },
  {
    collection: "conversations",
    timestamps: true,
  },
);

conversationSchema.index({ participantIds: 1, lastMessageAt: -1, _id: -1 });

export const ConversationModel = mongoose.model<ConversationDoc>(
  "Conversation",
  conversationSchema,
);

export interface MessageDoc extends Document {
  _id: Types.ObjectId;
  conversationId: Types.ObjectId;
  senderId: Types.ObjectId;
  body: string;
  clientMessageId: string;
  editedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const messageSchema = new Schema<MessageDoc>(
  {
    conversationId: {
      type: Schema.Types.ObjectId,
      ref: "Conversation",
      required: true,
    },
    senderId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    body: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 4000,
    },
    clientMessageId: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 128,
    },
    editedAt: {
      type: Date,
      default: null,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: "messages",
    timestamps: true,
  },
);

messageSchema.index({ conversationId: 1, createdAt: -1, _id: -1 });
messageSchema.index({ conversationId: 1, createdAt: 1, _id: 1 });
messageSchema.index({ senderId: 1, clientMessageId: 1 }, { unique: true });

export const MessageModel = mongoose.model<MessageDoc>("Message", messageSchema);
