import { randomBytes } from "node:crypto";
import type { FastifyRequest, FastifyReply } from "fastify";
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
  type AuthenticatorTransportFuture,
} from "@simplewebauthn/server";
import type { FromSchema } from "json-schema-to-ts";
import { signAccessToken, signRefreshToken, ACCESS_TOKEN_EXPIRES_IN } from "../utils/jwt.ts";
import { hashToken, REFRESH_TTL_MS } from "../utils/token.ts";
import { verifyDpopProof, getHtu, DpopError } from "../utils/dpop.ts";
import { createDpopReplayStore } from "../utils/dpop-replay.ts";
import {
  validateEcdsaP256PublicJwk,
  validateRsaOaepPublicJwk,
} from "../utils/crypto-validation.ts";
import {
  registerSchema,
  registerDoctorSchema,
  bootstrapAdminSchema,
  registerOptionsSchema,
  registerCompleteSchema,
  loginOptionsSchema,
  loginCompleteSchema,
} from "../schemas/webauthn.schemas.ts";

const RP_ID = process.env.RP_ID ?? "localhost";
const RP_NAME = process.env.RP_NAME ?? "SecuApp";
const RP_ORIGIN = process.env.RP_ORIGIN ?? "http://localhost:5173";
const CHALLENGE_TTL_MS = 5 * 60 * 1000;

type RegisterBody = FromSchema<typeof registerSchema.body>;
type RegisterDoctorBody = FromSchema<typeof registerDoctorSchema.body>;
type BootstrapAdminBody = FromSchema<typeof bootstrapAdminSchema.body>;
type RegisterOptionsBody = FromSchema<typeof registerOptionsSchema.body>;
type RegisterCompleteBody = FromSchema<typeof registerCompleteSchema.body>;
type LoginOptionsBody = FromSchema<typeof loginOptionsSchema.body>;
type LoginCompleteBody = FromSchema<typeof loginCompleteSchema.body>;

function httpError(message: string, statusCode: number) {
  return Object.assign(new Error(message), { statusCode });
}

// Anti-enumeration: a decoy login-options response for unknown emails or
// accounts without a passkey. Shaped like a real response but with a random
// credential id, so the WebAuthn ceremony fails client-side exactly as it would
// for a real user on the wrong device — callers can't tell the cases apart.
function buildDecoyLoginOptions() {
  const decoyId = randomBytes(32).toString("base64url");
  return {
    publicKey: {
      challenge: randomBytes(32).toString("base64url"),
      rpId: RP_ID,
      allowCredentials: [{ id: decoyId, type: "public-key", transports: [] as string[] }],
      timeout: 60000,
      userVerification: "required",
    },
    prfSalts: { [decoyId]: randomBytes(32).toString("base64url") },
  };
}

// ─── POST /api/auth/register ───────────────────────────────────────────────

export async function registerHandler(
  request: FastifyRequest<{ Body: RegisterBody }>,
  reply: FastifyReply
) {
  try {
    const { email, displayName } = request.body;

    const existing = await request.server.prisma.user.findUnique({
      where: { email },
      select: { uid: true },
    });

    if (existing) {
      return reply.status(409).send({ message: "Email already registered" });
    }

    const user = await request.server.prisma.user.create({
      data: { email, displayName },
      select: { uid: true },
    });

    request.server.audit.logFromRequest(request, {
      action: "USER_REGISTERED",
      outcome: "SUCCESS",
      targetUserId: user.uid,
    });

    return reply.status(201).send({ userId: user.uid, status: "PENDING" });
  } catch (error) {
    request.log.error({ err: error }, "User registration failed");
    return reply.status(500).send({ message: "Internal server error" });
  }
}

// ─── POST /api/auth/webauthn/register/options ──────────────────────────────

export async function registerDoctorHandler(
  request: FastifyRequest<{ Body: RegisterDoctorBody }>,
  reply: FastifyReply
) {
  const {
    email,
    firstName,
    lastName,
    birthDate,
    organisation,
    specialisation,
    csr,
  } = request.body;

  const parsedBirthDate = new Date(`${birthDate}T00:00:00.000Z`);
  if (Number.isNaN(parsedBirthDate.getTime())) {
    return reply.status(400).send({ message: "Invalid birthDate" });
  }

  const existing = await request.server.prisma.user.findUnique({
    where: { email },
    select: { uid: true },
  });
  if (existing) {
    return reply.status(409).send({ message: "Email already registered" });
  }

  const displayName = `${firstName} ${lastName}`;
  const created = await request.server.prisma.user.create({
    data: {
      email,
      displayName,
      role: "DOCTOR",
      status: "PENDING_DOCTOR_APPROVAL",
      doctorRegistrationRequest: {
        create: {
          firstName,
          lastName,
          birthDate: parsedBirthDate,
          organisation,
          specialisation,
          csr,
        },
      },
    },
    select: {
      uid: true,
      doctorRegistrationRequest: { select: { uid: true } },
    },
  });

  request.server.audit.logFromRequest(request, {
    action: "DOCTOR_REGISTRATION_REQUESTED",
    outcome: "SUCCESS",
    userId: created.uid,
    targetUserId: created.uid,
    details: { organisation, specialisation },
  });

  return reply.status(201).send({
    userId: created.uid,
    requestId: created.doctorRegistrationRequest!.uid,
    status: "PENDING_ADMIN_APPROVAL",
  });
}

