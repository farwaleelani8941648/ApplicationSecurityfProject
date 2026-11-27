// src/plugins/audit.ts
//
// Audit logging plugin for Fastify.
//
// Exposes `fastify.audit.log({...})` for explicit business event logging,
// and `fastify.audit.logFromRequest({...})` to enrich a log with the
// current request context (user, device, ip, user-agent).
//
// Writes are best-effort (fire-and-forget): a logging failure must never
// break the actual request handling. Failures are logged through Fastify's
// own logger.
//
// IMPORTANT: never store encrypted material, file content, or medical
// data in `details`. The audit log is intentionally NOT encrypted and is
// readable by anyone with DB access.

import fp from "fastify-plugin";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { AuditAction, AuditOutcome, Prisma } from "../generated/prisma/index.js";
import { emitAuditLog } from "../utils/audit-logger.js";

export interface AuditLogInput {
  action: AuditAction;
  outcome: AuditOutcome;
  userId?: string | null;
  deviceId?: string | null;
  recordId?: string | null;
  fileId?: string | null;
  targetUserId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  method?: string | null;
  path?: string | null;
  statusCode?: number | null;
  details?: Record<string, unknown> | null;
}

export interface AuditAPI {
  log: (input: AuditLogInput) => void;
  logFromRequest: (
    request: FastifyRequest,
    input: Omit<AuditLogInput, "ipAddress" | "userAgent" | "userId" | "deviceId"> &
      Partial<Pick<AuditLogInput, "userId" | "deviceId">>
  ) => void;
}

// Forbidden keys in `details` to keep encrypted material / blobs out of
// the audit log. Any key starting with these prefixes is rejected.
const FORBIDDEN_DETAIL_PREFIXES = ["encrypted", "ciphertext", "plaintext", "blob"];

function sanitizeDetails(
  details: Record<string, unknown> | null | undefined
): Prisma.InputJsonValue | undefined {
  if (!details) return undefined;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(details)) {
    const lower = key.toLowerCase();
    if (FORBIDDEN_DETAIL_PREFIXES.some((p) => lower.startsWith(p))) continue;
    // Skip raw Buffers / very large strings (>2KB) defensively.
    if (typeof value === "string" && value.length > 2048) {
      out[key] = `[truncated:${value.length}]`;
      continue;
    }
    if (value instanceof Buffer || value instanceof Uint8Array) {
      out[key] = `[binary:${(value as Buffer).length}]`;
      continue;
    }
    out[key] = value as Prisma.InputJsonValue;
  }
  return out as Prisma.InputJsonValue;
}

function extractClientIp(request: FastifyRequest): string | null {
  // Prefer X-Forwarded-For when behind nginx/Traefik, fall back to socket.
  const xff = request.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.length > 0) {
    return xff.split(",")[0]!.trim();
  }
  if (Array.isArray(xff) && xff.length > 0) {
    return xff[0]!.split(",")[0]!.trim();
  }
  return request.ip ?? null;
}

export default fp(async (fastify: FastifyInstance) => {
  const api: AuditAPI = {
    log(input) {
      // Emit to stdout for Alloy → verifier → Loki pipeline (HMAC-chained).
      emitAuditLog({
        action: input.action,
        outcome: input.outcome,
        userId: input.userId ?? null,
        deviceId: input.deviceId ?? null,
        recordId: input.recordId ?? null,
        fileId: input.fileId ?? null,
        targetUserId: input.targetUserId ?? null,
        ipAddress: input.ipAddress ?? null,
        method: input.method ?? null,
        path: input.path ?? null,
        statusCode: input.statusCode ?? null,
      });

      // fire-and-forget
      fastify.prisma.auditLog
        .create({
          data: {
            action: input.action,
            outcome: input.outcome,
            fkUser: input.userId ?? null,
            fkDevice: input.deviceId ?? null,
            fkRecord: input.recordId ?? null,
            fkFile: input.fileId ?? null,
            targetUserId: input.targetUserId ?? null,
            ipAddress: input.ipAddress ?? null,
            userAgent: input.userAgent ?? null,
            method: input.method ?? null,
            path: input.path ?? null,
            statusCode: input.statusCode ?? null,
            details: sanitizeDetails(input.details),
          },
        })
        .catch((err) => {
          fastify.log.error({ err, audit: input }, "Failed to write audit log");
        });
    },

    logFromRequest(request, input) {
      api.log({
        ...input,
        userId: input.userId ?? request.auth?.userId ?? null,
        deviceId: input.deviceId ?? request.auth?.deviceId ?? null,
        ipAddress: extractClientIp(request),
        userAgent: (request.headers["user-agent"] as string) ?? null,
        method: input.method ?? request.method,
        path: input.path ?? request.url,
      });
    },
  };

  fastify.decorate("audit", api);
});

declare module "fastify" {
  interface FastifyInstance {
    audit: AuditAPI;
  }
}
