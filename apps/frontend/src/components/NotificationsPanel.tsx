import { useCallback, useEffect, useState } from "react";
import { apiClient, type NotificationItem } from "../api/client";

interface NotificationsPanelProps {
  accessToken: string;
  onNotify: (feedback: { kind: "success" | "error"; text: string }) => void;
}

export function NotificationsPanel({ accessToken, onNotify }: NotificationsPanelProps) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.listNotifications(accessToken, unreadOnly);
      setItems(res.data);
      setUnreadCount(res.unreadCount ?? 0);
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to load notifications",
      });
    } finally {
      setLoading(false);
    }
  }, [accessToken, onNotify, unreadOnly]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  async function handleMarkRead(id: string) {
    try {
      await apiClient.markNotificationRead(accessToken, id);
      await loadNotifications();
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not mark notification read",
      });
    }
  }

  async function handleMarkAllRead() {
    try {
      await apiClient.markAllNotificationsRead(accessToken);
      await loadNotifications();
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not mark notifications read",
      });
    }
  }

  return (
    <section className="card" aria-labelledby="notifications-heading">
      <div className="section-header">
        <div>
          <h2 id="notifications-heading">Notifications ({unreadCount} unread)</h2>
          <p className="muted">Connection requests, acceptances, and account alerts.</p>
        </div>
        <div className="post-actions">
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={unreadOnly}
              onChange={(e) => setUnreadOnly(e.target.checked)}
            />
            Unread only
          </label>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void handleMarkAllRead()}
            disabled={unreadCount === 0}
          >
            Mark all read
          </button>
        </div>
      </div>

      {loading && items.length === 0 ? (
        <p className="muted">Loading notifications...</p>
      ) : items.length === 0 ? (
        <p className="muted">No notifications yet.</p>
      ) : (
        <div className="post-list">
          {items.map((item) => (
            <article key={item.id} className="post-item">
              <div className="post-meta">
                <span className="pill">{item.readAt ? "read" : "unread"}</span>
                <strong>{item.title}</strong>
              </div>
              <p className="post-body">{item.body}</p>
              {!item.readAt && (
                <div className="post-actions">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => void handleMarkRead(item.id)}
                  >
                    Mark read
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
