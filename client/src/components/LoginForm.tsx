import { useState } from "react";
import { startAuthentication } from "@simplewebauthn/browser";
import type { PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import { getLoginOptions, completeLogin } from "../api/webauthn";
import { useAuthStore } from "../store/auth";
import { deriveKeyFromPrf, decryptJwk, importClientCryptoMaterial } from "../crypto/keys";
import { base64urlToBuffer } from "../crypto/base64";
import { generateDpopKeyPair, createDpopProof } from "../crypto/dpop";

const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ??
  (typeof window !== "undefined" ? window.location.origin : "");

export default function LoginForm({ onSuccess }: { onSuccess: () => void }) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const setAuth = useAuthStore((s) => s.setAuth);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const { publicKey, prfSalts } = await getLoginOptions(email);

      const opts = {
        ...(publicKey as PublicKeyCredentialRequestOptionsJSON),
        extensions: {
          prf: {
            evalByCredential: Object.fromEntries(
              Object.entries(prfSalts).map(([credId, salt]) => [
                credId,
                { first: base64urlToBuffer(salt) },
              ])
            ),
          },
        },
      } as PublicKeyCredentialRequestOptionsJSON;

      const credential = await startAuthentication({ optionsJSON: opts });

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

      const dpopKeyPair = await generateDpopKeyPair();
      const dpopProof = await createDpopProof(
        dpopKeyPair.privateKey,
        dpopKeyPair.publicKeyJwk,
        "POST",
        API_BASE_URL + "/api/auth/webauthn/login/complete"
      );
      const result = await completeLogin({ email, credential }, dpopProof);

      const decryptionKey = await deriveKeyFromPrf(prfOutput);
      let prfDecryptionOk = false;
      let cryptoMaterial: Awaited<ReturnType<typeof importClientCryptoMaterial>> | null = null;
      try {
        const [rsaPrivateJwk, signingPrivateJwk] = await Promise.all([
          decryptJwk(result.crypto.encryptedRsaPrivateKey, decryptionKey),
          decryptJwk(result.crypto.encryptedSigningKey, decryptionKey),
        ]);
        cryptoMaterial = await importClientCryptoMaterial({
          rsaPrivateJwk,
          signingPrivateJwk,
          rsaPublicJwk: result.crypto.rsaPublicKeyJwk as JsonWebKey,
          signingPublicJwk: result.crypto.signingPublicKeyJwk as JsonWebKey,
        });
        prfDecryptionOk = true;
      } catch {
        console.warn("PRF key decryption failed — keys may have been registered without real PRF");
      }

      setAuth(result.user, result.accessToken, result.refreshToken, prfDecryptionOk, cryptoMaterial, dpopKeyPair);
      onSuccess();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <div className="form-group">
        <label className="form-label" htmlFor="login-email">Email address</label>
        <input
          id="login-email"
          className="form-input"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          required
        />
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <button className="btn btn-primary btn-full btn-lg mt-8" type="submit" disabled={loading}>
        {loading ? "Authenticating…" : "Sign in with passkey"}
      </button>
    </form>
  );
}
