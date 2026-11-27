import { writeFile, copyFile, unlink, mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { FromSchema } from "json-schema-to-ts";
import { signDoctorCsr } from "../utils/pki.ts";
import {
  approveDoctorRegistrationSchema,
  listDoctorRegistrationsSchema,
  rejectDoctorRegistrationSchema,
} from "../schemas/admin.schemas.ts";

type ListQuery = FromSchema<typeof listDoctorRegistrationsSchema.querystring>;
type RequestParams = FromSchema<typeof approveDoctorRegistrationSchema.params>;
type RejectBody = FromSchema<typeof rejectDoctorRegistrationSchema.body>;

function requireAdmin(request: FastifyRequest, reply: FastifyReply) {
  if (!request.auth) {
    reply.status(401).send({ message: "Authentication required" });
    return null;
  }
  if (request.auth.role !== "ADMIN") {
    reply.status(403).send({ message: "Admin role required" });
    return null;
  }
  if (request.auth.status !== "ACTIVE") {
    reply.status(403).send({ message: "Account is not active" });
    return null;
  }
  return request.auth;
}

function formatRequest(request: {
  uid: string;
  fkUser: string;
  firstName: string;
  lastName: string;
  birthDate: Date;
  organisation: string;
  specialisation: string;
  csr: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED";
  reviewReason: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  user: { email: string; displayName: string };
  }) {
  return {
    uid: request.uid,
    userId: request.fkUser,
    email: request.user.email,
    displayName: request.user.displayName,
    firstName: request.firstName,
    lastName: request.lastName,
    birthDate: request.birthDate.toISOString().slice(0, 10),
    organisation: request.organisation,
    specialisation: request.specialisation,
    csr: request.csr,
    status: request.status,
    ...(request.reviewReason ? { reviewReason: request.reviewReason } : {}),
    ...(request.reviewedAt ? { reviewedAt: request.reviewedAt.toISOString() } : {}),
    createdAt: request.createdAt.toISOString(),
    updatedAt: request.updatedAt.toISOString(),
  };
}

export async function listDoctorRegistrationsHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = requireAdmin(request, reply);
  if (!auth) return;
  const query = request.query as ListQuery;

  const registrations = await request.server.prisma.doctorRegistrationRequest.findMany({
    where: query.status ? { status: query.status } : undefined,
    orderBy: { createdAt: "desc" },
    include: {
      user: { select: { email: true, displayName: true } },
    },
  });

  request.server.audit.logFromRequest(request, {
    action: "API_ACCESS",
    outcome: "SUCCESS",
    details: { adminAction: "listDoctorRegistrations", count: registrations.length },
  });

  return reply.send({ requests: registrations.map(formatRequest) });
}

export async function approveDoctorRegistrationHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = requireAdmin(request, reply);
  if (!auth) return;
  const params = request.params as RequestParams;

  const existing = await request.server.prisma.doctorRegistrationRequest.findUnique({
    where: { uid: params.requestId },
    include: { user: { select: { uid: true } } },
  });
  if (!existing) {
    return reply.status(404).send({ message: "Doctor registration request not found" });
  }
  if (existing.status !== "PENDING") {
    return reply.status(409).send({ message: "Doctor registration request already reviewed" });
  }

  if (!existing.csr) {
    return reply.status(400).send({ message: "Doctor registration request is missing a CSR" });
  }

  let certificatePem: string;
  let certSerialNumber: string;
  let expiresAt: Date;
  let fileName: string;
  let certTempPath: string;
  try {
    const result = await signDoctorCsr(existing.csr);
    certificatePem = result.certificatePem;
    certSerialNumber = result.serialNumber;
    expiresAt = result.expiresAt;
    fileName = result.fileName;
    certTempPath = result.certPath;

    const certsDir = join(process.env.SECURE_STORAGE_DIR ?? "./secure_storage", "certs");
    await mkdir(certsDir, { recursive: true });
    const finalPath = join(certsDir, fileName);
    await copyFile(certTempPath, finalPath);
    await unlink(certTempPath);
  } catch (error) {
    request.server.log.error(error);
    return reply.status(500).send({ message: "Failed to sign doctor CSR via step-ca" });
  }

  await request.server.prisma.$transaction([
    request.server.prisma.doctorCertificate.updateMany({
      where: {
        fkDoctor: existing.fkUser,
        status: "ACTIVE",
      },
      data: {
        status: "REVOKED",
        revokedAt: new Date(),
      },
    }),
    request.server.prisma.doctorRegistrationRequest.update({
      where: { uid: existing.uid },
      data: {
        status: "APPROVED",
        reviewedBy: auth.userId,
        reviewedAt: new Date(),
      },
    }),
    request.server.prisma.user.update({
      where: { uid: existing.fkUser },
      data: {
        status: "ACTIVE",
        role: "DOCTOR",
        doctor: {
          upsert: {
            create: {
              organisation: existing.organisation,
              specialisation: existing.specialisation,
              certificates: {
                create: {
                  serialNumber: certSerialNumber,
                  fileName: fileName,
                  expiresAt: expiresAt,
                  status: "ACTIVE",
                },
              },
            },
            update: {
              organisation: existing.organisation,
              specialisation: existing.specialisation,
              certificates: {
                create: {
                  serialNumber: certSerialNumber,
                  fileName: fileName,
                  expiresAt: expiresAt,
                  status: "ACTIVE",
                },
              },
            },
          },
        },
      },
    }),
  ]);

  request.server.audit.logFromRequest(request, {
    action: "DOCTOR_REGISTRATION_APPROVED",
    outcome: "SUCCESS",
    targetUserId: existing.fkUser,
  });

  return reply.send({ status: "APPROVED" });
}

export async function rejectDoctorRegistrationHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = requireAdmin(request, reply);
  if (!auth) return;
  const params = request.params as RequestParams;
  const body = request.body as RejectBody;

  const existing = await request.server.prisma.doctorRegistrationRequest.findUnique({
    where: { uid: params.requestId },
  });
  if (!existing) {
    return reply.status(404).send({ message: "Doctor registration request not found" });
  }
  if (existing.status !== "PENDING") {
    return reply.status(409).send({ message: "Doctor registration request already reviewed" });
  }

  await request.server.prisma.$transaction([
    request.server.prisma.doctorRegistrationRequest.update({
      where: { uid: existing.uid },
      data: {
        status: "REJECTED",
        reviewReason: body.reason ?? null,
        reviewedBy: auth.userId,
        reviewedAt: new Date(),
      },
    }),
    request.server.prisma.user.update({
      where: { uid: existing.fkUser },
      data: { status: "REJECTED" },
    }),
  ]);

  request.server.audit.logFromRequest(request, {
    action: "DOCTOR_REGISTRATION_REJECTED",
    outcome: "SUCCESS",
    targetUserId: existing.fkUser,
  });

  return reply.send({ status: "REJECTED" });
}
