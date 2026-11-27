# Networking & edge security

Network topology, what is exposed vs internal, the reverse-proxy routing and middleware, the
configured security headers, rate limiting, and how secrets cross boundaries.

Primary sources: [docker-compose.yml](../../docker-compose.yml),
[nginx/nginx.conf](../../nginx/nginx.conf), [traefik/dynamic/mtls.yml](../../traefik/dynamic/mtls.yml),
[server/src/app.ts](../../server/src/app.ts), and the route configs under
[server/src/routes/](../../server/src/routes/).

---

## 1. Network topology

Two Docker bridge networks ([docker-compose.yml](../../docker-compose.yml#L282-L286)):

| Network | Services |
|---------|----------|
| `folder_secure_network` (app plane) | traefik, nginx, backend, database, step-ca, socket-proxy, cert-export, cert-init, storage-init, **alloy** |
| `logs_network` (observability plane) | loki, verifier, grafana, **alloy** |

`alloy` is the **only** service on both networks — it is the controlled bridge that carries audit
logs from the app plane into the observability plane. The database, step-ca, and verifier are never
reachable from the logs/app plane respectively except via their intended peers.

---

## 2. Public vs internal exposure

| Service | Host-published port | Intended exposure |
|---------|---------------------|-------------------|
| traefik | `80`, `443` | **Public** (the only intended internet-facing surface) |
| nginx | `8080` | Internal (Traefik routes to it on container `:80`); `8080` is a dev convenience |
| backend | `3000` | Internal (Traefik → container `:3000`); **publishing `3000` bypasses Traefik/mTLS** — dev only |
| database | `5432` | Internal; published for host Prisma CLI in dev — do **not** publish in prod |
| step-ca | `9000` | Internal CA; published for convenience — do **not** publish in prod |
| grafana | `3200` | Internal ops UI; restrict in prod |
| loki / verifier / alloy / socket-proxy / init jobs | none | Internal only |

In production the only published ports should be Traefik's `80`/`443`; the rest are dev
conveniences.

---

## 3. Traefik routing & middleware

Label-driven (Docker provider, `exposedbydefault=false`,
[docker-compose.yml](../../docker-compose.yml#L21-L48)):

- Entry points `web:80` and `websecure:443`; `web` redirects to `websecure`
  ([docker-compose.yml:31-32](../../docker-compose.yml#L31-L32)); `websecure` has `tls=true`.
- `frontend` router → `Host(app.foldersecure.local)` → nginx `:80` (default TLS).
- `backend` router → `Host(api.foldersecure.local)` → backend `:3000`, with
  `tls.options=mtls-doctors@file` and `middlewares=doctor-cert-info@file` (forwards the validated
  client cert). See [pki-mtls.md](pki-mtls.md).
- The Docker provider talks to the daemon **through the read-only `socket-proxy`**
  (`tcp://socket-proxy:2375`), never the raw socket.

> Rate limiting and IP allowlisting are **not** done at Traefik — rate limiting is in Fastify
> (below), and there is no IP allowlist middleware configured.

---

## 4. Security headers

Set by **nginx** for the SPA and inherited by `location /` and `location /api/`
([nginx.conf:17-25](../../nginx/nginx.conf#L17-L25)), applied with `always`:

| Header | Value |
|--------|-------|
| `Content-Security-Policy` | `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://api.foldersecure.local; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` |
| `X-Frame-Options` | `DENY` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `no-referrer` |
| `Permissions-Policy` | `geolocation=(), camera=(), microphone=()` |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` |

The CSP allows `connect-src` to the mTLS API origin and `blob:`/`data:` for in-browser file
decryption (Workers + object URLs). The internal blob location (`/internal/`) opts out of these and
sets only `X-Content-Type-Options` + `Cache-Control: no-store`.

TLS cipher/version pinning lives in [mtls.yml](../../traefik/dynamic/mtls.yml) (TLS 1.2 minimum,
explicit ECDHE-GCM/ChaCha20 suites); HSTS is set by nginx (above).

---

## 5. Rate limiting

`@fastify/rate-limit` with `trustProxy: true` so limits key on the **real client IP** from
`X-Forwarded-For`, not the proxy address ([app.ts:33](../../server/src/app.ts#L33),
[app.ts:63-66](../../server/src/app.ts#L63-L66)):

| Scope | Limit |
|-------|-------|
| Global default | `RATE_LIMIT_MAX` (300) per `RATE_LIMIT_WINDOW` (1 min) |
| `/api/auth/*` (register, login options/complete, doctor/admin bootstrap, refresh, logout) | **10 / min** per IP ([webauthn.routes.ts](../../server/src/routes/webauthn.routes.ts), [auth.routes.ts](../../server/src/routes/auth.routes.ts)) |

When deploying behind additional proxy hops, pin `trustProxy` to the proxy subnet / hop count so
the real client IP is taken from the trusted hop ([app.ts:30-32](../../server/src/app.ts#L30-L32)).

Upload size limits: `@fastify/multipart` caps at `MAX_ENCRYPTED_FILE_BYTES`, one file, 20 fields;
nginx `client_max_body_size 200m` must match.

---

## 6. Inter-service authentication on internal calls

| Call | Auth |
|------|------|
| backend → database | PostgreSQL user/password (`DATABASE_URL`) over `folder_secure_network` |
| backend → step-ca | step-ca `admin` provisioner password + CA-root-pinned TLS (`--root root_ca.crt`) |
| traefik/alloy → docker daemon | via read-only `socket-proxy` (GET-only endpoints); no auth, but no write/exec/secret access |
| alloy → verifier → loki | unauthenticated HTTP on the isolated `logs_network` (`auth_enabled: false` in Loki) |
| browser → backend | WebAuthn + DPoP (+ mTLS for doctors) — see [authentication.md](authentication.md) |

There is **no mutual service-to-service auth** on the internal HTTP hops within a network (loki,
verifier); isolation is provided by the Docker network boundary, not by credentials. CORS on the
backend is locked to `RP_ORIGIN` with `credentials: true` and an explicit method/header allowlist
([app.ts:35-40](../../server/src/app.ts#L35-L40)).

---

## 7. How secrets cross boundaries

- **Env-injected at deploy:** `JWT_SECRET`, `POSTGRES_PASSWORD`, `LOG_HMAC_KEY`,
  `STEP_CA_PROVISIONER_PASSWORD`, `ADMIN_BOOTSTRAP_TOKEN`, `GRAFANA_PASSWORD` flow from `.env` into
  containers via Compose `environment:`. `LOG_HMAC_KEY` is shared by backend and verifier (same key
  both sides of the chain).
- **CA material:** the step-ca password file lives inside the `stepca_data` volume; the backend
  mounts `stepca_data` **read-only** and writes the password to a temp file only for the lifetime of
  a `step` call, deleting it in `finally` ([pki.ts](../../server/src/utils/pki.ts)).
- **Never crosses to the browser:** `JWT_SECRET`, `LOG_HMAC_KEY`, DB/CA credentials. The browser
  only ever receives its own (encrypted) key material and tokens.
- **Encrypted blob volume:** `secure_storage` holds only E2E-encrypted ciphertext; it is mounted
  read-only into nginx for `X-Accel` serving and read-write into the backend.

---

## Production deployment notes

- Publish only Traefik's `80`/`443`; drop the dev-only host ports (`3000`, `5432`, `9000`, `3200`)
  so all traffic goes through the TLS/mTLS edge.
- Generate fresh values for every secret (`JWT_SECRET`, `LOG_HMAC_KEY`, `POSTGRES_PASSWORD`,
  `STEP_CA_PROVISIONER_PASSWORD`, `ADMIN_BOOTSTRAP_TOKEN`, `GRAFANA_PASSWORD`) and source them from a
  secrets manager rather than the env file.
- Pin `trustProxy` to the known proxy hop(s) so the per-IP rate limiter and audit client-IP keying
  use the real client address.
