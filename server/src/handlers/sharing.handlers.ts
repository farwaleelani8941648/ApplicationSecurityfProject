import { createHash, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { MultipartFile } from "@fastify/multipart";
import type { Prisma } from "../generated/prisma/index.js";

const MAX_ENCRYPTED_FILE_BYTES = Number(
  process.env.MAX_ENCRYPTED_FILE_BYTES ?? 200 * 1024 * 1024
);

const STORAGE_DIR =
  process.env.STORAGE_PATH ??
  process.env.SECURE_STORAGE_DIR ??
  path.resolve(process.cwd(), "secure_storage");

const RSA_OAEP_2048_CIPHERTEXT_BYTES = 256;

interface DeviceAccessInput {
  deviceId: string;
  encryptedDek: string;
}

interface RecordParams {
  recordId: string;
}

interface DoctorParams {
  doctorId: string;
}

interface ShareParams extends RecordParams, DoctorParams {}

interface RequestParams {
  requestId: string;
}

interface FileParams {
  fileId: string;
}

interface ListDoctorsQuery {
  search?: string;
  organisation?: string;
  specialisation?: string;
  limit?: number;
  offset?: number;
}

interface SearchPatientsQuery {
  search: string;
  limit?: number;
  offset?: number;
}

interface CreateShareBody {
  doctorId: string;
  deviceAccess: DeviceAccessInput[];
}

interface CreateShareRequestBody {
  patientId: string;
  reason?: string;
}

interface ApproveShareRequestBody {
  deviceAccess: DeviceAccessInput[];
}

interface UploadedMetadata {
  encryptedName: string;
  encryptedMetadata: string;
  iv: string;
  cipherVersion: string;
  sizeBytes: number;
  contentHash: string;
  signature: string;
}

interface ParsedUpload {
  metadata: UploadedMetadata;
  storageKey: string;
  bytesWritten: number;
  contentHash: string;
}

function requireActiveAuth(request: FastifyRequest, reply: FastifyReply) {
  if (!request.auth) {
    reply.status(401).send({ message: "Authentication required" });
    return null;
  }

  if (request.auth.status !== "ACTIVE") {
    reply.status(403).send({ message: "Account is not active" });
    return null;
  }

  return request.auth;
}

function requirePatient(request: FastifyRequest, reply: FastifyReply) {
  const auth = requireActiveAuth(request, reply);
  if (!auth) return null;

  if (auth.role !== "PATIENT") {
    reply.status(403).send({ message: "Patient role required" });
    return null;
  }

  return auth;
}

function requireDoctor(request: FastifyRequest, reply: FastifyReply) {
  const auth = requireActiveAuth(request, reply);
  if (!auth) return null;

  if (auth.role !== "DOCTOR") {
    reply.status(403).send({ message: "Doctor role required" });
    return null;
  }

  return auth;
}

function httpError(message: string, statusCode: number) {
  return Object.assign(new Error(message), { statusCode });
}

function storagePath(storageKey: string): string {
  return path.join(STORAGE_DIR, storageKey);
}

function generateStorageKey(): string {
  return randomBytes(32).toString("base64url");
}

async function ensureStorageDir() {
  await mkdir(STORAGE_DIR, { recursive: true });
}

async function safeUnlink(target: string) {
  try {
    await unlink(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
}

function isValidEncryptedDekCiphertext(encryptedDek: string): boolean {
  if (typeof encryptedDek !== "string" || encryptedDek.trim().length === 0) {
    return false;
  }

  try {
    return Buffer.from(encryptedDek.trim(), "base64").length === RSA_OAEP_2048_CIPHERTEXT_BYTES;
  } catch {
    return false;
  }
}

function parseJwk(value: string | null): Record<string, unknown> {
  if (!value) return {};

  try {
    return JSON.parse(value) as Record<string, unknown>;
  } catch {
    // A stored JWK that fails to parse is corrupt data, not a client error:
    // surface it as 500 rather than silently handing the client an empty key.
    throw httpError("Stored public key is corrupt", 500);
  }
}

function formatDoctor(doctor: {
  uid: string;
  organisation: string;
  specialisation: string;
  user: { displayName: string };
  certificates?: { uid: string }[];
}) {
  return {
    uid: doctor.uid,
    displayName: doctor.user.displayName,
    organisation: doctor.organisation,
    specialisation: doctor.specialisation,
    hasActiveCertificate: Boolean(doctor.certificates?.length),
  };
}

function formatFileActionRequest(request: {
  uid: string;
  fkRecord: string;
  fkFile: string | null;
  fkDoctor: string;
  action: "UPLOAD" | "REPLACE" | "DELETE";
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  encryptedName: string | null;
  encryptedMetadata: string | null;
  cipherVersion: string | null;
  iv: string | null;
  sizeBytes: number | null;
  contentHash: string | null;
  signature: string | null;
  fkDoctorDevice: string;
  createdAt: Date;
  reviewedAt: Date | null;
  doctor: { user: { displayName: string } };
  doctorDevice: { signingPublicKeyJwk: string | null };
}) {
  return {
    uid: request.uid,
    recordId: request.fkRecord,
    fileId: request.fkFile,
    doctorId: request.fkDoctor,
    doctorName: request.doctor.user.displayName,
    action: request.action,
    status: request.status,
    encryptedName: request.encryptedName,
    encryptedMetadata: request.encryptedMetadata,
    cipherVersion: request.cipherVersion,
    iv: request.iv,
    sizeBytes: request.sizeBytes,
    contentHash: request.contentHash,
    signature: request.signature,
    signerDeviceId: request.fkDoctorDevice,
    signerPublicKeyJwk: parseJwk(request.doctorDevice.signingPublicKeyJwk),
    createdAt: request.createdAt.toISOString(),
    reviewedAt: request.reviewedAt?.toISOString() ?? null,
  };
}

async function getPatientOwnedRecord(
  request: FastifyRequest,
  recordId: string,
  patientId: string
) {
  const record = await request.server.prisma.record.findUnique({
    where: { uid: recordId },
    select: { uid: true, fkUser: true },
  });

  if (!record) {
    throw httpError("Record not found", 404);
  }

  if (record.fkUser !== patientId) {
    throw httpError("Only the record owner can perform this action", 403);
  }

  return record;
}

async function getActiveDoctorForSharing(request: FastifyRequest, doctorId: string) {
  return request.server.prisma.doctor.findFirst({
    where: {
      uid: doctorId,
      user: { role: "DOCTOR", status: "ACTIVE" },
      certificates: {
        some: { status: "ACTIVE", expiresAt: { gt: new Date() } },
      },
    },
    include: {
      user: { select: { displayName: true } },
      certificates: {
        where: { status: "ACTIVE", expiresAt: { gt: new Date() } },
        select: { uid: true },
        take: 1,
      },
    },
  });
}

async function getActiveDoctorDevices(request: FastifyRequest, doctorId: string) {
  const devices = await request.server.prisma.device.findMany({
    where: {
      fkUser: doctorId,
      revokedAt: null,
    },
    orderBy: { createdAt: "asc" },
    select: {
      uid: true,
      deviceName: true,
      rsaPublicKeyJwk: true,
    },
  });

  if (devices.some((device) => !device.rsaPublicKeyJwk)) {
    throw httpError("Doctor has active devices without RSA public keys", 409);
  }

  return devices.map((device) => ({
    uid: device.uid,
    deviceName: device.deviceName ?? "Unknown device",
    rsaPublicKeyJwk: device.rsaPublicKeyJwk!,
  }));
}

function validateDeviceAccessCoverage(
  activeDevices: { uid: string }[],
  deviceAccess: DeviceAccessInput[]
) {
  const activeIds = new Set(activeDevices.map((device) => device.uid));
  const encryptedDekByDevice = new Map<string, string>();

  for (const item of deviceAccess) {
    if (encryptedDekByDevice.has(item.deviceId)) {
      throw httpError("Duplicate device access entry", 400);
    }

    if (!activeIds.has(item.deviceId)) {
      throw httpError("Device access does not match active doctor devices", 409);
    }

    if (!isValidEncryptedDekCiphertext(item.encryptedDek)) {
      throw httpError("encryptedDek has invalid length for RSA-OAEP-2048", 400);
    }

    encryptedDekByDevice.set(item.deviceId, item.encryptedDek);
  }

  if (encryptedDekByDevice.size !== activeIds.size) {
    throw httpError("Device access must cover exactly all active doctor devices", 409);
  }

  return encryptedDekByDevice;
}

async function upsertDoctorDevicePermissions(
  tx: Prisma.TransactionClient,
  recordId: string,
  encryptedDekByDevice: Map<string, string>
) {
  await Promise.all(
    Array.from(encryptedDekByDevice.entries()).map(([deviceId, encryptedDek]) =>
      tx.permissionsAccess.upsert({
        where: {
          fkDevice_fkRecord: {
            fkDevice: deviceId,
            fkRecord: recordId,
          },
        },
        create: {
          fkDevice: deviceId,
          fkRecord: recordId,
          encryptedDek,
        },
        update: {
          encryptedDek,
          revokedAt: null,
        },
      })
    )
  );
}

async function ensureApprovedDoctorRecordAccess(
  request: FastifyRequest,
  recordId: string,
  doctorId: string,
  deviceId: string
) {
  const record = await request.server.prisma.record.findUnique({
    where: { uid: recordId },
    select: {
      uid: true,
      fkUser: true,
      permissions: {
        where: {
          fkDevice: deviceId,
          revokedAt: null,
          device: { revokedAt: null },
        },
        select: { uid: true },
        take: 1,
      },
      appointments: {
        where: {
          fkDoctor: doctorId,
          status: "APPROVED",
        },
        select: { uid: true },
        take: 1,
      },
    },
  });

  if (!record) {
    throw httpError("Record not found", 404);
  }

  if (record.permissions.length === 0 || record.appointments.length === 0) {
    throw httpError("Access to this record is not permitted", 403);
  }

  return record;
}

async function getCurrentDoctorDevice(request: FastifyRequest, doctorId: string, deviceId: string) {
  const device = await request.server.prisma.device.findFirst({
    where: {
      uid: deviceId,
      fkUser: doctorId,
      revokedAt: null,
    },
    select: {
      uid: true,
      signingPublicKeyJwk: true,
    },
  });

  if (!device?.signingPublicKeyJwk) {
    throw httpError("Current doctor device has no signing public key", 409);
  }

  return device;
}

async function cancelPendingDoctorFileActions(
  request: FastifyRequest,
  recordId: string,
  doctorId: string
) {
  const pendingActions = await request.server.prisma.fileActionRequest.findMany({
    where: {
      fkRecord: recordId,
      fkDoctor: doctorId,
      status: "PENDING",
    },
    select: { uid: true, storageKey: true },
  });

  await request.server.prisma.fileActionRequest.updateMany({
    where: {
      uid: { in: pendingActions.map((action) => action.uid) },
    },
    data: {
      status: "CANCELLED",
      reviewedAt: new Date(),
    },
  });

  await Promise.all(
    pendingActions
      .filter((action) => action.storageKey)
      .map((action) => safeUnlink(storagePath(action.storageKey!)).catch((error) => {
        request.log.error({ err: error, fileActionId: action.uid }, "Failed to delete staged blob");
      }))
  );
}

const REQUIRED_FIELDS = [
  "encryptedName",
  "encryptedMetadata",
  "iv",
  "cipherVersion",
  "sizeBytes",
  "contentHash",
  "signature",
] as const;

function isMultipartField(part: unknown): part is { fieldname: string; value: unknown } {
  return (
    typeof part === "object" &&
    part !== null &&
    "type" in part &&
    (part as { type: string }).type === "field"
  );
}

async function streamMultipartToDisk(request: FastifyRequest): Promise<ParsedUpload> {
  await ensureStorageDir();

  const parts = request.parts();
  const fields: Partial<Record<string, string>> = {};
  let filePart: MultipartFile | null = null;

  for await (const part of parts) {
    if (part.type === "file") {
      if (filePart) {
        part.file.resume();
        throw httpError("Only one file allowed per upload", 400);
      }

      filePart = part;
      break;
    }

    if (isMultipartField(part)) {
      fields[part.fieldname] = String(part.value);
    }
  }

  for (const required of REQUIRED_FIELDS) {
    if (!fields[required]) {
      if (filePart) filePart.file.resume();
      throw httpError(`Missing required field: ${required}`, 400);
    }
  }

  if (!filePart) {
    throw httpError("Missing file part", 400);
  }

  const declaredSize = Number(fields.sizeBytes);

  if (!Number.isFinite(declaredSize) || declaredSize <= 0) {
    filePart.file.resume();
    throw httpError("Invalid sizeBytes", 400);
  }

  if (declaredSize > MAX_ENCRYPTED_FILE_BYTES) {
    filePart.file.resume();
    throw httpError("Encrypted file exceeds configured size limit", 413);
  }

  const storageKey = generateStorageKey();
  const target = storagePath(storageKey);
  const hash = createHash("sha256");
  let bytesWritten = 0;
  let oversize = false;

  const counter = new Transform({
    transform(chunk, _enc, cb) {
      bytesWritten += chunk.length;

      if (bytesWritten > MAX_ENCRYPTED_FILE_BYTES) {
        oversize = true;
        cb(new Error("size limit exceeded"));
        return;
      }

      hash.update(chunk);
      cb(null, chunk);
    },
  });

  try {
    await pipeline(filePart.file, counter, createWriteStream(target, { flags: "wx" }));
  } catch (err) {
    await safeUnlink(target);

    if (oversize) {
      throw httpError("Encrypted file exceeds configured size limit", 413);
    }

    throw err;
  }

  if (filePart.file.truncated) {
    await safeUnlink(target);
    throw httpError("Encrypted file exceeds configured size limit", 413);
  }

  const contentHash = hash.digest("base64url");

  if (bytesWritten !== declaredSize) {
    await safeUnlink(target);
    throw httpError("Encrypted content size does not match metadata", 400);
  }

  if (contentHash !== fields.contentHash) {
    await safeUnlink(target);
    throw httpError("Encrypted content hash does not match metadata", 400);
  }

  return {
    metadata: {
      encryptedName: fields.encryptedName!,
      encryptedMetadata: fields.encryptedMetadata!,
      iv: fields.iv!,
      cipherVersion: fields.cipherVersion!,
      sizeBytes: declaredSize,
      contentHash,
      signature: fields.signature!,
    },
    storageKey,
    bytesWritten,
    contentHash,
  };
}

export async function listDoctorsHandler(request: FastifyRequest, reply: FastifyReply) {
  const auth = requireActiveAuth(request, reply);
  if (!auth) return;

  const query = request.query as ListDoctorsQuery;
  const search = query.search?.trim();
  const limit = query.limit ?? 20;
  const offset = query.offset ?? 0;

  const where = {
    user: {
      role: "DOCTOR" as const,
      status: "ACTIVE" as const,
      ...(search
        ? {
            displayName: {
              contains: search,
              mode: "insensitive" as const,
            },
          }
        : {}),
    },
    ...(query.organisation
      ? { organisation: { contains: query.organisation, mode: "insensitive" as const } }
      : {}),
    ...(query.specialisation
      ? { specialisation: { contains: query.specialisation, mode: "insensitive" as const } }
      : {}),
    certificates: {
      some: { status: "ACTIVE" as const, expiresAt: { gt: new Date() } },
    },
  };

  const [doctors, total] = await Promise.all([
    request.server.prisma.doctor.findMany({
      where,
      include: {
        user: { select: { displayName: true } },
        certificates: {
          where: { status: "ACTIVE", expiresAt: { gt: new Date() } },
          select: { uid: true },
          take: 1,
        },
      },
      orderBy: { user: { displayName: "asc" } },
      take: limit,
      skip: offset,
    }),
    request.server.prisma.doctor.count({ where }),
  ]);

  return reply.send({
    doctors: doctors.map(formatDoctor),
    total,
  });
}

export async function getDoctorShareTargetHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = requireActiveAuth(request, reply);
  if (!auth) return;

  const params = request.params as DoctorParams;
  const doctor = await getActiveDoctorForSharing(request, params.doctorId);

  if (!doctor) {
    return reply.status(404).send({ message: "Active certified doctor not found" });
  }

  let devices;

  try {
    devices = await getActiveDoctorDevices(request, doctor.uid);
  } catch (error) {
    return reply.status((error as { statusCode?: number }).statusCode ?? 500).send({
      message: (error as Error).message,
    });
  }

  if (devices.length === 0) {
    return reply.status(409).send({ message: "Doctor has no active trusted devices" });
  }

  return reply.send({
    doctor: formatDoctor(doctor),
    devices: devices.map((device) => ({
      deviceId: device.uid,
      deviceName: device.deviceName,
      rsaPublicKeyJwk: parseJwk(device.rsaPublicKeyJwk),
    })),
  });
}

export async function createRecordShareHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = requirePatient(request, reply);
  if (!auth) return;

  const params = request.params as RecordParams;
  const body = request.body as CreateShareBody;

  try {
    const record = await getPatientOwnedRecord(request, params.recordId, auth.userId);
    const doctor = await getActiveDoctorForSharing(request, body.doctorId);

    if (!doctor) {
      return reply.status(404).send({ message: "Active certified doctor not found" });
    }

    const activeDevices = await getActiveDoctorDevices(request, doctor.uid);
    const encryptedDekByDevice = validateDeviceAccessCoverage(activeDevices, body.deviceAccess);

    await request.server.prisma.$transaction(async (tx) => {
      await tx.doctorAppointment.upsert({
        where: {
          fkRecord_fkDoctor: {
            fkRecord: record.uid,
            fkDoctor: doctor.uid,
          },
        },
        create: {
          fkRecord: record.uid,
          fkPatient: auth.userId,
          fkDoctor: doctor.uid,
          requestedBy: auth.userId,
          status: "APPROVED",
          reviewedAt: new Date(),
          removedAt: null,
        },
        update: {
          fkPatient: auth.userId,
          requestedBy: auth.userId,
          status: "APPROVED",
          reason: null,
          reviewedAt: new Date(),
          removedAt: null,
        },
      });

      await upsertDoctorDevicePermissions(tx, record.uid, encryptedDekByDevice);
    });

    request.server.audit.logFromRequest(request, {
      action: "RECORD_SHARED",
      outcome: "SUCCESS",
      recordId: record.uid,
      targetUserId: doctor.uid,
      details: {
        doctorId: doctor.uid,
        deviceCount: activeDevices.length,
      },
    });

    return reply.send({
      status: "SHARED",
      recordId: record.uid,
      doctorId: doctor.uid,
    });
  } catch (error) {
    const statusCode = (error as { statusCode?: number }).statusCode ?? 500;
    if (statusCode >= 500) request.log.error({ err: error }, "Record sharing failed");
    return reply.status(statusCode).send({ message: (error as Error).message });
  }
}

export async function listRecordSharesHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = requirePatient(request, reply);
  if (!auth) return;

  const params = request.params as RecordParams;

  try {
    const record = await getPatientOwnedRecord(request, params.recordId, auth.userId);
    const appointments = await request.server.prisma.doctorAppointment.findMany({
      where: { fkRecord: record.uid },
      orderBy: { createdAt: "desc" },
      include: {
        doctor: {
          include: {
            user: { select: { displayName: true } },
            certificates: {
              where: { status: "ACTIVE", expiresAt: { gt: new Date() } },
              select: { uid: true },
              take: 1,
            },
          },
        },
      },
    });

    const shares = await Promise.all(
      appointments.map(async (appointment) => {
        const [activeDeviceCount, activePermissionCount] = await Promise.all([
          request.server.prisma.device.count({
            where: { fkUser: appointment.fkDoctor, revokedAt: null },
          }),
          request.server.prisma.permissionsAccess.count({
            where: {
              fkRecord: record.uid,
              revokedAt: null,
              device: {
                fkUser: appointment.fkDoctor,
                revokedAt: null,
              },
            },
          }),
        ]);

        return {
          requestId: appointment.uid,
          doctor: formatDoctor(appointment.doctor),
          status: appointment.status,
          reason: appointment.reason,
          createdAt: appointment.createdAt.toISOString(),
          reviewedAt: appointment.reviewedAt?.toISOString() ?? null,
          removedAt: appointment.removedAt?.toISOString() ?? null,
          activeDeviceCount,
          activePermissionCount,
          needsResync:
            appointment.status === "APPROVED" && activeDeviceCount !== activePermissionCount,
        };
      })
    );

    return reply.send({ shares });
  } catch (error) {
    const statusCode = (error as { statusCode?: number }).statusCode ?? 500;
    if (statusCode >= 500) request.log.error({ err: error }, "List shares failed");
    return reply.status(statusCode).send({ message: (error as Error).message });
  }
}

