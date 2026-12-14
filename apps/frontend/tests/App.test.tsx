import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";

vi.mock("socket.io-client", () => ({
  io: () => ({
    on: vi.fn(),
    emit: vi.fn(),
    disconnect: vi.fn(),
  }),
}));

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const healthOkBody = {
  data: {
    status: "ok",
    service: "studentconnect-api",
    database: "connected",
    uptimeSeconds: 12,
    timestamp: "2026-12-13T00:00:00.000Z",
  },
  meta: { requestId: "req-123" },
};

const emptyPostsBody = {
  data: [],
  page: { nextCursor: null, hasMore: false },
  meta: { requestId: "req-posts" },
};

const emptyPageBody = {
  data: [],
  page: { nextCursor: null, hasMore: false },
  meta: { requestId: "req-page" },
};

describe("App", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState({}, "", "/");
  });

  it("renders backend health details and Knowledge Hub feed when API responds", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/health")) {
        return jsonResponse(healthOkBody);
      }
      if (url.includes("/posts")) {
        return jsonResponse({
          data: [
            {
              id: "post-1",
              authorId: "u1",
              authorDisplayName: "Riya Sen",
              type: "guide",
              title: "Hostel Survival Tips",
              body: "Keep digital copies of your ID and mess card.",
              topicTags: ["campus-life"],
              institutionId: "iit-bombay",
              attachmentKeys: [],
              moderationStatus: "visible",
              helpfulCount: 3,
              viewerHasHelpful: false,
              viewerHasBookmarked: false,
              createdAt: "2026-12-13T00:00:00.000Z",
              updatedAt: "2026-12-13T00:00:00.000Z",
            },
          ],
          page: { nextCursor: null, hasMore: false },
          meta: { requestId: "req-posts" },
        });
      }
      if (url.includes("/listings") || url.includes("/accommodation")) {
        return jsonResponse(emptyPageBody);
      }
      return jsonResponse({ error: { code: "NOT_FOUND", message: "Not found" } }, 404);
    });

    render(<App />);

    expect(screen.getByRole("heading", { name: "StudentConnect" })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText("connected")).toBeInTheDocument();
      expect(screen.getByText("Hostel Survival Tips")).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Student Marketplace" })).toBeInTheDocument();
      expect(
        screen.getByRole("heading", { name: "Accommodation & Roommates" }),
      ).toBeInTheDocument();
    });
    expect(screen.getByText("req-123")).toBeInTheDocument();
  });

  it("renders error message when API is unreachable", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Network failure"));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent("API unreachable: Network failure");
    });
  });

  it("signs in and renders the student profile editor", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/health")) {
        return jsonResponse(healthOkBody);
      }
      if (url.includes("/auth/login")) {
        return jsonResponse({
          data: {
            accessToken: "token-123",
            user: {
              id: "u1",
              email: "student@university.edu",
              emailVerifiedAt: null,
              role: "student",
              status: "active",
              createdAt: "2026-12-13T00:00:00.000Z",
            },
            profile: {
              id: "p1",
              userId: "u1",
              displayName: "Riya Sen",
              institutionId: "iit-bombay",
              course: "B.Tech",
              studyYear: 2,
              city: "Mumbai",
              interests: ["systems"],
              bio: "Hello",
              avatarKey: null,
              visibility: { city: "public" },
              verificationStatus: "unverified",
              createdAt: "2026-12-13T00:00:00.000Z",
              updatedAt: "2026-12-13T00:00:00.000Z",
            },
          },
          meta: { requestId: "req-login" },
        });
      }
      if (url.includes("/conversations")) {
        return jsonResponse({
          data: [],
          page: { nextCursor: null, hasMore: false },
          meta: { requestId: "req-convos" },
        });
      }
      if (url.includes("/notifications")) {
        return jsonResponse({
          data: [],
          unreadCount: 0,
          page: { nextCursor: null, hasMore: false },
          meta: { requestId: "req-notifs" },
        });
      }
      if (url.includes("/students") || url.includes("/connections")) {
        return jsonResponse({
          data: [],
          page: { nextCursor: null, hasMore: false },
          meta: { requestId: "req-phase3" },
        });
      }
      return jsonResponse(emptyPostsBody);
    });

    render(<App />);

    fireEvent.change(screen.getByPlaceholderText("you@university.edu"), {
      target: { value: "student@university.edu" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "Password123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "My Student Profile" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Messages" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: /Notifications/ })).toBeInTheDocument();
      expect(
        screen.getByRole("heading", { name: "Peer Discovery & Connections" }),
      ).toBeInTheDocument();
    });
    expect(screen.getByDisplayValue("Riya Sen")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalled();
  });

  it("restores session via /auth/refresh, navigates routes, and renders Admin Ops dashboard for admin", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/health")) {
        return jsonResponse(healthOkBody);
      }
      if (url.includes("/auth/refresh")) {
        return jsonResponse({
          data: {
            accessToken: "admin-token",
            user: {
              id: "admin-1",
              email: "admin@university.edu",
              emailVerifiedAt: "2026-12-13T00:00:00.000Z",
              role: "admin",
              status: "active",
              createdAt: "2026-12-13T00:00:00.000Z",
            },
          },
          meta: { requestId: "req-refresh" },
        });
      }
      if (url.includes("/me/preferences")) {
        return jsonResponse({
          data: {
            preferences: {
              showOnlineStatus: true,
              readReceiptsEnabled: true,
              emailNotificationsEnabled: true,
            },
          },
          meta: { requestId: "req-prefs" },
        });
      }
      if (url.includes("/me/verification")) {
        return jsonResponse({ data: { verification: null }, meta: { requestId: "req-ver" } });
      }
      if (url.endsWith("/me")) {
        return jsonResponse({
          data: {
            user: {
              id: "admin-1",
              email: "admin@university.edu",
              emailVerifiedAt: "2026-12-13T00:00:00.000Z",
              role: "admin",
              status: "active",
              createdAt: "2026-12-13T00:00:00.000Z",
            },
            profile: {
              id: "p-admin",
              userId: "admin-1",
              displayName: "Admin Ops",
              institutionId: "iit-bombay",
              course: "CS",
              studyYear: 4,
              city: "Mumbai",
              interests: [],
              bio: "",
              avatarKey: null,
              visibility: { city: "public" },
              verificationStatus: "verified",
              createdAt: "2026-12-13T00:00:00.000Z",
              updatedAt: "2026-12-13T00:00:00.000Z",
            },
          },
          meta: { requestId: "req-me" },
        });
      }
      if (url.includes("/admin/reports")) {
        return jsonResponse(emptyPageBody);
      }
      if (url.includes("/admin/verifications")) {
        return jsonResponse(emptyPageBody);
      }
      if (url.includes("/admin/audit-logs")) {
        return jsonResponse(emptyPageBody);
      }
      if (url.includes("/orders/reconcile")) {
        return jsonResponse({
          data: { checked: 2, paid: 1, failed: 0, unchanged: 1 },
          meta: { requestId: "req-rec" },
        });
      }
      if (url.includes("/uploads/presign")) {
        return jsonResponse(
          {
            data: {
              upload: {
                objectKey: "private/verification_doc/2026/12/id.pdf",
                uploadUrl: "http://localhost:4000/mock-upload",
                expiresInSeconds: 300,
                visibility: "private",
                publicUrl: null,
              },
            },
            meta: { requestId: "req-presign" },
          },
          201,
        );
      }
      if (url.includes("/notifications/failed-jobs")) {
        return jsonResponse(emptyPageBody);
      }
      if (url.includes("/notifications")) {
        return jsonResponse({
          data: [],
          unreadCount: 0,
          page: { nextCursor: null, hasMore: false },
          meta: { requestId: "req-notifs" },
        });
      }
      return jsonResponse(emptyPageBody);
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Admin Ops" })).toBeInTheDocument();
      expect(screen.getByDisplayValue("Admin Ops")).toBeInTheDocument();
    });

    // Verify Generate Upload Key populates Private Verification Key using upload.objectKey
    fireEvent.click(screen.getByRole("button", { name: "Generate Upload Key" }));
    await waitFor(() => {
      expect(
        screen.getByDisplayValue("private/verification_doc/2026/12/id.pdf"),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("link", { name: "Admin Ops" }));

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /Admin Moderation & Operations/ }),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Reconcile Stale Orders" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Reconciled orders: 2 checked, 1 paid, 0 failed, 1 unchanged.",
      );
    });
  });
});
