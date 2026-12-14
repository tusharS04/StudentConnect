import { useCallback, useEffect, useState } from "react";
import {
  apiClient,
  type AuditLogItem,
  type FailedJobItem,
  type ModerationReportItem,
  type StudentVerification,
} from "../api/client";

interface AdminPanelProps {
  accessToken: string;
  onNotify: (feedback: { kind: "success" | "error"; text: string }) => void;
}

export function AdminPanel({ accessToken, onNotify }: AdminPanelProps) {
  const [reports, setReports] = useState<ModerationReportItem[]>([]);
  const [verifications, setVerifications] = useState<StudentVerification[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [failedJobs, setFailedJobs] = useState<FailedJobItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [reconciling, setReconciling] = useState(false);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [reportsRes, verificationsRes, logsRes, jobsRes] = await Promise.all([
        apiClient.listAdminReports(accessToken),
        apiClient.listAdminVerifications(accessToken),
        apiClient.listAdminAuditLogs(accessToken),
        apiClient.listFailedJobs(accessToken),
      ]);
      setReports(reportsRes.data);
      setVerifications(verificationsRes.data);
      setAuditLogs(logsRes.data);
      setFailedJobs(jobsRes.data);
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to load admin operations data",
      });
    } finally {
      setLoading(false);
    }
  }, [accessToken, onNotify]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  async function handleReviewReport(
    reportId: string,
    status: "resolved" | "dismissed",
    enforcement: "none" | "hide_target" | "remove_target" | "suspend_user",
  ) {
    try {
      await apiClient.reviewAdminReport(accessToken, reportId, {
        status,
        enforcement,
        resolutionNote: `Reviewed via Admin Ops Dashboard (${enforcement})`,
      });
      onNotify({ kind: "success", text: `Report ${status} (${enforcement}).` });
      await loadAdminData();
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to review report",
      });
    }
  }

  async function handleReviewVerification(userId: string, status: "verified" | "rejected") {
    try {
      await apiClient.reviewAdminVerification(accessToken, userId, {
        status,
        reviewNote:
          status === "verified"
            ? "Verified institutional document"
            : "Insufficient verification proof",
      });
      onNotify({ kind: "success", text: `Verification marked ${status}.` });
      await loadAdminData();
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to review verification",
      });
    }
  }

  async function handleReconcileOrders() {
    setReconciling(true);
    try {
      const res = await apiClient.reconcileOrders(accessToken, 15);
      onNotify({
        kind: "success",
        text: `Reconciled orders: ${res.data.checked} checked, ${res.data.paid} paid, ${res.data.failed} failed, ${res.data.unchanged} unchanged.`,
      });
      await loadAdminData();
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Order reconciliation failed",
      });
    } finally {
      setReconciling(false);
    }
  }

  return (
    <section className="card" aria-labelledby="admin-ops-heading">
      <div className="section-header">
        <div>
          <h2 id="admin-ops-heading">Admin Moderation &amp; Operations</h2>
          <p className="muted">
            Abuse reports, verification approvals, immutable audit logs, failed jobs, and order
            reconciliation.
          </p>
        </div>
        <div className="post-actions">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void handleReconcileOrders()}
            disabled={reconciling}
          >
            {reconciling ? "Reconciling..." : "Reconcile Stale Orders"}
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void loadAdminData()}
            disabled={loading}
          >
            Refresh
          </button>
        </div>
      </div>

      {loading && reports.length === 0 && verifications.length === 0 ? (
        <p className="muted">Loading admin queues...</p>
      ) : (
        <div className="stack">
          <div>
            <h3>Abuse Reports ({reports.length})</h3>
            {reports.length === 0 ? (
              <p className="muted">No reports in queue.</p>
            ) : (
              <div className="post-list">
                {reports.map((report) => (
                  <article key={report.id} className="post-item">
                    <div className="post-meta">
                      <span className="pill">{report.status}</span>
                      <strong>
                        {report.targetType}: {report.targetId}
                      </strong>
                      <span className="muted">{report.reason}</span>
                    </div>
                    {report.details && <p className="post-body">{report.details}</p>}
                    {report.status === "open" && (
                      <div className="post-actions">
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() =>
                            void handleReviewReport(report.id, "resolved", "hide_target")
                          }
                        >
                          Hide Target
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() =>
                            void handleReviewReport(report.id, "resolved", "remove_target")
                          }
                        >
                          Remove Target
                        </button>
                        <button
                          type="button"
                          className="btn-danger"
                          onClick={() =>
                            void handleReviewReport(report.id, "resolved", "suspend_user")
                          }
                        >
                          Suspend User
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => void handleReviewReport(report.id, "dismissed", "none")}
                        >
                          Dismiss
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>

          <div>
            <h3>Verification Submissions ({verifications.length})</h3>
            {verifications.length === 0 ? (
              <p className="muted">No verification submissions.</p>
            ) : (
              <div className="post-list">
                {verifications.map((item) => (
                  <article key={item.id} className="post-item">
                    <div className="post-meta">
                      <span className="pill">{item.status}</span>
                      <strong>User {item.userId}</strong>
                      <span className="muted">{item.institutionEmail || "No email"}</span>
                    </div>
                    {item.evidenceKey && (
                      <p className="muted">
                        Evidence Key: <code>{item.evidenceKey}</code>
                      </p>
                    )}
                    {item.status === "pending" && (
                      <div className="post-actions">
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => void handleReviewVerification(item.userId, "verified")}
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          className="btn-danger"
                          onClick={() => void handleReviewVerification(item.userId, "rejected")}
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>

          <div>
            <h3>Audit Logs ({auditLogs.length})</h3>
            {auditLogs.length === 0 ? (
              <p className="muted">No audit logs recorded yet.</p>
            ) : (
              <div className="post-list">
                {auditLogs.map((log) => (
                  <article key={log.id} className="post-item">
                    <div className="post-meta">
                      <span className="pill">{log.action}</span>
                      <span className="muted">
                        {log.targetType} {log.targetId} · Actor {log.actorId}
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>

          <div>
            <h3>Failed Background Jobs ({failedJobs.length})</h3>
            {failedJobs.length === 0 ? (
              <p className="muted">No dead-letter background jobs.</p>
            ) : (
              <div className="post-list">
                {failedJobs.map((job) => (
                  <article key={job.id} className="post-item">
                    <div className="post-meta">
                      <span className="pill">{job.jobName}</span>
                      <span className="muted">
                        Status: {job.status} · Attempts: {job.attemptsMade}
                      </span>
                    </div>
                    <p className="post-body">{job.errorMessage}</p>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
