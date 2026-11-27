# Getting started

How to configure and run FolderSecure, every environment variable it reads, how to verify each
service is healthy, and the errors you are most likely to hit. Sources of truth:
[docker-compose.yml](../docker-compose.yml), [.env.example](../.env.example),
[server/src/app.ts](../server/src/app.ts), and the per-service handlers.

---

## 1. Environment variables

Copy the template and edit it:

```bash
cp .env.example .env
```

### Root `.env` (consumed by Docker Compose → backend, database, logging)

| Variable                  | Required | Default                              | What it does |
|---------------------------|----------|--------------------------------------|--------------|
| `POSTGRES_DB`             | Yes      | `folder_secure`                      | Database name created by the `postgres` container and used in `DATABASE_URL`. |
| `POSTGRES_USER`           | Yes      | `secure_admin`                       | PostgreSQL role. |
| `POSTGRES_PASSWORD`       | Yes      | *(change me)*                        | PostgreSQL password. **Rotate before any non-dev use.** |
| `API_PORT`                | Yes      | `3000`                               | Port Fastify listens on and the container/host publish. |
| `RP_ID`                   | Yes      | `app.foldersecure.local` (`localhost` in code default) | WebAuthn Relying Party ID — must equal the registrable domain the browser sees. |
| `RP_NAME`                 | Yes      | `SecuApp`                            | Human-readable RP name shown in the passkey prompt. |
| `RP_ORIGIN`              | Yes      | `https://app.foldersecure.local`     | Exact origin verified in `clientDataJSON`; also the CORS origin and DPoP `htu` scheme hint. |
| `JWT_SECRET`              | Yes      | *(hex)*                              | HS256 key for access/refresh tokens. **≥ 32 bytes** — `openssl rand -hex 32`. |
| `ADMIN_EMAIL`             | Yes      | `admin@foldersecure.local`           | Email of the auto-seeded bootstrap admin. |
| `ADMIN_DISPLAY_NAME`      | Yes      | `System Admin`                       | Display name of the bootstrap admin. |
| `ADMIN_BOOTSTRAP_TOKEN`   | Yes      | *(change me)*                        | One-time token to enrol the admin's first passkey at `/admin/setup`. |
| `LOG_HMAC_KEY`            | Yes      | *(change me)*                        | 32-byte **hex** HMAC key shared by backend and verifier for the audit chain. `openssl rand -hex 32`. |
| `GRAFANA_PASSWORD`        | No       | `change_me_grafana`                  | Grafana admin password (`GF_SECURITY_ADMIN_PASSWORD`). |
| `DATABASE_URL`            | Yes (CLI)| `postgresql://…@localhost:5432/…`    | Used only by the **host** Prisma CLI (`db:migrate`, `db:studio`). Inside Compose the backend builds its own URL pointing at `database:5432`. |
| `SECURE_STORAGE_DIR`      | No       | `/secure_storage` (compose)          | Absolute path for encrypted blob storage and the audit-chain state file. |
| `MAX_ENCRYPTED_FILE_BYTES`| No       | `200*1024*1024` (server) / `10485760` (.env example) | Max accepted encrypted upload size; nginx `client_max_body_size` must match (200m). |
| `STEP_CA_URL`             | No (compose-set) | `https://step-ca:9000`         | step-ca endpoint the backend calls to sign/revoke certs. |
| `STEP_CA_PROVISIONER_PASSWORD` | No (compose-set) | `password_pki_secure`     | Password for the step-ca `admin` provisioner. |
| `RATE_LIMIT_MAX`          | No       | `300`                                | Global requests/window ceiling ([app.ts:27](../server/src/app.ts#L27)). |
| `RATE_LIMIT_WINDOW`       | No       | `1 minute`                           | Global rate-limit window. |
| `SKIP_MTLS_CHECK`         | No       | unset                                | If `NODE_ENV=development` **and** this is `true`, doctor mTLS is skipped ([auth.ts:162](../server/src/plugins/auth.ts#L162)). Dev only. |

### Frontend env (`client/.env.development`, committed; `client/.env.example` for prod)

| Variable                 | Default                          | What it does |
|--------------------------|----------------------------------|--------------|
| `VITE_API_BASE_URL`      | `http://localhost:3000`          | Origin used to build the DPoP `htu` for non-mTLS calls; must match what the API server sees. |
| `VITE_MTLS_API_BASE_URL` | `https://api.foldersecure.local` | Base URL for routes that require the doctor mTLS handshake ([client.ts:10-12](../client/src/api/client.ts#L10-L12)). |

> Generate fresh secrets for any real deployment — `openssl rand -hex 32` for `JWT_SECRET` and
> `LOG_HMAC_KEY`, strong values for `POSTGRES_PASSWORD`, `ADMIN_BOOTSTRAP_TOKEN`,
> `STEP_CA_PROVISIONER_PASSWORD`, and `GRAFANA_PASSWORD` — and keep them in a secrets manager.

---

## 2. Start with Docker Compose

```bash
docker compose up --build
```

What happens on first boot:

1. `step-ca` initialises the CA and becomes healthy.
2. `storage-init` creates/owns `secure_storage` (UID 999) and fixes CA cert permissions.
3. `cert-export` copies the root/intermediate CA out of the CA volume.
4. `cert-init` issues the Traefik server cert for `app/api.foldersecure.local`.
5. `database` starts and passes `pg_isready`.
6. `backend` runs `prisma migrate deploy`, then `node dist/scripts/seed-admin.js` (bootstrap
   admin), then starts Fastify ([entrypoint.sh](../server/entrypoint.sh)).
7. `loki` → `verifier` → `alloy` → `grafana` come up for the log pipeline.

### Verify each service is healthy

```bash
docker compose ps                 # STATUS should be "healthy" / "Up" (init jobs show "Exited (0)")
```

| Service  | Health check                                                                 |
|----------|------------------------------------------------------------------------------|
| backend  | `curl -k https://api.foldersecure.local/health` → `{"status":"ok"}` (also internal `GET /health`) |
| database | compose healthcheck runs `pg_isready -U $POSTGRES_USER -d $POSTGRES_DB`       |
| loki     | `curl http://localhost:3100/ready` (internal) — compose probes `/ready`      |
| verifier | internal `GET :3101/health` → `{"status":"ok"}`                              |
| grafana  | open `http://localhost:3200` (login `admin` / `GRAFANA_PASSWORD`)            |
| traefik  | both hostnames resolve and serve over HTTPS (add them to `/etc/hosts`)        |

The init jobs (`cert-export`, `cert-init`, `storage-init`) are **expected to exit 0** — they are
one-shot, not long-running.

---

## 3. Development mode vs production

The shipped image runs with `NODE_ENV=production`. For iterative local development you typically
run the database in Docker and the app processes natively:

```bash
# 1. Start only the database
docker compose up database -d

# 2. Backend (migrations + dev server with watch)
cd server
pnpm install
pnpm db:migrate          # prisma migrate dev — needs DATABASE_URL → localhost:5432
pnpm dev                 # tsx watch src/app.ts

# 3. Frontend (separate terminal)
cd client
pnpm install
pnpm dev                 # Vite on http://localhost:5173
```

Notes:
- `pnpm db:generate` must be run after cloning or any schema change — the Prisma v6 generator
  outputs TypeScript to `server/src/generated/prisma/` (gitignored). The Docker build does this
  automatically ([server/Dockerfile](../server/Dockerfile)).
- In native dev, set `RP_ID=localhost`, `RP_ORIGIN=http://localhost:5173`, and
  `VITE_API_BASE_URL=http://localhost:3000`. For doctor flows that need mTLS you can set
  `NODE_ENV=development` + `SKIP_MTLS_CHECK=true` to bypass the client-cert check.
- This native-process setup (database in Docker, backend + frontend as dev servers) is the simplest
  way to exercise the full WebAuthn ceremony locally without TLS or Traefik.

---

## 4. Common startup errors

### Traefik: "client version 1.24 is too old"
Docker Engine 28+ rejects the old default API version. Use `traefik:v3` (latest stable v3.x) and
force a fresh pull: `docker compose pull traefik && docker compose up -d traefik`.

### PostgreSQL 18: "unused mount/volume" / `database-1 exited (1)`
PostgreSQL 18 expects the mount at `/var/lib/postgresql` (versioned subdirs inside), which is what
the compose file uses. A stale volume from an older layout fails — recreate it (dev-safe, destroys
data): `docker compose down && docker volume rm secu-app-project_pgdata && docker compose up -d`.

### Browser TLS warning on `app.foldersecure.local`
Expected: the Traefik cert is issued by the internal step-ca. Trust it for dev, or import the root
CA from the `stepca_data` volume (`/stepca_data/certs/root_ca.crt`).

### `mTLS client certificate required for doctors` (HTTP 403)
A doctor-role account is hitting an mTLS-guarded route without presenting a valid client cert over
the Traefik `api.foldersecure.local` path. Install the doctor `.p12` into the browser/OS keystore
(see [pki-mtls.md](security/pki-mtls.md)), or use `SKIP_MTLS_CHECK=true` in dev.

### Uploads fail with 413 / size mismatch
`MAX_ENCRYPTED_FILE_BYTES` (backend) and `client_max_body_size` (nginx, default `200m`) must agree;
the backend also rejects uploads whose streamed byte count or SHA-256 differs from the declared
metadata.

### Audit chain "disabled" warning in backend logs
`[audit-logger] LOG_HMAC_KEY not set` means `LOG_HMAC_KEY` is missing — set a 32-byte hex value
identical in the backend and verifier, or the HMAC chain (and Grafana integrity alerts) won't work.
See [hmac-logging.md](security/hmac-logging.md).
