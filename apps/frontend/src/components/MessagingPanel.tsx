import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { io, type Socket } from "socket.io-client";
import {
  apiClient,
  type AcceptedConnectionItem,
  type ConversationItem,
  type MessageItem,
} from "../api/client";

interface MessagingPanelProps {
  accessToken: string;
  currentUserId: string;
  onNotify: (feedback: { kind: "success" | "error"; text: string }) => void;
}

export function MessagingPanel({ accessToken, currentUserId, onNotify }: MessagingPanelProps) {
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [connections, setConnections] = useState<AcceptedConnectionItem[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [messageText, setMessageText] = useState("");
  const [sending, setSending] = useState(false);
  const [typingByConv, setTypingByConv] = useState<Record<string, boolean>>({});
  const [onlineUsers, setOnlineUsers] = useState<Record<string, boolean>>({});

  const socketRef = useRef<Socket | null>(null);
  const lastSeenCursorRef = useRef<string | null>(null);
  const activeConvRef = useRef<string | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    activeConvRef.current = activeConversationId;
  }, [activeConversationId]);

  const loadConversations = useCallback(async () => {
    try {
      const [convRes, connRes] = await Promise.all([
        apiClient.listConversations(accessToken),
        apiClient.listConnections(accessToken),
      ]);
      setConversations(convRes.data);
      setConnections(connRes.data);
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to load conversations",
      });
    }
  }, [accessToken, onNotify]);

  const loadConversationMessages = useCallback(
    async (conversationId: string) => {
      try {
        const res = await apiClient.listMessages(accessToken, conversationId, { limit: 30 });
        const chronological = [...res.data].reverse();
        setMessages(chronological);
        lastSeenCursorRef.current =
          chronological.length > 0 ? chronological[chronological.length - 1]!.cursor : null;
        await apiClient.markConversationRead(accessToken, conversationId);
        void loadConversations();
      } catch (err) {
        onNotify({
          kind: "error",
          text: err instanceof Error ? err.message : "Failed to load messages",
        });
      }
    },
    [accessToken, loadConversations, onNotify],
  );

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (!activeConversationId) {
      setMessages([]);
      lastSeenCursorRef.current = null;
      return;
    }
    void loadConversationMessages(activeConversationId);
    socketRef.current?.emit("conversation:join", activeConversationId);
    return () => {
      socketRef.current?.emit("conversation:leave", activeConversationId);
    };
  }, [activeConversationId, loadConversationMessages]);

  useEffect(() => {
    const socket = io("/", {
      auth: { token: accessToken },
      autoConnect: true,
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      const activeId = activeConvRef.current;
      if (activeId) {
        socket.emit("conversation:join", activeId);
        if (lastSeenCursorRef.current) {
          void apiClient
            .listMessages(accessToken, activeId, {
              afterCursor: lastSeenCursorRef.current,
              limit: 50,
            })
            .then((res) => {
              if (res.data.length > 0) {
                setMessages((prev) => {
                  const existingIds = new Set(prev.map((m) => m.id));
                  const fresh = res.data.filter((m) => !existingIds.has(m.id));
                  const merged = [...prev, ...fresh];
                  lastSeenCursorRef.current = merged[merged.length - 1]?.cursor ?? null;
                  return merged;
                });
              }
            })
            .catch(() => undefined);
        }
      }
    });

    socket.on("message:new", (payload: { message: MessageItem }) => {
      const incoming = payload.message;
      if (incoming.conversationId === activeConvRef.current) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === incoming.id)) {
            return prev;
          }
          lastSeenCursorRef.current = incoming.cursor;
          return [...prev, incoming];
        });
      }
      void loadConversations();
    });

    socket.on("conversation:updated", () => {
      void loadConversations();
    });

    socket.on("typing:start", (payload: { conversationId: string; userId: string }) => {
      if (payload.userId !== currentUserId) {
        setTypingByConv((prev) => ({ ...prev, [payload.conversationId]: true }));
      }
    });

    socket.on("typing:stop", (payload: { conversationId: string; userId: string }) => {
      if (payload.userId !== currentUserId) {
        setTypingByConv((prev) => ({ ...prev, [payload.conversationId]: false }));
      }
    });

    socket.on("presence:update", (payload: { userId: string; online: boolean }) => {
      if (payload.userId !== currentUserId) {
        setOnlineUsers((prev) => ({ ...prev, [payload.userId]: payload.online }));
      }
    });

    return () => {
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
      }
      socket.disconnect();
      socketRef.current = null;
    };
  }, [accessToken, currentUserId, loadConversations]);

  async function handleStartConversation(participantId: string) {
    try {
      const res = await apiClient.createOrFindConversation(accessToken, participantId);
      setActiveConversationId(res.data.conversation.id);
      await loadConversations();
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not open conversation",
      });
    }
  }

  async function handleSendMessage(e: FormEvent) {
    e.preventDefault();
    if (!activeConversationId || !messageText.trim()) return;
    setSending(true);
    try {
      const clientMessageId =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`;
      const res = await apiClient.sendMessage(
        accessToken,
        activeConversationId,
        messageText.trim(),
        clientMessageId,
      );
      setMessageText("");
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
      }
      socketRef.current?.emit("typing:stop", activeConversationId);
      setMessages((prev) => {
        if (prev.some((m) => m.id === res.data.message.id)) {
          return prev;
        }
        lastSeenCursorRef.current = res.data.message.cursor;
        return [...prev, res.data.message];
      });
      void loadConversations();
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to send message",
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="card" aria-labelledby="messaging-heading">
      <div className="section-header">
        <div>
          <h2 id="messaging-heading">Messages</h2>
          <p className="muted">1:1 persisted conversations with live Socket.IO delivery.</p>
        </div>
      </div>

      {connections.length > 0 && (
        <div className="post-actions" style={{ marginBottom: "1rem" }}>
          <span className="muted">Start chat with connection:</span>
          {connections.map((conn) => (
            <button
              key={conn.connectionId}
              type="button"
              className="btn-secondary"
              onClick={() => void handleStartConversation(conn.peerUserId)}
            >
              {conn.profile?.displayName ?? conn.peerUserId}
            </button>
          ))}
        </div>
      )}

      <div className="row">
        <div>
          <h3>Conversations ({conversations.length})</h3>
          {conversations.length === 0 ? (
            <p className="muted">No conversations yet.</p>
          ) : (
            <div className="post-list">
              {conversations.map((conv) => {
                const peerId = conv.participantIds.find((id) => id !== currentUserId);
                const peerOnline = peerId ? onlineUsers[peerId] : false;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    className={`post-item ${activeConversationId === conv.id ? "tab-active" : ""}`}
                    style={{ textAlign: "left", cursor: "pointer" }}
                    onClick={() => setActiveConversationId(conv.id)}
                  >
                    <strong>
                      {conv.peerProfile?.displayName ?? "Student"}
                      {peerOnline ? " · Online" : ""}
                    </strong>
                    <span
                      className="muted"
                      style={activeConversationId === conv.id ? { color: "#e0f2fe" } : undefined}
                    >
                      {conv.lastMessage ? conv.lastMessage.body : "No messages yet"}
                    </span>
                    {conv.unreadCount > 0 && (
                      <span className="pill">{conv.unreadCount} unread</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <h3>Chat Thread</h3>
          {!activeConversationId ? (
            <p className="muted">Select a conversation or start one with a connection.</p>
          ) : (
            <div className="stack">
              <div className="post-list">
                {messages.length === 0 ? (
                  <p className="muted">No messages in this conversation yet.</p>
                ) : (
                  messages.map((msg) => (
                    <div key={msg.id} className="post-item">
                      <span className="muted">
                        {msg.senderId === currentUserId ? "You" : "Peer"}
                      </span>
                      <p className="post-body">{msg.body}</p>
                    </div>
                  ))
                )}
              </div>
              <form className="form" onSubmit={handleSendMessage}>
                {typingByConv[activeConversationId] && <p className="muted">Peer is typing...</p>}
                <label>
                  Message
                  <input
                    type="text"
                    required
                    value={messageText}
                    onChange={(e) => {
                      const next = e.target.value;
                      setMessageText(next);
                      if (!activeConversationId || !socketRef.current) return;
                      if (next.trim().length > 0) {
                        socketRef.current.emit("typing:start", activeConversationId);
                        if (typingTimerRef.current) {
                          clearTimeout(typingTimerRef.current);
                        }
                        typingTimerRef.current = setTimeout(() => {
                          socketRef.current?.emit("typing:stop", activeConversationId);
                        }, 1500);
                      } else {
                        socketRef.current.emit("typing:stop", activeConversationId);
                      }
                    }}
                    placeholder="Write a message..."
                  />
                </label>
                <button type="submit" disabled={sending}>
                  {sending ? "Sending..." : "Send"}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
