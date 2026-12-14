import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiClient, type KnowledgePost, type PostComment, type PostType } from "../api/client";

interface KnowledgeHubProps {
  accessToken?: string;
  currentUserId?: string;
  onNotify: (feedback: { kind: "success" | "error"; text: string }) => void;
}

const POST_TYPES: PostType[] = ["experience", "guide", "question", "resource", "opportunity"];

export function KnowledgeHub({ accessToken, currentUserId, onNotify }: KnowledgeHubProps) {
  const [posts, setPosts] = useState<KnowledgePost[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);

  const [filterType, setFilterType] = useState<PostType | "">("");
  const [filterTopic, setFilterTopic] = useState("");
  const [searchText, setSearchText] = useState("");
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);

  // Composer state
  const [newType, setNewType] = useState<PostType>("guide");
  const [newTitle, setNewTitle] = useState("");
  const [newBody, setNewBody] = useState("");
  const [newTags, setNewTags] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Edit own post & comments state
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [openCommentsPostId, setOpenCommentsPostId] = useState<string | null>(null);
  const [commentsByPost, setCommentsByPost] = useState<Record<string, PostComment[]>>({});
  const [commentDraft, setCommentDraft] = useState("");

  const loadPosts = useCallback(
    async (cursor?: string, append = false) => {
      setLoading(true);
      try {
        const res = await apiClient.listPosts(
          {
            type: filterType || undefined,
            topic: filterTopic.trim() || undefined,
            q: searchText.trim() || undefined,
            bookmarked: bookmarkedOnly && accessToken ? true : undefined,
            cursor,
            limit: 10,
          },
          accessToken,
        );
        setPosts((prev) => (append ? [...prev, ...res.data] : res.data));
        setNextCursor(res.page.nextCursor);
        setHasMore(res.page.hasMore);
      } catch (err) {
        onNotify({
          kind: "error",
          text: err instanceof Error ? err.message : "Failed to load Knowledge Hub posts",
        });
      } finally {
        setLoading(false);
      }
    },
    [accessToken, bookmarkedOnly, filterTopic, filterType, onNotify, searchText],
  );

  useEffect(() => {
    void loadPosts();
  }, [loadPosts]);

  async function handleCreatePost(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    setSubmitting(true);
    try {
      const topicTags = newTags
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
      const res = await apiClient.createPost(accessToken, {
        type: newType,
        title: newTitle,
        body: newBody,
        topicTags,
      });
      setPosts((prev) => [res.data.post, ...prev]);
      setNewTitle("");
      setNewBody("");
      setNewTags("");
      onNotify({ kind: "success", text: "Knowledge post published." });
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not publish post",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleHelpful(postId: string) {
    if (!accessToken) return;
    try {
      const res = await apiClient.toggleHelpful(accessToken, postId);
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                viewerHasHelpful: res.data.helpful,
                helpfulCount: res.data.helpfulCount,
              }
            : p,
        ),
      );
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Action failed",
      });
    }
  }

  async function handleBookmark(postId: string) {
    if (!accessToken) return;
    try {
      const res = await apiClient.toggleBookmark(accessToken, postId);
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, viewerHasBookmarked: res.data.bookmarked } : p)),
      );
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Bookmark failed",
      });
    }
  }

  async function handleReport(postId: string) {
    if (!accessToken) return;
    try {
      await apiClient.reportContent(accessToken, {
        targetType: "post",
        targetId: postId,
        reason: "Flagged by user from Knowledge Hub feed",
      });
      onNotify({ kind: "success", text: "Post reported for moderation review." });
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not submit report",
      });
    }
  }

  function startEditing(post: KnowledgePost) {
    setEditingPostId(post.id);
    setEditTitle(post.title);
    setEditBody(post.body);
  }

  async function handleSaveEdit(e: FormEvent, postId: string) {
    e.preventDefault();
    if (!accessToken) return;
    try {
      const res = await apiClient.updatePost(accessToken, postId, {
        title: editTitle,
        body: editBody,
      });
      setPosts((prev) => prev.map((p) => (p.id === postId ? res.data.post : p)));
      setEditingPostId(null);
      onNotify({ kind: "success", text: "Post updated." });
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not update post",
      });
    }
  }

  async function loadComments(postId: string) {
    try {
      const res = await apiClient.listPostComments(postId, accessToken);
      setCommentsByPost((prev) => ({ ...prev, [postId]: res.data }));
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not load comments",
      });
    }
  }

  async function toggleComments(postId: string) {
    if (openCommentsPostId === postId) {
      setOpenCommentsPostId(null);
      return;
    }
    setOpenCommentsPostId(postId);
    await loadComments(postId);
  }

  async function handleCreateComment(e: FormEvent, postId: string) {
    e.preventDefault();
    if (!accessToken || !commentDraft.trim()) return;
    try {
      const res = await apiClient.createPostComment(accessToken, postId, commentDraft);
      setCommentsByPost((prev) => ({
        ...prev,
        [postId]: [...(prev[postId] ?? []), res.data.comment],
      }));
      setCommentDraft("");
      onNotify({ kind: "success", text: "Comment added." });
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not add comment",
      });
    }
  }

  async function handleAcceptComment(postId: string, commentId: string) {
    if (!accessToken) return;
    try {
      await apiClient.acceptPostComment(accessToken, postId, commentId);
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, acceptedCommentId: commentId } : p)),
      );
      await loadComments(postId);
      onNotify({ kind: "success", text: "Accepted answer updated." });
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not accept answer",
      });
    }
  }

  async function handleDeleteComment(postId: string, commentId: string) {
    if (!accessToken) return;
    try {
      await apiClient.deletePostComment(accessToken, postId, commentId);
      await loadComments(postId);
      onNotify({ kind: "success", text: "Comment deleted." });
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not delete comment",
      });
    }
  }

  async function handleReportComment(commentId: string) {
    if (!accessToken) return;
    try {
      await apiClient.reportContent(accessToken, {
        targetType: "comment",
        targetId: commentId,
        reason: "Flagged comment",
      });
      onNotify({ kind: "success", text: "Comment reported for review." });
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not report comment",
      });
    }
  }

  return (
    <section className="card" aria-labelledby="knowledge-hub-heading">
      <div className="section-header">
        <div>
          <h2 id="knowledge-hub-heading">Knowledge Hub</h2>
          <p className="muted">Guides, campus experiences, questions, and shared resources.</p>
        </div>
      </div>

      <div className="filters">
        <label>
          Type
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as PostType | "")}
          >
            <option value="">All types</option>
            {POST_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label>
          Topic Tag
          <input
            type="text"
            value={filterTopic}
            onChange={(e) => setFilterTopic(e.target.value)}
            placeholder="housing, internships..."
          />
        </label>
        <label>
          Search
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search posts..."
          />
        </label>
        {accessToken && (
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={bookmarkedOnly}
              onChange={(e) => setBookmarkedOnly(e.target.checked)}
            />
            Bookmarked only
          </label>
        )}
      </div>

      {accessToken && (
        <form className="form post-composer" onSubmit={handleCreatePost}>
          <h3>Share a Post</h3>
          <div className="row">
            <label>
              Post Type
              <select value={newType} onChange={(e) => setNewType(e.target.value as PostType)}>
                {POST_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Topic Tags (comma-separated)
              <input
                type="text"
                value={newTags}
                onChange={(e) => setNewTags(e.target.value)}
                placeholder="academics, campus-life"
              />
            </label>
          </div>
          <label>
            Title
            <input
              type="text"
              required
              minLength={3}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Concise, helpful title"
            />
          </label>
          <label>
            Body
            <textarea
              rows={3}
              required
              minLength={10}
              value={newBody}
              onChange={(e) => setNewBody(e.target.value)}
              placeholder="Share practical details, resources, or advice..."
            />
          </label>
          <button type="submit" disabled={submitting}>
            {submitting ? "Publishing..." : "Publish Post"}
          </button>
        </form>
      )}

      <div className="post-list">
        {loading && posts.length === 0 ? (
          <p className="muted">Loading Knowledge Hub posts...</p>
        ) : posts.length === 0 ? (
          <p className="muted">No posts match the current filters.</p>
        ) : (
          posts.map((post) => (
            <article key={post.id} className="post-item">
              <div className="post-meta">
                <span className="pill">{post.type}</span>
                <span className="muted">by {post.authorDisplayName ?? "Student"}</span>
              </div>
              <h3>{post.title}</h3>
              <p className="post-body">{post.body}</p>
              {editingPostId === post.id && (
                <form className="form" onSubmit={(e) => void handleSaveEdit(e, post.id)}>
                  <label>
                    Edit Title
                    <input
                      type="text"
                      required
                      minLength={3}
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                    />
                  </label>
                  <label>
                    Edit Body
                    <textarea
                      rows={3}
                      required
                      minLength={10}
                      value={editBody}
                      onChange={(e) => setEditBody(e.target.value)}
                    />
                  </label>
                  <div className="post-actions">
                    <button type="submit">Save Edit</button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setEditingPostId(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
              {post.topicTags.length > 0 && (
                <div className="tags">
                  {post.topicTags.map((tag) => (
                    <span key={tag} className="tag">
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
              <div className="post-actions">
                <span className="muted">{post.helpfulCount} helpful</span>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => void toggleComments(post.id)}
                >
                  {openCommentsPostId === post.id ? "Hide Comments" : "Comments"}
                </button>
                {accessToken && (
                  <>
                    {currentUserId && post.authorId === currentUserId && (
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => startEditing(post)}
                      >
                        Edit Post
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => void handleHelpful(post.id)}
                    >
                      {post.viewerHasHelpful ? "Marked Helpful" : "Helpful"}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => void handleBookmark(post.id)}
                    >
                      {post.viewerHasBookmarked ? "Bookmarked" : "Bookmark"}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => void handleReport(post.id)}
                    >
                      Report
                    </button>
                  </>
                )}
              </div>
              {openCommentsPostId === post.id && (
                <div className="sub-card">
                  {(commentsByPost[post.id] ?? []).length === 0 ? (
                    <p className="muted">No comments yet.</p>
                  ) : (
                    <div className="post-list">
                      {(commentsByPost[post.id] ?? []).map((comment) => (
                        <div key={comment.id} className="post-item">
                          <div className="post-meta">
                            <strong>{comment.authorDisplayName ?? "Student"}</strong>
                            {comment.isAccepted && <span className="pill">Accepted Answer</span>}
                          </div>
                          <p className="post-body">{comment.body}</p>
                          {accessToken && (
                            <div className="post-actions">
                              {post.type === "question" &&
                                currentUserId === post.authorId &&
                                !comment.isAccepted && (
                                  <button
                                    type="button"
                                    className="btn-secondary"
                                    onClick={() => void handleAcceptComment(post.id, comment.id)}
                                  >
                                    Accept Answer
                                  </button>
                                )}
                              {currentUserId === comment.authorId && (
                                <button
                                  type="button"
                                  className="btn-secondary"
                                  onClick={() => void handleDeleteComment(post.id, comment.id)}
                                >
                                  Delete Comment
                                </button>
                              )}
                              <button
                                type="button"
                                className="btn-secondary"
                                onClick={() => void handleReportComment(comment.id)}
                              >
                                Report
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {accessToken && (
                    <form className="form" onSubmit={(e) => void handleCreateComment(e, post.id)}>
                      <label>
                        Add Comment
                        <input
                          type="text"
                          required
                          minLength={2}
                          value={commentDraft}
                          onChange={(e) => setCommentDraft(e.target.value)}
                          placeholder="Write a helpful reply..."
                        />
                      </label>
                      <button type="submit">Post Comment</button>
                    </form>
                  )}
                </div>
              )}
            </article>
          ))
        )}
      </div>

      {hasMore && nextCursor && (
        <button
          type="button"
          className="btn-secondary load-more"
          disabled={loading}
          onClick={() => void loadPosts(nextCursor, true)}
        >
          {loading ? "Loading..." : "Load more posts"}
        </button>
      )}
    </section>
  );
}
