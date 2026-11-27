# Sessions

Session management is built on two JWTs — a short-lived **access token** and a longer-lived
**refresh token** — both **sender-constrained to a DPoP key**. This document covers their
structure, storage, lifetime, rotation, revocation, and replay defences.

Primary sources: [utils/jwt.ts](../../server/src/utils/jwt.ts),
[auth.handlers.ts](../../server/src/handlers/auth.handlers.ts),
[utils/token.ts](../../server/src/utils/token.ts),
[plugins/auth.ts](../../server/src/plugins/auth.ts),
[utils/dpop-replay.ts](../../server/src/utils/dpop-replay.ts), and the `RefreshToken` /
`DpopReplay` models in [schema.prisma](../../server/prisma/schema.prisma).

---

## 1. Token structure & storage

| | Access token | Refresh token |
|--|--------------|---------------|
| Algorithm | HS256 (`JWT_SECRET`) | HS256 (`JWT_SECRET`) |
| Lifetime | **900 s (15 min)** (`ACCESS_TOKEN_EXPIRES_IN`) | **7 days** (`REFRESH_TTL_MS`) |
| Claims | `sub, role, status, displayName, deviceId, hasActiveCertificate, cnf.jkt, iss, aud, iat, exp` | `sub, deviceId, iss, aud, iat, exp` |
| Sender constraint | `cnf.jkt` = DPoP key thumbprint | `refresh_tokens.dpop_jkt` column |
| Server-side state | none (stateless) | row in `refresh_tokens`: **SHA-256 hash** of the token, `dpop_jkt`, `fk_device`, `expires_at`, `revoked_at` |
| Client storage | in-memory (Zustand) | in-memory (Zustand) |

The refresh token's **plaintext is never stored** server-side — only `hashToken()` (SHA-256 hex,
[token.ts](../../server/src/utils/token.ts)). Neither token is placed in a cookie or browser
storage, so reloads end the session and there are no ambient credentials (CSRF-resistant).

---

## 2. Server-side session state

The only persisted session state is the `refresh_tokens` table; access tokens are fully stateless.
Authorization context (`request.auth`) is **re-derived per request** from the database, not cached
([auth.ts:113-144](../../server/src/plugins/auth.ts#L113-L144)) — the access token's `role`/`status`
claims are informational only.

`expires_at` gives an **absolute** 7-day cap on a session's refresh chain; there is **no sliding
idle timeout** independent of that. The access token's 15-min `exp` bounds how long a stale
role/status (if it weren't re-read) could persist — but since role/status come from the DB, the
practical staleness window is just the live device check.

---

## 3. Creation

A session pair is minted in [loginCompleteHandler](../../server/src/handlers/webauthn.handlers.ts#L830-L852)
after a successful WebAuthn assertion + DPoP proof:

```ts
const accessToken  = await signAccessToken({ ..., dpopJkt, hasActiveCertificate });
const refreshToken = await signRefreshToken({ userId, deviceId });
await prisma.refreshToken.create({
  data: { tokenHash: hashToken(refreshToken), fkDevice, dpopJkt, expiresAt: now + 7d },
});
```

The `dpopJkt` recorded on the row is the thumbprint of the **non-extractable** session DPoP key the
browser generated at login — this is what makes the refresh token sender-constrained.

---

## 4. Refresh (rotation)

`POST /api/auth/refresh` ([refreshHandler](../../server/src/handlers/auth.handlers.ts#L22-L153)),
rate-limited 10/min, requires a DPoP proof and performs:

1. `verifyDpopProof` → current proof `jkt`.
2. `jwtVerify` the refresh JWT (`HS256`, `iss`, `aud`).
3. Look up the row by `hashToken(refreshToken)`; reject if missing, revoked, expired, or the device
   is revoked.
4. **Sender-constraint check:** if the stored `dpopJkt` is set and ≠ the proof `jkt`, reject 401
   ("bound to a different DPoP key") — a stolen refresh token is unusable with an attacker's key.
5. Reject if the user's `status === "REJECTED"`.
6. **Rotate:** in one transaction, mark the old row `revokedAt` and create a new row bound to the
   presented `jkt`; issue a fresh access + refresh token.

This is single-use, rotating refresh: each refresh invalidates the prior refresh token.

---

## 5. Invalidation

| Trigger | Effect |
|---------|--------|
| **Logout** (`POST /api/auth/logout`) | Marks the refresh token row `revokedAt`; audit `USER_LOGOUT` ([logoutHandler](../../server/src/handlers/auth.handlers.ts#L157-L196)). Access token remains valid until its ≤15-min `exp`. |
| **Device revocation** (`DELETE /api/devices/:id`) | Serializable transaction sets the device `revokedAt`, revokes all its refresh tokens, and revokes its `permissions_access`. The next `authenticate` fails the live device check ([device.handlers.ts:90-206](../../server/src/handlers/device.handlers.ts#L90-L206)). |
| **Doctor demotion / rejection / share removal** | Re-read live from DB on the next request → access denied immediately (no waiting for token expiry). |
| **Refresh-token expiry** | 7-day absolute cap; expired rows are rejected. |
| **Account `REJECTED`** | Login and refresh both blocked. |

A user cannot revoke their **only** active device (prevents lockout,
[device.handlers.ts:128-133](../../server/src/handlers/device.handlers.ts#L128-L133)).

---

## 6. Concurrent sessions

Concurrency is **per device**: each device has its own passkey, its own DPoP key per login, and its
own refresh-token chain (`refresh_tokens.fk_device`). Multiple devices = multiple independent
sessions; there is no global "max sessions" cap and no forced single-session. A user lists and
revokes devices via `GET /api/devices/me` and `DELETE /api/devices/:deviceId`.

The login handler does not revoke prior sessions, so logging in again on the **same** device simply
adds another active refresh-token row for that device (older ones still valid until they expire or
the device is revoked).

---

## 7. Replay-attack mitigations

| Surface | Defence |
|---------|---------|
| DPoP proof replay | `jti` recorded in `dpop_replay` (120 s TTL) via a transaction that fails closed on the unique constraint; `iat` must be within ±60 s; `htm`/`htu` must match method+URL ([dpop.ts](../../server/src/utils/dpop.ts), [dpop-replay.ts](../../server/src/utils/dpop-replay.ts)). |
| Stolen access token | Useless without the matching DPoP private key (`cnf.jkt` binding) — the key is non-extractable in the browser. |
| Stolen refresh token | Useless without the same DPoP key (`refresh_tokens.dpop_jkt`); single-use rotation means a captured-then-reused token races a legitimate refresh. |
| WebAuthn assertion replay | Single-use challenge consumed atomically (`deleteMany … count === 1`); signature counter updated. |

---

## 8. Session binding

The session is bound to the **DPoP key** (`cnf.jkt` / `dpop_jkt`) and the **device** (`deviceId` +
live `revokedAt` check). For doctors there is an additional binding to a **valid mTLS client
certificate** matched by serial on every protected request ([pki-mtls.md](pki-mtls.md)). There is
**no IP binding and no device-fingerprint binding** — the DPoP private-key possession is the
cryptographic anchor instead.
