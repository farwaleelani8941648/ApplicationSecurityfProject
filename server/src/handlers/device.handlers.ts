import { randomBytes } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import type { FromSchema } from "json-schema-to-ts";
import { Prisma } from "../generated/prisma/index.js";
import {
  addDeviceCompleteSchema,
  revokeDeviceSchema,
} from "../schemas/device.schemas.ts";
import {
  validateEcdsaP256PublicJwk,
  validateRsaOaepPublicJwk,
} from "../utils/crypto-validation.ts";

const RP_ID = process.env.RP_ID ?? "localhost";
const RP_NAME = process.env.RP_NAME ?? "SecuApp";
const RP_ORIGIN = process.env.RP_ORIGIN ?? "http://localhost:5173";
const CHALLENGE_TTL_MS = 5 * 60 * 1000;

type RevokeDeviceParams = FromSchema<typeof revokeDeviceSchema.params>;
type AddDeviceCompleteBody = FromSchema<typeof addDeviceCompleteSchema.body>;

function requireAuth(request: FastifyRequest, reply: FastifyReply) {
  if (!request.auth) {
    reply.status(401).send({ message: "Authentication required" });
    return null;
  }

  return request.auth;
}

function httpError(message: string, statusCode: number) {
  return Object.assign(new Error(message), { statusCode });
}

function formatDevice(
  device: {
    uid: string;
    deviceName: string | null;
    createdAt: Date;
    lastSeenAt: Date | null;
    revokedAt: Date | null;
    credentials: { id: string }[];
  },
  currentDeviceId: string
) {
  return {
    uid: device.uid,
    deviceName: device.deviceName ?? "Unknown device",
    current: device.uid === currentDeviceId,
    status: device.revokedAt ? "REVOKED" : "ACTIVE",
    passkeyCount: device.credentials.length,
    createdAt: device.createdAt.toISOString(),
    lastSeenAt: device.lastSeenAt?.toISOString() ?? null,
    revokedAt: device.revokedAt?.toISOString() ?? null,
  };
}

// ─── GET /api/devices/me ───────────────────────────────────────────────────

export async function listMyDevicesHandler(request: FastifyRequest, reply: FastifyReply) {
  const auth = requireAuth(request, reply);
  if (!auth) return;

  const devices = await request.server.prisma.device.findMany({
    where: { fkUser: auth.userId },
    orderBy: { createdAt: "desc" },
    select: {
      uid: true,
      deviceName: true,
      createdAt: true,
      lastSeenAt: true,
      revokedAt: true,
      credentials: {
        select: { id: true },
      },
    },
  });

  request.server.audit.logFromRequest(request, {
    action: "API_ACCESS",
    outcome: "SUCCESS",
    details: { resource: "devices" },
  });

  return reply.send({
    devices: devices.map((device) => formatDevice(device, auth.deviceId)),
  });
}

// ─── DELETE /api/devices/:deviceId ─────────────────────────────────────────

