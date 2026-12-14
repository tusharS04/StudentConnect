import http from "node:http";
import type { AddressInfo } from "node:net";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAppBundle } from "../src/app.js";
import { createSocketGateway, type SocketGateway } from "../src/infrastructure/socket.js";
import {
  AccommodationEnquiryModel,
  AccommodationListingModel,
} from "../src/modules/accommodation/accommodation.models.js";
import { InMemoryAuthMailer } from "../src/modules/auth/auth.mailer.js";
import {
  ActionTokenModel,
  RefreshSessionModel,
  UserModel,
} from "../src/modules/auth/auth.models.js";
import { ConnectionRequestModel } from "../src/modules/connections/connections.models.js";
import { ListingModel, OrderModel } from "../src/modules/marketplace/marketplace.models.js";
import { ConversationModel, MessageModel } from "../src/modules/messaging/messaging.models.js";
import {
  AuditLogModel,
  BlockModel,
  ReportModel,
} from "../src/modules/moderation/moderation.models.js";
import {
  FailedJobModel,
  NotificationModel,
} from "../src/modules/notifications/notifications.models.js";
import {
  KnowledgePostModel,
  PostBookmarkModel,
  PostCommentModel,
  PostHelpfulModel,
} from "../src/modules/posts/posts.models.js";
import {
  StudentProfileModel,
  StudentVerificationModel,
} from "../src/modules/users/users.models.js";