export async function bootstrapAdminHandler(
  request: FastifyRequest<{ Body: BootstrapAdminBody }>,
  reply: FastifyReply
) {
  const { email, bootstrapToken } = request.body;
  const expectedEmail = process.env.ADMIN_EMAIL ?? "admin@foldersecure.local";
  const expectedToken = process.env.ADMIN_BOOTSTRAP_TOKEN;

  if (!expectedToken) {
    return reply.status(503).send({ message: "Admin bootstrap token is not configured" });
  }
  if (email !== expectedEmail || bootstrapToken !== expectedToken) {
    return reply.status(403).send({ message: "Invalid admin bootstrap credentials" });
  }

  const admin = await request.server.prisma.user.findUnique({
    where: { email },
    select: {
      uid: true,
      role: true,
      devices: { select: { credentials: { select: { id: true } } } },
    },
  });
  if (!admin || admin.role !== "ADMIN") {
    return reply.status(404).send({ message: "Bootstrapped admin account not found" });
  }

  const credentialCount = admin.devices.reduce(
    (count, device) => count + device.credentials.length,
    0
  );
  if (credentialCount > 0) {
    return reply.status(409).send({ message: "Admin account already has a passkey" });
  }

  request.server.audit.logFromRequest(request, {
    action: "ADMIN_BOOTSTRAPPED",
    outcome: "SUCCESS",
    userId: admin.uid,
  });

  return reply.send({ userId: admin.uid, status: "ADMIN_PASSKEY_SETUP_REQUIRED" });
}

export async function registerOptionsHandler(
  request: FastifyRequest<{ Body: RegisterOptionsBody }>,
  reply: FastifyReply
) {
  try {
    const { userId } = request.body;

    const user = await request.server.prisma.user.findUnique({
      where: { uid: userId },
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

    if (credentials.length > 0) {
      request.server.audit.logFromRequest(request, {
        action: "AUTH_FAILED",
        outcome: "DENIED",
        targetUserId: user.uid,
        details: {
          reason: "Attempted public passkey registration for an already registered user",
        },
      });

      return reply.status(409).send({
        message: "This account already has a registered passkey. Log in and use Add trusted device.",
      });
    }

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
          type: "REGISTRATION",
        },
      }),
      request.server.prisma.challenge.create({
        data: {
          value: options.challenge,
          fkUser: user.uid,
          type: "REGISTRATION",
          prfSalt,
          expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS),
        },
      }),
    ]);

    return reply.send({ publicKey: options, prfSalt });
  } catch (error) {
    request.log.error({ err: error }, "Registration options failed");
    return reply.status(500).send({ message: "Internal server error" });
  }
}

// ─── POST /api/auth/webauthn/register/complete ─────────────────────────────