export async function revokeDeviceHandler(request: FastifyRequest, reply: FastifyReply) {
  const auth = requireAuth(request, reply);
  if (!auth) return;

  const params = request.params as RevokeDeviceParams;

  try {
    const result = await request.server.prisma.$transaction(
      async (tx) => {
        const device = await tx.device.findFirst({
          where: {
            uid: params.deviceId,
            fkUser: auth.userId,
          },
          select: {
            uid: true,
            revokedAt: true,
          },
        });

        if (!device) {
          throw httpError("Device not found", 404);
        }

        if (device.revokedAt) {
          return {
            status: "ALREADY_REVOKED" as const,
            deviceId: device.uid,
          };
        }

        const activeDeviceCount = await tx.device.count({
          where: {
            fkUser: auth.userId,
            revokedAt: null,
          },
        });

        if (device.uid === auth.deviceId && activeDeviceCount <= 1) {
          throw httpError(
            "Cannot revoke the only active device. Register another trusted device first.",
            409
          );
        }

        const revokedAt = new Date();

        await tx.device.update({
          where: { uid: device.uid },
          data: { revokedAt },
        });

        await tx.refreshToken.updateMany({
          where: {
            fkDevice: device.uid,
            revokedAt: null,
          },
          data: { revokedAt },
        });

        await tx.permissionsAccess.updateMany({
          where: {
            fkDevice: device.uid,
            revokedAt: null,
          },
          data: { revokedAt },
        });

        return {
          status: "REVOKED" as const,
          deviceId: device.uid,
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    );

    request.server.audit.logFromRequest(request, {
      action: "DEVICE_REVOKED",
      outcome: "SUCCESS",
      targetUserId: auth.userId,
      details: {
        deviceId: result.deviceId,
        status: result.status,
      },
    });

    return reply.send(result);
  } catch (error) {
    const statusCode = (error as { statusCode?: number }).statusCode;
    const prismaCode = (error as { code?: string }).code;

    if (statusCode) {
      request.server.audit.logFromRequest(request, {
        action: "DEVICE_REVOKED",
        outcome: statusCode === 404 ? "NOT_FOUND" : "DENIED",
        targetUserId: auth.userId,
        details: {
          targetDeviceId: params.deviceId,
          reason: (error as Error).message,
        },
      });

      return reply.status(statusCode).send({ message: (error as Error).message });
    }

    if (prismaCode === "P2034") {
      return reply.status(409).send({
        message: "Device state changed concurrently. Please retry.",
      });
    }

    request.log.error({ err: error }, "Device revocation failed");
    return reply.status(500).send({ message: "Could not revoke device" });
  }
}

// ─── POST /api/devices/options ─────────────────────────────────────────────

export async function addDeviceOptionsHandler(request: FastifyRequest, reply: FastifyReply) {
  const auth = requireAuth(request, reply);
  if (!auth) return;

  const user = await request.server.prisma.user.findUnique({
    where: { uid: auth.userId },
    select: {
      uid: true,
      email: true,
      displayName: true,
      devices: {
        select: {
          credentials: {
            select: { id: true },
          },
        },
      },
    },
  });

  if (!user) {
    return reply.status(404).send({ message: "User not found" });
  }

  const credentials = user.devices.flatMap((device) => device.credentials);
  const prfSalt = randomBytes(32).toString("base64url");

  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID: RP_ID,
    userName: user.email,
    userDisplayName: user.displayName,
    attestationType: "none",
    excludeCredentials: credentials.map((credential) => ({
      id: credential.id,
    })),
    authenticatorSelection: {
      residentKey: "required",
      userVerification: "required",
    },
    extensions: {
      prf: { eval: { first: prfSalt } },
    } as unknown as Parameters<typeof generateRegistrationOptions>[0]["extensions"],
  });

  await request.server.prisma.$transaction([
    request.server.prisma.challenge.deleteMany({
      where: {
        fkUser: user.uid,
        type: "DEVICE_REGISTRATION",
      },
    }),
    request.server.prisma.challenge.create({
      data: {
        value: options.challenge,
        fkUser: user.uid,
        type: "DEVICE_REGISTRATION",
        prfSalt,
        expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS),
      },
    }),
  ]);

  return reply.send({ publicKey: options, prfSalt });
}

// ─── POST /api/devices/complete ────────────────────────────────────────────

