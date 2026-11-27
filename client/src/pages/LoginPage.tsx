import { useNavigate, Link } from "react-router-dom";
import LoginForm from "../components/LoginForm";

function IconCross() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor">
      <rect x="9" y="2" width="6" height="20" rx="1.5" />
      <rect x="2" y="9" width="20" height="6" rx="1.5" />
    </svg>
  );
}

export default function LoginPage() {
  const navigate = useNavigate();

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-card-header">
          <div className="auth-logo-mark">
            <IconCross />
          </div>
          <div className="auth-card-title">MedSecure</div>
          <div className="auth-card-subtitle">Sign in to your account</div>
        </div>

        <div className="auth-card-body">
          <LoginForm onSuccess={() => navigate("/dashboard")} />
        </div>

        <div className="auth-card-footer">
          <p>No account yet? <Link to="/register">Create an account</Link></p>
          <p>Are you a doctor? <Link to="/register/doctor">Doctor registration</Link></p>
        </div>
      </div>
    </div>
  );
}
