# PKI & mTLS

Doctors carry a **second authentication factor**: a client certificate issued by an internal CA
(step-ca). On every doctor-scoped API call the backend verifies a Traefik-forwarded client
certificate against the CA chain and matches its serial to an `ACTIVE` certificate row. This
document covers CA setup, where certs live, how they're issued/validated/rotated, and the Traefik
TLS configuration.

Primary sources: [docker-compose.yml](../../docker-compose.yml),
[traefik/dynamic/mtls.yml](../../traefik/dynamic/mtls.yml),
[utils/pki.ts](../../server/src/utils/pki.ts),
[plugins/auth.ts](../../server/src/plugins/auth.ts#L147-L192),
[doctor.handlers.ts](../../server/src/handlers/doctor.handlers.ts),
[admin.handlers.ts](../../server/src/handlers/admin.handlers.ts),
[step-ca/templates/doctor-client.tpl](../../step-ca/templates/doctor-client.tpl),
[client/src/crypto/csr.ts](../../client/src/crypto/csr.ts).

---

## 1. Certificate authority

The CA is **self-hosted step-ca** (`smallstep/step-ca`), initialised by the container env in
[docker-compose.yml](../../docker-compose.yml#L50-L67):

- Name `FolderSecureCA`, **RSA-2048** root + intermediate, DNS names `localhost,step-ca,127.0.0.1`.
- A single `admin` provisioner, password `STEP_CA_PROVISIONER_PASSWORD` (`password_pki_secure`,
  a dev value — rotate for production).
- The provisioner is reconfigured at boot to use the doctor client template and
  `x509-default-dur=x509-max-dur=8760h` (1 year).

`cert-export` copies `root_ca.crt` and `intermediate_ca.crt` out of the CA volume into
`step-ca/certs/`; `cert-init` issues the **Traefik server certificate** for
`app.foldersecure.local` / `api.foldersecure.local`. These run once at startup.

It is **not** an external/public CA — it is a private trust root for this deployment only.

---

## 2. Which paths use mTLS

| Path | mTLS? | Enforcement |
|------|-------|-------------|
| `app.foldersecure.local` (SPA via nginx) | No | Standard TLS |
| `api.foldersecure.local` (backend via Traefik) | **Optional at TLS, enforced for doctors at app layer** | `mtls-doctors@file` TLS option (`VerifyClientCertIfGiven`) + `requireMtls` preHandler |
| nginx `/api/` proxy (`:8080`) | No (header stripped) | `requireMtls` would 403 doctors here — doctor flows must use the Traefik path |
| step-ca ↔ backend | Server TLS (CA-rooted) | `step` CLI with `--root /stepca_data/certs/root_ca.crt` |

The backend treats mTLS as a **per-request authorization gate for the `DOCTOR` role only**
([auth.ts:153-191](../../server/src/plugins/auth.ts#L153-L191)); patients and admins are unaffected.
mTLS guards the data/sharing/device routes (`requireMtls` in
[record.routes.ts](../../server/src/routes/record.routes.ts),
[sharing.routes.ts](../../server/src/routes/sharing.routes.ts),
[device.routes.ts](../../server/src/routes/device.routes.ts)) — but **not** the certificate-management
routes (`/api/doctors/certificates*`), which a doctor must reach *before* a client cert exists.

---

## 3. Issuance flow (doctor certificate)

```mermaid
sequenceDiagram
    participant B as Doctor browser
    participant API as backend
    participant CA as step-ca
    participant ADM as Admin
    B->>B: generateCsr(commonName) — RSA-2048 keypair + PKCS#10 CSR (node-forge)
    B->>API: POST /api/auth/register/doctor {…, csr}
    API->>API: store DoctorRegistrationRequest(status PENDING, csr)
    ADM->>API: POST /api/admin/doctor-registrations/:id/approve
    API->>CA: step ca sign (execFile, --provisioner admin, --not-after 8760h)
    CA-->>API: signed client cert (PEM) + serial
    API->>API: save cert to SECURE_STORAGE_DIR/certs/, revoke prior ACTIVE cert,<br/>set user role=DOCTOR/status=ACTIVE, insert DoctorCertificate(serial, ACTIVE)
    B->>API: GET /api/doctors/certificates/:id/download  (cert + CA chain)
    B->>API: POST /api/doctors/certificates/:id/p12 {privateKeyPem, password}
    API->>API: assertPrivateKeyMatchesCertificate; openssl pkcs12 -export (execFile)
    API-->>B: doctor-cert-<id>.p12  → import into browser/OS keystore
```

- The **CSR private key is generated and kept in the browser** ([csr.ts](../../client/src/crypto/csr.ts));
  the server only ever receives the CSR and the public certificate.
- [signDoctorCsr](../../server/src/utils/pki.ts#L10-L79) runs `step ca sign` via **`execFile`** (no
  shell) with `HOME=/tmp STEPPATH=/tmp`, writing the CSR/password to temp files that are cleaned up
  in `finally`. The serial is parsed from `step certificate inspect … --format json`.
- The `.p12` bundle is built server-side with `openssl pkcs12 -export` via `execFile`
  ([downloadDoctorCertificateP12Handler](../../server/src/handlers/doctor.handlers.ts#L83-L163)) only
  after `assertPrivateKeyMatchesCertificate` confirms the supplied private key matches the cert's
  public key. (A node-forge fallback exists client-side but is unused for ECDSA chains.)
- The issued template ([doctor-client.tpl](../../step-ca/templates/doctor-client.tpl)) sets
  `extKeyUsage: [serverAuth, clientAuth]` and key usage appropriate to the CSR key type.

---

## 4. Client-certificate validation (per request)

When a doctor calls a guarded route, Traefik's `doctor-cert-info` `passTLSClientCert` middleware
injects the validated cert into `X-Forwarded-Tls-Client-Cert`. `requireMtls`
([auth.ts:147-192](../../server/src/plugins/auth.ts#L147-L192)) then:

1. requires `request.auth` (runs after `authenticate`);
2. **no-ops for non-doctors**;
3. decodes the forwarded header ([decodeForwardedClientCertificate](../../server/src/utils/pki.ts#L142-L155));
4. [verifyForwardedClientCertificate](../../server/src/utils/pki.ts#L157-L181) re-checks the full
   chain against the on-disk CA: client signed by intermediate, intermediate signed by root, root
   self-signed, and **all three within their validity window**; returns the normalised serial;
5. matches that serial to a `DoctorCertificate` row with `status=ACTIVE` for this doctor — 403 on
   any failure ("mTLS certificate mismatch or revoked").

So validation is defence-in-depth: Traefik enforces the TLS-layer chain **and** the backend
independently re-verifies the chain and pins the serial to the doctor's DB record.

---

## 5. Certificate rotation & revocation

- **Renewal:** a doctor posts a fresh CSR via `POST /api/doctors/certificates/request`
  ([requestCertificateHandler](../../server/src/handlers/doctor.handlers.ts#L202-L260)), creating a
  PENDING registration request; on admin approval the new cert is issued and any prior **ACTIVE**
  cert for that doctor is set `REVOKED` ([admin.handlers.ts:139-148](../../server/src/handlers/admin.handlers.ts#L139-L148)).
- **Self-revocation:** `POST /api/doctors/certificates/:id/revoke`
  ([revokeCertificateHandler](../../server/src/handlers/doctor.handlers.ts#L165-L200)) calls
  [revokeDoctorCertificate](../../server/src/utils/pki.ts#L81-L110) (`step ca revoke <serial>` via
  `execFile`) and marks the row `REVOKED`. The DB is updated even if the step-ca call fails, so the
  serial-match check fails immediately regardless of CRL/OCSP state.
- Certs are valid **8760h (1 year)**; an expired cert fails the validity-window check in step 4.

---

## 6. Traefik TLS configuration

[traefik/dynamic/mtls.yml](../../traefik/dynamic/mtls.yml):

- **Server cert:** `foldersecure.crt`/`foldersecure.key` (issued by `cert-init`).
- **`default` TLS option:** `minVersion: VersionTLS12` with an explicit ECDHE-GCM / ChaCha20-Poly1305
  cipher list (no CBC, no RSA key-exchange suites).
- **`mtls-doctors` option:** `minVersion: VersionTLS12`, `clientAuth.clientAuthType:
  VerifyClientCertIfGiven`, trusting `intermediate_ca.crt` + `root_ca.crt`. "IfGiven" means the TLS
  handshake succeeds without a client cert (patients/admins) but **if** one is presented it must
  chain to the CA — the app layer then *requires* it for doctors.
- **`doctor-cert-info` middleware:** `passTLSClientCert` with `pem: true` and parsed serial / subject
  / issuer / notAfter info forwarded to the backend.

**HSTS** for the SPA is set by nginx (`Strict-Transport-Security`, see
[networking.md](networking.md)); Traefik itself does not add HSTS headers.

---

## 7. Adding a new service to the mTLS mesh

1. Attach the service to `folder_secure_network` and give it a Traefik router under
   `api.foldersecure.local` (or a new host) with `tls.options=mtls-doctors@file` and the
   `doctor-cert-info@file` middleware.
2. If it needs to *issue/verify* certs, mount `stepca_data` read-only and call `step` with
   `--root /stepca_data/certs/root_ca.crt` (mirror [pki.ts](../../server/src/utils/pki.ts)).
3. To verify forwarded client certs itself, reuse `verifyForwardedClientCertificate` and pin serials
   to your own records.
4. Ensure any non-Traefik hop in front of it **strips** `X-Forwarded-Tls-Client-Cert` (as nginx
   does, [nginx.conf:52](../../nginx/nginx.conf#L52)).

> The backend trusts `X-Forwarded-Tls-Client-Cert` only because nginx strips any client-supplied
> value and Traefik's `passTLSClientCert` middleware is its sole producer. Keep that invariant when
> adding proxy hops, and keep doctor routes reachable only via the Traefik-terminated
> `api.foldersecure.local` path. Revocation is enforced by the DB serial-match (in addition to the
> CA chain check), so a revoked certificate is rejected immediately regardless of CRL/OCSP state.
