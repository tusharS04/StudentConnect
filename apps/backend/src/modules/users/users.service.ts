import { decodeCursor, encodeCursor } from "../../shared/cursor.js";
import { ForbiddenError, NotFoundError } from "../../shared/errors.js";
import type { PageMeta } from "../../shared/response.js";
import type { UserRole } from "../auth/auth.models.js";
import {
  toStudentProfileDto,
  type AuthUserSummary,
  type MeDto,
  type StudentProfileDto,
  type UserPreferencesDto,
} from "./users.dto.js";
import type { StudentVerificationDoc } from "./users.models.js";
import { UsersRepository, type CreateProfileRecordInput } from "./users.repository.js";
import type {
  DiscoverStudentsQueryInput,
  ListVerificationsQueryInput,
  ReviewVerificationInput,
  SubmitVerificationInput,
  UpdatePreferencesInput,
  UpdateProfileInput,
} from "./users.schemas.js";

export type UserSummaryLookup = (userId: string) => Promise<AuthUserSummary | null>;

export interface DiscoveryExternalReaders {
  getBlockedPeerIds(userId: string): Promise<string[]>;
  getConnectedUserIds(userId: string): Promise<string[]>;
}

export interface AccountLifecycleHooks {
  onVerificationReviewed?(input: {
    reviewerId: string;
    targetUserId: string;
    status: "verified" | "rejected";
    reviewNote: string;
  }): Promise<void>;
  collectUserExportStats?(userId: string): Promise<Record<string, unknown>>;
  onDeleteAccount?(userId: string): Promise<void>;
}

export interface StudentVerificationDto {
  id: string;
  userId: string;
  evidenceKey?: string;
  institutionEmail: string;
  status: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
}