export async function revokeRecordShareHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = requirePatient(request, reply);
  if (!auth) return;

  const params = request.params as ShareParams;

  try {
    const record = await getPatientOwnedRecord(request, params.recordId, auth.userId);
    const appointment = await request.server.prisma.doctorAppointment.findUnique({
      where: {
        fkRecord_fkDoctor: {
          fkRecord: record.uid,
          fkDoctor: params.doctorId,
        },
      },
      select: { uid: true, fkDoctor: true },
    });

    if (!appointment) {
      return reply.status(404).send({ message: "Doctor appointment not found" });
    }

    await request.server.prisma.$transaction([
      request.server.prisma.doctorAppointment.update({
        where: { uid: appointment.uid },
        data: {
          status: "REMOVED",
          removedAt: new Date(),
          reviewedAt: new Date(),
        },
      }),
      request.server.prisma.permissionsAccess.updateMany({
        where: {
          fkRecord: record.uid,
          revokedAt: null,
          device: {
            fkUser: appointment.fkDoctor,
          },
        },
        data: { revokedAt: new Date() },
      }),
    ]);

    await cancelPendingDoctorFileActions(request, record.uid, appointment.fkDoctor);

    request.server.audit.logFromRequest(request, {
      action: "RECORD_ACCESS_REVOKED",
      outcome: "SUCCESS",
      recordId: record.uid,
      targetUserId: appointment.fkDoctor,
    });

    return reply.send({ status: "REMOVED" });
  } catch (error) {
    const statusCode = (error as { statusCode?: number }).statusCode ?? 500;
    if (statusCode >= 500) request.log.error({ err: error }, "Record share revocation failed");
    return reply.status(statusCode).send({ message: (error as Error).message });
  }
}

