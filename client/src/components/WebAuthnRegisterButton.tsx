import { useState } from "react";
import { startRegistration } from "@simplewebauthn/browser";
import type { PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/browser";
import { getRegistrationOptions, completeRegistration } from "../api/webauthn";
import { useAuthStore } from "../store/auth";
import { deriveKeyFromPrf, generateCryptoMaterial } from "../crypto/keys";
import { base64urlToBuffer } from "../crypto/base64";

export default function WebAuthnRegisterButton({ onSuccess }: { onSuccess: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const pendingUserId = useAuthStore((s) => s.pendingUserId);

  const handleRegister = async () => {
    if (!pendingUserId) return;
    setError(null);
    setLoading(true);
    try {
      const { publicKey, prfSalt } = await getRegistrationOptions(pendingUserId);

      const opts = publicKey as PublicKeyCredentialCreationOptionsJSON & {
        extensions?: { prf?: { eval?: { first?: string } } };
      };
      if (opts.extensions?.prf?.eval?.first) {
        (opts.extensions.prf.eval as Record<string, unknown>).first =
          base64urlToBuffer(opts.extensions.prf.eval.first);
      }

      const credential = await startRegistration({ optionsJSON: opts });

      const prfOutput = (
        credential.clientExtensionResults as {
          prf?: { results?: { first?: ArrayBuffer } };
        }
      ).prf?.results?.first;

      if (!prfOutput) {
        throw new Error(
          "PRF extension returned no output — your authenticator may not support it"
        );
      }

      const encryptionKey = await deriveKeyFromPrf(prfOutput);
      const cryptoMaterial = await generateCryptoMaterial(encryptionKey);

      await completeRegistration({
        userId: pendingUserId,
        credential,
        ...cryptoMaterial,
        prfSalt,
        deviceName: navigator.userAgent.slice(0, 100),
      });
      onSuccess();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <div className="alert alert-info mb-12">
        Account created. Now register your passkey to secure your access.
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <button className="btn btn-primary btn-full btn-lg" onClick={handleRegister} disabled={loading}>
        {loading ? "Registering passkey…" : "Register passkey"}
      </button>
    </div>
  );
}
