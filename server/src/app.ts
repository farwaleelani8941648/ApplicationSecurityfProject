import "dotenv/config";
import Fastify from "fastify";
import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import prismaPlugin from "./plugins/prisma.ts";
import authPlugin from "./plugins/auth.ts";
import auditPlugin from "./plugins/audit.ts";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import webauthnRoutes from "./routes/webauthn.routes.ts";
import authRoutes from "./routes/auth.routes.ts";
import recordRoutes from "./routes/record.routes.ts";
import deviceRoutes from "./routes/device.routes.ts";
import adminRoutes from "./routes/admin.routes.ts";
import doctorRoutes from "./routes/doctor.routes.ts";
import sharingRoutes from "./routes/sharing.routes.ts";

const port = parseInt(process.env.API_PORT ?? "3000", 10);

const MAX_ENCRYPTED_FILE_BYTES = Number(
  process.env.MAX_ENCRYPTED_FILE_BYTES ?? 200 * 1024 * 1024
);

// Safe default: protects against abuse without disturbing normal local testing.
// You can tune these in .env later if needed.
const RATE_LIMIT_MAX = Number(process.env.RATE_LIMIT_MAX ?? 300);
const RATE_LIMIT_WINDOW = process.env.RATE_LIMIT_WINDOW ?? "1 minute";

// trustProxy lets the rate limiter and audit log key on the real client IP
// from X-Forwarded-For instead of the proxy's address. In production, pin this
// to the proxy subnet / hop count so clients cannot spoof X-Forwarded-For.
const app = Fastify({ logger: true, trustProxy: true });

await app.register(cors, {
  origin: process.env.RP_ORIGIN ?? "https://app.foldersecure.local",
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "DPoP"],
});

await app.register(swagger, {
  openapi: {
    info: { title: "Care Folder", version: "0.1.0" },
    tags: [
      { name: "Auth", description: "User registration and authentication" },
      { name: "WebAuthn", description: "Passkey / WebAuthn ceremony endpoints" },
      { name: "Records", description: "Encrypted medical record and file storage endpoints" },
      { name: "Devices", description: "Device management and revocation endpoints" },
      { name: "Admin", description: "Administrative approval endpoints" },
    ],
  },
});

await app.register(swaggerUi, {
  routePrefix: "/docs",
});

await app.register(prismaPlugin);
await app.register(auditPlugin);
await app.register(authPlugin);

await app.register(rateLimit, {
  max: RATE_LIMIT_MAX,
  timeWindow: RATE_LIMIT_WINDOW,
});

await app.register(multipart, {
  limits: {
    fileSize: MAX_ENCRYPTED_FILE_BYTES,
    files: 1,
    fields: 20,
    fieldSize: 1024 * 1024, // 1MB per field, covers base64 metadata.
  },
});

// Vite's dev proxy buffers the request body and re-forwards it with a
// stale Content-Length that no longer matches the actual byte count.
// Nginx with proxy_request_buffering off streams correctly without setting
// Content-Length, so this hook is a no-op in production.
app.addHook("onRequest", async (request) => {
  const ct = request.headers["content-type"] ?? "";

  if (ct.startsWith("multipart/form-data")) {
    delete (request.raw.headers as Record<string, string>)["content-length"];
  }
});

await app.register(webauthnRoutes);
await app.register(authRoutes);
await app.register(recordRoutes);
await app.register(deviceRoutes);
await app.register(adminRoutes);
await app.register(sharingRoutes);
await app.register(doctorRoutes);

app.get("/health", { logLevel: "silent" }, async () => {
  await app.prisma.$queryRaw`SELECT 1`;
  return { status: "ok" };
});

// ─── Global audit hook ─────────────────────────────────────────────────────
// Logs every authenticated request to /api/* as a generic API_ACCESS event.
// Business handlers add their own enriched events, such as FILE_UPLOADED.
app.addHook("onResponse", async (request, reply) => {
  const url = request.url;

  if (!url.startsWith("/api/")) return;
  if (url === "/api/health") return;

  // Skip noisy auth endpoints from generic logging.
  // Auth handlers add their own explicit events.
  if (url.startsWith("/api/auth/")) return;

  const status = reply.statusCode;

  const outcome =
    status >= 200 && status < 300
      ? "SUCCESS"
      : status === 403
        ? "DENIED"
        : status === 404
          ? "NOT_FOUND"
          : "ERROR";

  app.audit.logFromRequest(request, {
    action: "API_ACCESS",
    outcome,
    statusCode: status,
  });
});

try {
  await app.listen({ port, host: "0.0.0.0" });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