export async function searchPatientsHandler(request: FastifyRequest, reply: FastifyReply) {
  const auth = requireDoctor(request, reply);
  if (!auth) return;

  const query = request.query as SearchPatientsQuery;
  const search = query.search.trim();
  const limit = query.limit ?? 10;
  const offset = query.offset ?? 0;

  const where = {
    role: "PATIENT" as const,
    status: "ACTIVE" as const,
    records: { isNot: null },
    displayName: {
      contains: search,
      mode: "insensitive" as const,
    },
  };

  const [patients, total] = await Promise.all([
    request.server.prisma.user.findMany({
      where,
      orderBy: { displayName: "asc" },
      select: { uid: true, displayName: true },
      take: limit,
      skip: offset,
    }),
    request.server.prisma.user.count({ where }),
  ]);

  request.server.audit.logFromRequest(request, {
    action: "API_ACCESS",
    outcome: "SUCCESS",
    details: {
      doctorAction: "searchPatients",
      resultCount: patients.length,
    },
  });

  return reply.send({
    patients: patients.map((patient) => ({
      patientId: patient.uid,
      displayName: patient.displayName,
    })),
    total,
  });
}

export async function createShareRequestHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = requireDoctor(request, reply);
  if (!auth) return;

  const body = request.body as CreateShareRequestBody;

  const patient = await request.server.prisma.user.findFirst({
    where: {
      uid: body.patientId,
      role: "PATIENT",
      status: "ACTIVE",
    },
    select: {
      uid: true,
      records: { select: { uid: true } },
    },
  });

  if (!patient?.records) {
    return reply.status(404).send({ message: "Patient record not found" });
  }

  const existing = await request.server.prisma.doctorAppointment.findUnique({
    where: {
      fkRecord_fkDoctor: {
        fkRecord: patient.records.uid,
        fkDoctor: auth.userId,
      },
    },
    select: { uid: true, status: true },
  });

  if (existing?.status === "APPROVED") {
    return reply.status(409).send({ message: "Doctor already has access to this record" });
  }

  if (existing?.status === "PENDING") {
    return reply.status(409).send({ message: "An access request is already pending" });
  }

  const requestRecord = existing
    ? await request.server.prisma.doctorAppointment.update({
        where: { uid: existing.uid },
        data: {
          fkPatient: patient.uid,
          requestedBy: auth.userId,
          status: "PENDING",
          reason: body.reason ?? null,
          reviewedAt: null,
          removedAt: null,
        },
        select: { uid: true },
      })
    : await request.server.prisma.doctorAppointment.create({
        data: {
          fkRecord: patient.records.uid,
          fkPatient: patient.uid,
          fkDoctor: auth.userId,
          requestedBy: auth.userId,
          status: "PENDING",
          reason: body.reason ?? null,
        },
        select: { uid: true },
      });

  request.server.audit.logFromRequest(request, {
    action: "DOCTOR_APPOINTMENT_REQUESTED",
    outcome: "SUCCESS",
    recordId: patient.records.uid,
    targetUserId: patient.uid,
    details: { requestId: requestRecord.uid },
  });

  return reply.status(201).send({
    requestId: requestRecord.uid,
    status: "PENDING",
  });
}