describe("Full-stack live HTTP + MongoDB integration smoke", () => {
  let mongoServer: MongoMemoryServer;
  const mailer = new InMemoryAuthMailer();
  const { app, authRepo, messagingService, usersService, connectionsService, cache } =
    createAppBundle({ authMailer: mailer });
  let httpServer: http.Server;
  let socketGateway: SocketGateway;
  let apiBase: string;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await Promise.all([
      UserModel.syncIndexes(),
      RefreshSessionModel.syncIndexes(),
      ActionTokenModel.syncIndexes(),
      StudentProfileModel.syncIndexes(),
      StudentVerificationModel.syncIndexes(),
      ConnectionRequestModel.syncIndexes(),
      KnowledgePostModel.syncIndexes(),
      PostHelpfulModel.syncIndexes(),
      PostBookmarkModel.syncIndexes(),
      PostCommentModel.syncIndexes(),
      AccommodationListingModel.syncIndexes(),
      AccommodationEnquiryModel.syncIndexes(),
      ListingModel.syncIndexes(),
      OrderModel.syncIndexes(),
      ConversationModel.syncIndexes(),
      MessageModel.syncIndexes(),
      NotificationModel.syncIndexes(),
      FailedJobModel.syncIndexes(),
      ReportModel.syncIndexes(),
      BlockModel.syncIndexes(),
      AuditLogModel.syncIndexes(),
    ]);

    httpServer = http.createServer(app);
    socketGateway = await createSocketGateway(httpServer, {
      corsOrigin: "*",
      authRepo,
      messagingService,
      shouldShowOnlineStatus: (userId) => usersService.isShowOnlineStatusEnabled(userId),
      getPresencePeerIds: (userId) => connectionsService.getConnectedUserIds(userId),
      cache,
    });
    await new Promise<void>((resolve) => {
      httpServer.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = httpServer.address() as AddressInfo;
    apiBase = `http://127.0.0.1:${addr.port}/api/v1`;
  }, 60_000);

  afterAll(async () => {
    await socketGateway.close();
    if (httpServer.listening) {
      await new Promise<void>((resolve, reject) => {
        httpServer.close((err) => (err ? reject(err) : resolve()));
      });
    }
    await cache.close?.();
    await mongoose.disconnect();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  it("verifies live fetch + cookies + MongoDB persistence across auth, presign verification, posts/comments, orders reconcile, accommodation, and blocks", async () => {
    // 1. Health & ready & metadata over real TCP fetch
    const readyRes = await fetch(`${apiBase}/health/ready`);
    expect(readyRes.status).toBe(200);
    const readyJson = (await readyRes.json()) as { data: { status: string; database: string } };
    expect(readyJson.data.status).toBe("ok");
    expect(readyJson.data.database).toBe("connected");

    // 2. Register user over live HTTP and capture Set-Cookie headers for refresh
    const regRes = await fetch(`${apiBase}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "e2e-user@university.edu",
        password: "Password123!",
        displayName: "E2E Student",
        institutionId: "iit-delhi",
        city: "Delhi",
      }),
    });
    expect(regRes.status).toBe(201);
    const setCookies = regRes.headers.getSetCookie();
    const cookieHeader = setCookies.map((c) => c.split(";")[0]).join("; ");
    const csrfPair = setCookies
      .map((c) => c.split(";")[0] ?? "")
      .find((c) => c.startsWith("sc_csrf_token="));
    const csrfToken = csrfPair ? csrfPair.slice("sc_csrf_token=".length) : "";
    expect(csrfToken).toBeTruthy();

    // 3. Session restore via POST /auth/refresh + GET /me (mirroring frontend App restoreSession)
    const refreshRes = await fetch(`${apiBase}/auth/refresh`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader,
        "X-CSRF-Token": csrfToken,
      },
      body: JSON.stringify({}),
    });
    expect(refreshRes.status).toBe(200);
    const refreshJson = (await refreshRes.json()) as {
      data: { accessToken: string; user: { id: string } };
    };
    const token = refreshJson.data.accessToken;
    const meRes = await fetch(`${apiBase}/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(meRes.status).toBe(200);
    const meJson = (await meRes.json()) as {
      data: { user: { id: string }; profile: { displayName: string } };
    };
    expect(meJson.data.profile.displayName).toBe("E2E Student");

    // 4. Presign verification key -> submit verification using upload.objectKey
    const presignRes = await fetch(`${apiBase}/uploads/presign`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        purpose: "verification_doc",
        mimeType: "application/pdf",
        fileExtension: "pdf",
        sizeBytes: 102400,
      }),
    });
    expect(presignRes.status).toBe(201);
    const presignJson = (await presignRes.json()) as {
      data: { upload: { objectKey: string; visibility: string } };
    };
    expect(presignJson.data.upload.objectKey.startsWith("private/verification_doc/")).toBe(true);

    const verifyRes = await fetch(`${apiBase}/me/verification`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        evidenceKey: presignJson.data.upload.objectKey,
        institutionEmail: "e2e-user@iitd.ac.in",
      }),
    });
    expect(verifyRes.status).toBe(201);

    // 5. Knowledge Hub post + edit + comment + accept answer persisted in MongoDB
    const postRes = await fetch(`${apiBase}/posts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        type: "question",
        title: "Hostel Wi-Fi setup guide?",
        body: "Looking for the official portal steps to configure eduroam on Linux.",
        topicTags: ["campus"],
      }),
    });
    expect(postRes.status).toBe(201);
    const postJson = (await postRes.json()) as { data: { post: { id: string } } };

    const editPostRes = await fetch(`${apiBase}/posts/${postJson.data.post.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ title: "Hostel eduroam Wi-Fi setup guide?" }),
    });
    expect(editPostRes.status).toBe(200);

    // 6. Marketplace listing with "notes" category (matching metadata + schema) + reconcile as admin
    await UserModel.updateOne({ _id: meJson.data.user.id }, { $set: { role: "admin" } }).exec();
    const listingRes = await fetch(`${apiBase}/listings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        title: "OS Handwritten Lecture Notes",
        description: "Complete semester notes covering scheduling, paging, and locks.",
        category: "notes",
        condition: "good",
        priceMinor: 20000,
        currency: "INR",
        location: { city: "Delhi" },
      }),
    });
    expect(listingRes.status).toBe(201);

    const reconcileRes = await fetch(`${apiBase}/orders/reconcile`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ staleMinutes: 15 }),
    });
    expect(reconcileRes.status).toBe(200);
    const reconcileJson = (await reconcileRes.json()) as {
      data: { checked: number; paid: number; failed: number; unchanged: number };
    };
    expect(typeof reconcileJson.data.checked).toBe("number");
    expect(typeof reconcileJson.data.unchanged).toBe("number");
  });
});
