import mongoose, { Schema, type Document, type Types } from "mongoose";

export type CityVisibility = "public" | "connections" | "private";
export type VerificationStatus = "unverified" | "pending" | "verified" | "rejected";

export interface StudentProfileDoc extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  displayName: string;
  institutionId: string;
  course: string;
  studyYear: number | null;
  city: string;
  interests: string[];
  bio: string;
  avatarKey: string | null;
  visibility: {
    city: CityVisibility;
  };
  preferences: {
    showOnlineStatus: boolean;
    readReceiptsEnabled: boolean;
    emailNotificationsEnabled: boolean;
  };
  verificationStatus: VerificationStatus;
  createdAt: Date;
  updatedAt: Date;
}

const studentProfileSchema = new Schema<StudentProfileDoc>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    displayName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    institutionId: {
      type: String,
      default: "",
      trim: true,
      maxlength: 120,
    },
    course: {
      type: String,
      default: "",
      trim: true,
      maxlength: 120,
    },
    studyYear: {
      type: Number,
      default: null,
      min: 1,
      max: 10,
    },
    city: {
      type: String,
      default: "",
      trim: true,
      maxlength: 80,
    },
    interests: {
      type: [String],
      default: [],
    },
    bio: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },
    avatarKey: {
      type: String,
      default: null,
    },
    visibility: {
      city: {
        type: String,
        enum: ["public", "connections", "private"],
        default: "public",
      },
    },
    preferences: {
      showOnlineStatus: {
        type: Boolean,
        default: true,
      },
      readReceiptsEnabled: {
        type: Boolean,
        default: true,
      },
      emailNotificationsEnabled: {
        type: Boolean,
        default: true,
      },
    },
    verificationStatus: {
      type: String,
      enum: ["unverified", "pending", "verified", "rejected"],
      default: "unverified",
    },
  },
  {
    collection: "studentProfiles",
    timestamps: true,
  },
);

studentProfileSchema.index({ institutionId: 1, studyYear: 1, city: 1 });
studentProfileSchema.index({ createdAt: -1, _id: -1 });

export const StudentProfileModel = mongoose.model<StudentProfileDoc>(
  "StudentProfile",
  studentProfileSchema,
);

export interface StudentVerificationDoc extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  evidenceKey: string;
  institutionEmail: string;
  status: VerificationStatus;
  reviewedBy: Types.ObjectId | null;
  reviewedAt: Date | null;
  reviewNote: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const studentVerificationSchema = new Schema<StudentVerificationDoc>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    evidenceKey: {
      type: String,
      required: true,
      trim: true,
    },
    institutionEmail: {
      type: String,
      default: "",
      trim: true,
      lowercase: true,
    },
    status: {
      type: String,
      enum: ["unverified", "pending", "verified", "rejected"],
      default: "pending",
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    reviewNote: {
      type: String,
      default: null,
    },
  },
  {
    collection: "studentVerifications",
    timestamps: true,
  },
);

studentVerificationSchema.index({ status: 1, createdAt: -1, _id: -1 });

export const StudentVerificationModel = mongoose.model<StudentVerificationDoc>(
  "StudentVerification",
  studentVerificationSchema,
);
