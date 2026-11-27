# Authentication

FolderSecure is **passwordless**. Identity is proven with a WebAuthn passkey (resident key + user
verification), and every authenticated API call is **sender-constrained** with a DPoP
proof-of-possession token. This document traces the flow end-to-end from the actual code.

Primary sources: [webauthn.handlers.ts](../../server/src/handlers/webauthn.handlers.ts),
[auth.handlers.ts](../../server/src/handlers/auth.handlers.ts),
[plugins/auth.ts](../../server/src/plugins/auth.ts), [utils/dpop.ts](../../server/src/utils/dpop.ts),
[utils/jwt.ts](../../server/src/utils/jwt.ts), and the client crypto under
[client/src/crypto/](../../client/src/crypto/).

---

## 1. Supported mechanisms

| Mechanism                  | Where                                                                 | Notes |
|----------------------------|-----------------------------------------------------------------------|-------|
| **WebAuthn / passkeys**    | `@simplewebauthn/server` 13 / `@simplewebauthn/browser` 13            | Only login mechanism. Resident key + UV **required**. |
| **WebAuthn PRF extension** | registration/login options request `prf.eval.first = prfSalt`         | Derives the per-device key-wrapping key (see [e2e-encryption.md](e2e-encryption.md)). |
| **DPoP (RFC 9449)**        | every protected route + the token endpoints                          | ES256 proof, EC P-256, bound to the access token via `cnf.jkt`. |
| **mTLS (doctors only)**    | `requireMtls` preHandler                                              | Second factor for `DOCTOR` role (see [pki-mtls.md](pki-mtls.md)). |
| Passwords / OAuth2 / OIDC  | —                                                                     | **Not implemented — no corresponding code found.** |

---

## 2. Registration

There are three registration entry points, all rate-limited to 10/min
([webauthn.routes.ts](../../server/src/routes/webauthn.routes.ts)):