export async function listMyShareRequestsHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = requirePatient(request, reply);
  if (!auth) return;

  const requests = await request.server.prisma.doctorAppointment.findMany({
    where: {
      fkPatient: auth.userId,
      status: "PENDING",
    },
    orderBy: { createdAt: "desc" },
    include: {
      doctor: {
        include: {
          user: { select: { displayName: true } },
          certificates: {
            where: { status: "ACTIVE", expiresAt: { gt: new Date() } },
            select: { uid: true },
            take: 1,
          },
        },
      },
    },
  });

  return reply.send({
    requests: requests.map((item) => ({
      requestId: item.uid,
      recordId: item.fkRecord,
      doctor: formatDoctor(item.doctor),
      reason: item.reason,
      createdAt: item.createdAt.toISOString(),
    })),
  });
}

export async function approveShareRequestHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = requirePatient(request, reply);
  if (!auth) return;

  const params = request.params as RequestParams;
  const body = request.body as ApproveShareRequestBody;

  try {
    const appointment = await request.server.prisma.doctorAppointment.findFirst({
      where: {
        uid: params.requestId,
        fkPatient: auth.userId,
      },
      select: {
        uid: true,
        fkRecord: true,
        fkDoctor: true,
        status: true,
      },
    });

    if (!appointment) {
      return reply.status(404).send({ message: "Share request not found" });
    }

    if (appointment.status !== "PENDING") {
      return reply.status(409).send({ message: "Share request is not pending" });
    }

    const doctor = await getActiveDoctorForSharing(request, appointment.fkDoctor);
    if (!doctor) {
      return reply.status(409).send({ message: "Doctor is no longer active and certified" });
    }

    const activeDevices = await getActiveDoctorDevices(request, appointment.fkDoctor);
    const encryptedDekByDevice = validateDeviceAccessCoverage(activeDevices, body.deviceAccess);

    await request.server.prisma.$transaction(async (tx) => {
      await tx.doctorAppointment.update({
        where: { uid: appointment.uid },
        data: {
          status: "APPROVED",
          reviewedAt: new Date(),
          removedAt: null,
        },
      });

      await upsertDoctorDevicePermissions(tx, appointment.fkRecord, encryptedDekByDevice);
    });

    request.server.audit.logFromRequest(request, {
      action: "DOCTOR_APPOINTMENT_APPROVED",
      outcome: "SUCCESS",
      recordId: appointment.fkRecord,
      targetUserId: appointment.fkDoctor,
      details: {
        requestId: appointment.uid,
        deviceCount: activeDevices.length,
      },
    });

    return reply.send({ status: "APPROVED" });
  } catch (error) {
    const statusCode = (error as { statusCode?: number }).statusCode ?? 500;
    if (statusCode >= 500) request.log.error({ err: error }, "Share approval failed");
    return reply.status(statusCode).send({ message: (error as Error).message });
  }
}

