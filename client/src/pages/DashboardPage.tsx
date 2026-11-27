import { useNavigate } from "react-router-dom";
import { useAuthStore } from "../store/auth";

function IconFolder() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" />
    </svg>
  );
}
function IconMonitor() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <line x1="8" y1="21" x2="16" y2="21" /><line x1="12" y1="17" x2="12" y2="21" />
    </svg>
  );
}
function IconStethoscope() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4.8 2.3A.3.3 0 105 2H4a2 2 0 00-2 2v5a6 6 0 006 6 6 6 0 006-6V4a2 2 0 00-2-2h-1a.2.2 0 10.3.3" />
      <path d="M8 15v1a6 6 0 006 6 6 6 0 006-6v-4" />
      <circle cx="20" cy="10" r="2" />
    </svg>
  );
}
function IconShield() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
}

function statusBadge(status?: string | null) {
  if (!status) return <span className="badge badge-neutral">—</span>;
  const cls: Record<string, string> = {
    ACTIVE: "badge badge-success",
    PENDING_DOCTOR_APPROVAL: "badge badge-warning",
    PENDING: "badge badge-warning",
  };
  return <span className={cls[status] ?? "badge badge-neutral"}>{status.replace(/_/g, " ")}</span>;
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const isPendingDoctor = user?.status === "PENDING_DOCTOR_APPROVAL";
  const isDoctor = user?.role === "DOCTOR" || user?.role === "ADMIN";
  const isAdmin = user?.role === "ADMIN";

  return (
    <>
      <div className="page-header">
        <div className="page-header-info">
          <h1>Dashboard</h1>
          <div className="page-header-sub">Welcome back, {user?.displayName}</div>
        </div>
      </div>

      <div className="page-body">
        {isPendingDoctor && (
          <div className="alert alert-warning">
            Your doctor registration is waiting for admin approval. You can sign in, but medical
            records and doctor actions remain locked until approval.
          </div>
        )}

        <div className="stat-grid">
          <div className="stat-card">
            <div className="stat-label">Role</div>
            <div className="stat-value" style={{ fontSize: 16, paddingTop: 4 }}>
              {user?.role ?? "—"}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Status</div>
            <div style={{ paddingTop: 6 }}>{statusBadge(user?.status)}</div>
          </div>
        </div>

        {!isPendingDoctor && (
          <div className="action-grid">
            <button className="action-card" onClick={() => navigate("/records")}>
              <div className="action-card-icon action-card-icon-blue"><IconFolder /></div>
              <div className="action-card-label">Medical Records</div>
              <div className="action-card-desc">View and manage your encrypted files</div>
            </button>

            <button className="action-card" onClick={() => navigate("/devices")}>
              <div className="action-card-icon action-card-icon-teal"><IconMonitor /></div>
              <div className="action-card-label">My Devices</div>
              <div className="action-card-desc">Manage trusted devices and passkeys</div>
            </button>

            {isDoctor && (
              <button className="action-card" onClick={() => navigate("/doctor-dashboard")}>
                <div className="action-card-icon action-card-icon-green"><IconStethoscope /></div>
                <div className="action-card-label">Doctor Dashboard</div>
                <div className="action-card-desc">Access shared patient records</div>
              </button>
            )}

            {isAdmin && (
              <button className="action-card" onClick={() => navigate("/admin/doctor-registrations")}>
                <div className="action-card-icon action-card-icon-amber"><IconShield /></div>
                <div className="action-card-label">Doctor Approvals</div>
                <div className="action-card-desc">Review pending doctor registrations</div>
              </button>
            )}
          </div>
        )}

        <div className="card">
          <div className="card-header">
            <span className="card-title">Account</span>
          </div>
          <div className="card-body">
            <div className="info-list">
              <div className="info-row">
                <span className="info-label">Name</span>
                <span className="info-value">{user?.displayName ?? "—"}</span>
              </div>
              <div className="info-row">
                <span className="info-label">Role</span>
                <span className="info-value">{user?.role ?? "—"}</span>
              </div>
              <div className="info-row">
                <span className="info-label">Status</span>
                <span className="info-value">{statusBadge(user?.status)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
