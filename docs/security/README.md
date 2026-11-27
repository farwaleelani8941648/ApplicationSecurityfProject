# Security documentation

FolderSecure is built around a small number of strong, layered guarantees. This index summarises
the security model and links to each detailed document. Everything here is derived from the code.

---

## Security model at a glance

| Property                     | Mechanism                                                                                      | Doc |
|------------------------------|------------------------------------------------------------------------------------------------|-----|
| **Passwordless auth**        | WebAuthn / passkeys — resident key + user verification required, single-use challenges          | [authentication.md](authentication.md) |
| **Sender-constrained tokens**| DPoP (RFC 9449): ES256 proof, `cnf.jkt` binding, DB-backed `jti` replay defence                 | [authentication.md](authentication.md), [sessions.md](sessions.md) |
| **Session management**       | 15-min access tokens (HS256), 7-day refresh tokens (hashed + DPoP-bound, rotated each refresh)  | [sessions.md](sessions.md) |
| **End-to-end encryption**    | Per-record AES-256-GCM DEK, wrapped per-device with RSA-OAEP-2048; files signed with ECDSA P-256| [e2e-encryption.md](e2e-encryption.md) |
| **Doctor second factor**     | mTLS client certificate from internal step-ca, verified per request + matched to DB serial      | [pki-mtls.md](pki-mtls.md) |
| **Tamper-evident audit**     | HMAC-SHA256 hash-chained log, persisted across restarts, continuously verified into Loki/Grafana| [hmac-logging.md](hmac-logging.md) |
| **Network isolation**        | Two Docker networks, read-only docker-socket proxy, security headers, rate limiting             | [networking.md](networking.md) |

---

## What the platform guarantees

- **Confidentiality:** the server stores only ciphertext and per-device-wrapped keys; it cannot
  derive plaintext file content, names, or metadata.
- **Authenticity:** every session is anchored to a non-extractable DPoP key (`cnf.jkt`), every
  doctor action additionally to a CA-issued mTLS certificate, and every file to an ECDSA signature.
- **Integrity & accountability:** all security-relevant actions are written to an HMAC-chained,
  continuously verified audit trail.

---

## Trust boundaries

1. **Browser ↔ server.** The server is treated as honest-but-curious for file content: it stores
   only ciphertext and wrapped keys, and authenticates clients via WebAuthn + DPoP. CSRF is moot
   because auth is header-based (`Authorization: DPoP …`), not cookies.
2. **Public ↔ internal.** Only Traefik is meant to be internet-facing; it terminates TLS and, for
   `api.foldersecure.local`, performs the doctor mTLS handshake. nginx strips any client-supplied
   `X-Forwarded-Tls-Client-Cert` so the cert header can only originate from Traefik.
3. **App plane ↔ observability plane.** Audit logs cross from `folder_secure_network` to
   `logs_network` only through Alloy; the verifier re-checks the HMAC chain before Loki ingest.
4. **Containers ↔ Docker daemon.** Traefik and Alloy never touch the raw socket — a GET-only
   `docker-socket-proxy` sits in front.

---

## Hardening highlights

WebAuthn ceremony hardening (resident key + UV, origin/RPID enforced, atomic single-use
challenges); DPoP done correctly (`typ`/`alg`/`jwk` validated, private-key rejection, `htm`/`htu` +
iat window + DB `jti` replay, `cnf.jkt` binding); DB-authoritative role/status on every request;
DPoP-bound, rotating refresh tokens; per-device wrapped-DEK E2E model with consistent
owner/appointment authorisation; mass-assignment-safe handlers (`additionalProperties:false`);
security headers (CSP/HSTS/frame-options) + nginx stripping of the forwarded client-cert header;
JWT algorithm allowlist with `iss`/`aud`; `execFile` (no shell) for all PKI/PKCS#12 calls;
serializable transaction on device revocation; a read-only Docker-socket proxy; persistent
HMAC audit-chain state; pinned TLS version + cipher suites; and a non-root, multi-stage Docker
build with no baked secrets and current, CVE-free dependencies.