export async function rejectShareRequestHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = requirePatient(request, reply);
  if (!auth) return;

  const params = request.params as RequestParams;
  const appointment = await request.server.prisma.doctorAppointment.findFirst({
    where: {
      uid: params.requestId,
      fkPatient: auth.userId,
    },
    select: { uid: true, status: true, fkRecord: true, fkDoctor: true },
  });

  if (!appointment) {
    return reply.status(404).send({ message: "Share request not found" });
  }

  if (appointment.status !== "PENDING") {
    return reply.status(409).send({ message: "Share request is not pending" });
  }

  await request.server.prisma.doctorAppointment.update({
    where: { uid: appointment.uid },
    data: {
      status: "REJECTED",
      reviewedAt: new Date(),
    },
  });

  request.server.audit.logFromRequest(request, {
    action: "DOCTOR_APPOINTMENT_REJECTED",
    outcome: "SUCCESS",
    recordId: appointment.fkRecord,
    targetUserId: appointment.fkDoctor,
    details: { requestId: appointment.uid },
  });

  return reply.send({ status: "REJECTED" });
}

export async function listDoctorPatientsHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = requireDoctor(request, reply);
  if (!auth) return;

  const appointments = await request.server.prisma.doctorAppointment.findMany({
    where: {
      fkDoctor: auth.userId,
      status: { in: ["PENDING", "APPROVED"] },
    },
    orderBy: { createdAt: "desc" },
    include: {
      patient: { select: { uid: true, displayName: true } },
      record: {
        select: {
          uid: true,
          _count: { select: { files: true } },
        },
      },
    },
  });

  return reply.send({
    patients: appointments.map((appointment) => ({
      requestId: appointment.uid,
      patientId: appointment.patient.uid,
      displayName: appointment.patient.displayName,
      recordId: appointment.record.uid,
      status: appointment.status,
      encryptedFiles: appointment.record._count.files,
      createdAt: appointment.createdAt.toISOString(),
    })),
  });
}

