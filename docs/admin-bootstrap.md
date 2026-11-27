# Admin bootstrap

How the first administrator is created, what admins can do, how to rotate credentials, and what
must happen before the platform is usable. Sources:
[server/src/scripts/seed-admin.ts](../server/src/scripts/seed-admin.ts),
[bootstrapAdminHandler](../server/src/handlers/webauthn.handlers.ts#L168-L204),
[entrypoint.sh](../server/entrypoint.sh), and the admin handlers/routes.

---

## 1. How the first admin is created

There is **no password and no committed admin passkey**. Bootstrapping is two-phase:

### Phase A — seed the account (automatic, at backend startup)

[entrypoint.sh](../server/entrypoint.sh) runs `node dist/scripts/seed-admin.js` on every boot,
after `prisma migrate deploy`. The seed script
([seed-admin.ts](../server/src/scripts/seed-admin.ts)) **upserts** a `User`:

```ts
prisma.user.upsert({
  where:  { email: ADMIN_EMAIL },                       // default admin@foldersecure.local
  update: { displayName: ADMIN_DISPLAY_NAME, role: "ADMIN", status: "ACTIVE" },
  create: { email: ADMIN_EMAIL, displayName: ADMIN_DISPLAY_NAME, role: "ADMIN", status: "ACTIVE" },
});
```

It also writes an `ADMIN_BOOTSTRAPPED` audit row. The account exists with `role=ADMIN`,
`status=ACTIVE`, **but has no passkey yet** — it cannot authenticate until Phase B.

### Phase B — enrol the admin passkey (manual, one-time)

The admin opens `https://app.foldersecure.local/admin/setup` (the `AdminSetupPage`) and submits
`ADMIN_EMAIL` + `ADMIN_BOOTSTRAP_TOKEN`. The backend
([bootstrapAdminHandler](../server/src/handlers/webauthn.handlers.ts#L168-L204)):

1. Rejects unless `email === ADMIN_EMAIL` **and** `bootstrapToken === ADMIN_BOOTSTRAP_TOKEN`
   (503 if the token is unset, 403 on mismatch).
2. Confirms the user exists and has `role === ADMIN` (404 otherwise).
3. Refuses if the admin **already has any passkey** (409) — so the bootstrap token is only ever
   usable for the very first enrolment.
4. On success returns `{ userId, status: "ADMIN_PASSKEY_SETUP_REQUIRED" }`, and the SPA then runs
   the normal WebAuthn registration ceremony (`register/options` → `register/complete`) to attach
   a resident passkey + device key material to the admin account.

After this, the admin logs in like any user (passwordless WebAuthn + DPoP).

---

## 2. Admin vs regular user capabilities

Authorisation is enforced from the **database** on every request: `authenticate` re-reads the live
`role`/`status` from the `Device`→`User` join ([auth.ts:113-144](../server/src/plugins/auth.ts#L113-L144)),
and `requireAdmin` ([admin.handlers.ts:16-30](../server/src/handlers/admin.handlers.ts#L16-L30))
gates the admin routes.

| Capability                                               | ADMIN | DOCTOR | PATIENT |
|----------------------------------------------------------|:-----:|:------:|:-------:|
| List doctor registration requests (`GET /api/admin/doctor-registrations`) | ✅ | ❌ | ❌ |
| Approve a doctor (signs the CSR via step-ca, issues cert) | ✅    | ❌     | ❌      |
| Reject a doctor registration                              | ✅    | ❌     | ❌      |
| Own a medical `Record`, upload/replace/delete files       | ❌    | ❌     | ✅      |
| Share a record / approve doctor file actions              | ❌    | ❌     | ✅      |
| Request record access, stage file actions                 | ❌    | ✅     | ❌      |
| Request / download / revoke own doctor certificate        | ❌    | ✅     | ❌      |
| Manage own trusted devices (add/list/revoke)              | ✅    | ✅     | ✅      |

The admin's role is **registration governance**, not data access — admins are not in the E2E
encryption mesh and cannot read patient files (no `PermissionsAccess`/DEK wrapping for them).

The admin approval flow ([approveDoctorRegistrationHandler](../server/src/handlers/admin.handlers.ts#L92-L201)):
calls `signDoctorCsr` against step-ca, stores the issued cert PEM under
`SECURE_STORAGE_DIR/certs/`, revokes any prior ACTIVE cert for that doctor, flips the user to
`role=DOCTOR`/`status=ACTIVE`, and records a `DoctorCertificate` row + audit event.

---

## 3. Rotating / resetting admin credentials

There is no admin password to rotate — the credential is the **passkey** plus the **bootstrap
token**. Options:

- **Rotate the bootstrap token** (before first enrolment): change `ADMIN_BOOTSTRAP_TOKEN` in `.env`
  and restart the backend. After the first passkey exists, the token is inert (step 3 above), so
  it only protects the initial enrolment window.
- **Re-enrol after losing the passkey / device:** delete the admin's passkey(s) so the bootstrap
  path re-opens, then re-run Phase B. With DB access:
  ```sql
  -- remove the admin's credentials so /admin/setup works again
  DELETE FROM webauthn_credentials
  WHERE fk_device IN (
    SELECT id FROM devices WHERE fk_user =
      (SELECT uid FROM users WHERE email = 'admin@foldersecure.local'));
  ```
  Then open `/admin/setup` with `ADMIN_EMAIL` + `ADMIN_BOOTSTRAP_TOKEN` and register a new passkey.
- **Add a backup device** (preferred, while still logged in): use **Add trusted device** in the UI
  (`POST /api/devices/options` → `/complete`) to enrol a second authenticator. A user cannot revoke
  their only active device ([device.handlers.ts:128-133](../server/src/handlers/device.handlers.ts#L128-L133)),
  so keeping ≥ 2 admin devices avoids lockout.

> The seed script `upsert` runs every boot, so it will **re-create** the admin account if the row
> is deleted, but it does **not** touch existing passkeys. To force a clean re-enrolment, delete the
> credentials (above), not the user.

---

## 4. Bootstrapping order before the app is usable

1. **Secrets set** — `.env` populated (`JWT_SECRET`, `LOG_HMAC_KEY`, `POSTGRES_PASSWORD`,
   `ADMIN_BOOTSTRAP_TOKEN`). See [getting-started.md](getting-started.md).
2. **PKI provisioned** — `step-ca` healthy, `cert-export` + `cert-init` completed (Traefik server
   cert issued, CA certs exported). Required for HTTPS and doctor mTLS.
3. **Storage prepared** — `storage-init` created/owned `secure_storage` (UID 999).
4. **DB migrated** — `prisma migrate deploy` applied all migrations under
   [server/prisma/migrations/](../server/prisma/migrations/).
5. **Admin seeded** — `seed-admin` ran (Phase A).
6. **Admin passkey enrolled** — Phase B via `/admin/setup`.

Only after step 6 can a human approve doctor registrations, which is the gate for doctors becoming
certified and able to receive shared records.