export async function registerCompleteHandler(
  request: FastifyRequest<{ Body: RegisterCompleteBody }>,
  reply: FastifyReply
) {
  const {
    userId,
    credential,
    rsaPublicKeyJwk,
    signingPublicKeyJwk,
    encryptedRsaPrivateKey,
    encryptedSigningKey,
    prfSalt,
    deviceName,
  } = request.body;

  const user = await request.server.prisma.user.findUnique({
    where: { uid: userId },
    select: { uid: true },
  });

  if (!user) {
    return reply.status(404).send({ message: "User not found" });
  }

  const challenge = await request.server.prisma.challenge.findFirst({
    where: {
      fkUser: userId,
      type: "REGISTRATION",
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
    return reply.status(400).send({ message: "No valid registration challenge found" });
  }

  if (!challenge.prfSalt || challenge.prfSalt !== prfSalt) {
    request.server.audit.logFromRequest(request, {
      action: "AUTH_FAILED",
      outcome: "DENIED",
      targetUserId: userId,
      details: {
        reason: "Registration PRF salt mismatch",
      },
    });

    return reply.status(400).send({ message: "Registration challenge verification failed" });
  }

  try {
    await validateRsaOaepPublicJwk(rsaPublicKeyJwk);
    await validateEcdsaP256PublicJwk(signingPublicKeyJwk);
  } catch (error) {
    request.server.audit.logFromRequest(request, {
      action: "AUTH_FAILED",
      outcome: "DENIED",
      targetUserId: userId,
      details: {
        reason: "Invalid registration public key material",
      },
    });

    return reply.status(400).send({ message: (error as Error).message });
  }

  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response: credential as Parameters<typeof verifyRegistrationResponse>[0]["response"],
      expectedChallenge: challenge.value,
      expectedOrigin: RP_ORIGIN,
      expectedRPID: RP_ID,
    });
  } catch (error) {
    request.server.log.error(error, "Registration verification failed");
    return reply.status(400).send({ message: "Registration verification failed" });
  }

  if (!verification.verified || !verification.registrationInfo) {
    return reply.status(400).send({ message: "Registration verification failed" });
  }

  const { credential: verifiedCredential } = verification.registrationInfo;

  const existing = await request.server.prisma.webAuthnCredential.findUnique({
    where: { id: verifiedCredential.id },
    select: { id: true },
  });

  if (existing) {
    return reply.status(409).send({ message: "Credential already registered" });
  }

  let createdDeviceId: string;

  try {
    const result = await request.server.prisma.$transaction(async (tx) => {
      const consumed = await tx.challenge.deleteMany({
        where: {
          id: challenge.id,
          fkUser: userId,
          type: "REGISTRATION",
          prfSalt,
          expiresAt: { gt: new Date() },
        },
      });

      if (consumed.count !== 1) {
        throw httpError("Registration challenge was already used or expired", 400);
      }

      const existingCredentialCount = await tx.webAuthnCredential.count({
        where: {
          device: {
            fkUser: userId,
          },
        },
      });

      if (existingCredentialCount > 0) {
        throw httpError(
          "This account already has a registered passkey. Log in and use Add trusted device.",
          409
        );
      }

      const created = await tx.webAuthnCredential.create({
        data: {
          id: verifiedCredential.id,
          publicKey: Buffer.from(verifiedCredential.publicKey),
          counter: verifiedCredential.counter,
          transports: (verifiedCredential.transports ?? []) as string[],
          prfSalt,
          encryptedRsaPrivateKey,
          encryptedSigningKey,
          device: {
            create: {
              deviceName: deviceName ?? null,
              rsaPublicKeyJwk: JSON.stringify(rsaPublicKeyJwk),
              signingPublicKeyJwk: JSON.stringify(signingPublicKeyJwk),
              user: { connect: { uid: userId } },
            },
          },
        },
        select: {
          device: {
            select: {
              uid: true,
            },
          },
        },
      });

      await tx.challenge.deleteMany({
        where: {
          fkUser: userId,
          type: "REGISTRATION",
        },
      });

      return created;
    });

    createdDeviceId = result.device.uid;
  } catch (error) {
    const statusCode = (error as { statusCode?: number }).statusCode;

    if (statusCode === 400) {
      return reply.status(400).send({ message: (error as Error).message });
    }

    if (statusCode === 409) {
      request.server.audit.logFromRequest(request, {
        action: "AUTH_FAILED",
        outcome: "DENIED",
        targetUserId: userId,
        details: {
          reason: "Duplicate public passkey registration blocked",
        },
      });

      return reply.status(409).send({
        message: "This account already has a registered passkey. Log in and use Add trusted device.",
      });
    }

    request.log.error({ err: error }, "Registration transaction failed");
    return reply.status(500).send({ message: "Registration could not be completed" });
  }

  request.server.audit.logFromRequest(request, {
    action: "DEVICE_ADDED",
    outcome: "SUCCESS",
    targetUserId: userId,
    deviceId: createdDeviceId,
    details: {
      flow: "initial_registration",
    },
  });

  return reply.status(201).send({ status: "REGISTERED", userId });
}

// ─── POST /api/auth/webauthn/login/options ─────────────────────────────────

