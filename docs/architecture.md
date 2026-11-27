# Architecture

This document maps every service, how they communicate, the main data flows, the infrastructure
layer (Traefik / nginx / step-ca), and the database schema. It is derived directly from
[docker-compose.yml](../docker-compose.yml), the Fastify source under [server/src/](../server/src/),
and [server/prisma/schema.prisma](../server/prisma/schema.prisma).

---

## 1. Service map

| Service        | Image / build                              | Responsibility                                                                 |
|----------------|--------------------------------------------|--------------------------------------------------------------------------------|
| `traefik`      | `traefik:v3`                               | Public entrypoint, TLS termination, routing, optional mTLS for doctor routes   |
| `nginx`        | `nginx:alpine`                             | Serves the React SPA, proxies `/api/`, serves encrypted blobs via `X-Accel`    |
| `backend`      | build `./server` (Fastify 5 / Node 22)     | REST API, WebAuthn, DPoP, record/file/sharing logic, audit logging, PKI calls  |
| `database`     | `postgres:18-alpine`                       | Primary datastore (all relational data — see schema below)                     |
| `step-ca`      | `smallstep/step-ca`                        | Internal CA: issues the Traefik server cert and doctor client certificates     |
| `cert-export`  | `alpine:3` (one-shot)                       | Copies `root_ca.crt` / `intermediate_ca.crt` out of the CA volume to `step-ca/certs` |
| `cert-init`    | `smallstep/step-cli` (one-shot)             | Issues the Traefik server cert for `app/api.foldersecure.local`                |
| `storage-init` | `alpine:3` (one-shot)                       | Creates `secure_storage`, chowns it to UID/GID 999, fixes CA cert permissions  |
| `socket-proxy` | `tecnativa/docker-socket-proxy`             | Read-only Docker API gateway (GET-only) for Traefik and Alloy                  |
| `loki`         | `grafana/loki:3.5.0`                        | Log store for the audit/integrity pipeline                                     |
| `verifier`     | build `./logging/verifier` (Express)        | HMAC-chain verifier **and** transparent Loki push-proxy (port 3101)            |
| `alloy`        | `grafana/alloy:latest`                      | Scrapes the backend container's stdout logs, forwards to the verifier          |
| `grafana`      | `grafana/grafana:11.6.0`                    | Dashboards + alerting on log integrity (port 3200)                             |

One-shot dependency order at startup: `step-ca` (healthy) → `storage-init` → `cert-export` →
`cert-init` → `traefik`; `backend` waits on `database`, `step-ca`, and `storage-init`.

---

## 2. Networks, ports & inter-service communication