async function createStagedFileAction(
  request: FastifyRequest,
  reply: FastifyReply,
  auth: NonNullable<FastifyRequest["auth"]>,
  input: {
    recordId: string;
    fileId?: string | null;
    action: "UPLOAD" | "REPLACE";
  }
) {
  let parsed: ParsedUpload | null = null;

  try {
    await ensureApprovedDoctorRecordAccess(request, input.recordId, auth.userId, auth.deviceId);
    await getCurrentDoctorDevice(request, auth.userId, auth.deviceId);

    if (input.fileId) {
      const pending = await request.server.prisma.fileActionRequest.findFirst({
        where: {
          fkFile: input.fileId,
          status: "PENDING",
        },
        select: { uid: true },
      });

      if (pending) {
        throw httpError("A file action is already pending for this file", 409);
      }
    }

    parsed = await streamMultipartToDisk(request);

    const created = await request.server.prisma.fileActionRequest.create({
      data: {
        fkRecord: input.recordId,
        fkFile: input.fileId ?? null,
        fkDoctor: auth.userId,
        fkDoctorDevice: auth.deviceId,
        action: input.action,
        status: "PENDING",
        encryptedName: parsed.metadata.encryptedName,
        encryptedMetadata: parsed.metadata.encryptedMetadata,
        storageKey: parsed.storageKey,
        cipherVersion: parsed.metadata.cipherVersion,
        iv: parsed.metadata.iv,
        sizeBytes: parsed.metadata.sizeBytes,
        contentHash: parsed.metadata.contentHash,
        signature: parsed.metadata.signature,
      },
      include: {
        doctor: { include: { user: { select: { displayName: true } } } },
        doctorDevice: { select: { signingPublicKeyJwk: true } },
      },
    });

    request.server.audit.logFromRequest(request, {
      action: "FILE_ACTION_REQUESTED",
      outcome: "SUCCESS",
      recordId: input.recordId,
      fileId: input.fileId ?? undefined,
      details: {
        requestId: created.uid,
        actionType: input.action,
        sizeBytes: parsed.metadata.sizeBytes,
        cipherVersion: parsed.metadata.cipherVersion,
      },
    });

    return reply.status(201).send(formatFileActionRequest(created));
  } catch (error) {
    if (parsed) {
      await safeUnlink(storagePath(parsed.storageKey)).catch((unlinkError) => {
        request.log.error({ err: unlinkError }, "Failed to cleanup staged upload");
      });
    }

    const statusCode = (error as { statusCode?: number }).statusCode ?? 500;
    if (statusCode >= 500) request.log.error({ err: error }, "Staged file action failed");
    return reply.status(statusCode).send({ message: (error as Error).message });
  }
}

export async function createUploadFileActionHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = requireDoctor(request, reply);
  if (!auth) return;

  const params = request.params as RecordParams;
  return createStagedFileAction(request, reply, auth, {
    recordId: params.recordId,
    action: "UPLOAD",
  });
}