export async function loginOptionsHandler(
  request: FastifyRequest<{ Body: LoginOptionsBody }>,
  reply: FastifyReply
) {
  const { email } = request.body;

  const user = await request.server.prisma.user.findUnique({
    where: { email },
    select: {
      uid: true,
      status: true,
      devices: {
        where: { revokedAt: null },
        select: {
          credentials: {
            select: {
              id: true,
              transports: true,
              prfSalt: true,
            },
          },
        },
      },
    },
  });

  if (!user) {
    request.server.audit.logFromRequest(request, {
      action: "AUTH_FAILED",
      outcome: "NOT_FOUND",
      details: { reason: "Login attempt with unknown email" },
    });
    // Anti-enumeration: respond as if the account exists.
    return reply.send(buildDecoyLoginOptions());
  }
  if (user.status === "REJECTED") {
    request.server.audit.logFromRequest(request, {
      action: "AUTH_FAILED",
      outcome: "DENIED",
      targetUserId: user.uid,
      details: { reason: "Login attempt on rejected account" },
    });
    return reply.status(403).send({ message: "Account registration was rejected" });
  }

  const credentials = user.devices.flatMap((device) => device.credentials);

  if (credentials.length === 0) {
    request.server.audit.logFromRequest(request, {
      action: "AUTH_FAILED",
      outcome: "DENIED",
      targetUserId: user.uid,
      details: { reason: "No active passkey on account" },
    });
    // Anti-enumeration: respond as if a passkey exists.
    return reply.send(buildDecoyLoginOptions());
  }


  const options = await generateAuthenticationOptions({
    rpID: RP_ID,
    allowCredentials: credentials.map((credential) => ({
      id: credential.id,
      transports: credential.transports as AuthenticatorTransportFuture[],
    })),
    userVerification: "required",
  });

  await request.server.prisma.$transaction([
    request.server.prisma.challenge.deleteMany({
      where: {
        fkUser: user.uid,
        type: "AUTHENTICATION",
      },
    }),
    request.server.prisma.challenge.create({
      data: {
        value: options.challenge,
        fkUser: user.uid,
        type: "AUTHENTICATION",
        expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS),
      },
    }),
  ]);

  const prfSalts = Object.fromEntries(
    credentials.map((credential) => [credential.id, credential.prfSalt])
  );

  return reply.send({ publicKey: { ...options, rpId: RP_ID }, prfSalts });
}

// ─── POST /api/auth/webauthn/login/complete ────────────────────────────────

