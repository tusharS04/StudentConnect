import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  BrowserRouter,
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { apiClient, type ApiSuccessEnvelope, type HealthData } from "./api/client";
import { AccommodationPanel } from "./components/AccommodationPanel";
import { AdminPanel } from "./components/AdminPanel";
import { AuthPanel, type AuthenticatedSession } from "./components/AuthPanel";
import { DiscoveryAndConnections } from "./components/DiscoveryAndConnections";
import { KnowledgeHub } from "./components/KnowledgeHub";
import { MarketplacePanel } from "./components/MarketplacePanel";
import { MessagingPanel } from "./components/MessagingPanel";
import { NotificationsPanel } from "./components/NotificationsPanel";
import { ProfilePanel } from "./components/ProfilePanel";

type ConnectionState =
  | { kind: "loading" }
  | { kind: "ready"; payload: ApiSuccessEnvelope<HealthData> }
  | { kind: "error"; message: string };

function AppContent() {
  const [health, setHealth] = useState<ConnectionState>({ kind: "loading" });
  const [session, setSession] = useState<AuthenticatedSession | null>(null);
  const [globalSearch, setGlobalSearch] = useState("");
  const navigate = useNavigate();
  const location = useLocation();
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );

  useEffect(() => {
    const controller = new AbortController();

    async function checkHealth() {
      try {
        const payload = await apiClient.getHealth(controller.signal);
        setHealth({ kind: "ready", payload });
      } catch (err) {
        if (controller.signal.aborted) {
          return;
        }
        const message = err instanceof Error ? err.message : "Unable to reach API";
        setHealth({ kind: "error", message });
      }
    }

    async function restoreSession() {
      try {
        const refreshed = await apiClient.refreshSession();
        if (controller.signal.aborted || !refreshed.data?.accessToken) {
          return;
        }
        const me = await apiClient.getMe(refreshed.data.accessToken);
        if (controller.signal.aborted || !me.data?.user || !me.data?.profile) {
          return;
        }
        setSession(
          (prev) =>
            prev ?? {
              accessToken: refreshed.data.accessToken,
              user: me.data.user,
              profile: me.data.profile,
            },
        );
      } catch {
        // No valid refresh session cookie; remain signed out cleanly.
      }
    }

    void checkHealth();
    void restoreSession();

    return () => {
      controller.abort();
    };
  }, []);

  const handleNotify = useCallback((next: { kind: "success" | "error"; text: string }) => {
    setFeedback(next);
  }, []);

  const authOrProfileNode = !session ? (
    <AuthPanel
      onAuthenticated={(nextSession, message) => {
        setSession(nextSession);
        setFeedback({ kind: "success", text: message });
      }}
      onEmailVerified={(user) => {
        setSession((prev) => (prev && prev.user.id === user.id ? { ...prev, user } : prev));
      }}
      onNotify={handleNotify}
    />
  ) : (
    <ProfilePanel
      session={session}
      onProfileUpdated={(profile) => {
        setSession((prev) => (prev ? { ...prev, profile } : prev));
      }}
      onSignedOut={() => setSession(null)}
      onNotify={handleNotify}
    />
  );

  const initials =
    session?.profile.displayName
      .split(" ")
      .map((part) => part[0])
      .join("")
      .slice(0, 2) || "SC";

  function handleGlobalSearch(event: FormEvent) {
    event.preventDefault();
    navigate("/knowledge");
  }

  return (
    <div className="app-shell">
      <header className="appbar">
        <h1 className="sr-only">StudentConnect</h1>
        <NavLink to="/" className="brand" aria-label="StudentConnect home">
          <span className="brand-mark">S</span>
          <span>StudentConnect</span>
        </NavLink>
        {session && (
          <form onSubmit={handleGlobalSearch} style={{ flex: 1, maxWidth: 500, display: "flex" }}>
            <input
              className="app-search"
              type="search"
              value={globalSearch}
              onChange={(event) => setGlobalSearch(event.target.value)}
              placeholder="Search people, guides, listings..."
              aria-label="Search StudentConnect"
            />
          </form>
        )}
        {session ? (
          <div className="bar-actions">
            <NavLink to="/notifications" className="icon-link" aria-label="Notifications">
              N
            </NavLink>
            <NavLink to="/messages" className="icon-link" aria-label="Messages">
              M
            </NavLink>
            <NavLink to="/account" className="profile-chip" aria-label="Open profile">
              <span className="avatar avatar-sm">{initials}</span>
              <span>{session.profile.displayName.split(" ")[0]}</span>
            </NavLink>
          </div>
        ) : (
          <NavLink to="/account" className="btn-secondary">
            Sign in
          </NavLink>
        )}
      </header>

      {!session && location.pathname === "/" ? (
        <>
          <div className="auth-layout">
            <section className="auth-intro" aria-label="StudentConnect introduction">
              <div className="eyebrow">Student community</div>
              <h1>Your campus life, connected.</h1>
              <p>
                Meet students, find practical advice, and make campus life easier in one trusted
                community.
              </p>
              <div className="feature-list">
                <div className="feature-line">
                  <span className="feature-icon">P</span>
                  <span>Find peers at your campus</span>
                </div>
                <div className="feature-line">
                  <span className="feature-icon">K</span>
                  <span>Share and save student guides</span>
                </div>
                <div className="feature-line">
                  <span className="feature-icon">H</span>
                  <span>Explore rooms and roommates</span>
                </div>
                <div className="feature-line">
                  <span className="feature-icon">M</span>
                  <span>Buy and sell student essentials</span>
                </div>
              </div>
              {health.kind === "ready" && (
                <dl className="status-grid" style={{ marginTop: 18 }}>
                  <div>
                    <dt>API</dt>
                    <dd>{health.payload.data.status}</dd>
                  </div>
                  <div>
                    <dt>Database</dt>
                    <dd>{health.payload.data.database}</dd>
                  </div>
                  <div>
                    <dt>Request</dt>
                    <dd>
                      <code>{health.payload.meta.requestId}</code>
                    </dd>
                  </div>
                </dl>
              )}
              {health.kind === "error" && (
                <p className="status-error" role="status" style={{ marginTop: 18 }}>
                  API unreachable: {health.message}
                </p>
              )}
            </section>
            <div className="auth-card-wrap">{authOrProfileNode}</div>
          </div>
          <div className="guest-previews">
            <KnowledgeHub
              accessToken={undefined}
              currentUserId={undefined}
              onNotify={handleNotify}
            />
            <MarketplacePanel
              accessToken={undefined}
              currentUserId={undefined}
              onNotify={handleNotify}
            />
            <AccommodationPanel
              accessToken={undefined}
              currentUserId={undefined}
              onNotify={handleNotify}
            />
          </div>
        </>
      ) : (
        <div className={session ? "app-layout with-right-rail" : "app-layout"}>
          <aside className="sidebar" aria-label="Primary sections">
            <div className="nav-label">Workspace</div>
            <NavLink
              to="/"
              end
              className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
            >
              <span className="nav-symbol">H</span> Home
            </NavLink>
            <NavLink
              to="/network"
              className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
            >
              <span className="nav-symbol">P</span> Discover students
            </NavLink>
            <NavLink
              to="/knowledge"
              className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
            >
              <span className="nav-symbol">K</span> Knowledge Hub
            </NavLink>
            <NavLink
              to="/marketplace"
              className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
            >
              <span className="nav-symbol">M</span> Marketplace
            </NavLink>
            <NavLink
              to="/accommodation"
              className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
            >
              <span className="nav-symbol">A</span> Accommodation
            </NavLink>
            <div className="nav-label">Your activity</div>
            <NavLink
              to="/messages"
              className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
            >
              <span className="nav-symbol">C</span> Messages
            </NavLink>
            <NavLink
              to="/notifications"
              className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
            >
              <span className="nav-symbol">N</span> Notifications
            </NavLink>
            <NavLink
              to="/account"
              className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
            >
              <span className="nav-symbol">U</span> My profile
            </NavLink>
            {session?.user.role === "admin" && (
              <NavLink
                to="/admin"
                className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
                aria-label="Admin Ops"
              >
                <span className="nav-symbol">S</span> Admin Ops
              </NavLink>
            )}
            {session && (
              <div className="sidebar-profile">
                <span className="avatar avatar-sm">{initials}</span>
                <div>
                  <strong>{session.profile.displayName}</strong>
                  <small>{session.profile.verificationStatus}</small>
                </div>
              </div>
            )}
          </aside>

          <main className="main-content">
            {feedback && (
              <div
                className={`alert ${feedback.kind === "error" ? "alert-error" : "alert-success"}`}
                role="alert"
              >
                {feedback.text}
              </div>
            )}
            <Routes>
              <Route
                path="/"
                element={
                  <div className="stack">
                    <section className="welcome">
                      <div>
                        <div className="eyebrow">Your campus community</div>
                        <h1>
                          Good morning, {session?.profile.displayName.split(" ")[0] ?? "Student"}
                        </h1>
                        <p>Find something useful for your day.</p>
                      </div>
                      <div className="welcome-mark">
                        Campus
                        <br />
                        workspace
                      </div>
                    </section>
                    <section>
                      <div className="section-header">
                        <h2>Jump back in</h2>
                        <span className="muted">Your key spaces</span>
                      </div>
                      <div className="quick-grid">
                        <NavLink to="/network" className="quick-card">
                          <span>P</span>
                          <strong>Find students</strong>
                          <span>Meet your campus</span>
                        </NavLink>
                        <NavLink to="/knowledge" className="quick-card">
                          <span>K</span>
                          <strong>Knowledge Hub</strong>
                          <span>Guides and answers</span>
                        </NavLink>
                        <NavLink to="/marketplace" className="quick-card">
                          <span>M</span>
                          <strong>Marketplace</strong>
                          <span>Student essentials</span>
                        </NavLink>
                        <NavLink to="/accommodation" className="quick-card">
                          <span>A</span>
                          <strong>Find a room</strong>
                          <span>Housing and roommates</span>
                        </NavLink>
                      </div>
                    </section>
                    {authOrProfileNode}
                    <KnowledgeHub
                      accessToken={session?.accessToken}
                      currentUserId={session?.user.id}
                      onNotify={handleNotify}
                    />
                    <MarketplacePanel
                      accessToken={session?.accessToken}
                      currentUserId={session?.user.id}
                      onNotify={handleNotify}
                    />
                    <AccommodationPanel
                      accessToken={session?.accessToken}
                      currentUserId={session?.user.id}
                      onNotify={handleNotify}
                    />
                    {session && (
                      <>
                        <MessagingPanel
                          accessToken={session.accessToken}
                          currentUserId={session.user.id}
                          onNotify={handleNotify}
                        />
                        <NotificationsPanel
                          accessToken={session.accessToken}
                          onNotify={handleNotify}
                        />
                        <DiscoveryAndConnections
                          accessToken={session.accessToken}
                          onNotify={handleNotify}
                        />
                        {session.user.role === "admin" && (
                          <AdminPanel accessToken={session.accessToken} onNotify={handleNotify} />
                        )}
                      </>
                    )}
                  </div>
                }
              />
              <Route
                path="/knowledge"
                element={
                  <KnowledgeHub
                    accessToken={session?.accessToken}
                    currentUserId={session?.user.id}
                    onNotify={handleNotify}
                  />
                }
              />
              <Route
                path="/marketplace"
                element={
                  <MarketplacePanel
                    accessToken={session?.accessToken}
                    currentUserId={session?.user.id}
                    onNotify={handleNotify}
                  />
                }
              />
              <Route
                path="/accommodation"
                element={
                  <AccommodationPanel
                    accessToken={session?.accessToken}
                    currentUserId={session?.user.id}
                    onNotify={handleNotify}
                  />
                }
              />
              <Route path="/account" element={authOrProfileNode} />
              <Route
                path="/messages"
                element={
                  session ? (
                    <MessagingPanel
                      accessToken={session.accessToken}
                      currentUserId={session.user.id}
                      onNotify={handleNotify}
                    />
                  ) : (
                    <Navigate to="/account" replace />
                  )
                }
              />
              <Route
                path="/notifications"
                element={
                  session ? (
                    <NotificationsPanel accessToken={session.accessToken} onNotify={handleNotify} />
                  ) : (
                    <Navigate to="/account" replace />
                  )
                }
              />
              <Route
                path="/network"
                element={
                  session ? (
                    <DiscoveryAndConnections
                      accessToken={session.accessToken}
                      onNotify={handleNotify}
                    />
                  ) : (
                    <Navigate to="/account" replace />
                  )
                }
              />
              <Route
                path="/admin"
                element={
                  session?.user.role === "admin" ? (
                    <AdminPanel accessToken={session.accessToken} onNotify={handleNotify} />
                  ) : (
                    <Navigate to="/" replace />
                  )
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
          {session && (
            <aside className="right-rail" aria-label="Activity summary">
              <section className="card rail-card">
                <h2>My profile</h2>
                <div className="rail-profile">
                  <span className="avatar">{initials}</span>
                  <div>
                    <strong>{session.profile.displayName}</strong>
                    <small>{session.profile.course || "Student"}</small>
                  </div>
                </div>
                <NavLink to="/account" className="btn-secondary">
                  Edit profile
                </NavLink>
              </section>
              <section className="card rail-card">
                <h2>Verification</h2>
                <div className="rail-status">
                  <span className="avatar avatar-sm">
                    {session.profile.verificationStatus === "verified" ? "V" : "?"}
                  </span>
                  <div>
                    <strong>{session.profile.verificationStatus}</strong>
                    <small>Account trust status</small>
                  </div>
                </div>
              </section>
            </aside>
          )}
        </div>
      )}
      {session && (
        <nav className="mobile-bottom" aria-label="Mobile primary sections">
          <NavLink to="/" end className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}>
            <span className="nav-symbol">H</span> Home
          </NavLink>
          <NavLink
            to="/network"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <span className="nav-symbol">P</span> Discover
          </NavLink>
          <NavLink
            to="/knowledge"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <span className="nav-symbol">K</span> Knowledge
          </NavLink>
          <NavLink
            to="/messages"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <span className="nav-symbol">C</span> Messages
          </NavLink>
          <NavLink
            to="/account"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <span className="nav-symbol">U</span> Profile
          </NavLink>
        </nav>
      )}
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AppContent />
    </BrowserRouter>
  );
}