- `POST /api/auth/register` — self-service **patient**. Creates a `User` (`role=PATIENT`,
  `status=ACTIVE`) ([registerHandler](../../server/src/handlers/webauthn.handlers.ts#L66-L98)).
- `POST /api/auth/register/doctor` — **doctor** request. Creates a `User`
  (`role=DOCTOR`, `status=PENDING_DOCTOR_APPROVAL`) plus a `DoctorRegistrationRequest` carrying the
  browser-generated CSR ([registerDoctorHandler](../../server/src/handlers/webauthn.handlers.ts#L102-L166)).
  The account cannot log in to data routes until an admin approves it.
- `POST /api/auth/admin/bootstrap` — admin first-passkey enrolment (see
  [admin-bootstrap.md](../admin-bootstrap.md)).

After the account exists, the **passkey ceremony** attaches the first device:

1. `POST /api/auth/webauthn/register/options` — server generates options with a fresh 32-byte
   `prfSalt`, `residentKey:"required"`, `userVerification:"required"`, `attestationType:"none"`,
   and stores a single-use `REGISTRATION` `Challenge`
   ([registerOptionsHandler](../../server/src/handlers/webauthn.handlers.ts#L206-L293)). It refuses
   if the account already has a passkey (use *Add trusted device* instead).
2. The browser runs `navigator.credentials.create()`, evaluates the PRF, derives an AES-GCM wrap
   key (HKDF), generates the device's **RSA-OAEP-2048** and **ECDSA P-256** key pairs, and encrypts
   the two private keys with the wrap key ([keys/jwk.ts](../../client/src/crypto/jwk.ts)).
3. `POST /api/auth/webauthn/register/complete` — server validates the public JWKs
   ([crypto-validation.ts](../../server/src/utils/crypto-validation.ts)), verifies the attestation,
   and in **one transaction** consumes the challenge (`deleteMany … count === 1`), enforces "one
   passkey per account on initial registration", and creates the `WebAuthnCredential` + `Device`
   ([registerCompleteHandler](../../server/src/handlers/webauthn.handlers.ts#L297-L504)).

The server stores the passkey public key + counter + transports, the `prfSalt`, and the
**encrypted** RSA/signing private keys — never the plaintext private keys.

---

## 3. Login & token issuance

```mermaid
sequenceDiagram
    participant B as Browser
    participant API as backend
    B->>API: POST /api/auth/webauthn/login/options {email}
    Note over API: unknown email / no passkey → DECOY options (anti-enumeration)
    API-->>B: assertion options + prfSalts (per credential)
    Note over B: WebAuthn get() (UV); PRF → wrap key;<br/>generate session DPoP key pair (ES256, non-extractable)
    B->>API: POST /api/auth/webauthn/login/complete {email, credential}<br/>DPoP: <proof (htm=POST, htu=…/login/complete)>
    API->>API: verify assertion, bump signature counter (tx, single-use challenge)
    API->>API: verifyDpopProof → jkt
    API->>API: signAccessToken(cnf.jkt) + signRefreshToken; store RefreshToken(hash, dpopJkt)
    API-->>B: {accessToken, refreshToken, user, crypto: encrypted key material + prfSalt}
```

Key points in [loginCompleteHandler](../../server/src/handlers/webauthn.handlers.ts#L602-L882):

- The WebAuthn assertion is verified against the stored challenge, expected origin (`RP_ORIGIN`)
  and RPID (`RP_ID`); the signature counter is updated and the challenge consumed atomically.
- A **DPoP proof is required at login** (`htm=POST`, `htu` = the login URL). Its JWK thumbprint
  (`jkt`) is computed and embedded in the issued access token as `cnf.jkt`, binding the session to
  the browser's non-extractable DPoP private key.
- The response returns the device's **encrypted** RSA/signing private keys and `prfSalt`, so the
  client can re-derive the wrap key from a fresh PRF evaluation and decrypt its keys in memory.
- **Anti-enumeration:** unknown emails / accounts without a passkey receive a *decoy* options
  response shaped like a real one ([buildDecoyLoginOptions](../../server/src/handlers/webauthn.handlers.ts#L50-L62));
  `login/complete` returns a uniform `401` for unknown email or bad assertion. `REJECTED` accounts
  get an explicit `403`.

---

## 4. Token format, claims, signing, expiry

Tokens are JWTs signed with **HS256** using `JWT_SECRET`, with `iss=care-folder` and
`aud=care-folder-api` ([jwt.ts](../../server/src/utils/jwt.ts)).

**Access token** (`ACCESS_TOKEN_EXPIRES_IN = 900` s = 15 min):

| Claim            | Value                                                            |
|------------------|-----------------------------------------------------------------|
| `sub`            | user uid                                                         |
| `role`           | PATIENT / DOCTOR / ADMIN *(informational; authZ re-reads DB)*    |
| `status`         | ACTIVE / PENDING_DOCTOR_APPROVAL / REJECTED *(informational)*    |
| `displayName`    | user display name                                               |
| `deviceId`       | issuing device uid                                              |
| `hasActiveCertificate` | doctor convenience flag                                   |
| `cnf.jkt`        | **DPoP key thumbprint** — sender constraint                     |
| `iss` / `aud` / `iat` / `exp` | `care-folder` / `care-folder-api` / now / +15 min  |

**Refresh token** (7 days): minimal claims `{ sub, deviceId, iss, aud, iat, exp }`. Stored
server-side only as a **SHA-256 hash** with the issuing `dpopJkt` (see [sessions.md](sessions.md)).

> Token storage: tokens live in **client memory only** (Zustand store,
> [store/auth.ts](../../client/src/store/auth.ts)) — not in cookies, `localStorage`, or
> `sessionStorage`. There is therefore no persistent session across reloads, and the API is
> inherently CSRF-resistant (no ambient credentials).

---

## 5. DPoP verification (per request)

[verifyDpopProof](../../server/src/utils/dpop.ts#L84-L164) enforces, in order:

1. header `typ === "dpop+jwt"` and `alg === "ES256"`;
2. embedded `jwk` is `EC` / `P-256` and **contains no private `d`** component;
3. JWS signature verifies against that embedded public key;
4. `jti` present; `htm` equals the request method; `htu` equals the reconstructed absolute URL
   ([getHtu](../../server/src/utils/dpop.ts#L61-L81), which honours `X-Forwarded-Proto`/`RP_ORIGIN`);
5. `iat` within ±60 s clock tolerance ([validateIat](../../server/src/utils/dpop.ts#L49-L59));
6. `jti` not seen before — recorded with a 120 s TTL in the `dpop_replay` table via a transaction
   that fails closed on the unique-constraint violation
   ([dpop-replay.ts](../../server/src/utils/dpop-replay.ts)).

[verifyDpopBinding](../../server/src/utils/dpop.ts#L167-L181) additionally checks the proof's `jkt`
equals the access token's `cnf.jkt`. The client generates the DPoP key pair as **non-extractable**
([dpop.ts:13](../../client/src/crypto/dpop.ts#L13)) and creates a fresh proof per request
([client.ts](../../client/src/api/client.ts)).

---

## 6. Middleware chain & protected routes

The `authenticate` decorator ([auth.ts:28-145](../../server/src/plugins/auth.ts#L28-L145)) runs as a
`preHandler` on protected routes and, in order:

1. extracts the `Authorization: DPoP <token>` and the `DPoP:` proof header (401 if missing);
2. `jwtVerify` the access token with `{ algorithms:["HS256"], issuer, audience }`;
3. type-checks the payload claims;
4. `verifyDpopBinding` (proof validity + `cnf.jkt` match + replay);
5. loads the `Device` (`uid=deviceId, fkUser=sub, revokedAt:null`) **joined to the live User** and
   sets `request.auth` from the **database** `role`/`status`/`displayName` — so demotions,
   approvals, and rejections take effect immediately rather than lingering for the token lifetime.

The `requireMtls` decorator ([auth.ts:147-192](../../server/src/plugins/auth.ts#L147-L192)) runs
after `authenticate`; for `DOCTOR` accounts it decodes and verifies the
`X-Forwarded-Tls-Client-Cert` against the CA chain and matches its serial to an `ACTIVE`
`DoctorCertificate` (no-op for non-doctors). See [pki-mtls.md](pki-mtls.md).

| Route group                              | Guards                                  |
|------------------------------------------|-----------------------------------------|
| `/api/auth/*` (register, login, refresh, logout) | none (rate-limited 10/min); DPoP proof required where a token is minted |
| `/api/admin/*`                            | `authenticate` + handler `requireAdmin` |
| `/api/doctors/certificates*`              | `authenticate`                          |
| `/api/records/*`, `/api/files/*`, `/api/devices/*`, `/api/patients`, `/api/doctors*`, `/api/file-actions/*` | `authenticate` **+ `requireMtls`** |
| `/health`, `/docs`                        | none                                    |

Role/status are further narrowed inside handlers via `requireActiveAuth` / `requirePatient` /
`requireDoctor` / `requireAdmin`.

---

## 7. Session lifecycle (summary)

Creation → `login/complete` issues the pair. Validation → `authenticate` on each call. Refresh →
`POST /api/auth/refresh` rotates both tokens, requiring the **same DPoP key** the refresh token was
issued to. Invalidation → `POST /api/auth/logout` revokes the refresh token; device revocation
revokes all its refresh tokens + permissions; `REJECTED` status blocks refresh. Full detail and
concurrency/replay handling in [sessions.md](sessions.md).

> Tokens and decrypted keys live in client memory only, so a full page reload ends the session and
> requires re-login — a deliberate trade-off that keeps no credentials at rest in the browser.
