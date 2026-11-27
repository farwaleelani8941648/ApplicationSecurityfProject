import type { FastifyReply, FastifyRequest } from "fastify";
import fp from "fastify-plugin";
import { jwtVerify } from "jose";
import { DpopError, verifyDpopBinding, getHtu } from "../utils/dpop.ts";
import { createDpopReplayStore } from "../utils/dpop-replay.ts";
import { JWT_ISSUER, JWT_AUDIENCE } from "../utils/jwt.ts";
import { decodeForwardedClientCertificate, verifyForwardedClientCertificate } from "../utils/pki.ts";

export interface AuthContext {
  userId: string;
  role: "PATIENT" | "DOCTOR" | "ADMIN";
  status: "ACTIVE" | "PENDING_DOCTOR_APPROVAL" | "REJECTED";
  displayName: string;
  deviceId: string;
  dpopJkt: string;
}

function getDpopToken(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (!header) return null;

  const [scheme, token] = header.split(" ");
  if (scheme !== "DPoP" || !token) return null;

  return token;
}

export default fp(async (fastify) => {
  fastify.decorate("authenticate", async (request: FastifyRequest, reply: FastifyReply) => {
    const token = getDpopToken(request);

    if (!token) {
      return reply
        .status(401)
        .header("WWW-Authenticate", 'DPoP realm="api"')
        .send({ message: "Missing DPoP token" });
    }

    const dpopProof = request.headers["dpop"];

    if (!dpopProof || typeof dpopProof !== "string") {
      return reply
        .status(401)
        .header("WWW-Authenticate", 'DPoP realm="api"')
        .send({ message: "DPoP proof required" });
    }

    const jwtSecret = process.env.JWT_SECRET;

    if (!jwtSecret) {
      request.log.error("JWT_SECRET is not configured");
      return reply.status(500).send({ message: "Authentication is not configured" });
    }

    let payload: Awaited<ReturnType<typeof jwtVerify>>["payload"];

    try {
      ({ payload } = await jwtVerify(token, new TextEncoder().encode(jwtSecret), {
        algorithms: ["HS256"],
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
      }));
    } catch {
      return reply
        .status(401)
        .header("WWW-Authenticate", 'DPoP realm="api"')
        .send({ message: "Invalid or expired access token" });
    }

    if (
      typeof payload.sub !== "string" ||
      (payload.role !== "PATIENT" && payload.role !== "DOCTOR" && payload.role !== "ADMIN") ||
      (payload.status !== "ACTIVE" &&
        payload.status !== "PENDING_DOCTOR_APPROVAL" &&
        payload.status !== "REJECTED") ||
      typeof payload.displayName !== "string" ||
      typeof payload.deviceId !== "string"
    ) {
      return reply
        .status(401)
        .header("WWW-Authenticate", 'DPoP realm="api"')
        .send({ message: "Invalid access token" });
    }

    const cnf = payload.cnf as { jkt?: string } | undefined;

    if (!cnf || typeof cnf.jkt !== "string") {
      return reply
        .status(401)
        .header("WWW-Authenticate", 'DPoP realm="api"')
        .send({ message: "Access token missing DPoP binding" });
    }

    try {
      await verifyDpopBinding(
        token,
        dpopProof,
        request.method.toUpperCase(),
        getHtu(request),
        createDpopReplayStore(request.server.prisma)
      );
    } catch (e) {
      if (e instanceof DpopError) {
        return reply
          .status(401)
          .header("WWW-Authenticate", 'DPoP realm="api"')
          .send({ message: "Invalid DPoP proof" });
      }

      throw e;
    }

    const activeDevice = await request.server.prisma.device.findFirst({
      where: {
        uid: payload.deviceId,
        fkUser: payload.sub,
        revokedAt: null,
      },
      select: {
        uid: true,
        user: {
          select: { role: true, status: true, displayName: true },
        },
      },
    });

    if (!activeDevice) {
      return reply
        .status(401)
        .header("WWW-Authenticate", 'DPoP realm="api"')
        .send({ message: "Device is revoked or no longer trusted" });
    }

    // Authorize from the database, not the token. Role/status are re-read live
    // so that demotions, rejections, and approvals take effect immediately
    // (within the device check) instead of lingering for the token lifetime.
    request.auth = {
      userId: payload.sub,
      role: activeDevice.user.role,
      status: activeDevice.user.status,
      displayName: activeDevice.user.displayName,
      deviceId: payload.deviceId as string,
      dpopJkt: cnf.jkt,
    };
  });

  fastify.decorate("requireMtls", async (request: FastifyRequest, reply: FastifyReply) => {
    // 1. Ensure user is authenticated (must be called after fastify.authenticate)
    if (!request.auth) {
      return reply.status(401).send({ message: "Authentication required before mTLS check" });
    }

    // 2. Only enforce for DOCTOR role
    if (request.auth.role !== "DOCTOR") {
      return;
    }

    // 3. Extract and verify the Traefik-forwarded client certificate.
    const forwardedCert = request.headers["x-forwarded-tls-client-cert"];

    if (!forwardedCert || typeof forwardedCert !== "string") {
       if (process.env.NODE_ENV === "development" && process.env.SKIP_MTLS_CHECK === "true") {
         return;
       }
       return reply.status(403).send({ message: "mTLS client certificate required for doctors" });
    }

    let incomingSerial: string;
    try {
      const certificatePem = decodeForwardedClientCertificate(forwardedCert);
      ({ serialNumber: incomingSerial } = await verifyForwardedClientCertificate(certificatePem));
    } catch (error) {
      request.log.warn({ err: error }, "mTLS client certificate verification failed");
      return reply.status(403).send({ message: "mTLS client certificate is not trusted" });
    }

    // 4. Verify serial matches an ACTIVE certificate for this doctor
    const certificate = await fastify.prisma.doctorCertificate.findFirst({
      where: {
        fkDoctor: request.auth.userId,
        serialNumber: incomingSerial,
        status: "ACTIVE",
      },
    });

    if (!certificate) {
      return reply.status(403).send({ 
        message: "mTLS certificate mismatch or revoked", 
        details: "The provided certificate is not valid or not registered for this account" 
      });
    }
  });
});

declare module "fastify" {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requireMtls: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }

  interface FastifyRequest {
    auth?: AuthContext;
  }
}