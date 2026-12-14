import { Types, type FilterQuery } from "mongoose";
import type { CursorPoint } from "../../shared/cursor.js";
import {
  StudentProfileModel,
  StudentVerificationModel,
  type StudentProfileDoc,
  type StudentVerificationDoc,
  type VerificationStatus,
} from "./users.models.js";
import type { UpdatePreferencesInput, UpdateProfileInput } from "./users.schemas.js";

export interface DiscoverProfilesFilter {
  viewerUserId: string;
  excludedUserIds: string[];
  connectedUserIds: string[];
  institutionId?: string;
  course?: string;
  studyYear?: number;
  city?: string;
  interest?: string;
  q?: string;
  cursor?: CursorPoint;
  limit: number;
}

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface CreateProfileRecordInput {
  userId: string;
  displayName: string;
  institutionId?: string;
  course?: string;
  studyYear?: number | null;
  city?: string;
}

/**
 * Persistence repository for student profiles.
 */
export class UsersRepository {
  async create(input: CreateProfileRecordInput): Promise<StudentProfileDoc> {
    return StudentProfileModel.create({
      userId: new Types.ObjectId(input.userId),
      displayName: input.displayName,
      institutionId: input.institutionId ?? "",
      course: input.course ?? "",
      studyYear: input.studyYear ?? null,
      city: input.city ?? "",
    });
  }

  async findByUserId(userId: string): Promise<StudentProfileDoc | null> {
    if (!Types.ObjectId.isValid(userId)) {
      return null;
    }
    return StudentProfileModel.findOne({ userId: new Types.ObjectId(userId) }).exec();
  }

  async findDisplayNamesByUserIds(userIds: string[]): Promise<Map<string, string>> {
    const validIds = userIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    const map = new Map<string, string>();
    if (validIds.length === 0) {
      return map;
    }

    const docs = await StudentProfileModel.find({ userId: { $in: validIds } })
      .select({ userId: 1, displayName: 1 })
      .lean()
      .exec();

    for (const doc of docs) {
      map.set(doc.userId.toString(), doc.displayName);
    }
    return map;
  }

  async findProfilesByUserIds(userIds: string[]): Promise<Map<string, StudentProfileDoc>> {
    const validIds = userIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    const map = new Map<string, StudentProfileDoc>();
    if (validIds.length === 0) {
      return map;
    }

    const docs = await StudentProfileModel.find({ userId: { $in: validIds } }).exec();
    for (const doc of docs) {
      map.set(doc.userId.toString(), doc);
    }
    return map;
  }

