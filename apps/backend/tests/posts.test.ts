import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { InMemoryAuthMailer } from "../src/modules/auth/auth.mailer.js";
import {
  ActionTokenModel,
  RefreshSessionModel,
  UserModel,
} from "../src/modules/auth/auth.models.js";
import { BlockModel, ReportModel } from "../src/modules/moderation/moderation.models.js";
import {
  KnowledgePostModel,
  PostBookmarkModel,
  PostHelpfulModel,
} from "../src/modules/posts/posts.models.js";
import { StudentProfileModel } from "../src/modules/users/users.models.js";

describe("Phase 2 — Knowledge Hub, Reports & Blocks", () => {
  let mongoServer: MongoMemoryServer;
  const mailer = new InMemoryAuthMailer();
  const app = createApp({ authMailer: mailer });

  async function registerUser(email: string, displayName: string) {
    const res = await request(app).post("/api/v1/auth/register").send({
      email,
      password: "Password123!",
      displayName,
      institutionId: "iit-delhi",
    });
    expect(res.status).toBe(201);
    return {
      token: res.body.data.accessToken as string,
      userId: res.body.data.user.id as string,
    };
  }

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await Promise.all([
      UserModel.syncIndexes(),
      RefreshSessionModel.syncIndexes(),
      ActionTokenModel.syncIndexes(),
      StudentProfileModel.syncIndexes(),
      KnowledgePostModel.syncIndexes(),
      PostHelpfulModel.syncIndexes(),
      PostBookmarkModel.syncIndexes(),
      ReportModel.syncIndexes(),
      BlockModel.syncIndexes(),
    ]);
  }, 60_000);

  afterEach(async () => {
    mailer.clear();
    await Promise.all([
      UserModel.deleteMany({}),
      RefreshSessionModel.deleteMany({}),
      ActionTokenModel.deleteMany({}),
      StudentProfileModel.deleteMany({}),
      KnowledgePostModel.deleteMany({}),
      PostHelpfulModel.deleteMany({}),
      PostBookmarkModel.deleteMany({}),
      ReportModel.deleteMany({}),
      BlockModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  it("enforces authentication on post creation and ownership on post edits", async () => {
    const unauth = await request(app).post("/api/v1/posts").send({
      type: "guide",
      title: "Campus Library Guide",
      body: "Detailed guide about study rooms and quiet floors.",
    });
    expect(unauth.status).toBe(401);

    const author = await registerUser("author@uni.edu", "Author One");
    const other = await registerUser("other@uni.edu", "Other Student");

    const created = await request(app)
      .post("/api/v1/posts")
      .set("Authorization", `Bearer ${author.token}`)
      .send({
        type: "guide",
        title: "Hostel Check-in Checklist",
        body: "Bring original admission letter, ID proof, and mattress measurements.",
        topicTags: ["Housing", "Campus-Life", "housing"],
        institutionId: "iit-delhi",
      });

    expect(created.status).toBe(201);
    expect(created.body.data.post.topicTags).toEqual(["housing", "campus-life"]);
    expect(created.body.data.post.authorDisplayName).toBe("Author One");

    const postId = created.body.data.post.id as string;

    // Non-owner cannot edit
    const forbiddenEdit = await request(app)
      .patch(`/api/v1/posts/${postId}`)
      .set("Authorization", `Bearer ${other.token}`)
      .send({ title: "Hijacked Title" });
    expect(forbiddenEdit.status).toBe(403);
    expect(forbiddenEdit.body.error.code).toBe("FORBIDDEN");

    // Author cannot inject moderationStatus or helpfulCount
    const invalidField = await request(app)
      .patch(`/api/v1/posts/${postId}`)
      .set("Authorization", `Bearer ${author.token}`)
      .send({ helpfulCount: 999 });
    expect(invalidField.status).toBe(400);

    // Author can edit allowed fields
    const validEdit = await request(app)
      .patch(`/api/v1/posts/${postId}`)
      .set("Authorization", `Bearer ${author.token}`)
      .send({ title: "Updated Hostel Check-in Checklist" });
    expect(validEdit.status).toBe(200);
    expect(validEdit.body.data.post.title).toBe("Updated Hostel Check-in Checklist");
  });

  it("paginates posts deterministically with cursors and enforces page size and cursor validation", async () => {
    const author = await registerUser("writer@uni.edu", "Writer");

    // Create 5 posts with distinct timestamps
    const createdIds: string[] = [];
    for (let i = 1; i <= 5; i += 1) {
      const res = await request(app)
        .post("/api/v1/posts")
        .set("Authorization", `Bearer ${author.token}`)
        .send({
          type: "resource",
          title: `Semester Notes Part ${i}`,
          body: `Curated lecture notes and problem sets for unit ${i}.`,
          topicTags: ["academics"],
        });
      expect(res.status).toBe(201);
      createdIds.push(res.body.data.post.id as string);
    }

    // Bounded page size check (> 50 rejected)
    const oversized = await request(app).get("/api/v1/posts?limit=51");
    expect(oversized.status).toBe(400);
    expect(oversized.body.error.code).toBe("VALIDATION_ERROR");

    // Invalid cursor rejected
    const badCursor = await request(app).get("/api/v1/posts?cursor=not-valid-base64");
    expect(badCursor.status).toBe(400);
    expect(badCursor.body.error.code).toBe("VALIDATION_ERROR");

    // Cursor pagination across 3 pages (limit=2 -> 2, 2, 1)
    const page1 = await request(app).get("/api/v1/posts?limit=2");
    expect(page1.status).toBe(200);
    expect(page1.body.data).toHaveLength(2);
    expect(page1.body.page.hasMore).toBe(true);
    expect(page1.body.page.nextCursor).toBeTruthy();

    const page2 = await request(app).get(
      `/api/v1/posts?limit=2&cursor=${page1.body.page.nextCursor}`,
    );
    expect(page2.status).toBe(200);
    expect(page2.body.data).toHaveLength(2);
    expect(page2.body.page.hasMore).toBe(true);

    const page3 = await request(app).get(
      `/api/v1/posts?limit=2&cursor=${page2.body.page.nextCursor}`,
    );
    expect(page3.status).toBe(200);
    expect(page3.body.data).toHaveLength(1);
    expect(page3.body.page.hasMore).toBe(false);
    expect(page3.body.page.nextCursor).toBeNull();

    const fetchedIds = [
      ...page1.body.data.map((p: { id: string }) => p.id),
      ...page2.body.data.map((p: { id: string }) => p.id),
      ...page3.body.data.map((p: { id: string }) => p.id),
    ];
    expect(fetchedIds).toEqual([...createdIds].reverse());
  });

  it("filters by type/topic/search, hides moderated posts, and executes feed query via index scan", async () => {
    const author = await registerUser("filter@uni.edu", "Filter User");

    await request(app)
      .post("/api/v1/posts")
      .set("Authorization", `Bearer ${author.token}`)
      .send({
        type: "opportunity",
        title: "Summer Backend Internship Referrals",
        body: "Apply early for Node.js and MongoDB engineering internships.",
        topicTags: ["internships", "backend"],
        institutionId: "iit-delhi",
      });

    const hiddenRes = await request(app)
      .post("/api/v1/posts")
      .set("Authorization", `Bearer ${author.token}`)
      .send({
        type: "question",
        title: "Hidden Question",
        body: "This post will be hidden by moderation.",
        topicTags: ["internships"],
      });

    await KnowledgePostModel.findByIdAndUpdate(hiddenRes.body.data.post.id, {
      $set: { moderationStatus: "hidden" },
    });

    const byTopic = await request(app).get("/api/v1/posts?topic=internships&type=opportunity");
    expect(byTopic.status).toBe(200);
    expect(byTopic.body.data).toHaveLength(1);
    expect(byTopic.body.data[0].title).toBe("Summer Backend Internship Referrals");

    const bySearch = await request(app).get("/api/v1/posts?q=MongoDB");
    expect(bySearch.status).toBe(200);
    expect(bySearch.body.data).toHaveLength(1);

    // Hidden post not visible to anonymous viewers
    const hiddenDetail = await request(app).get(`/api/v1/posts/${hiddenRes.body.data.post.id}`);
    expect(hiddenDetail.status).toBe(404);

    // Verify compound index usage via explain
    const explain = (await KnowledgePostModel.find({ moderationStatus: "visible" })
      .sort({ createdAt: -1, _id: -1 })
      .limit(20)
      .explain("executionStats")) as unknown as {
      queryPlanner?: { winningPlan?: { stage?: string; inputStage?: { stage?: string } } };
    };
    const planText = JSON.stringify(explain.queryPlanner?.winningPlan ?? {});
    expect(planText).toContain("IXSCAN");
    expect(planText).not.toContain("COLLSCAN");
  });

  it("toggles helpful and bookmark states safely", async () => {
    const author = await registerUser("owner@uni.edu", "Owner");
    const reader = await registerUser("reader@uni.edu", "Reader");

    const postRes = await request(app)
      .post("/api/v1/posts")
      .set("Authorization", `Bearer ${author.token}`)
      .send({
        type: "experience",
        title: "First Semester Survival Guide",
        body: "Join clubs early and keep track of lab deadlines every week.",
        topicTags: ["campus-life"],
      });
    const postId = postRes.body.data.post.id as string;

    const helpfulOn = await request(app)
      .post(`/api/v1/posts/${postId}/helpful`)
      .set("Authorization", `Bearer ${reader.token}`);
    expect(helpfulOn.status).toBe(200);
    expect(helpfulOn.body.data).toEqual({ postId, helpful: true, helpfulCount: 1 });

    const helpfulOff = await request(app)
      .post(`/api/v1/posts/${postId}/helpful`)
      .set("Authorization", `Bearer ${reader.token}`);
    expect(helpfulOff.status).toBe(200);
    expect(helpfulOff.body.data).toEqual({ postId, helpful: false, helpfulCount: 0 });

    const bookmarkOn = await request(app)
      .post(`/api/v1/posts/${postId}/bookmark`)
      .set("Authorization", `Bearer ${reader.token}`);
    expect(bookmarkOn.status).toBe(200);
    expect(bookmarkOn.body.data).toEqual({ postId, bookmarked: true });

    const unauthBookmarked = await request(app).get("/api/v1/posts?bookmarked=true");
    expect(unauthBookmarked.status).toBe(401);

    const bookmarkedFeed = await request(app)
      .get("/api/v1/posts?bookmarked=true")
      .set("Authorization", `Bearer ${reader.token}`);
    expect(bookmarkedFeed.status).toBe(200);
    expect(bookmarkedFeed.body.data).toHaveLength(1);
    expect(bookmarkedFeed.body.data[0].viewerHasBookmarked).toBe(true);
  });

  it("supports reporting content and blocking/unblocking users across feed boundaries", async () => {
    const alice = await registerUser("alice2@uni.edu", "Alice");
    const bob = await registerUser("bob2@uni.edu", "Bob");

    const bobPost = await request(app)
      .post("/api/v1/posts")
      .set("Authorization", `Bearer ${bob.token}`)
      .send({
        type: "guide",
        title: "Bob Post Title",
        body: "Practical notes from Bob on campus transport options.",
      });
    const bobPostId = bobPost.body.data.post.id as string;

    const reportRes = await request(app)
      .post("/api/v1/reports")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({
        targetType: "post",
        targetId: bobPostId,
        reason: "Misleading information",
      });
    expect(reportRes.status).toBe(201);
    expect(reportRes.body.data.report.status).toBe("pending");

    // Cannot block self
    const selfBlock = await request(app)
      .post("/api/v1/blocks")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ blockedUserId: alice.userId });
    expect(selfBlock.status).toBe(400);

    // Alice blocks Bob
    const blockRes = await request(app)
      .post("/api/v1/blocks")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ blockedUserId: bob.userId });
    expect(blockRes.status).toBe(201);

    // Bob's post is hidden from Alice's feed and detail
    const aliceFeed = await request(app)
      .get("/api/v1/posts")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(aliceFeed.status).toBe(200);
    expect(aliceFeed.body.data).toHaveLength(0);

    const aliceDetail = await request(app)
      .get(`/api/v1/posts/${bobPostId}`)
      .set("Authorization", `Bearer ${alice.token}`);
    expect(aliceDetail.status).toBe(404);

    // Alice unblocks Bob -> Bob's post is visible again
    const unblockRes = await request(app)
      .delete(`/api/v1/blocks/${bob.userId}`)
      .set("Authorization", `Bearer ${alice.token}`);
    expect(unblockRes.status).toBe(200);

    const afterUnblockFeed = await request(app)
      .get("/api/v1/posts")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(afterUnblockFeed.body.data).toHaveLength(1);
  });
});
