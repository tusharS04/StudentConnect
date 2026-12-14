import type { UserRole, UserStatus } from "../auth/auth.models.js";
import type { CityVisibility, StudentProfileDoc, VerificationStatus } from "./users.models.js";

export interface AuthUserSummary {
  id: string;
  email: string;
  emailVerifiedAt: string | null;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
}

export interface UserPreferencesDto {
  showOnlineStatus: boolean;
  readReceiptsEnabled: boolean;
  emailNotificationsEnabled: boolean;
}

export interface StudentProfileDto {
  id: string;
  userId: string;
  displayName: string;
  institutionId: string;
  course: string;
  studyYear: number | null;
  city: string | null;
  interests: string[];
  bio: string;
  avatarKey: string | null;
  visibility: {
    city: CityVisibility;
  };
  preferences?: UserPreferencesDto;
  verificationStatus: VerificationStatus;
  createdAt: string;
  updatedAt: string;
}

export interface MeDto {
  user: AuthUserSummary;
  profile: StudentProfileDto;
}

export type ViewerRelationship = "self" | "connection" | "public";

/**
 * Maps a StudentProfile document to a safe DTO while enforcing field visibility rules.
 */
export function toStudentProfileDto(
  profile: StudentProfileDoc,
  relationship: ViewerRelationship = "self",
): StudentProfileDto {
  const canSeeCity =
    relationship === "self" ||
    profile.visibility.city === "public" ||
    (profile.visibility.city === "connections" && relationship === "connection");

  const dto: StudentProfileDto = {
    id: profile._id.toString(),
    userId: profile.userId.toString(),
    displayName: profile.displayName,
    institutionId: profile.institutionId,
    course: profile.course,
    studyYear: profile.studyYear,
    city: canSeeCity ? profile.city : null,
    interests: [...profile.interests],
    bio: profile.bio,
    avatarKey: profile.avatarKey,
    visibility: {
      city: profile.visibility.city,
    },
    verificationStatus: profile.verificationStatus,
    createdAt: profile.createdAt.toISOString(),
    updatedAt: profile.updatedAt.toISOString(),
  };

  if (relationship === "self") {
    dto.preferences = {
      showOnlineStatus: profile.preferences?.showOnlineStatus ?? true,
      readReceiptsEnabled: profile.preferences?.readReceiptsEnabled ?? true,
      emailNotificationsEnabled: profile.preferences?.emailNotificationsEnabled ?? true,
    };
  }

  return dto;
}
