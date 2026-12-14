export type CityVisibility = "public" | "connections" | "private";

export interface AuthUserSummary {
  id: string;
  email: string;
  emailVerifiedAt: string | null;
  role: "student" | "admin";
  status: "active" | "suspended" | "deleted";
  createdAt: string;
}

export interface StudentProfile {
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
  verificationStatus: "unverified" | "pending" | "verified" | "rejected";
  preferences?: UserPreferences;
  createdAt: string;
  updatedAt: string;
}

export interface UserPreferences {
  showOnlineStatus: boolean;
  readReceiptsEnabled: boolean;
  emailNotificationsEnabled: boolean;
}

export interface StudentVerification {
  id: string;
  userId: string;
  evidenceKey?: string;
  institutionEmail: string;
  status: "unverified" | "pending" | "verified" | "rejected";
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PostComment {
  id: string;
  postId: string;
  authorId: string;
  authorDisplayName: string | null;
  body: string;
  isAccepted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BlockedUserItem {
  id: string;
  blockedUserId: string;
  createdAt: string;
}

export interface ModerationReportItem {
  id: string;
  targetType: "post" | "comment" | "user" | "accommodation";
  targetId: string;
  reason: string;
  details: string;
  status: "open" | "resolved" | "dismissed";
  reviewedBy: string | null;
  reviewedAt: string | null;
  resolutionNote: string | null;
  createdAt: string;
}

export interface AuditLogItem {
  id: string;
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface FailedJobItem {
  id: string;
  queueName: string;
  jobName: string;
  jobId: string;
  errorMessage: string;
  attemptsMade: number;
  status: "failed" | "resolved";
  failedAt: string;
}

export interface HealthData {
  status: "ok" | "degraded";
  service: string;
  database: string;
  uptimeSeconds: number;
  timestamp: string;
}

export interface ApiSuccessEnvelope<T> {
  data: T;
  meta: {
    requestId: string;
  };
}

export interface ApiPaginatedEnvelope<T> {
  data: T[];
  page: {
    nextCursor: string | null;
    hasMore: boolean;
  };
  meta: {
    requestId: string;
  };
}

export type PostType = "experience" | "guide" | "question" | "resource" | "opportunity";

export interface KnowledgePost {
  id: string;
  authorId: string;
  authorDisplayName: string | null;
  type: PostType;
  title: string;
  body: string;
  topicTags: string[];
  institutionId: string;
  attachmentKeys: string[];
  moderationStatus: "pending" | "visible" | "hidden" | "removed";
  helpfulCount: number;
  viewerHasHelpful: boolean;
  viewerHasBookmarked: boolean;
  acceptedCommentId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ConnectionStatus = "pending" | "accepted" | "rejected" | "cancelled";

export interface ConnectionRequestItem {
  id: string;
  requesterId: string;
  recipientId: string;
  status: ConnectionStatus;
  peerProfile: StudentProfile | null;
  createdAt: string;
  updatedAt: string;
}

export interface AcceptedConnectionItem {
  connectionId: string;
  peerUserId: string;
  profile: StudentProfile | null;
  connectedAt: string;
}

export interface NotificationItem {
  id: string;
  recipientId: string;
  type: "connection_request" | "connection_accepted" | "post_helpful" | "system";
  actorId: string | null;
  entityType: string | null;
  entityId: string | null;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationsPageResponse extends ApiPaginatedEnvelope<NotificationItem> {
  unreadCount: number;
}

export interface MessageItem {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  clientMessageId: string;
  cursor: string;
  createdAt: string;
  editedAt: string | null;
}

export interface ConversationItem {
  id: string;
  participantIds: string[];
  peerProfile: StudentProfile | null;
  lastMessage: MessageItem | null;
  lastMessageAt: string;
  unreadCount: number;
  createdAt: string;
  updatedAt: string;
}

export type ListingCategory =
  "books" | "electronics" | "furniture" | "cycles" | "notes" | "essentials" | "other";

export type ListingCondition = "new" | "like_new" | "good" | "fair";

export interface MarketplaceListing {
  id: string;
  sellerId: string;
  sellerDisplayName: string | null;
  title: string;
  description: string;
  category: ListingCategory;
  condition: ListingCondition;
  priceMinor: number;
  currency: "INR" | "USD";
  location: { city: string; area: string };
  status: string;
  createdAt: string;
}

export interface MarketplaceOrder {
  id: string;
  listingId: string;
  buyerId?: string;
  sellerId?: string;
  amountMinor: number;
  currency: "INR" | "USD";
  status: string;
  providerOrderId: string | null;
  createdAt?: string;
}

export type AccommodationListingType = "room" | "shared_room" | "looking_for_roommate";
export type AccommodationPosterRole = "owner" | "broker" | "roommate_seeker";

export interface AccommodationListing {
  id: string;
  ownerId: string;
  ownerDisplayName: string | null;
  posterRole: AccommodationPosterRole;
  listingType: AccommodationListingType;
  title: string;
  description: string;
  rentMinor: number;
  depositMinor: number;
  currency: "INR" | "USD";
  city: string;
  area: string;
  exactAddress?: string;
  availableFrom: string;
  occupancy: number;
  amenities: string[];
  status: string;
  createdAt: string;
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: Array<{ field?: string; message: string }>;
  };
  meta: {
    requestId: string;
  };
}

export class ApiClientError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "/api/v1";

function getCsrfHeaders(): Record<string, string> {
  if (typeof document === "undefined") {
    return {};
  }
  const csrfCookie = document.cookie
    .split("; ")
    .find((entry) => entry.startsWith("sc_csrf_token="))
    ?.slice("sc_csrf_token=".length);
  if (!csrfCookie) {
    return {};
  }
  return { "X-CSRF-Token": decodeURIComponent(csrfCookie) };
}

async function requestJson<T>(
  path: string,
  options: RequestInit & { accessToken?: string } = {},
): Promise<ApiSuccessEnvelope<T>> {
  const { accessToken, headers, ...rest } = options;
  const requestHeaders = new Headers(headers);
  if (rest.body && !requestHeaders.has("Content-Type")) {
    requestHeaders.set("Content-Type", "application/json");
  }
  if (accessToken) {
    requestHeaders.set("Authorization", `Bearer ${accessToken}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: requestHeaders,
    credentials: "include",
  });

  const payload = (await response.json()) as ApiSuccessEnvelope<T> | ApiErrorEnvelope;
  if (!response.ok || "error" in payload) {
    const errPayload = "error" in payload ? payload.error : null;
    throw new ApiClientError(
      errPayload?.message ?? `API returned status ${response.status}`,
      response.status,
      errPayload?.code ?? "API_ERROR",
    );
  }

  return payload;
}

async function requestPaginatedJson<T>(
  path: string,
  options: RequestInit & { accessToken?: string } = {},
): Promise<ApiPaginatedEnvelope<T>> {
  const { accessToken, headers, ...rest } = options;
  const requestHeaders = new Headers(headers);
  if (accessToken) {
    requestHeaders.set("Authorization", `Bearer ${accessToken}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: requestHeaders,
    credentials: "include",
  });

  const payload = (await response.json()) as ApiPaginatedEnvelope<T> | ApiErrorEnvelope;
  if (!response.ok || "error" in payload) {
    const errPayload = "error" in payload ? payload.error : null;
    throw new ApiClientError(
      errPayload?.message ?? `API returned status ${response.status}`,
      response.status,
      errPayload?.code ?? "API_ERROR",
    );
  }

  return payload;
}

export const apiClient = {
  getHealth(signal?: AbortSignal) {
    return requestJson<HealthData>("/health", { signal });
  },

  register(input: {
    email: string;
    password: string;
    displayName: string;
    institutionId?: string;
    course?: string;
    studyYear?: number | null;
    city?: string;
  }) {
    return requestJson<{ accessToken: string; user: AuthUserSummary; profile: StudentProfile }>(
      "/auth/register",
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    );
  },

  login(input: { email: string; password: string }) {
    return requestJson<{ accessToken: string; user: AuthUserSummary; profile: StudentProfile }>(
      "/auth/login",
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    );
  },

  refreshSession() {
    return requestJson<{ accessToken: string; user: AuthUserSummary }>("/auth/refresh", {
      method: "POST",
      headers: getCsrfHeaders(),
      body: JSON.stringify({}),
    });
  },

  getMe(accessToken: string) {
    return requestJson<{ user: AuthUserSummary; profile: StudentProfile }>("/me", {
      accessToken,
    });
  },

  logout() {
    return requestJson<{ loggedOut: boolean }>("/auth/logout", {
      method: "POST",
      headers: getCsrfHeaders(),
      body: JSON.stringify({}),
    });
  },

  verifyEmail(token: string) {
    return requestJson<{ user: AuthUserSummary }>("/auth/verify-email", {
      method: "POST",
      body: JSON.stringify({ token }),
    });
  },

  forgotPassword(email: string) {
    return requestJson<{ message: string }>("/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  },

  resetPassword(token: string, newPassword: string) {
    return requestJson<{ message: string }>("/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token, newPassword }),
    });
  },

  updateMyProfile(
    accessToken: string,
    input: {
      displayName?: string;
      institutionId?: string;
      course?: string;
      studyYear?: number | null;
      city?: string;
      interests?: string[];
      bio?: string;
      visibility?: { city: CityVisibility };
    },
  ) {
    return requestJson<{ profile: StudentProfile }>("/me/profile", {
      method: "PATCH",
      accessToken,
      body: JSON.stringify(input),
    });
  },

  getMyPreferences(accessToken: string) {
    return requestJson<{ preferences: UserPreferences }>("/me/preferences", { accessToken });
  },

  updateMyPreferences(accessToken: string, input: Partial<UserPreferences>) {
    return requestJson<{ preferences: UserPreferences }>("/me/preferences", {
      method: "PATCH",
      accessToken,
      body: JSON.stringify(input),
    });
  },

  getMyVerification(accessToken: string) {
    return requestJson<{ verification: StudentVerification | null }>("/me/verification", {
      accessToken,
    });
  },

  submitVerification(
    accessToken: string,
    input: { evidenceKey: string; institutionEmail?: string },
  ) {
    return requestJson<{ verification: StudentVerification }>("/me/verification", {
      method: "POST",
      accessToken,
      body: JSON.stringify(input),
    });
  },

  presignUpload(
    accessToken: string,
    input: {
      purpose:
        | "avatar"
        | "post_attachment"
        | "listing_image"
        | "accommodation_image"
        | "verification_doc"
        | "report_evidence";
      mimeType: "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
      fileExtension: string;
      sizeBytes: number;
    },
  ) {
    return requestJson<{
      upload: {
        objectKey: string;
        uploadUrl: string;
        expiresInSeconds: number;
        visibility: "public" | "private";
        publicUrl: string | null;
      };
    }>("/uploads/presign", {
      method: "POST",
      accessToken,
      body: JSON.stringify(input),
    });
  },

  exportMyData(accessToken: string) {
    return requestJson<Record<string, unknown>>("/me/export", {
      method: "POST",
      accessToken,
      body: JSON.stringify({}),
    });
  },

  deleteMyAccount(accessToken: string) {
    return requestJson<{ deleted: boolean }>("/me", {
      method: "DELETE",
      accessToken,
    });
  },

  listPosts(
    params: {
      type?: PostType;
      topic?: string;
      q?: string;
      bookmarked?: boolean;
      cursor?: string;
      limit?: number;
    } = {},
    accessToken?: string,
  ) {
    const search = new URLSearchParams();
    if (params.type) search.set("type", params.type);
    if (params.topic) search.set("topic", params.topic);
    if (params.q) search.set("q", params.q);
    if (params.bookmarked) search.set("bookmarked", "true");
    if (params.cursor) search.set("cursor", params.cursor);
    if (params.limit) search.set("limit", String(params.limit));
    const qs = search.toString();
    return requestPaginatedJson<KnowledgePost>(`/posts${qs ? `?${qs}` : ""}`, {
      accessToken,
    });
  },

  createPost(
    accessToken: string,
    input: {
      type: PostType;
      title: string;
      body: string;
      topicTags?: string[];
      institutionId?: string;
    },
  ) {
    return requestJson<{ post: KnowledgePost }>("/posts", {
      method: "POST",
      accessToken,
      body: JSON.stringify(input),
    });
  },

  updatePost(
    accessToken: string,
    postId: string,
    input: {
      type?: PostType;
      title?: string;
      body?: string;
      topicTags?: string[];
    },
  ) {
    return requestJson<{ post: KnowledgePost }>(`/posts/${postId}`, {
      method: "PATCH",
      accessToken,
      body: JSON.stringify(input),
    });
  },

  listPostComments(postId: string, accessToken?: string) {
    return requestPaginatedJson<PostComment>(`/posts/${postId}/comments`, {
      accessToken,
    });
  },

  createPostComment(accessToken: string, postId: string, body: string) {
    return requestJson<{ comment: PostComment }>(`/posts/${postId}/comments`, {
      method: "POST",
      accessToken,
      body: JSON.stringify({ body }),
    });
  },

  acceptPostComment(accessToken: string, postId: string, commentId: string) {
    return requestJson<{ comment: PostComment }>(`/posts/${postId}/comments/${commentId}/accept`, {
      method: "POST",
      accessToken,
      body: JSON.stringify({}),
    });
  },

  deletePostComment(accessToken: string, postId: string, commentId: string) {
    return requestJson<{ deleted: boolean }>(`/posts/${postId}/comments/${commentId}`, {
      method: "DELETE",
      accessToken,
    });
  },

  toggleHelpful(accessToken: string, postId: string) {
    return requestJson<{ postId: string; helpful: boolean; helpfulCount: number }>(
      `/posts/${postId}/helpful`,
      {
        method: "POST",
        accessToken,
      },
    );
  },

  toggleBookmark(accessToken: string, postId: string) {
    return requestJson<{ postId: string; bookmarked: boolean }>(`/posts/${postId}/bookmark`, {
      method: "POST",
      accessToken,
    });
  },

  reportContent(
    accessToken: string,
    input: {
      targetType: "post" | "comment" | "user" | "accommodation";
      targetId: string;
      reason: string;
      details?: string;
    },
  ) {
    return requestJson<{ report: { id: string; status: string } }>("/reports", {
      method: "POST",
      accessToken,
      body: JSON.stringify(input),
    });
  },

  listBlockedUsers(accessToken: string) {
    return requestJson<{ blocks: BlockedUserItem[] }>("/blocks", { accessToken });
  },

  blockUser(accessToken: string, blockedUserId: string) {
    return requestJson<{ block: { id: string; blockedUserId: string } }>("/blocks", {
      method: "POST",
      accessToken,
      body: JSON.stringify({ blockedUserId }),
    });
  },

  unblockUser(accessToken: string, blockedUserId: string) {
    return requestJson<{ unblocked: boolean }>(`/blocks/${blockedUserId}`, {
      method: "DELETE",
      accessToken,
    });
  },

  discoverStudents(
    accessToken: string,
    params: {
      institutionId?: string;
      city?: string;
      interest?: string;
      q?: string;
      cursor?: string;
      limit?: number;
    } = {},
  ) {
    const search = new URLSearchParams();
    if (params.institutionId) search.set("institutionId", params.institutionId);
    if (params.city) search.set("city", params.city);
    if (params.interest) search.set("interest", params.interest);
    if (params.q) search.set("q", params.q);
    if (params.cursor) search.set("cursor", params.cursor);
    if (params.limit) search.set("limit", String(params.limit));
    const qs = search.toString();
    return requestPaginatedJson<StudentProfile>(`/students${qs ? `?${qs}` : ""}`, {
      accessToken,
    });
  },

  sendConnectionRequest(accessToken: string, recipientId: string) {
    return requestJson<{ request: ConnectionRequestItem }>("/connections/requests", {
      method: "POST",
      accessToken,
      body: JSON.stringify({ recipientId }),
    });
  },

  listIncomingRequests(accessToken: string) {
    return requestPaginatedJson<ConnectionRequestItem>("/connections/requests/incoming", {
      accessToken,
    });
  },

  listOutgoingRequests(accessToken: string) {
    return requestPaginatedJson<ConnectionRequestItem>("/connections/requests/outgoing", {
      accessToken,
    });
  },

  listConnections(accessToken: string) {
    return requestPaginatedJson<AcceptedConnectionItem>("/connections", {
      accessToken,
    });
  },

  acceptConnectionRequest(accessToken: string, requestId: string) {
    return requestJson<{ request: ConnectionRequestItem }>(
      `/connections/requests/${requestId}/accept`,
      { method: "POST", accessToken },
    );
  },

  rejectConnectionRequest(accessToken: string, requestId: string) {
    return requestJson<{ request: ConnectionRequestItem }>(
      `/connections/requests/${requestId}/reject`,
      { method: "POST", accessToken },
    );
  },

  cancelConnectionRequest(accessToken: string, requestId: string) {
    return requestJson<{ request: ConnectionRequestItem }>(`/connections/requests/${requestId}`, {
      method: "DELETE",
      accessToken,
    });
  },

  listNotifications(accessToken: string, unreadOnly = false) {
    const qs = unreadOnly ? "?unreadOnly=true" : "";
    return requestPaginatedJson<NotificationItem>(`/notifications${qs}`, {
      accessToken,
    }) as Promise<NotificationsPageResponse>;
  },

  markNotificationRead(accessToken: string, notificationId: string) {
    return requestJson<{ notification: NotificationItem }>(
      `/notifications/${notificationId}/read`,
      { method: "POST", accessToken },
    );
  },

  markAllNotificationsRead(accessToken: string) {
    return requestJson<{ updatedCount: number }>("/notifications/read-all", {
      method: "POST",
      accessToken,
    });
  },

  listConversations(accessToken: string) {
    return requestPaginatedJson<ConversationItem>("/conversations", {
      accessToken,
    });
  },

  createOrFindConversation(accessToken: string, participantId: string) {
    return requestJson<{ conversation: ConversationItem }>("/conversations", {
      method: "POST",
      accessToken,
      body: JSON.stringify({ participantId }),
    });
  },

  listMessages(
    accessToken: string,
    conversationId: string,
    params: { cursor?: string; afterCursor?: string; limit?: number } = {},
  ) {
    const search = new URLSearchParams();
    if (params.cursor) search.set("cursor", params.cursor);
    if (params.afterCursor) search.set("afterCursor", params.afterCursor);
    if (params.limit) search.set("limit", String(params.limit));
    const qs = search.toString();
    return requestPaginatedJson<MessageItem>(
      `/conversations/${conversationId}/messages${qs ? `?${qs}` : ""}`,
      { accessToken },
    );
  },

  sendMessage(accessToken: string, conversationId: string, body: string, clientMessageId: string) {
    return requestJson<{ message: MessageItem; deduplicated: boolean }>(
      `/conversations/${conversationId}/messages`,
      {
        method: "POST",
        accessToken,
        body: JSON.stringify({ body, clientMessageId }),
      },
    );
  },

  markConversationRead(accessToken: string, conversationId: string, lastReadMessageId?: string) {
    return requestJson<{
      conversationId: string;
      lastReadMessageId: string | null;
      readAt: string;
    }>(`/conversations/${conversationId}/read`, {
      method: "POST",
      accessToken,
      body: JSON.stringify(lastReadMessageId ? { lastReadMessageId } : {}),
    });
  },

  listListings(
    params: { category?: ListingCategory; city?: string; q?: string; limit?: number } = {},
    accessToken?: string,
  ) {
    const search = new URLSearchParams();
    if (params.category) search.set("category", params.category);
    if (params.city) search.set("city", params.city);
    if (params.q) search.set("q", params.q);
    if (params.limit) search.set("limit", String(params.limit));
    const qs = search.toString();
    return requestPaginatedJson<MarketplaceListing>(`/listings${qs ? `?${qs}` : ""}`, {
      accessToken,
    });
  },

  createListing(
    accessToken: string,
    input: {
      title: string;
      description: string;
      category: ListingCategory;
      condition: ListingCondition;
      priceMinor: number;
      currency?: "INR" | "USD";
      location: { city: string; area?: string };
    },
  ) {
    return requestJson<{ listing: MarketplaceListing }>("/listings", {
      method: "POST",
      accessToken,
      body: JSON.stringify(input),
    });
  },

  updateListing(
    accessToken: string,
    listingId: string,
    input: {
      title?: string;
      description?: string;
      priceMinor?: number;
      condition?: ListingCondition;
    },
  ) {
    return requestJson<{ listing: MarketplaceListing }>(`/listings/${listingId}`, {
      method: "PATCH",
      accessToken,
      body: JSON.stringify(input),
    });
  },

  archiveListing(accessToken: string, listingId: string) {
    return requestJson<{ listing: MarketplaceListing }>(`/listings/${listingId}/archive`, {
      method: "POST",
      accessToken,
      body: JSON.stringify({}),
    });
  },

  listOrders(accessToken: string, role: "buyer" | "seller" = "buyer") {
    return requestPaginatedJson<MarketplaceOrder>(`/orders?role=${role}`, {
      accessToken,
    });
  },

  sendListingEnquiry(accessToken: string, listingId: string, message: string) {
    return requestJson<{ enquiry: { id: string } }>(`/listings/${listingId}/enquiries`, {
      method: "POST",
      accessToken,
      body: JSON.stringify({ message }),
    });
  },

  createOrder(accessToken: string, listingId: string, idempotencyKey: string) {
    return requestJson<{
      order: MarketplaceOrder;
      checkoutUrl: string | null;
      deduplicated: boolean;
    }>("/orders", {
      method: "POST",
      accessToken,
      body: JSON.stringify({ listingId, idempotencyKey }),
    });
  },

  listAccommodation(
    params: {
      city?: string;
      listingType?: AccommodationListingType;
      maxRentMinor?: number;
      availableBy?: string;
      lat?: number;
      lng?: number;
      radiusKm?: number;
      limit?: number;
    } = {},
    accessToken?: string,
  ) {
    const search = new URLSearchParams();
    if (params.city) search.set("city", params.city);
    if (params.listingType) search.set("listingType", params.listingType);
    if (params.maxRentMinor !== undefined) search.set("maxRentMinor", String(params.maxRentMinor));
    if (params.availableBy) search.set("availableBy", params.availableBy);
    if (params.lat !== undefined && params.lng !== undefined) {
      search.set("lat", String(params.lat));
      search.set("lng", String(params.lng));
      if (params.radiusKm !== undefined) {
        search.set("radiusKm", String(params.radiusKm));
      }
    }
    if (params.limit) search.set("limit", String(params.limit));
    const qs = search.toString();
    return requestPaginatedJson<AccommodationListing>(`/accommodation${qs ? `?${qs}` : ""}`, {
      accessToken,
    });
  },

  createAccommodation(
    accessToken: string,
    input: {
      posterRole: AccommodationPosterRole;
      listingType: AccommodationListingType;
      title: string;
      description: string;
      rentMinor: number;
      depositMinor: number;
      city: string;
      area: string;
      exactAddress?: string;
      availableFrom: string;
      occupancy: number;
      amenities?: string[];
    },
  ) {
    return requestJson<{ listing: AccommodationListing }>("/accommodation", {
      method: "POST",
      accessToken,
      body: JSON.stringify(input),
    });
  },

  sendAccommodationEnquiry(accessToken: string, listingId: string, message: string) {
    return requestJson<{ enquiry: { id: string } }>(`/accommodation/${listingId}/enquiries`, {
      method: "POST",
      accessToken,
      body: JSON.stringify({ message }),
    });
  },

  updateAccommodation(
    accessToken: string,
    listingId: string,
    input: {
      title?: string;
      description?: string;
      rentMinor?: number;
      status?: "active" | "paused" | "rented";
    },
  ) {
    return requestJson<{ listing: AccommodationListing }>(`/accommodation/${listingId}`, {
      method: "PATCH",
      accessToken,
      body: JSON.stringify(input),
    });
  },

  listAdminReports(accessToken: string, status?: "open" | "resolved" | "dismissed") {
    const qs = status ? `?status=${status}` : "";
    return requestPaginatedJson<ModerationReportItem>(`/admin/reports${qs}`, { accessToken });
  },

  reviewAdminReport(
    accessToken: string,
    reportId: string,
    input: {
      status: "resolved" | "dismissed";
      enforcement: "none" | "hide_target" | "remove_target" | "suspend_user";
      resolutionNote: string;
    },
  ) {
    return requestJson<{ report: ModerationReportItem }>(`/admin/reports/${reportId}`, {
      method: "PATCH",
      accessToken,
      body: JSON.stringify(input),
    });
  },

  listAdminVerifications(accessToken: string, status?: "pending" | "verified" | "rejected") {
    const qs = status ? `?status=${status}` : "";
    return requestPaginatedJson<StudentVerification>(`/admin/verifications${qs}`, { accessToken });
  },

  reviewAdminVerification(
    accessToken: string,
    userId: string,
    input: { status: "verified" | "rejected"; reviewNote: string },
  ) {
    return requestJson<{ verification: StudentVerification }>(`/admin/verifications/${userId}`, {
      method: "PATCH",
      accessToken,
      body: JSON.stringify(input),
    });
  },

  listAdminAuditLogs(accessToken: string) {
    return requestPaginatedJson<AuditLogItem>("/admin/audit-logs", { accessToken });
  },

  listFailedJobs(accessToken: string) {
    return requestPaginatedJson<FailedJobItem>("/notifications/failed-jobs", { accessToken });
  },

  reconcileOrders(accessToken: string, staleMinutes = 15) {
    return requestJson<{ checked: number; paid: number; failed: number; unchanged: number }>(
      "/orders/reconcile",
      {
        method: "POST",
        accessToken,
        body: JSON.stringify({ staleMinutes }),
      },
    );
  },
};
