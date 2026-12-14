import { useCallback, useEffect, useState } from "react";
import {
  apiClient,
  type AcceptedConnectionItem,
  type BlockedUserItem,
  type ConnectionRequestItem,
  type StudentProfile,
} from "../api/client";

interface DiscoveryAndConnectionsProps {
  accessToken: string;
  onNotify: (feedback: { kind: "success" | "error"; text: string }) => void;
}

export function DiscoveryAndConnections({ accessToken, onNotify }: DiscoveryAndConnectionsProps) {
  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [incoming, setIncoming] = useState<ConnectionRequestItem[]>([]);
  const [outgoing, setOutgoing] = useState<ConnectionRequestItem[]>([]);
  const [connections, setConnections] = useState<AcceptedConnectionItem[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUserItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [filterInstitution, setFilterInstitution] = useState("");
  const [filterCity, setFilterCity] = useState("");
  const [filterInterest, setFilterInterest] = useState("");
  const [searchQ, setSearchQ] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [studentsRes, incomingRes, outgoingRes, connectionsRes, blocksResult] =
        await Promise.all([
          apiClient.discoverStudents(accessToken, {
            institutionId: filterInstitution.trim() || undefined,
            city: filterCity.trim() || undefined,
            interest: filterInterest.trim() || undefined,
            q: searchQ.trim() || undefined,
            limit: 12,
          }),
          apiClient.listIncomingRequests(accessToken),
          apiClient.listOutgoingRequests(accessToken),
          apiClient.listConnections(accessToken),
          apiClient.listBlockedUsers(accessToken).catch(() => null),
        ]);
      setStudents(studentsRes.data);
      setIncoming(incomingRes.data);
      setOutgoing(outgoingRes.data);
      setConnections(connectionsRes.data);
      if (Array.isArray(blocksResult?.data?.blocks)) {
        setBlockedUsers(blocksResult.data.blocks);
      }
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to load discovery and connections",
      });
    } finally {
      setLoading(false);
    }
  }, [accessToken, filterCity, filterInstitution, filterInterest, onNotify, searchQ]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleConnect(recipientId: string) {
    try {
      await apiClient.sendConnectionRequest(accessToken, recipientId);
      onNotify({ kind: "success", text: "Connection request sent." });
      await loadAll();
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not send request",
      });
    }
  }

  async function handleBlock(userId: string) {
    try {
      await apiClient.blockUser(accessToken, userId);
      onNotify({ kind: "success", text: "User blocked." });
      await loadAll();
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not block user",
      });
    }
  }

  async function handleAccept(requestId: string) {
    try {
      await apiClient.acceptConnectionRequest(accessToken, requestId);
      onNotify({ kind: "success", text: "Connection request accepted." });
      await loadAll();
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not accept request",
      });
    }
  }

  async function handleReject(requestId: string) {
    try {
      await apiClient.rejectConnectionRequest(accessToken, requestId);
      onNotify({ kind: "success", text: "Connection request rejected." });
      await loadAll();
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not reject request",
      });
    }
  }

  async function handleCancel(requestId: string) {
    try {
      await apiClient.cancelConnectionRequest(accessToken, requestId);
      onNotify({ kind: "success", text: "Connection request cancelled." });
      await loadAll();
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not cancel request",
      });
    }
  }

  async function handleUnblock(blockedUserId: string) {
    try {
      await apiClient.unblockUser(accessToken, blockedUserId);
      onNotify({ kind: "success", text: "User unblocked." });
      await loadAll();
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not unblock user",
      });
    }
  }

  const connectedIds = new Set(connections.map((c) => c.peerUserId));
  const outgoingIds = new Set(outgoing.map((r) => r.recipientId));
  const incomingIds = new Set(incoming.map((r) => r.requesterId));

  return (
    <section className="card" aria-labelledby="discovery-heading">
      <div className="section-header">
        <div>
          <h2 id="discovery-heading">Peer Discovery &amp; Connections</h2>
          <p className="muted">
            Find students by campus, city, or interests and manage connection requests.
          </p>
        </div>
      </div>

      <div className="filters">
        <label>
          Search
          <input
            type="search"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Name, course, campus..."
          />
        </label>
        <label>
          Institution
          <input
            type="text"
            value={filterInstitution}
            onChange={(e) => setFilterInstitution(e.target.value)}
            placeholder="iit-delhi"
          />
        </label>
        <label>
          City
          <input
            type="text"
            value={filterCity}
            onChange={(e) => setFilterCity(e.target.value)}
            placeholder="New Delhi"
          />
        </label>
        <label>
          Interest
          <input
            type="text"
            value={filterInterest}
            onChange={(e) => setFilterInterest(e.target.value)}
            placeholder="backend"
          />
        </label>
      </div>

      {loading && students.length === 0 ? (
        <p className="muted">Loading peers...</p>
      ) : (
        <div className="stack">
          <div>
            <h3>Discover Students</h3>
            {students.length === 0 ? (
              <p className="muted">No matching students found.</p>
            ) : (
              <div className="post-list">
                {students.map((student) => {
                  const isConnected = connectedIds.has(student.userId);
                  const isOutgoing = outgoingIds.has(student.userId);
                  const isIncoming = incomingIds.has(student.userId);
                  return (
                    <article key={student.id} className="post-item">
                      <div className="post-meta">
                        <strong>{student.displayName}</strong>
                        {student.institutionId && (
                          <span className="pill">{student.institutionId}</span>
                        )}
                        {student.city && <span className="muted">{student.city}</span>}
                      </div>
                      {(student.course || student.studyYear) && (
                        <p className="muted">
                          {[student.course, student.studyYear ? `Year ${student.studyYear}` : ""]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      )}
                      {student.interests.length > 0 && (
                        <div className="tags">
                          {student.interests.map((interest) => (
                            <span key={interest} className="tag">
                              #{interest}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="post-actions">
                        {isConnected ? (
                          <span className="muted">Connected</span>
                        ) : isOutgoing ? (
                          <span className="muted">Request pending</span>
                        ) : isIncoming ? (
                          <span className="muted">Sent you a request</span>
                        ) : (
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => void handleConnect(student.userId)}
                          >
                            Connect
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => void handleBlock(student.userId)}
                        >
                          Block
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          <div className="row">
            <div>
              <h3>Incoming Requests ({incoming.length})</h3>
              {incoming.length === 0 ? (
                <p className="muted">None</p>
              ) : (
                <div className="post-list">
                  {incoming.map((reqItem) => (
                    <div key={reqItem.id} className="post-item">
                      <strong>{reqItem.peerProfile?.displayName ?? reqItem.requesterId}</strong>
                      <div className="post-actions">
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => void handleAccept(reqItem.id)}
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => void handleReject(reqItem.id)}
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3>Outgoing Requests ({outgoing.length})</h3>
              {outgoing.length === 0 ? (
                <p className="muted">None</p>
              ) : (
                <div className="post-list">
                  {outgoing.map((reqItem) => (
                    <div key={reqItem.id} className="post-item">
                      <strong>{reqItem.peerProfile?.displayName ?? reqItem.recipientId}</strong>
                      <div className="post-actions">
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => void handleCancel(reqItem.id)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div>
            <h3>Accepted Connections ({connections.length})</h3>
            {connections.length === 0 ? (
              <p className="muted">No connections yet.</p>
            ) : (
              <div className="post-list">
                {connections.map((conn) => (
                  <div key={conn.connectionId} className="post-item">
                    <strong>{conn.profile?.displayName ?? conn.peerUserId}</strong>
                    {conn.profile?.city && <span className="muted">{conn.profile.city}</span>}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="sub-card">
            <h3>Blocked Users ({blockedUsers.length})</h3>
            {blockedUsers.length === 0 ? (
              <p className="muted">No blocked users.</p>
            ) : (
              <div className="post-list">
                {blockedUsers.map((blk) => (
                  <div key={blk.id} className="post-item">
                    <div className="post-meta">
                      <strong>User {blk.blockedUserId}</strong>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => void handleUnblock(blk.blockedUserId)}
                      >
                        Unblock
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