  async discoverProfiles(filter: DiscoverProfilesFilter): Promise<StudentProfileDoc[]> {
    const excludedIds = [...new Set([filter.viewerUserId, ...filter.excludedUserIds])]
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));

    const andClauses: FilterQuery<StudentProfileDoc>[] = [{ userId: { $nin: excludedIds } }];

    if (filter.institutionId) {
      andClauses.push({ institutionId: filter.institutionId });
    }
    if (filter.course) {
      andClauses.push({ course: new RegExp(`^${escapeRegex(filter.course)}$`, "i") });
    }
    if (filter.studyYear !== undefined) {
      andClauses.push({ studyYear: filter.studyYear });
    }
    if (filter.interest) {
      andClauses.push({ interests: filter.interest.toLowerCase() });
    }
    if (filter.city) {
      // Never leak private/connections-only cities through search filtering.
      const connectedObjIds = filter.connectedUserIds
        .filter((id) => Types.ObjectId.isValid(id))
        .map((id) => new Types.ObjectId(id));
      const cityRegex = new RegExp(`^${escapeRegex(filter.city)}$`, "i");
      andClauses.push({
        city: cityRegex,
        $or: [
          { "visibility.city": "public" },
          ...(connectedObjIds.length > 0
            ? [{ "visibility.city": "connections", userId: { $in: connectedObjIds } }]
            : []),
        ],
      });
    }
    if (filter.q) {
      const qRegex = new RegExp(escapeRegex(filter.q), "i");
      andClauses.push({
        $or: [{ displayName: qRegex }, { institutionId: qRegex }, { course: qRegex }],
      });
    }
    if (filter.cursor) {
      andClauses.push({
        $or: [
          { createdAt: { $lt: filter.cursor.createdAt } },
          { createdAt: filter.cursor.createdAt, _id: { $lt: filter.cursor.id } },
        ],
      });
    }

    const query: FilterQuery<StudentProfileDoc> =
      andClauses.length === 1 ? andClauses[0]! : { $and: andClauses };

    return StudentProfileModel.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(filter.limit + 1)
      .exec();
  }

  async updateByUserId(
    userId: string,
    input: UpdateProfileInput,
  ): Promise<StudentProfileDoc | null> {
    if (!Types.ObjectId.isValid(userId)) {
      return null;
    }

    const updateSet: Record<string, unknown> = {};
    if (input.displayName !== undefined) updateSet.displayName = input.displayName;
    if (input.institutionId !== undefined) updateSet.institutionId = input.institutionId;
    if (input.course !== undefined) updateSet.course = input.course;
    if (input.studyYear !== undefined) updateSet.studyYear = input.studyYear;
    if (input.city !== undefined) updateSet.city = input.city;
    if (input.interests !== undefined) updateSet.interests = input.interests;
    if (input.bio !== undefined) updateSet.bio = input.bio;
    if (input.avatarKey !== undefined) updateSet.avatarKey = input.avatarKey;
    if (input.visibility?.city !== undefined) {
      updateSet["visibility.city"] = input.visibility.city;
    }

    return StudentProfileModel.findOneAndUpdate(
      { userId: new Types.ObjectId(userId) },
      { $set: updateSet },
      { new: true, runValidators: true },
    ).exec();
  }

  async updatePreferences(
    userId: string,
    input: UpdatePreferencesInput,
  ): Promise<StudentProfileDoc | null> {
    if (!Types.ObjectId.isValid(userId)) {
      return null;
    }

    const updateSet: Record<string, unknown> = {};
    if (input.showOnlineStatus !== undefined) {
      updateSet["preferences.showOnlineStatus"] = input.showOnlineStatus;
    }
    if (input.readReceiptsEnabled !== undefined) {
      updateSet["preferences.readReceiptsEnabled"] = input.readReceiptsEnabled;
    }
    if (input.emailNotificationsEnabled !== undefined) {
      updateSet["preferences.emailNotificationsEnabled"] = input.emailNotificationsEnabled;
    }

    return StudentProfileModel.findOneAndUpdate(
      { userId: new Types.ObjectId(userId) },
      { $set: updateSet },
      { new: true },
    ).exec();
  }

  async upsertVerificationSubmission(input: {
    userId: string;
    evidenceKey: string;
    institutionEmail?: string;
  }): Promise<StudentVerificationDoc> {
    const userObj = new Types.ObjectId(input.userId);
    const doc = await StudentVerificationModel.findOneAndUpdate(
      { userId: userObj },
      {
        $set: {
          evidenceKey: input.evidenceKey,
          institutionEmail: input.institutionEmail ?? "",
          status: "pending",
          reviewedBy: null,
          reviewedAt: null,
          reviewNote: null,
        },
      },
      { upsert: true, new: true },
    ).exec();

    await StudentProfileModel.updateOne(
      { userId: userObj },
      { $set: { verificationStatus: "pending" } },
    ).exec();

    return doc;
  }

  async findVerificationByUserId(userId: string): Promise<StudentVerificationDoc | null> {
    if (!Types.ObjectId.isValid(userId)) {
      return null;
    }
    return StudentVerificationModel.findOne({ userId: new Types.ObjectId(userId) }).exec();
  }

  async listVerifications(
    status: VerificationStatus | undefined,
    cursor: CursorPoint | undefined,
    limit: number,
  ): Promise<StudentVerificationDoc[]> {
    const query: FilterQuery<StudentVerificationDoc> = {};
    if (status) query.status = status;
    if (cursor) {
      query.$or = [
        { createdAt: { $lt: cursor.createdAt } },
        { createdAt: cursor.createdAt, _id: { $lt: cursor.id } },
      ];
    }

    return StudentVerificationModel.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .exec();
  }

  async reviewVerification(input: {
    targetUserId: string;
    reviewerId: string;
    status: "verified" | "rejected";
    reviewNote: string;
  }): Promise<StudentVerificationDoc | null> {
    if (!Types.ObjectId.isValid(input.targetUserId)) {
      return null;
    }
    const userObj = new Types.ObjectId(input.targetUserId);
    const updated = await StudentVerificationModel.findOneAndUpdate(
      { userId: userObj },
      {
        $set: {
          status: input.status,
          reviewedBy: new Types.ObjectId(input.reviewerId),
          reviewedAt: new Date(),
          reviewNote: input.reviewNote,
        },
      },
      { new: true },
    ).exec();

    if (updated) {
      await StudentProfileModel.updateOne(
        { userId: userObj },
        { $set: { verificationStatus: input.status } },
      ).exec();
    }
    return updated;
  }

  async anonymizeProfileOnDelete(userId: string): Promise<void> {
    if (!Types.ObjectId.isValid(userId)) {
      return;
    }
    await StudentProfileModel.updateOne(
      { userId: new Types.ObjectId(userId) },
      {
        $set: {
          displayName: "Deleted Student",
          institutionId: "",
          course: "",
          studyYear: null,
          city: "",
          interests: [],
          bio: "",
          avatarKey: null,
          "visibility.city": "private",
          verificationStatus: "unverified",
        },
      },
    ).exec();
    await StudentVerificationModel.deleteOne({ userId: new Types.ObjectId(userId) }).exec();
  }
}