export async function addDeviceCompleteHandler(request: FastifyRequest, reply: FastifyReply) {
  const auth = requireAuth(request, reply);
  if (!auth) return;

  const body = request.body as AddDeviceCompleteBody;

  const user = await request.server.prisma.user.findUnique({
    where: { uid: auth.userId },
    select: { uid: true },
  });

  if (!user) {
    return reply.status(404).send({ message: "User not found" });
  }

  const challenge = await request.server.prisma.challenge.findFirst({
    where: {
      fkUser: auth.userId,
      type: "DEVICE_REGISTRATION",
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      value: true,
      prfSalt: true,
    },
  });

  if (!challenge) {
    return reply.status(400).send({ message: "No valid device registration challenge found" });
  }

  if (!challenge.prfSalt || challenge.prfSalt !== body.prfSalt) {
    request.server.audit.logFromRequest(request, {
      action: "AUTH_FAILED",
      outcome: "DENIED",
      targetUserId: auth.userId,
      details: {
        reason: "Device registration PRF salt mismatch",
      },
    });

    return reply.status(400).send({ message: "Device registration challenge verification failed" });
  }

  try {
    await validateRsaOaepPublicJwk(body.rsaPublicKeyJwk);
    await validateEcdsaP256PublicJwk(body.signingPublicKeyJwk);
  } catch (error) {
    request.server.audit.logFromRequest(request, {
      action: "AUTH_FAILED",
      outcome: "DENIED",
      targetUserId: auth.userId,
      details: {
        reason: "Invalid added-device public key material",
      },
    });

    return reply.status(400).send({ message: (error as Error).message });
  }

  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response: body.credential as Parameters<typeof verifyRegistrationResponse>[0]["response"],
      expectedChallenge: challenge.value,
      expectedOrigin: RP_ORIGIN,
      expectedRPID: RP_ID,
    });
  } catch {
    return reply.status(400).send({ message: "Device registration verification failed" });
  }

  if (!verification.verified || !verification.registrationInfo) {
    return reply.status(400).send({ message: "Device registration verification failed" });
  }

  const { credential: verifiedCredential } = verification.registrationInfo;

  const existingCredential = await request.server.prisma.webAuthnCredential.findUnique({
    where: { id: verifiedCredential.id },
    select: { id: true },
  });

  if (existingCredential) {
    return reply.status(409).send({ message: "Credential already registered" });
  }

  try {
    const createdCredential = await request.server.prisma.$transaction(async (tx) => {
      const consumed = await tx.challenge.deleteMany({
        where: {
          id: challenge.id,
          fkUser: auth.userId,
          type: "DEVICE_REGISTRATION",
          prfSalt: body.prfSalt,
          expiresAt: { gt: new Date() },
        },
      });

      if (consumed.count !== 1) {
        throw httpError("Device registration challenge was already used or expired", 400);
      }

      const created = await tx.webAuthnCredential.create({
        data: {
          id: verifiedCredential.id,
          publicKey: Buffer.from(verifiedCredential.publicKey),
          counter: verifiedCredential.counter,
          transports: (verifiedCredential.transports ?? []) as string[],
          prfSalt: body.prfSalt,
          encryptedRsaPrivateKey: body.encryptedRsaPrivateKey,
          encryptedSigningKey: body.encryptedSigningKey,
          device: {
            create: {
              deviceName: body.deviceName ?? null,
              rsaPublicKeyJwk: JSON.stringify(body.rsaPublicKeyJwk),
              signingPublicKeyJwk: JSON.stringify(body.signingPublicKeyJwk),
              user: { connect: { uid: auth.userId } },
            },
          },
        },
        select: {
          device: {
            select: {
              uid: true,
              deviceName: true,
              createdAt: true,
              lastSeenAt: true,
              revokedAt: true,
              credentials: {
                select: { id: true },
              },
            },
          },
        },
      });

      await tx.challenge.deleteMany({
        where: {
          fkUser: auth.userId,
          type: "DEVICE_REGISTRATION",
        },
      });

      return created;
    });

    request.server.audit.logFromRequest(request, {
      action: "DEVICE_ADDED",
      outcome: "SUCCESS",
      targetUserId: auth.userId,
      details: {
        addedDeviceId: createdCredential.device.uid,
      },
    });

    return reply.status(201).send({
      status: "ADDED",
      device: formatDevice(createdCredential.device, auth.deviceId),
    });
  } catch (error) {
    const statusCode = (error as { statusCode?: number }).statusCode;

    if (statusCode) {
      return reply.status(statusCode).send({ message: (error as Error).message });
    }

    request.log.error({ err: error }, "Trusted device registration failed");
    return reply.status(500).send({ message: "Could not add trusted device" });
  }
}