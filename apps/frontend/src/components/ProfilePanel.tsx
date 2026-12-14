import { useEffect, useState, type FormEvent } from "react";
import {
  apiClient,
  type CityVisibility,
  type StudentProfile,
  type StudentVerification,
  type UserPreferences,
} from "../api/client";
import type { AuthenticatedSession } from "./AuthPanel";

interface ProfilePanelProps {
  session: AuthenticatedSession;
  onProfileUpdated: (profile: StudentProfile) => void;
  onSignedOut: () => void;
  onNotify: (feedback: { kind: "success" | "error"; text: string }) => void;
}

export function ProfilePanel({
  session,
  onProfileUpdated,
  onSignedOut,
  onNotify,
}: ProfilePanelProps) {
  const [displayName, setDisplayName] = useState(session.profile.displayName);
  const [institutionId, setInstitutionId] = useState(session.profile.institutionId);
  const [course, setCourse] = useState(session.profile.course);
  const [studyYear, setStudyYear] = useState(
    session.profile.studyYear !== null ? String(session.profile.studyYear) : "",
  );
  const [city, setCity] = useState(session.profile.city ?? "");
  const [cityVisibility, setCityVisibility] = useState<CityVisibility>(
    session.profile.visibility.city,
  );
  const [interestsText, setInterestsText] = useState(session.profile.interests.join(", "));
  const [bio, setBio] = useState(session.profile.bio);
  const [submitting, setSubmitting] = useState(false);

  const [prefs, setPrefs] = useState<UserPreferences>({
    showOnlineStatus: session.profile.preferences?.showOnlineStatus ?? true,
    readReceiptsEnabled: session.profile.preferences?.readReceiptsEnabled ?? true,
    emailNotificationsEnabled: session.profile.preferences?.emailNotificationsEnabled ?? true,
  });
  const [verification, setVerification] = useState<StudentVerification | null>(null);
  const [institutionEmail, setInstitutionEmail] = useState(session.user.email);
  const [evidenceKey, setEvidenceKey] = useState("");
  const [exportJson, setExportJson] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadExtras() {
      const [prefsRes, verRes] = await Promise.allSettled([
        apiClient.getMyPreferences(session.accessToken),
        apiClient.getMyVerification(session.accessToken),
      ]);
      if (!active) return;
      if (prefsRes.status === "fulfilled" && prefsRes.value?.data?.preferences) {
        setPrefs(prefsRes.value.data.preferences);
      }
      if (verRes.status === "fulfilled" && verRes.value?.data) {
        setVerification(verRes.value.data.verification ?? null);
      }
    }
    void loadExtras();
    return () => {
      active = false;
    };
  }, [session.accessToken]);

  async function handleProfileUpdate(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);

    const parsedYear = studyYear.trim() ? Number(studyYear) : null;
    const interests = interestsText
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    try {
      const res = await apiClient.updateMyProfile(session.accessToken, {
        displayName,
        institutionId,
        course,
        studyYear: parsedYear,
        city,
        interests,
        bio,
        visibility: { city: cityVisibility },
      });
      onProfileUpdated(res.data.profile);
      onNotify({ kind: "success", text: "Profile updated." });
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not update profile",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    setSubmitting(true);
    try {
      await apiClient.logout();
    } finally {
      setSubmitting(false);
      onSignedOut();
      onNotify({ kind: "success", text: "Signed out." });
    }
  }

  async function handlePreferencesSave(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiClient.updateMyPreferences(session.accessToken, prefs);
      setPrefs(res.data.preferences);
      onNotify({ kind: "success", text: "Privacy preferences saved." });
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not save preferences",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAllocateVerificationKey() {
    setSubmitting(true);
    try {
      const res = await apiClient.presignUpload(session.accessToken, {
        purpose: "verification_doc",
        mimeType: "application/pdf",
        fileExtension: "pdf",
        sizeBytes: 102400,
      });
      setEvidenceKey(res.data.upload.objectKey);
      onNotify({
        kind: "success",
        text: "Generated private verification storage key. Submit form when ready.",
      });
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not reserve verification upload key",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerificationSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiClient.submitVerification(session.accessToken, {
        evidenceKey,
        institutionEmail: institutionEmail.trim() || undefined,
      });
      setVerification(res.data.verification);
      onNotify({ kind: "success", text: "Student verification submitted for review." });
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not submit verification",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleExportData() {
    setSubmitting(true);
    try {
      const res = await apiClient.exportMyData(session.accessToken);
      setExportJson(JSON.stringify(res.data, null, 2));
      onNotify({ kind: "success", text: "Personal data export generated." });
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not export data",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteAccount() {
    if (!confirmDelete) return;
    setSubmitting(true);
    try {
      await apiClient.deleteMyAccount(session.accessToken);
      onSignedOut();
      onNotify({ kind: "success", text: "Account deleted and anonymized." });
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not delete account",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="card" aria-label="Student Profile">
      <div className="section-header">
        <div>
          <h2>My Student Profile</h2>
          <p className="muted">
            {session.user.email} ·{" "}
            {session.user.emailVerifiedAt ? "Email verified" : "Email unverified"} · Verification:{" "}
            {session.profile.verificationStatus}
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary"
          onClick={handleLogout}
          disabled={submitting}
        >
          Sign Out
        </button>
      </div>

      <form className="form" onSubmit={handleProfileUpdate}>
        <label>
          Display Name
          <input
            type="text"
            required
            minLength={2}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
        </label>
        <div className="row">
          <label>
            Institution
            <input
              type="text"
              value={institutionId}
              onChange={(e) => setInstitutionId(e.target.value)}
            />
          </label>
          <label>
            Course
            <input type="text" value={course} onChange={(e) => setCourse(e.target.value)} />
          </label>
        </div>
        <div className="row">
          <label>
            Study Year
            <input
              type="number"
              min={1}
              max={10}
              value={studyYear}
              onChange={(e) => setStudyYear(e.target.value)}
            />
          </label>
          <label>
            City
            <input type="text" value={city} onChange={(e) => setCity(e.target.value)} />
          </label>
          <label>
            City Visibility
            <select
              value={cityVisibility}
              onChange={(e) => setCityVisibility(e.target.value as CityVisibility)}
            >
              <option value="public">Public</option>
              <option value="connections">Connections only</option>
              <option value="private">Private</option>
            </select>
          </label>
        </div>
        <label>
          Interests (comma-separated)
          <input
            type="text"
            value={interestsText}
            onChange={(e) => setInterestsText(e.target.value)}
            placeholder="systems, housing, internships"
          />
        </label>
        <label>
          Bio
          <textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} />
        </label>
        <button type="submit" disabled={submitting}>
          {submitting ? "Saving..." : "Save Profile"}
        </button>
      </form>

      <div className="sub-card">
        <h3>Privacy Preferences</h3>
        <form className="form" onSubmit={handlePreferencesSave}>
          <div className="row">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={prefs.showOnlineStatus}
                onChange={(e) =>
                  setPrefs((prev) => ({ ...prev, showOnlineStatus: e.target.checked }))
                }
              />
              Show online presence
            </label>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={prefs.readReceiptsEnabled}
                onChange={(e) =>
                  setPrefs((prev) => ({ ...prev, readReceiptsEnabled: e.target.checked }))
                }
              />
              Send chat read receipts
            </label>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={prefs.emailNotificationsEnabled}
                onChange={(e) =>
                  setPrefs((prev) => ({ ...prev, emailNotificationsEnabled: e.target.checked }))
                }
              />
              Email notifications
            </label>
          </div>
          <button type="submit" className="btn-secondary" disabled={submitting}>
            Save Preferences
          </button>
        </form>
      </div>

      <div className="sub-card">
        <h3>Student Verification ({verification?.status ?? session.profile.verificationStatus})</h3>
        {verification?.reviewNote && (
          <p className="muted">Review note: {verification.reviewNote}</p>
        )}
        <form className="form" onSubmit={handleVerificationSubmit}>
          <div className="row">
            <label>
              Institution Email
              <input
                type="email"
                value={institutionEmail}
                onChange={(e) => setInstitutionEmail(e.target.value)}
              />
            </label>
            <label>
              Private Verification Key
              <input
                type="text"
                required
                minLength={10}
                value={evidenceKey}
                onChange={(e) => setEvidenceKey(e.target.value)}
                placeholder="private/verification_doc/..."
              />
            </label>
          </div>
          <div className="post-actions">
            <button
              type="button"
              className="btn-secondary"
              disabled={submitting}
              onClick={() => void handleAllocateVerificationKey()}
            >
              Generate Upload Key
            </button>
            <button type="submit" disabled={submitting}>
              Submit Verification
            </button>
          </div>
        </form>
      </div>

      <div className="sub-card">
        <h3>Data Export &amp; Account Lifecycle</h3>
        <div className="post-actions">
          <button
            type="button"
            className="btn-secondary"
            disabled={submitting}
            onClick={() => void handleExportData()}
          >
            Export My Data
          </button>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={confirmDelete}
              onChange={(e) => setConfirmDelete(e.target.checked)}
            />
            Confirm permanent deletion
          </label>
          <button
            type="button"
            className="btn-danger"
            disabled={submitting || !confirmDelete}
            onClick={() => void handleDeleteAccount()}
          >
            Delete Account
          </button>
        </div>
        {exportJson && (
          <pre className="code-box" aria-label="Exported personal data">
            {exportJson}
          </pre>
        )}
      </div>
    </section>
  );
}
