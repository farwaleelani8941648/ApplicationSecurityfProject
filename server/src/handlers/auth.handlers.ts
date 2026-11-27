import type { FastifyRequest, FastifyReply } from "fastify";
import { jwtVerify } from "jose";
import { FromSchema } from "json-schema-to-ts";
import { refreshSchema, logoutSchema } from "../schemas/auth.schemas.ts";
import {
  getJwtSecret,
  signAccessToken,
  signRefreshToken,
  ACCESS_TOKEN_EXPIRES_IN,
  JWT_ISSUER,
  JWT_AUDIENCE,
} from "../utils/jwt.ts";
import { hashToken, REFRESH_TTL_MS } from "../utils/token.ts";
import { verifyDpopProof, getHtu, DpopError } from "../utils/dpop.ts";
import { createDpopReplayStore } from "../utils/dpop-replay.ts";

type RefreshBody = FromSchema<typeof refreshSchema.body>;
type LogoutBody = FromSchema<typeof logoutSchema.body>;

// ─── POST /api/auth/refresh ───────────────────────────────────────────────

export async function refreshHandler(
  request: FastifyRequest<{ Body: RefreshBody }>,
  reply: FastifyReply
) {
  const { refreshToken } = request.body;

  const dpopProof = request.headers["dpop"];

  if (!dpopProof || typeof dpopProof !== "string") {
    return reply
      .status(401)
      .header("WWW-Authenticate", 'DPoP realm="api"')
      .send({ message: "DPoP proof required" });
  }

  let dpopJkt: string;

  try {
    dpopJkt = await verifyDpopProof(
      dpopProof,
      "POST",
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

  try {
    await jwtVerify(refreshToken, getJwtSecret(), {
      algorithms: ["HS256"],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
  } catch {
    return reply.status(401).send({ message: "Invalid or expired refresh token" });
  }

  const stored = await request.server.prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(refreshToken) },
    select: {
      id: true,
      fkDevice: true,
      dpopJkt: true,
      revokedAt: true,
      expiresAt: true,
      device: {
        select: {
          revokedAt: true,
          user: {
            select: {
              uid: true,
              role: true,
              status: true,
              displayName: true,
              doctor: {
                select: {
                  certificates: {
                    where: { status: "ACTIVE" },
                    take: 1,
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!stored || stored.revokedAt || stored.expiresAt < new Date() || stored.device.revokedAt) {
    return reply.status(401).send({ message: "Invalid or expired refresh token" });
  }

  // Sender-constraint: the refresh token may only be redeemed with the DPoP
  // key it was originally issued to, so a stolen token alone is unusable.
  if (stored.dpopJkt && stored.dpopJkt !== dpopJkt) {
    return reply
      .status(401)
      .header("WWW-Authenticate", 'DPoP realm="api"')
      .send({ message: "Refresh token is bound to a different DPoP key" });
  }

  const user = stored.device.user;
  if (user.status === "REJECTED") {
    return reply.status(401).send({ message: "Account registration was rejected" });
  }

  const newAccessToken = await signAccessToken({
    userId: user.uid,
    role: user.role,
    status: user.status,
    displayName: user.displayName,
    deviceId: stored.fkDevice,
    dpopJkt,
    hasActiveCertificate: (user.doctor?.certificates.length ?? 0) > 0,
  });

  const newRefreshToken = await signRefreshToken({
    userId: user.uid,
    deviceId: stored.fkDevice,
  });

  await request.server.prisma.$transaction([
    request.server.prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    }),
    request.server.prisma.refreshToken.create({
      data: {
        tokenHash: hashToken(newRefreshToken),
        fkDevice: stored.fkDevice,
        dpopJkt,
        expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
      },
    }),
  ]);

  return reply.send({
    accessToken: newAccessToken,
    tokenType: "DPoP",
    expiresIn: ACCESS_TOKEN_EXPIRES_IN,
    refreshToken: newRefreshToken,
  });
}

// ─── POST /api/auth/logout ────────────────────────────────────────────────

export async function logoutHandler(
  request: FastifyRequest<{ Body: LogoutBody }>,
  reply: FastifyReply
) {
  const { refreshToken } = request.body;

  try {
    await jwtVerify(refreshToken, getJwtSecret(), {
      algorithms: ["HS256"],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
  } catch {
    return reply.status(401).send({ message: "Invalid refresh token" });
  }

  const stored = await request.server.prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(refreshToken) },
    select: {
      id: true,
      revokedAt: true,
    },
  });

  if (!stored || stored.revokedAt) {
    return reply.status(401).send({ message: "Invalid refresh token" });
  }

  await request.server.prisma.refreshToken.update({
    where: { id: stored.id },
    data: { revokedAt: new Date() },
  });

  request.server.audit.logFromRequest(request, {
    action: "USER_LOGOUT",
    outcome: "SUCCESS",
  });

  return reply.send({ message: "Logged out successfully" });
}