Two bridge networks are defined in [docker-compose.yml](../docker-compose.yml#L282-L286):

- **`folder_secure_network`** — application plane: traefik, nginx, backend, database, step-ca,
  socket-proxy, the init jobs, and alloy.
- **`logs_network`** — observability plane: loki, verifier, grafana, and alloy.
- **`alloy`** is attached to **both** networks; it is the only bridge between them.

| From → To                 | Protocol / address                              | Purpose                                  |
|---------------------------|-------------------------------------------------|------------------------------------------|
| Browser → traefik         | HTTPS `:443` (HTTP `:80` present, no redirect)   | All public traffic                       |
| traefik → nginx           | HTTP, container port `80`                        | `Host(app.foldersecure.local)`           |
| traefik → backend         | HTTP, container port `3000`                       | `Host(api.foldersecure.local)` + mTLS    |
| nginx → backend           | HTTP `backend:3000` (re-resolved via Docker DNS) | `/api/*` reverse proxy                    |
| backend → database        | PostgreSQL `database:5432`                        | Prisma client                            |
| backend → step-ca         | HTTPS `step-ca:9000` via `step` CLI (`execFile`) | Sign / revoke doctor certificates        |
| traefik → socket-proxy    | TCP `socket-proxy:2375`                           | Docker provider (container discovery)    |
| alloy → socket-proxy      | TCP `socket-proxy:2375`                           | Discover & read backend container logs   |
| alloy → verifier          | HTTP `verifier:3101/loki/api/v1/push`            | Forward parsed logs                       |
| verifier → loki           | HTTP `loki:3100`                                  | Push logs + query for HMAC verification  |
| grafana → loki            | HTTP `loki:3100`                                  | Dashboards & alert queries               |

**Host-published ports** (from `docker-compose.yml`): `80`/`443` (traefik), `5432` (database),
`9000` (step-ca), `3000` (backend — direct, bypasses Traefik), `8080` (nginx), `3200` (grafana).
Publishing the database/CA/backend ports is a **dev convenience**; see
[networking.md](security/networking.md) for production guidance.

There is **no gRPC and no message queue** in this system — all inter-service calls are HTTP(S),
PostgreSQL wire protocol, or the local `step`/`openssl` CLIs invoked via `execFile`.

---

## 3. Main data flows

### 3.1 Registration → first device → login (passwordless)

```mermaid
sequenceDiagram
    participant B as Browser (SPA)
    participant API as Fastify backend
    participant DB as PostgreSQL
    B->>API: POST /api/auth/register {email, displayName}
    API->>DB: create User (status ACTIVE / PENDING for doctors)
    API-->>B: 201 {userId}
    B->>API: POST /api/auth/webauthn/register/options {userId}
    API->>DB: store Challenge (REGISTRATION) + prfSalt
    API-->>B: PublicKeyCredentialCreationOptions + prf eval salt
    Note over B: WebAuthn create(); PRF output → HKDF → AES-GCM wrap key.<br/>Generate RSA-OAEP & ECDSA device keys, encrypt private keys.
    B->>API: POST /api/auth/webauthn/register/complete {credential, public JWKs, encrypted priv keys, prfSalt}
    API->>DB: verify, create WebAuthnCredential + Device (tx, single-use challenge)
    API-->>B: 201 REGISTERED
    B->>API: POST /api/auth/webauthn/login/options {email}
    API-->>B: assertion options + prfSalts
    Note over B: WebAuthn get() with PRF; derive wrap key; generate DPoP key pair (ES256, non-extractable)
    B->>API: POST /api/auth/webauthn/login/complete {credential} + DPoP proof
    API->>DB: verify assertion, bump counter, store RefreshToken (hash + dpopJkt)
    API-->>B: accessToken (DPoP, cnf.jkt) + refreshToken + encrypted key material
```

### 3.2 Patient uploads an encrypted file

```mermaid
sequenceDiagram
    participant B as Browser
    participant API as backend
    participant FS as secure_storage volume
    participant DB as PostgreSQL
    Note over B: AES-256-GCM encrypt file with record DEK;<br/>ECDSA-sign canonical metadata with device signing key
    B->>API: POST /api/records/:id/files (multipart: ciphertext + encrypted metadata + iv + contentHash + signature)<br/>Authorization: DPoP <token>, DPoP: <proof>
    API->>API: authenticate + requireMtls; verify owner access
    API->>FS: stream ciphertext to disk, compute SHA-256 on the fly
    API->>API: reject if size/hash != declared metadata
    API->>DB: create Files row (storageKey, iv, contentHash, signature, signerDevice)
    API->>API: audit FILE_UPLOADED (SUCCESS)
    API-->>B: 201 file metadata
```

### 3.3 Doctor sharing & file-action approval

A patient shares a record by wrapping the DEK to **every active device** of the chosen doctor
(`createRecordShareHandler`), creating an `APPROVED` `DoctorAppointment` + per-device
`PermissionsAccess`. A doctor cannot mutate files directly: uploads/replaces/deletes are staged as
`FileActionRequest` rows (status `PENDING`) that the patient must approve, at which point the
staged blob is promoted to a real `Files` row (`approveFileActionHandler`). Revoking a share marks
the appointment `REMOVED`, revokes the doctor's `PermissionsAccess`, and cancels pending actions.

---

## 4. Infrastructure layer

### 4.1 Traefik routing & TLS

Routing is label-driven (Docker provider, `exposedbydefault=false`):

| Router    | Rule                              | Entry point | TLS options          | Middleware           | Backend          |
|-----------|-----------------------------------|-------------|----------------------|----------------------|------------------|
| `frontend`| `Host(app.foldersecure.local)`    | `websecure` | default              | —                    | nginx `:80`      |
| `backend` | `Host(api.foldersecure.local)`    | `websecure` | `mtls-doctors@file`  | `doctor-cert-info`   | backend `:3000`  |

- Entry points: `web:80` and `websecure:443`; `websecure` has `tls=true`
  ([docker-compose.yml](../docker-compose.yml#L30-L34)). The `web`→`websecure` redirect is
  configured at the entrypoint level.
- TLS material and mTLS config live in [traefik/dynamic/mtls.yml](../traefik/dynamic/mtls.yml):
  server cert `foldersecure.crt/key`, `minVersion: VersionTLS12`, an explicit ECDHE-GCM/ChaCha20
  cipher list, and the `mtls-doctors` option with `clientAuthType: VerifyClientCertIfGiven`
  trusting the step-ca intermediate + root.
- The `doctor-cert-info` `passTLSClientCert` middleware injects the validated client certificate
  (PEM + parsed fields) into the `X-Forwarded-Tls-Client-Cert` header for the backend.

See [pki-mtls.md](security/pki-mtls.md) and [networking.md](security/networking.md).

### 4.2 nginx

[nginx/nginx.conf](../nginx/nginx.conf) does three jobs:

1. Serves the built SPA from `/var/www/html` with SPA history fallback (`try_files … /index.html`).
2. Proxies `location /api/` to `backend:3000` with `proxy_request_buffering off` (streaming
   uploads) and **strips** `X-Forwarded-Tls-Client-Cert` so a client cannot forge the doctor cert
   header on the non-mTLS path.
3. Serves encrypted blobs via an `internal;` `location /internal/` reachable only through the
   backend's `X-Accel-Redirect` after authorisation.
   It also sets the SPA security headers (CSP, HSTS, `X-Frame-Options`, etc.).

### 4.3 step-ca (PKI)

`step-ca` initialises a `FolderSecureCA` (RSA-2048 root + intermediate). `cert-init` issues the
Traefik server certificate; the backend calls `step ca sign` / `step ca revoke` for doctor client
certs using a CSR generated in the doctor's browser. Certificate data is mirrored into the
`DoctorCertificate` table. Full detail in [pki-mtls.md](security/pki-mtls.md).

---

## 5. Database schema overview

PostgreSQL, owned entirely by the backend via Prisma
([schema.prisma](../server/prisma/schema.prisma)). All tables live in one database; there is no
per-service data ownership split (single-service data model).

### Entities & relationships

```mermaid
erDiagram
    User ||--o{ Device : owns
    User ||--o| Doctor : "is (role DOCTOR)"
    User ||--o| Record : "owns (patients)"
    User ||--o| DoctorRegistrationRequest : requests
    User ||--o{ Challenge : "WebAuthn challenges"
    Device ||--o{ WebAuthnCredential : "passkey(s)"
    Device ||--o{ RefreshToken : "session tokens"
    Device ||--o{ PermissionsAccess : "wrapped DEK per record"
    Device ||--o{ Files : "signs"
    Doctor ||--o{ DoctorCertificate : "mTLS certs"
    Doctor ||--o{ DoctorAppointment : "record access"
    Doctor ||--o{ FileActionRequest : "staged changes"
    Record ||--o{ Files : contains
    Record ||--o{ PermissionsAccess : "device grants"
    Record ||--o{ DoctorAppointment : shares
    Record ||--o{ FileActionRequest : "pending actions"
    Files ||--o{ FileActionRequest : "replace/delete target"
    User ||--o{ AuditLog : "actor"
```

### Table responsibilities

| Table (`@@map`)               | Holds                                                                                          |
|-------------------------------|------------------------------------------------------------------------------------------------|
| `users`                       | Identity: email, displayName, `role` (PATIENT/DOCTOR/ADMIN), `status` (ACTIVE/PENDING_DOCTOR_APPROVAL/REJECTED) |
| `devices`                     | A trusted browser/authenticator: public RSA-OAEP & ECDSA JWKs, name, `revokedAt`               |
| `webauthn_credentials`        | Passkey public key + counter + transports, **PRF salt**, and the device's **encrypted** RSA/signing private keys |
| `challenges`                  | Single-use WebAuthn challenges (REGISTRATION / DEVICE_REGISTRATION / AUTHENTICATION) + prfSalt  |
| `refresh_tokens`              | SHA-256 hash of refresh token, **`dpop_jkt`** binding, expiry, `revokedAt`                       |
| `dpop_replay`                 | Seen DPoP `jti`s with expiry (replay defence)                                                   |
| `records`                     | A patient's care folder (1:1 with a patient `User`)                                             |
| `files`                       | Encrypted file: `storageKey`, `iv`, `contentHash`, `cipherVersion`, **signature**, signer device, encrypted name/metadata |
| `permissions_access`          | Per-`(device, record)` **wrapped DEK** (`encrypted_dek`), with `revokedAt`                       |
| `doctors`                     | Doctor profile (specialisation, organisation) — PK shared with `users.uid`                      |
| `doctor_certificates`         | Issued client certs: serial, fileName, status (ACTIVE/REVOKED/EXPIRED), expiry                  |
| `doctor_registration_requests`| Doctor onboarding: name, birthDate, org, specialisation, **CSR**, review status                |
| `doctor_appointments`         | A doctor↔record share: status (PENDING/APPROVED/REJECTED/REMOVED), unique `(record, doctor)`     |
| `file_action_requests`        | Doctor-staged UPLOAD/REPLACE/DELETE awaiting patient approval (+ staged ciphertext metadata)    |
| `audit_logs`                  | In-DB mirror of audit events (also emitted to stdout for the HMAC pipeline)                      |

Key invariants enforced in code, not just schema:

- `PermissionsAccess` is unique per `(fkDevice, fkRecord)`; sharing wraps the DEK to *all* active
  doctor devices ([sharing.handlers.ts:302-330](../server/src/handlers/sharing.handlers.ts#L302-L330)).
- `DoctorAppointment` is unique per `(fkRecord, fkDoctor)`.
- An RSA-OAEP-2048 wrapped DEK must be exactly **256 bytes** — validated before persistence.
