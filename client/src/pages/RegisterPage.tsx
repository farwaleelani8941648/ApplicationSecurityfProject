import { useNavigate, Link } from "react-router-dom";
import RegisterForm from "../components/RegisterForm";
import WebAuthnRegisterButton from "../components/WebAuthnRegisterButton";
import { useAuthStore } from "../store/auth";

function IconCross() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor">
      <rect x="9" y="2" width="6" height="20" rx="1.5" />
      <rect x="2" y="9" width="20" height="6" rx="1.5" />
    </svg>
  );
}

export default function RegisterPage() {
  const navigate = useNavigate();
  const pendingUserId = useAuthStore((s) => s.pendingUserId);

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-card-header">
          <div className="auth-logo-mark">
            <IconCross />
          </div>
          <div className="auth-card-title">Create account</div>
          <div className="auth-card-subtitle">
            {pendingUserId ? "Step 2 — Register your passkey" : "Step 1 — Enter your details"}
          </div>
        </div>

        <div className="auth-card-body">
          {pendingUserId ? (
            <WebAuthnRegisterButton onSuccess={() => navigate("/login")} />
          ) : (
            <RegisterForm />
          )}
        </div>

        <div className="auth-card-footer">
          <p>Are you a doctor? <Link to="/register/doctor">Doctor registration</Link></p>
          <p>Setting up admin? <Link to="/admin/setup">Admin setup</Link></p>
          <p>Already have an account? <Link to="/login">Sign in</Link></p>
        </div>
      </div>
    </div>
  );
}
