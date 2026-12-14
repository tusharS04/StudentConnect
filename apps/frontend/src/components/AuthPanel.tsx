import { useState, type FormEvent } from "react";
import { apiClient, type AuthUserSummary, type StudentProfile } from "../api/client";

type AuthTab = "login" | "register" | "recovery";

export interface AuthenticatedSession {
  accessToken: string;
  user: AuthUserSummary;
  profile: StudentProfile;
}

interface AuthPanelProps {
  onAuthenticated: (session: AuthenticatedSession, message: string) => void;
  onEmailVerified: (user: AuthUserSummary) => void;
  onNotify: (feedback: { kind: "success" | "error"; text: string }) => void;
}

export function AuthPanel({ onAuthenticated, onEmailVerified, onNotify }: AuthPanelProps) {
  const [tab, setTab] = useState<AuthTab>("login");
  const [submitting, setSubmitting] = useState(false);

  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regInstitution, setRegInstitution] = useState("");
  const [regCity, setRegCity] = useState("");

  const [verifyToken, setVerifyToken] = useState("");
  const [forgotEmail, setForgotEmail] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [resetPassword, setResetPassword] = useState("");

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiClient.login({ email: loginEmail, password: loginPassword });
      setLoginPassword("");
      onAuthenticated(res.data, `Signed in as ${res.data.user.email}`);
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Login failed",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiClient.register({
        displayName: regName,
        email: regEmail,
        password: regPassword,
        institutionId: regInstitution || undefined,
        city: regCity || undefined,
      });
      setRegPassword("");
      onAuthenticated(res.data, "Account created and signed in.");
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Registration failed",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyEmail(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiClient.verifyEmail(verifyToken);
      setVerifyToken("");
      onEmailVerified(res.data.user);
      onNotify({ kind: "success", text: "Email verified successfully." });
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Verification failed",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleForgotPassword(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiClient.forgotPassword(forgotEmail);
      onNotify({ kind: "success", text: res.data.message });
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Request failed",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetPassword(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiClient.resetPassword(resetToken, resetPassword);
      setResetToken("");
      setResetPassword("");
      onNotify({ kind: "success", text: res.data.message });
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Password reset failed",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="card" aria-label="Authentication">
      <div className="tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "login"}
          className={`tab ${tab === "login" ? "tab-active" : ""}`}
          onClick={() => setTab("login")}
        >
          Sign In
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "register"}
          className={`tab ${tab === "register" ? "tab-active" : ""}`}
          onClick={() => setTab("register")}
        >
          Create Account
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "recovery"}
          className={`tab ${tab === "recovery" ? "tab-active" : ""}`}
          onClick={() => setTab("recovery")}
        >
          Verify / Reset
        </button>
      </div>

      {tab === "login" && (
        <form className="form" onSubmit={handleLogin}>
          <label>
            Email
            <input
              type="email"
              required
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              placeholder="you@university.edu"
            />
          </label>
          <label>
            Password
            <input
              type="password"
              required
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
            />
          </label>
          <button type="submit" disabled={submitting}>
            {submitting ? "Signing in..." : "Sign In"}
          </button>
        </form>
      )}

      {tab === "register" && (
        <form className="form" onSubmit={handleRegister}>
          <label>
            Display Name
            <input
              type="text"
              required
              minLength={2}
              value={regName}
              onChange={(e) => setRegName(e.target.value)}
              placeholder="Aarav Sharma"
            />
          </label>
          <label>
            Email
            <input
              type="email"
              required
              value={regEmail}
              onChange={(e) => setRegEmail(e.target.value)}
              placeholder="aarav@university.edu"
            />
          </label>
          <label>
            Password
            <input
              type="password"
              required
              minLength={8}
              value={regPassword}
              onChange={(e) => setRegPassword(e.target.value)}
            />
          </label>
          <div className="row">
            <label>
              Institution (optional)
              <input
                type="text"
                value={regInstitution}
                onChange={(e) => setRegInstitution(e.target.value)}
                placeholder="IIT Delhi"
              />
            </label>
            <label>
              City (optional)
              <input
                type="text"
                value={regCity}
                onChange={(e) => setRegCity(e.target.value)}
                placeholder="New Delhi"
              />
            </label>
          </div>
          <button type="submit" disabled={submitting}>
            {submitting ? "Creating account..." : "Create Account"}
          </button>
        </form>
      )}

      {tab === "recovery" && (
        <div className="stack">
          <form className="form" onSubmit={handleVerifyEmail}>
            <h3>Verify Email</h3>
            <label>
              Verification Token
              <input
                type="text"
                required
                value={verifyToken}
                onChange={(e) => setVerifyToken(e.target.value)}
              />
            </label>
            <button type="submit" disabled={submitting}>
              Verify Email
            </button>
          </form>

          <form className="form" onSubmit={handleForgotPassword}>
            <h3>Forgot Password</h3>
            <label>
              Email
              <input
                type="email"
                required
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
              />
            </label>
            <button type="submit" disabled={submitting}>
              Send Reset Link
            </button>
          </form>

          <form className="form" onSubmit={handleResetPassword}>
            <h3>Reset Password</h3>
            <label>
              Reset Token
              <input
                type="text"
                required
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
              />
            </label>
            <label>
              New Password
              <input
                type="password"
                required
                minLength={8}
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
              />
            </label>
            <button type="submit" disabled={submitting}>
              Reset Password
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
