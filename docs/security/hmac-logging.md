# HMAC audit logging

Every security-relevant action produces an audit event that is (a) written to the database and
(b) emitted to stdout as part of an **HMAC-SHA256 hash chain**. A separate verifier service
re-computes the chain continuously and raises a Grafana alert if any entry fails verification —
making the audit trail **tamper-evident**.

Primary sources: [utils/audit-logger.ts](../../server/src/utils/audit-logger.ts),
[plugins/audit.ts](../../server/src/plugins/audit.ts),
[logging/verifier/src/index.ts](../../logging/verifier/src/index.ts),
[logging/alloy/config.alloy](../../logging/alloy/config.alloy),
[logging/grafana/provisioning/alerting/rules.yaml](../../logging/grafana/provisioning/alerting/rules.yaml),
and the `AuditLog` / `AuditAction` / `AuditOutcome` models in
[schema.prisma](../../server/prisma/schema.prisma).

---

## 1. What is logged

Two layers emit events:

- **Global hook** ([app.ts:105-131](../../server/src/app.ts#L105-L131)) logs every authenticated
  `/api/*` response as an `API_ACCESS` event (skips `/api/health` and the noisy `/api/auth/*`
  endpoints, which log their own explicit events), mapping HTTP status to outcome.
- **Business handlers** add enriched, specific events.

`AuditAction` enum (full list in the schema): `USER_REGISTERED`, `USER_LOGIN`, `USER_LOGOUT`,
`ADMIN_BOOTSTRAPPED`, `DOCTOR_REGISTRATION_REQUESTED/APPROVED/REJECTED`,
`DOCTOR_APPOINTMENT_REQUESTED/APPROVED/REJECTED`, `CERTIFICATE_ISSUED/REVOKED`,
`DEVICE_ADDED/REVOKED`, `RECORD_CREATED/SHARED/ACCESS_REVOKED`,
`FILE_UPLOADED/DOWNLOADED/REPLACED/DELETED`, `FILE_ACTION_REQUESTED/APPROVED/REJECTED`,
`FILE_METADATA_VIEWED`, `PERMISSION_GRANTED/REVOKED`, `AUTH_FAILED`, `API_ACCESS`.

`AuditOutcome`: `SUCCESS`, `DENIED`, `NOT_FOUND`, `ERROR`. There is no numeric severity field;
severity is conveyed by action + outcome (e.g. `AUTH_FAILED/DENIED` is a security signal). Grafana
alert rules supply the operational severity (`critical` / `warning`).

---

## 2. Log format & fields

Each audit row (`audit_logs`) and stdout entry carries: `action`, `outcome`, optional `fkUser`,
`fkDevice`, `fkRecord`, `fkFile`, `targetUserId`, `ipAddress`, `userAgent`, `method`, `path`,
`statusCode`, and a JSON `details` object. `logFromRequest`
([audit.ts:127-137](../../server/src/plugins/audit.ts#L127-L137)) auto-fills user/device from
`request.auth`, the client IP (prefers `X-Forwarded-For` first hop), the user-agent, method, and
path.

The stdout (chained) entry is a JSON line:

```json
{"log_type":"AUDIT","seq":42,"ts":"2026-06-12T…Z","prev_hmac":"<hex>",
 "action":"FILE_UPLOADED","outcome":"SUCCESS","userId":"…","deviceId":"…",
 "recordId":"…","fileId":"…","targetUserId":null,"ipAddress":"…",
 "method":"POST","path":"/api/records/…/files","statusCode":201,"hmac":"<hex>"}
```

---

## 3. HMAC implementation

[emitAuditLog](../../server/src/utils/audit-logger.ts#L47-L68):

- **Algorithm:** HMAC-SHA256, key = `LOG_HMAC_KEY` (32-byte hex). If unset, chaining is disabled and
  a warning is printed (`hmac: "no-key"`).
- **What is signed:** the entry object **including** `seq`, `ts`, `prev_hmac`, and all payload
  fields — serialized with **deterministic key-sorted JSON** (`stableStringify`) so the server and
  verifier produce identical bytes regardless of construction order.
- **Chaining:** `seq` is a monotonically increasing counter; each entry's `prev_hmac` is the prior
  entry's `hmac`. The genesis `prev_hmac` is 64 zeros.
- **Persistence:** `{seq, prevHmac}` is written **synchronously to disk** before the line is emitted
  (`SECURE_STORAGE_DIR/.audit-chain-state.json`, overridable via `AUDIT_CHAIN_STATE`) so a restart
  resumes the chain instead of resetting to genesis — and a crash cannot advance the visible chain
  past the saved head.

The same key and `stableStringify` live in the verifier
([verifier/src/index.ts:22-31](../../logging/verifier/src/index.ts#L22-L31)).

---

## 4. Pipeline: stdout → Alloy → verifier → Loki → Grafana

```
backend (stdout JSON)
   └─▶ Alloy  (discovery.docker via socket-proxy; keeps only the backend container)
         • parses log_type/level/action/outcome
         • drops Pino operational lines (no log_type)
         └─▶ verifier  POST /loki/api/v1/push  (verifier:3101)
               • transparently forwards the Snappy/protobuf body to Loki unchanged
               • independently runs a background HMAC re-check every 30 s
               └─▶ Loki (loki:3100)
                     └─▶ Grafana (alerts + dashboards)
```

- **Alloy** ([config.alloy](../../logging/alloy/config.alloy)) labels the stream `source="app-server"`
  and forwards only structured `log_type` lines.
- **Verifier** ([verifier/src/index.ts](../../logging/verifier/src/index.ts)) plays two roles:
  1. a transparent push-proxy to Loki (it does not decompress Alloy's body);
  2. a background job that every 30 s queries Loki for `{source,log_type="AUDIT"}` entries newer
     than the last verified `seq`, sorts by `seq`, and checks each entry's HMAC **and** that its
     `prev_hmac` equals the running chain head ([verifySource](../../logging/verifier/src/index.ts#L95-L166)).

---

## 5. Tamper detection & alerting

If an entry's recomputed HMAC differs (`HMAC_INVALID`) or its `prev_hmac` doesn't match the chain
head (`CHAIN_BROKEN`), the verifier:

- logs a structured `INTEGRITY_BREACH` to stderr,
- pushes an `INTEGRITY_CHECK` event to Loki with `integrity_status="quarantine"`
  ([writeBreach](../../logging/verifier/src/index.ts#L168-L198)),
- and **stops at the first breach** to avoid a cascade of false errors.

Grafana alert rules ([rules.yaml](../../logging/grafana/provisioning/alerting/rules.yaml)):

| Alert | Query | Severity |
|-------|-------|----------|
| **Log-integrity breach** | `sum(count_over_time({integrity_status="quarantine"}[5m]))` | critical |
| **Backend log silence** | `absent_over_time({source="app-server"}[5m])` | warning |

The silence alert catches an attacker who stops the backend to suppress logging.

---

## 6. Sensitive-data exclusion

`details` is sanitized before persistence ([audit.ts:51-71](../../server/src/plugins/audit.ts#L51-L71)):

- keys starting with `encrypted`, `ciphertext`, `plaintext`, or `blob` are **dropped**;
- strings > 2 KB are replaced with `[truncated:<len>]`;
- `Buffer`/`Uint8Array` values become `[binary:<len>]`.

The plugin header explicitly warns: never store encrypted material, file content, or medical data
in `details` — the audit log is intentionally **not** encrypted and is readable by anyone with DB
access. The chained stdout entry omits `details`, `userAgent`, and `statusCode`-free fields beyond
the listed envelope.

---

## 7. Storage & retention

- **Database:** `audit_logs` table (indexed by user/record/file/action + `createdAt`), retained for
  the life of the database.
- **Loki:** `retention_period: 8760h` (1 year) with compaction
  ([loki-config.yaml](../../logging/loki/loki-config.yaml)). The config notes that medical-access
  audit logs may carry a longer legal obligation (HDS/CNIL, up to 20 years) and should be tuned
  accordingly.
- **Chain state:** `SECURE_STORAGE_DIR/.audit-chain-state.json`.

Audit writes are **fire-and-forget**: a logging failure is logged via Fastify's own logger and never
breaks request handling ([audit.ts:104-124](../../server/src/plugins/audit.ts#L104-L124)).

## Operational notes

- The chain `seq`/`prevHmac` are maintained per backend process (persisted to disk across
  restarts); the system is designed around a single backend instance writing the chain.
- The integrity guarantee covers the HMAC-chained stdout/Loki stream; the `audit_logs` table is
  written independently as a queryable mirror.
- `LOG_HMAC_KEY` is the chain's trust anchor — keep it secret and identical on the backend and
  verifier.
