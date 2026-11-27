import { NavLink } from "react-router-dom";
import { useAuthStore } from "../store/auth";
import { useSession } from "../hooks/useSession";

/* ── Icons (Heroicons outline style) ─────────────────── */
function IconCross() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
      <rect x="9" y="2" width="6" height="20" rx="1.5" />
      <rect x="2" y="9" width="20" height="6" rx="1.5" />
    </svg>
  );
}

function IconGrid() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" />
      <rect x="14" y="14" width="7" height="7" /><rect x="3" y="14" width="7" height="7" />
    </svg>
  );
}

function IconFolder() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" />
    </svg>
  );
}

function IconMonitor() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <line x1="8" y1="21" x2="16" y2="21" />
      <line x1="12" y1="17" x2="12" y2="21" />
    </svg>
  );
}

function IconStethoscope() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4.8 2.3A.3.3 0 105 2H4a2 2 0 00-2 2v5a6 6 0 006 6 6 6 0 006-6V4a2 2 0 00-2-2h-1a.2.2 0 10.3.3" />
      <path d="M8 15v1a6 6 0 006 6 6 6 0 006-6v-4" />
      <circle cx="20" cy="10" r="2" />
    </svg>
  );
}

function IconShield() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
}

function IconLogOut() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}

/* ── Helpers ─────────────────────────────────────────── */
function navClass({ isActive }: { isActive: boolean }) {
  return isActive ? "sidebar-link active" : "sidebar-link";
}

function getInitials(name?: string | null) {
  if (!name) return "?";
  return name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/* ── Component ───────────────────────────────────────── */
export default function Layout({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const { handleLogout } = useSession();

  const isAdmin = user?.role === "ADMIN";
  const isDoctor = user?.role === "DOCTOR";
  // Patients (and anyone who isn't a doctor/admin) own a personal medical record.
  const isPatient = !isAdmin && !isDoctor;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        {/* Logo */}
        <div className="sidebar-logo">
          <div className="sidebar-logo-mark">
            <IconCross />
          </div>
          <div className="sidebar-app-name">MedSecure</div>
          <div className="sidebar-app-tagline">Medical Records Platform</div>
        </div>

        {/* Navigation */}
        <nav className="sidebar-nav">
          {/* Admins only manage doctor approvals — nothing else is relevant to them. */}
          {isAdmin ? (
            <NavLink to="/admin/doctor-registrations" className={navClass}>
              <IconShield /> Doctor Approvals
            </NavLink>
          ) : (
            <>
              <NavLink to="/dashboard" className={navClass}>
                <IconGrid /> Dashboard
              </NavLink>
              {/* Medical Records is the patient's own record; doctors reach patient
                  files through the Doctor Dashboard instead. */}
              {isPatient && (
                <NavLink to="/records" className={navClass}>
                  <IconFolder /> Medical Records
                </NavLink>
              )}
              <NavLink to="/devices" className={navClass}>
                <IconMonitor /> My Devices
              </NavLink>
              {isDoctor && (
                <NavLink to="/doctor-dashboard" className={navClass}>
                  <IconStethoscope /> Doctor Dashboard
                </NavLink>
              )}
            </>
          )}
        </nav>

        {/* Footer — user info + sign out */}
        <div className="sidebar-footer">
          <div className="sidebar-user">
            <div className="sidebar-avatar">{getInitials(user?.displayName)}</div>
            <div className="sidebar-user-info">
              <div className="sidebar-user-name">{user?.displayName ?? "—"}</div>
              <div className="sidebar-user-role">{user?.role ?? ""}</div>
            </div>
          </div>
          <button className="sidebar-link" onClick={() => void handleLogout()}>
            <IconLogOut /> Sign out
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="page-wrapper">{children}</div>
    </div>
  );
}