export async function loginCompleteHandler(
  request: FastifyRequest<{ Body: LoginCompleteBody }>,
  reply: FastifyReply
) {
  const { email, credential } = request.body;

  const user = await request.server.prisma.user.findUnique({
    where: { email },
    select: {
      uid: true,
      displayName: true,
      role: true,
      status: true,
      doctor: {
        select: {
          certificates: {
            where: { status: "ACTIVE" },
            take: 1,
          },
        },
      },
    },
  });

  if (!user) {
    request.server.audit.logFromRequest(request, {
      action: "AUTH_FAILED",
      outcome: "NOT_FOUND",
      details: { reason: "Login complete attempt with unknown email" },
    });
    // Anti-enumeration: same generic failure as a bad assertion.
    return reply.status(401).send({ message: "Authentication verification failed" });
  }
  if (user.status === "REJECTED") {
    request.server.audit.logFromRequest(request, {
      action: "AUTH_FAILED",
      outcome: "DENIED",
      targetUserId: user.uid,
      details: { reason: "Login complete attempt on rejected account" },
    });
    return reply.status(403).send({ message: "Account registration was rejected" });
  }

  const challenge = await request.server.prisma.challenge.findFirst({
    where: {
      fkUser: user.uid,
      type: "AUTHENTICATION",
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      value: true,
    },
  });

  if (!challenge) {
    return reply.status(400).send({ message: "No valid authentication challenge found" });
  }

  const dbCredential = await request.server.prisma.webAuthnCredential.findUnique({
    where: { id: credential.id },
    select: {
      id: true,
      publicKey: true,
      counter: true,
      transports: true,
      prfSalt: true,
      encryptedRsaPrivateKey: true,
      encryptedSigningKey: true,
      device: {
        select: {
          uid: true,
          fkUser: true,
          revokedAt: true,
          rsaPublicKeyJwk: true,
          signingPublicKeyJwk: true,
        },
      },
    },
  });

  if (!dbCredential || dbCredential.device.fkUser !== user.uid || dbCredential.device.revokedAt) {
    request.server.audit.logFromRequest(request, {
      action: "AUTH_FAILED",
      outcome: "DENIED",
      targetUserId: user.uid,
      details: {
        reason: "Unknown credential or revoked device",
      },
    });

    return reply.status(401).send({ message: "Unknown credential" });
  }

  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response: credential as Parameters<typeof verifyAuthenticationResponse>[0]["response"],
      expectedChallenge: challenge.value,
      expectedOrigin: RP_ORIGIN,
      expectedRPID: RP_ID,
      credential: {
        id: dbCredential.id,
        publicKey: new Uint8Array(dbCredential.publicKey),
        counter: Number(dbCredential.counter),
        transports: dbCredential.transports as AuthenticatorTransportFuture[],
      },
    });
  } catch {
    request.server.audit.logFromRequest(request, {
      action: "AUTH_FAILED",
      outcome: "DENIED",
      targetUserId: user.uid,
      deviceId: dbCredential.device.uid,
      details: {
        reason: "WebAuthn assertion verification failed",
      },
    });


    return reply.status(401).send({ message: "Authentication verification failed" });
  }

  if (!verification.verified) {
    request.server.audit.logFromRequest(request, {
      action: "AUTH_FAILED",
      outcome: "DENIED",
      targetUserId: user.uid,
      deviceId: dbCredential.device.uid,
      details: {
        reason: "WebAuthn assertion not verified",
      },
    });

    return reply.status(401).send({ message: "Authentication verification failed" });
  }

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
  } catch (error) {
    if (error instanceof DpopError) {
      request.server.audit.logFromRequest(request, {
        action: "AUTH_FAILED",
        outcome: "DENIED",
        targetUserId: user.uid,
        deviceId: dbCredential.device.uid,
        details: {
          reason: "Invalid DPoP proof during login",
        },
      });

      return reply
        .status(401)
        .header("WWW-Authenticate", 'DPoP realm="api"')
        .send({ message: "Invalid DPoP proof" });
    }

    throw error;
  }

  const rsaPublicKeyJwkJson = dbCredential.device.rsaPublicKeyJwk;
  const signingPublicKeyJwkJson = dbCredential.device.signingPublicKeyJwk;

  if (!rsaPublicKeyJwkJson || !signingPublicKeyJwkJson) {
    return reply.status(409).send({ message: "Device cryptographic material is incomplete" });
  }

  try {
    await request.server.prisma.$transaction(async (tx) => {
      const deleted = await tx.challenge.deleteMany({
        where: {
          id: challenge.id,
          fkUser: user.uid,
          type: "AUTHENTICATION",
          expiresAt: { gt: new Date() },
        },
      });

      if (deleted.count !== 1) {
        throw httpError("Authentication challenge was already used or expired", 400);
      }

      await tx.webAuthnCredential.update({
        where: { id: dbCredential.id },
        data: { counter: verification.authenticationInfo.newCounter },
      });

      await tx.device.update({
        where: { uid: dbCredential.device.uid },
        data: { lastSeenAt: new Date() },
      });

      await tx.challenge.deleteMany({
        where: {
          fkUser: user.uid,
          type: "AUTHENTICATION",
        },
      });
    });
  } catch (error) {
    const statusCode = (error as { statusCode?: number }).statusCode;

    if (statusCode === 400) {
      return reply.status(400).send({ message: (error as Error).message });
    }

    request.log.error({ err: error }, "Login transaction failed");
    return reply.status(500).send({ message: "Login could not be completed" });
  }

  const hasActiveCertificate = (user.doctor?.certificates.length ?? 0) > 0;
  const accessToken = await signAccessToken({
    userId: user.uid,
    role: user.role,
    status: user.status,
    displayName: user.displayName,
    deviceId: dbCredential.device.uid,
    dpopJkt,
    hasActiveCertificate,
  });

  const refreshToken = await signRefreshToken({
    userId: user.uid,
    deviceId: dbCredential.device.uid,
  });

  await request.server.prisma.refreshToken.create({
    data: {
      tokenHash: hashToken(refreshToken),
      fkDevice: dbCredential.device.uid,
      dpopJkt,
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    },
  });

  request.server.audit.logFromRequest(request, {
    action: "USER_LOGIN",
    outcome: "SUCCESS",
    userId: user.uid,
    deviceId: dbCredential.device.uid,
  });

  return reply.send({
    accessToken,
    tokenType: "DPoP",
    expiresIn: ACCESS_TOKEN_EXPIRES_IN,
    refreshToken,
    user: {
      id: user.uid,
      displayName: user.displayName,
      role: user.role,
      status: user.status,
      deviceId: dbCredential.device.uid,
      hasActiveCertificate,
    },
    crypto: {
      encryptedRsaPrivateKey: dbCredential.encryptedRsaPrivateKey,
      encryptedSigningKey: dbCredential.encryptedSigningKey,
      rsaPublicKeyJwk: JSON.parse(rsaPublicKeyJwkJson),
      signingPublicKeyJwk: JSON.parse(signingPublicKeyJwkJson),
      prfSalt: dbCredential.prfSalt,
    },
  });
}