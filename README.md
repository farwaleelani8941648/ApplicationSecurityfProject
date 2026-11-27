# FolderSecure (Care Folder)

FolderSecure is a full-stack, end-to-end-encrypted **medical records platform**. Patients
hold an encrypted "care folder" (a `Record`) containing uploaded medical files; they can grant
read access to certified doctors per-device, and doctors can request file uploads/changes that
the patient must approve. Authentication is **passwordless** (WebAuthn / passkeys) and every API
call is **sender-constrained** with DPoP proof-of-possession tokens. Doctors carry a second
factor: an mTLS client certificate issued by an internal PKI (step-ca). All security-relevant
events are written to an **HMAC-chained, tamper-evident audit log** that is continuously verified.

The server never sees plaintext file content or the keys that decrypt it: files are encrypted in
the browser, and the per-record data-encryption key (DEK) is wrapped to each authorised device's
public key. The server stores only ciphertext blobs and encrypted metadata.

---

## Architecture overview

```
                         Internet / LAN  (browser)
                                  │
                                  │  HTTPS 443  (TLS, + mTLS for doctors)
                                  ▼
                         ┌──────────────────┐
                         │     Traefik v3   │  app.foldersecure.local → nginx
                         │  TLS termination │  api.foldersecure.local → backend (mTLS opt.)
                         └───────┬──────────┘
              ┌──────────────────┼─────────────────────┐
              ▼                  ▼                     (file provider: docker)
        ┌───────────┐     ┌────────────┐                     │
        │   nginx   │     │  backend   │                     ▼
        │  SPA +    │────▶│  Fastify 5 │            ┌──────────────────┐
        │ /api proxy│     │  (Node 22) │            │  socket-proxy    │ (read-only docker API)
        └─────┬─────┘     └─────┬──────┘            └──────────────────┘
              │                 │  ▲
   X-Accel    │      Prisma 6   │  │ step CLI (sign / revoke certs)
   (blobs)    │                 ▼  │
              │           ┌───────────┐        ┌────────────┐
              └──────────▶│ PostgreSQL│        │  step-ca   │  internal PKI / CA
        secure_storage    │    18     │        │  (mTLS)    │
        (encrypted blobs) └───────────┘        └────────────┘

  Log-integrity pipeline (separate `logs_network`):
        backend stdout ──▶ Alloy ──▶ verifier (HMAC check) ──▶ Loki ──▶ Grafana (alerts)
```

- **Two Docker networks**: `folder_secure_network` (app + PKI + DB) and `logs_network`
  (Loki/Grafana/verifier). The `alloy` collector is the only service bridging both.
- **Public surface** is Traefik (`:80`→`:443`). Everything else is internal; dev publishes some
  extra host ports for convenience (see [docs/networking.md](docs/security/networking.md)).

Full detail: [docs/architecture.md](docs/architecture.md).

---

## Tech stack

| Layer        | Technology                                                                              |
|--------------|-----------------------------------------------------------------------------------------|
| Backend      | Fastify 5, TypeScript (run natively via `tsx`/Node 22), Prisma 6, PostgreSQL 18, jose 6 |
| WebAuthn     | `@simplewebauthn/server` 13 (server), `@simplewebauthn/browser` 13 (client)             |
| Frontend     | React 19, Vite, Zustand 5, React Router 7, `node-forge` (CSR/P12), jose                 |
| Reverse proxy| Traefik v3 (TLS + mTLS), nginx (SPA + `/api` proxy + `X-Accel-Redirect` blob serving)   |
| PKI          | step-ca (smallstep) — internal root + intermediate CA, doctor client certs              |
| Logging      | Grafana Alloy → custom verifier → Loki → Grafana (HMAC-chain integrity)                 |
| Infra        | Docker Compose, `tecnativa/docker-socket-proxy`                                          |

---

## Prerequisites

- **Docker Engine 28+** and **Docker Compose v2** (Traefik v3 needs Docker API ≥ 1.40 — see
  Troubleshooting in [docs/getting-started.md](docs/getting-started.md)).
- **Node.js 22+** and **pnpm 9+** (`corepack enable` or `npm i -g pnpm`) — only for local CLI
  work (Prisma migrations, frontend/backend dev servers). Not required for `docker compose up`.

---

## Quick start

```bash
# 1. Clone
git clone <repo-url> secu-app-project
cd secu-app-project

# 2. Configure environment (edit the copied file — see the variable table in getting-started)
cp .env.example .env
$EDITOR .env          # set strong POSTGRES_PASSWORD, JWT_SECRET, LOG_HMAC_KEY, ADMIN_BOOTSTRAP_TOKEN

# 3. (browser access) map the Traefik hostnames to localhost
echo "127.0.0.1  api.foldersecure.local app.foldersecure.local" | sudo tee -a /etc/hosts

# 4. Build and run the whole stack
docker compose up --build
```

| Service  | URL                              | Notes                                    |
|----------|----------------------------------|------------------------------------------|
| Frontend | `https://app.foldersecure.local` | React SPA, served by nginx via Traefik   |
| API      | `https://api.foldersecure.local` | Fastify backend via Traefik (mTLS-aware) |
| Grafana  | `http://localhost:3200`          | Log-integrity dashboards & alerts        |
| step-ca  | `https://localhost:9000`         | Internal CA (health/PKI)                 |

The first backend boot runs DB migrations and seeds the bootstrap admin account. To enrol the
admin passkey, open `https://app.foldersecure.local/admin/setup` and use `ADMIN_EMAIL` +
`ADMIN_BOOTSTRAP_TOKEN`. See [docs/admin-bootstrap.md](docs/admin-bootstrap.md).

> Self-signed certs: the Traefik server certificate is issued by the internal step-ca, so your
> browser will warn on first visit. Trust it (dev) or import the root CA from the `stepca_data`
> volume. For local WebAuthn testing without TLS, run the database in Docker and start the backend
> and frontend as native dev servers — see [docs/getting-started.md](docs/getting-started.md).

---

## Documentation index

| Document | Contents |
|----------|----------|
| [docs/architecture.md](docs/architecture.md) | Service map, ports, data flows, Traefik routing, DB schema |
| [docs/getting-started.md](docs/getting-started.md) | Every env var, startup steps, health checks, troubleshooting, dev vs prod |
| [docs/admin-bootstrap.md](docs/admin-bootstrap.md) | First-admin creation, capabilities, credential rotation, bootstrapping order |
| [docs/security/README.md](docs/security/README.md) | Security model overview & index |
| [docs/security/authentication.md](docs/security/authentication.md) | WebAuthn + DPoP auth flow, tokens, middleware chain |
| [docs/security/zkp.md](docs/security/zkp.md) | Zero-knowledge proof status and the proof-of-possession mechanisms actually used |
| [docs/security/e2e-encryption.md](docs/security/e2e-encryption.md) | DEK model, key wrapping, AES-GCM, what the server can/can't read |
| [docs/security/sessions.md](docs/security/sessions.md) | Access/refresh token lifecycle, DPoP binding, revocation, replay |
| [docs/security/pki-mtls.md](docs/security/pki-mtls.md) | step-ca CA setup, doctor client certs, Traefik mTLS, rotation |
| [docs/security/hmac-logging.md](docs/security/hmac-logging.md) | Audit events, HMAC chaining, verifier, Loki/Grafana |
| [docs/security/networking.md](docs/security/networking.md) | Docker networks, exposure, headers, rate limiting, secrets |