export async function createReplaceFileActionHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = requireDoctor(request, reply);
  if (!auth) return;

  const params = request.params as FileParams;
  const file = await request.server.prisma.files.findUnique({
    where: { uid: params.fileId },
    select: { uid: true, fkRecord: true },
  });

  if (!file) {
    return reply.status(404).send({ message: "File not found" });
  }

  return createStagedFileAction(request, reply, auth, {
    recordId: file.fkRecord,
    fileId: file.uid,
    action: "REPLACE",
  });
}

export async function createDeleteFileActionHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = requireDoctor(request, reply);
  if (!auth) return;

  const params = request.params as FileParams;

  try {
    const file = await request.server.prisma.files.findUnique({
      where: { uid: params.fileId },
      select: { uid: true, fkRecord: true },
    });

    if (!file) {
      return reply.status(404).send({ message: "File not found" });
    }

    await ensureApprovedDoctorRecordAccess(request, file.fkRecord, auth.userId, auth.deviceId);
    await getCurrentDoctorDevice(request, auth.userId, auth.deviceId);

    const pending = await request.server.prisma.fileActionRequest.findFirst({
      where: {
        fkFile: file.uid,
        status: "PENDING",
      },
      select: { uid: true },
    });

    if (pending) {
      return reply.status(409).send({ message: "A file action is already pending for this file" });
    }

    const created = await request.server.prisma.fileActionRequest.create({
      data: {
        fkRecord: file.fkRecord,
        fkFile: file.uid,
        fkDoctor: auth.userId,
        fkDoctorDevice: auth.deviceId,
        action: "DELETE",
        status: "PENDING",
      },
      include: {
        doctor: { include: { user: { select: { displayName: true } } } },
        doctorDevice: { select: { signingPublicKeyJwk: true } },
      },
    });

    request.server.audit.logFromRequest(request, {
      action: "FILE_ACTION_REQUESTED",
      outcome: "SUCCESS",
      recordId: file.fkRecord,
      fileId: file.uid,
      details: {
        requestId: created.uid,
        actionType: "DELETE",
      },
    });

    return reply.status(201).send(formatFileActionRequest(created));
  } catch (error) {
    const statusCode = (error as { statusCode?: number }).statusCode ?? 500;
    if (statusCode >= 500) request.log.error({ err: error }, "Delete file action failed");
    return reply.status(statusCode).send({ message: (error as Error).message });
  }
}

export async function listRecordFileActionsHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = requireActiveAuth(request, reply);
  if (!auth) return;

  const params = request.params as RecordParams;

  try {
    const record = await request.server.prisma.record.findUnique({
      where: { uid: params.recordId },
      select: { uid: true, fkUser: true },
    });

    if (!record) {
      return reply.status(404).send({ message: "Record not found" });
    }

    const isOwner = auth.role === "PATIENT" && record.fkUser === auth.userId;
    if (!isOwner && auth.role === "DOCTOR") {
      await ensureApprovedDoctorRecordAccess(request, record.uid, auth.userId, auth.deviceId);
    } else if (!isOwner) {
      return reply.status(403).send({ message: "Access to this record is not permitted" });
    }

    const requests = await request.server.prisma.fileActionRequest.findMany({
      where: {
        fkRecord: record.uid,
        ...(auth.role === "DOCTOR" ? { fkDoctor: auth.userId } : {}),
      },
      orderBy: { createdAt: "desc" },
      include: {
        doctor: { include: { user: { select: { displayName: true } } } },
        doctorDevice: { select: { signingPublicKeyJwk: true } },
      },
    });

    return reply.send({ requests: requests.map(formatFileActionRequest) });
  } catch (error) {
    const statusCode = (error as { statusCode?: number }).statusCode ?? 500;
    if (statusCode >= 500) request.log.error({ err: error }, "List file actions failed");
    return reply.status(statusCode).send({ message: (error as Error).message });
  }
}

export async function listDoctorFileActionsHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = requireDoctor(request, reply);
  if (!auth) return;

  const query = request.query as { limit?: number; offset?: number };
  const limit = query.limit ?? 50;
  const offset = query.offset ?? 0;
  const where = { fkDoctor: auth.userId };

  const [requests, total] = await Promise.all([
    request.server.prisma.fileActionRequest.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        doctor: { include: { user: { select: { displayName: true } } } },
        doctorDevice: { select: { signingPublicKeyJwk: true } },
      },
      take: limit,
      skip: offset,
    }),
    request.server.prisma.fileActionRequest.count({ where }),
  ]);

  return reply.send({ requests: requests.map(formatFileActionRequest), total });
}

export async function downloadFileActionBlobHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = requireActiveAuth(request, reply);
  if (!auth) return;

  const params = request.params as RequestParams;
  const action = await request.server.prisma.fileActionRequest.findUnique({
    where: { uid: params.requestId },
    include: {
      record: { select: { fkUser: true } },
    },
  });

  if (!action) {
    return reply.status(404).send({ message: "File action not found" });
  }

  const allowed =
    (auth.role === "PATIENT" && action.record.fkUser === auth.userId) ||
    (auth.role === "DOCTOR" && action.fkDoctor === auth.userId);

  if (!allowed) {
    return reply.status(403).send({ message: "Access to this file action is not permitted" });
  }

  if (action.status !== "PENDING") {
    // After review the staged blob is consumed (approved) or deleted (rejected),
    // so its storageKey may dangle in the DB — refuse instead of hitting a 500.
    return reply.status(409).send({ message: "Staged blob is only available while pending" });
  }

  if (!action.storageKey || action.action === "DELETE") {
    return reply.status(409).send({ message: "This file action has no staged blob" });
  }

  const target = storagePath(action.storageKey);
  let stats;

  try {
    stats = await stat(target);
  } catch (error) {
    request.log.error({ err: error, fileActionId: action.uid }, "Staged blob missing");
    return reply.status(500).send({ message: "Staged encrypted blob is missing from storage" });
  }

  return reply
    .header("Content-Type", "application/octet-stream")
    .header("Cache-Control", "no-store")
    .header("Content-Disposition", `attachment; filename="${action.uid}.bin"`)
    .header("Content-Length", String(stats.size))
    .send(createReadStream(target));
}