function toVerificationDto(
  doc: StudentVerificationDoc,
  includeEvidenceKey: boolean,
): StudentVerificationDto {
  const dto: StudentVerificationDto = {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    institutionEmail: doc.institutionEmail,
    status: doc.status,
    reviewedBy: doc.reviewedBy ? doc.reviewedBy.toString() : null,
    reviewedAt: doc.reviewedAt ? doc.reviewedAt.toISOString() : null,
    reviewNote: doc.reviewNote,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
  if (includeEvidenceKey) {
    dto.evidenceKey = doc.evidenceKey;
  }
  return dto;
}

/**
 * Application service for student profile lifecycle, verification, preferences, export/deletion, and peer discovery.
 */
export class UsersService {
  constructor(
    private readonly usersRepo: UsersRepository,
    private readonly findUserSummary: UserSummaryLookup,
    private readonly discoveryReaders?: DiscoveryExternalReaders,
    private readonly lifecycleHooks?: AccountLifecycleHooks,
  ) {}

  async createInitialProfile(input: CreateProfileRecordInput): Promise<StudentProfileDto> {
    const profile = await this.usersRepo.create(input);
    return toStudentProfileDto(profile, "self");
  }

  async getProfileByUserId(userId: string): Promise<StudentProfileDto> {
    const profile = await this.usersRepo.findByUserId(userId);
    if (!profile) {
      throw new NotFoundError("Student profile not found");
    }
    return toStudentProfileDto(profile, "self");
  }

  async getMe(userId: string): Promise<MeDto> {
    const [user, profile] = await Promise.all([
      this.findUserSummary(userId),
      this.usersRepo.findByUserId(userId),
    ]);
    if (!user || !profile) {
      throw new NotFoundError("Account or profile not found");
    }
    return {
      user,
      profile: toStudentProfileDto(profile, "self"),
    };
  }

  async updateMyProfile(userId: string, input: UpdateProfileInput): Promise<StudentProfileDto> {
    const updated = await this.usersRepo.updateByUserId(userId, input);
    if (!updated) {
      throw new NotFoundError("Student profile not found");
    }
    return toStudentProfileDto(updated, "self");
  }

  async getPreferences(userId: string): Promise<UserPreferencesDto> {
    const profile = await this.usersRepo.findByUserId(userId);
    if (!profile) {
      throw new NotFoundError("Student profile not found");
    }
    return {
      showOnlineStatus: profile.preferences?.showOnlineStatus ?? true,
      readReceiptsEnabled: profile.preferences?.readReceiptsEnabled ?? true,
      emailNotificationsEnabled: profile.preferences?.emailNotificationsEnabled ?? true,
    };
  }

  async updatePreferences(
    userId: string,
    input: UpdatePreferencesInput,
  ): Promise<UserPreferencesDto> {
    const updated = await this.usersRepo.updatePreferences(userId, input);
    if (!updated) {
      throw new NotFoundError("Student profile not found");
    }
    return {
      showOnlineStatus: updated.preferences?.showOnlineStatus ?? true,
      readReceiptsEnabled: updated.preferences?.readReceiptsEnabled ?? true,
      emailNotificationsEnabled: updated.preferences?.emailNotificationsEnabled ?? true,
    };
  }

  async isReadReceiptsEnabled(userId: string): Promise<boolean> {
    const profile = await this.usersRepo.findByUserId(userId);
    return profile?.preferences?.readReceiptsEnabled ?? true;
  }

  async isShowOnlineStatusEnabled(userId: string): Promise<boolean> {
    const profile = await this.usersRepo.findByUserId(userId);
    return profile?.preferences?.showOnlineStatus ?? true;
  }

  async submitVerification(
    userId: string,
    input: SubmitVerificationInput,
  ): Promise<StudentVerificationDto> {
    const doc = await this.usersRepo.upsertVerificationSubmission({
      userId,
      evidenceKey: input.evidenceKey,
      institutionEmail: input.institutionEmail,
    });
    return toVerificationDto(doc, false);
  }

  async getMyVerification(userId: string): Promise<StudentVerificationDto | null> {
    const doc = await this.usersRepo.findVerificationByUserId(userId);
    return doc ? toVerificationDto(doc, false) : null;
  }

  async listVerificationsForAdmin(
    actorRole: UserRole,
    query: ListVerificationsQueryInput,
  ): Promise<{ items: StudentVerificationDto[]; page: PageMeta }> {
    if (actorRole !== "admin") {
      throw new ForbiddenError("Administrator access required to view verification submissions");
    }
    const cursorPoint = query.cursor ? decodeCursor(query.cursor) : undefined;
    const rawDocs = await this.usersRepo.listVerifications(query.status, cursorPoint, query.limit);

    const hasMore = rawDocs.length > query.limit;
    const pageDocs = hasMore ? rawDocs.slice(0, query.limit) : rawDocs;
    const lastDoc = pageDocs[pageDocs.length - 1];
    const nextCursor = hasMore && lastDoc ? encodeCursor(lastDoc.createdAt, lastDoc._id) : null;

    return {
      items: pageDocs.map((doc) => toVerificationDto(doc, true)),
      page: { nextCursor, hasMore },
    };
  }

  async reviewVerification(
    targetUserId: string,
    reviewerId: string,
    reviewerRole: UserRole,
    input: ReviewVerificationInput,
  ): Promise<StudentVerificationDto> {
    if (reviewerRole !== "admin") {
      throw new ForbiddenError("Administrator access required to review verification submissions");
    }

    const updated = await this.usersRepo.reviewVerification({
      targetUserId,
      reviewerId,
      status: input.status,
      reviewNote: input.reviewNote,
    });
    if (!updated) {
      throw new NotFoundError("Verification submission not found");
    }

    if (this.lifecycleHooks?.onVerificationReviewed) {
      await this.lifecycleHooks.onVerificationReviewed({
        reviewerId,
        targetUserId,
        status: input.status,
        reviewNote: input.reviewNote,
      });
    }

    return toVerificationDto(updated, true);
  }

  async exportMyData(userId: string): Promise<Record<string, unknown>> {
    const me = await this.getMe(userId);
    const verification = await this.getMyVerification(userId);
    const domainStats = this.lifecycleHooks?.collectUserExportStats
      ? await this.lifecycleHooks.collectUserExportStats(userId)
      : {};

    return {
      exportedAt: new Date().toISOString(),
      account: me.user,
      profile: me.profile,
      verification,
      ...domainStats,
    };
  }

  async deleteMyAccount(userId: string): Promise<{ deleted: boolean }> {
    await this.usersRepo.anonymizeProfileOnDelete(userId);
    if (this.lifecycleHooks?.onDeleteAccount) {
      await this.lifecycleHooks.onDeleteAccount(userId);
    }
    return { deleted: true };
  }

  async findDisplayNamesByUserIds(userIds: string[]): Promise<Map<string, string>> {
    return this.usersRepo.findDisplayNamesByUserIds(userIds);
  }

  async findPublicProfilesByUserIds(
    userIds: string[],
    relationshipMap?: Map<string, "connection" | "public">,
  ): Promise<Map<string, StudentProfileDto>> {
    const docs = await this.usersRepo.findProfilesByUserIds(userIds);
    const result = new Map<string, StudentProfileDto>();
    for (const [uid, doc] of docs.entries()) {
      const rel = relationshipMap?.get(uid) ?? "public";
      result.set(uid, toStudentProfileDto(doc, rel));
    }
    return result;
  }

  async discoverStudents(
    viewerUserId: string,
    query: DiscoverStudentsQueryInput,
  ): Promise<{ items: StudentProfileDto[]; page: PageMeta }> {
    const cursorPoint = query.cursor ? decodeCursor(query.cursor) : undefined;
    const [excludedUserIds, connectedUserIds] = this.discoveryReaders
      ? await Promise.all([
          this.discoveryReaders.getBlockedPeerIds(viewerUserId),
          this.discoveryReaders.getConnectedUserIds(viewerUserId),
        ])
      : [[], []];

    const rawDocs = await this.usersRepo.discoverProfiles({
      viewerUserId,
      excludedUserIds,
      connectedUserIds,
      institutionId: query.institutionId,
      course: query.course,
      studyYear: query.studyYear,
      city: query.city,
      interest: query.interest,
      q: query.q,
      cursor: cursorPoint,
      limit: query.limit,
    });

    const hasMore = rawDocs.length > query.limit;
    const pageDocs = hasMore ? rawDocs.slice(0, query.limit) : rawDocs;
    const lastDoc = pageDocs[pageDocs.length - 1];
    const nextCursor = hasMore && lastDoc ? encodeCursor(lastDoc.createdAt, lastDoc._id) : null;

    const connectedSet = new Set(connectedUserIds);
    const items = pageDocs.map((doc) =>
      toStudentProfileDto(doc, connectedSet.has(doc.userId.toString()) ? "connection" : "public"),
    );

    return {
      items,
      page: {
        nextCursor,
        hasMore,
      },
    };
  }
}
