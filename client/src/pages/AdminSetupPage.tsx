import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { bootstrapAdmin } from "../api/webauthn";
import WebAuthnRegisterButton from "../components/WebAuthnRegisterButton";
import { useAuthStore } from "../store/auth";

function IconShield() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
}

export default function AdminSetupPage() {
  const navigate = useNavigate();
  const pendingUserId = useAuthStore((s) => s.pendingUserId);
  const setPendingUserId = useAuthStore((s) => s.setPendingUserId);
  const [email, setEmail] = useState("admin@foldersecure.local");
  const [bootstrapToken, setBootstrapToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await bootstrapAdmin(email, bootstrapToken);
      setPendingUserId(response.userId);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-card-header">
          <div className="auth-logo-mark">
            <IconShield />
          </div>
          <div className="auth-card-title">Admin setup</div>
          <div className="auth-card-subtitle">Bootstrap the administrator account</div>
        </div>

        <div className="auth-card-body">
          {pendingUserId ? (
            <div>
              <div className="alert alert-success mb-12">
                Bootstrap token accepted. Register a passkey for the admin account.
              </div>
              <WebAuthnRegisterButton onSuccess={() => navigate("/login")} />
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              <div className="form-group">
                <label className="form-label" htmlFor="admin-email">Admin email</label>
                <input
                  id="admin-email"
                  className="form-input"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="admin-token">Bootstrap token</label>
                <input
                  id="admin-token"
                  className="form-input"
                  type="password"
                  value={bootstrapToken}
                  onChange={(e) => setBootstrapToken(e.target.value)}
                  placeholder="Enter bootstrap token"
                  required
                />
              </div>

              {error && <div className="alert alert-error">{error}</div>}

              <button className="btn btn-primary btn-full btn-lg mt-8" type="submit" disabled={busy}>
                {busy ? "Verifying…" : "Start admin passkey setup"}
              </button>
            </form>
          )}
        </div>

        <div className="auth-card-footer">
          <p>Already configured? <Link to="/login">Sign in</Link></p>
        </div>
      </div>
    </div>
  );
}
