import { Link, useNavigate } from "react-router-dom";
import DoctorRegisterForm, {
  type DoctorRegistrationDraft,
} from "../components/DoctorRegisterForm";
import WebAuthnRegisterButton from "../components/WebAuthnRegisterButton";
import { useAuthStore } from "../store/auth";
import { useState } from "react";
import { createDoctorRegistration } from "../api/webauthn";
import { generateCsr } from "../crypto/csr";
import { savePrivateKey } from "../crypto/pki-storage";

function IconCross() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor">
      <rect x="9" y="2" width="6" height="20" rx="1.5" />
      <rect x="2" y="9" width="20" height="6" rx="1.5" />
    </svg>
  );
}

export default function DoctorRegisterPage() {
  const navigate = useNavigate();
  const pendingUserId = useAuthStore((s) => s.pendingUserId);
  const setPendingUserId = useAuthStore((s) => s.setPendingUserId);
  const [requestStatus, setRequestStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (draft: DoctorRegistrationDraft) => {
    setBusy(true);
    setError(null);
    setRequestStatus(null);
    try {
      const commonName = `${draft.firstName} ${draft.lastName}`;
      const { csrPem, privateKeyPem } = await generateCsr(commonName);

      const passphrase = window.prompt(
        "Set a passphrase to protect your certificate key in this browser. " +
          "You will need it later to download your .p12 certificate."
      );
      if (!passphrase) {
        throw new Error("A passphrase is required to protect your certificate key.");
      }

      const response = await createDoctorRegistration({
        email: draft.email,
        firstName: draft.firstName,
        lastName: draft.lastName,
        birthDate: draft.birthDate,
        organisation: draft.organisation,
        specialisation: draft.specialisation,
        csr: csrPem,
      });

      await savePrivateKey(response.userId, privateKeyPem, passphrase);
      setRequestStatus(response.status);
      setPendingUserId(response.userId);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card" style={{ maxWidth: 520 }}>
        <div className="auth-card-header">
          <div className="auth-logo-mark">
            <IconCross />
          </div>
          <div className="auth-card-title">Doctor registration</div>
          <div className="auth-card-subtitle">
            {pendingUserId ? "Step 2 — Register your passkey" : "Fill in your professional details"}
          </div>
        </div>

        <div className="auth-card-body">
          {pendingUserId ? (
            <div>
              {requestStatus && (
                <div className="alert alert-success mb-12">
                  Registration submitted — status: <strong>{requestStatus}</strong>. An admin will review your request.
                </div>
              )}
              <WebAuthnRegisterButton onSuccess={() => navigate("/login")} />
            </div>
          ) : (
            <div>
              {error && <div className="alert alert-error">{error}</div>}
              {busy && <div className="alert alert-info">Creating registration request…</div>}
              <DoctorRegisterForm busy={busy} onSubmit={(draft) => void handleSubmit(draft)} />
            </div>
          )}
        </div>

        <div className="auth-card-footer">
          <p>Registering as a patient instead? <Link to="/register">Patient registration</Link></p>
          <p>Already have an account? <Link to="/login">Sign in</Link></p>
        </div>
      </div>
    </div>
  );
}