export async function approveFileActionHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = requirePatient(request, reply);
  if (!auth) return;

  const params = request.params as RequestParams;
  const action = await request.server.prisma.fileActionRequest.findUnique({
    where: { uid: params.requestId },
    include: {
      record: { select: { uid: true, fkUser: true } },
      targetFile: { select: { uid: true, storageKey: true } },
    },
  });

  if (!action) {
    return reply.status(404).send({ message: "File action not found" });
  }

  if (action.record.fkUser !== auth.userId) {
    return reply.status(403).send({ message: "Only the record owner can approve file actions" });
  }

  if (action.status !== "PENDING") {
    return reply.status(409).send({ message: "File action is not pending" });
  }

  let staleStorageKey: string | null = null;

  try {
    await request.server.prisma.$transaction(async (tx) => {
      if (action.action === "UPLOAD") {
        if (
          !action.storageKey ||
          !action.encryptedName ||
          !action.encryptedMetadata ||
          !action.cipherVersion ||
          !action.iv ||
          action.sizeBytes === null ||
          !action.contentHash ||
          !action.signature
        ) {
          throw httpError("Pending upload action is incomplete", 409);
        }

        await tx.files.create({
          data: {
            fkRecord: action.fkRecord,
            encryptedName: action.encryptedName,
            encryptedMetadata: action.encryptedMetadata,
            storageKey: action.storageKey,
            cipherVersion: action.cipherVersion,
            iv: action.iv,
            sizeBytes: action.sizeBytes,
            contentHash: action.contentHash,
            signature: action.signature,
            fkSignerDevice: action.fkDoctorDevice,
          },
        });
      } else if (action.action === "REPLACE") {
        if (!action.targetFile) {
          throw httpError("Target file no longer exists", 409);
        }

        if (
          !action.storageKey ||
          !action.encryptedName ||
          !action.encryptedMetadata ||
          !action.cipherVersion ||
          !action.iv ||
          action.sizeBytes === null ||
          !action.contentHash ||
          !action.signature
        ) {
          throw httpError("Pending replacement action is incomplete", 409);
        }

        staleStorageKey = action.targetFile.storageKey;

        await tx.files.update({
          where: { uid: action.targetFile.uid },
          data: {
            encryptedName: action.encryptedName,
            encryptedMetadata: action.encryptedMetadata,
            storageKey: action.storageKey,
            cipherVersion: action.cipherVersion,
            iv: action.iv,
            sizeBytes: action.sizeBytes,
            contentHash: action.contentHash,
            signature: action.signature,
            fkSignerDevice: action.fkDoctorDevice,
          },
        });
      } else {
        if (!action.targetFile) {
          throw httpError("Target file no longer exists", 409);
        }

        staleStorageKey = action.targetFile.storageKey;
        await tx.files.delete({ where: { uid: action.targetFile.uid } });
      }

      await tx.fileActionRequest.update({
        where: { uid: action.uid },
        data: {
          status: "APPROVED",
          reviewedAt: new Date(),
        },
      });
    });

    if (staleStorageKey) {
      await safeUnlink(storagePath(staleStorageKey)).catch((error) => {
        request.log.error({ err: error, storageKey: staleStorageKey }, "Failed to delete old blob");
      });
    }

    request.server.audit.logFromRequest(request, {
      action: "FILE_ACTION_APPROVED",
      outcome: "SUCCESS",
      recordId: action.fkRecord,
      fileId: action.fkFile ?? undefined,
      details: {
        requestId: action.uid,
        actionType: action.action,
      },
    });

    return reply.send({ status: "APPROVED" });
  } catch (error) {
    const statusCode = (error as { statusCode?: number }).statusCode ?? 500;
    if (statusCode >= 500) request.log.error({ err: error }, "Approve file action failed");
    return reply.status(statusCode).send({ message: (error as Error).message });
  }
}

export async function rejectFileActionHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = requirePatient(request, reply);
  if (!auth) return;

  const params = request.params as RequestParams;
  const action = await request.server.prisma.fileActionRequest.findUnique({
    where: { uid: params.requestId },
    include: { record: { select: { fkUser: true } } },
  });

  if (!action) {
    return reply.status(404).send({ message: "File action not found" });
  }

  if (action.record.fkUser !== auth.userId) {
    return reply.status(403).send({ message: "Only the record owner can reject file actions" });
  }

  if (action.status !== "PENDING") {
    return reply.status(409).send({ message: "File action is not pending" });
  }

  await request.server.prisma.fileActionRequest.update({
    where: { uid: action.uid },
    data: {
      status: "REJECTED",
      reviewedAt: new Date(),
    },
  });

  if (action.storageKey) {
    await safeUnlink(storagePath(action.storageKey)).catch((error) => {
      request.log.error({ err: error, fileActionId: action.uid }, "Failed to delete rejected blob");
    });
  }

  request.server.audit.logFromRequest(request, {
    action: "FILE_ACTION_REJECTED",
    outcome: "SUCCESS",
    recordId: action.fkRecord,
    fileId: action.fkFile ?? undefined,
    details: {
      requestId: action.uid,
      actionType: action.action,
    },
  });

  return reply.send({ status: "REJECTED" });
}
