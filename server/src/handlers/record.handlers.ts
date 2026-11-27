import { createHash, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { MultipartFile } from "@fastify/multipart";

const MAX_ENCRYPTED_FILE_BYTES = Number(
  process.env.MAX_ENCRYPTED_FILE_BYTES ?? 200 * 1024 * 1024
);

const STORAGE_DIR =
  process.env.STORAGE_PATH ??
  process.env.SECURE_STORAGE_DIR ??
  path.resolve(process.cwd(), "secure_storage");

// Phase 2: all registered RSA public keys are validated as RSA-OAEP-2048.
// Therefore an RSA-OAEP encrypted DEK must be exactly 256 bytes.
const RSA_OAEP_2048_CIPHERTEXT_BYTES = 256;

interface CreateRecordBody {
  encryptedDek: string;
}

interface RecordParams {
  recordId: string;
}

interface FileParams {
  fileId: string;
}

interface SyncRecordDeviceAccessParams {
  recordId: string;
  deviceId: string;
}

interface SyncRecordDeviceAccessBody {
  encryptedDek: string;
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

interface RecordAccess {
  uid: string;
  ownerUserId: string;
  encryptedDek: string;
  isOwner: boolean;
}

function requireAuth(request: FastifyRequest, reply: FastifyReply) {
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

function storagePath(storageKey: string): string {
  return path.join(STORAGE_DIR, storageKey);
}

function generateStorageKey(): string {
  return randomBytes(32).toString("base64url");
}

function canUseXAccelRedirect(request: FastifyRequest): boolean {
  const header = request.headers["x-accel-available"];
  return Array.isArray(header) ? header.includes("1") : header === "1";
}

function isValidEncryptedDekCiphertext(encryptedDek: string): boolean {
  if (typeof encryptedDek !== "string" || encryptedDek.trim().length === 0) {
    return false;
  }

  const normalized = encryptedDek.trim();

  try {
    const decoded = Buffer.from(normalized, "base64");
    return decoded.length === RSA_OAEP_2048_CIPHERTEXT_BYTES;
  } catch {
    return false;
  }
}

const FILE_SELECT = {
  uid: true,
  encryptedName: true,
  encryptedMetadata: true,
  cipherVersion: true,
  iv: true,
  sizeBytes: true,
  contentHash: true,
  signature: true,
  fkSignerDevice: true,
  createdAt: true,
  updatedAt: true,
  signerDevice: { select: { signingPublicKeyJwk: true } },
} as const;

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

function formatFile(
  file: {
    uid: string;
    encryptedName: string;
    encryptedMetadata: string;
    cipherVersion: string;
    iv: string;
    sizeBytes: number;
    contentHash: string;
    signature: string;
    fkSignerDevice: string;
    createdAt: Date;
    updatedAt: Date;
  },
  signerDevice: { signingPublicKeyJwk: string | null } | null
) {
  let signerPublicKeyJwk: Record<string, unknown> = {};

  if (signerDevice?.signingPublicKeyJwk) {
    try {
      signerPublicKeyJwk = JSON.parse(signerDevice.signingPublicKeyJwk) as Record<
        string,
        unknown
      >;
    } catch {
      signerPublicKeyJwk = {};
    }
  }

  return {
    uid: file.uid,
    encryptedName: file.encryptedName,
    encryptedMetadata: file.encryptedMetadata,
    cipherVersion: file.cipherVersion,
    iv: file.iv,
    sizeBytes: file.sizeBytes,
    contentHash: file.contentHash,
    signature: file.signature,
    signerDeviceId: file.fkSignerDevice,
    signerPublicKeyJwk,
    createdAt: file.createdAt.toISOString(),
    updatedAt: file.updatedAt.toISOString(),
  };
}

async function getCurrentDevice(
  request: FastifyRequest,
  userId: string,
  deviceId: string
) {
  return request.server.prisma.device.findFirst({
    where: { uid: deviceId, fkUser: userId, revokedAt: null },
    select: { uid: true, signingPublicKeyJwk: true, rsaPublicKeyJwk: true },
  });
}

async function getRecordAccess(
  request: FastifyRequest,
  recordId: string,
  auth: NonNullable<FastifyRequest["auth"]>
): Promise<RecordAccess | null> {
  const record = await request.server.prisma.record.findUnique({
    where: { uid: recordId },
    select: {
      uid: true,
      fkUser: true,
      permissions: {
        where: {
          fkDevice: auth.deviceId,
          revokedAt: null,
          device: { revokedAt: null },
        },
        select: { encryptedDek: true },
        take: 1,
      },
      appointments: {
        where: {
          fkDoctor: auth.userId,
          status: "APPROVED",
        },
        select: { uid: true },
        take: 1,
      },
    },
  });

  if (!record || record.permissions.length === 0) {
    return null;
  }

  const isOwner = auth.role === "PATIENT" && record.fkUser === auth.userId;
  const isApprovedDoctor =
    auth.role === "DOCTOR" && record.fkUser !== auth.userId && record.appointments.length > 0;

  if (!isOwner && !isApprovedDoctor) {
    return null;
  }

  return {
    uid: record.uid,
    ownerUserId: record.fkUser,
    encryptedDek: record.permissions[0]!.encryptedDek,
    isOwner,
  };
}

async function findFileForDevice(
  request: FastifyRequest,
  fileId: string,
  auth: NonNullable<FastifyRequest["auth"]>
) {
  return request.server.prisma.files.findUnique({
    where: { uid: fileId },
    select: {
      uid: true,
      storageKey: true,
      encryptedName: true,
      encryptedMetadata: true,
      cipherVersion: true,
      iv: true,
      sizeBytes: true,
      contentHash: true,
      signature: true,
      fkSignerDevice: true,
      createdAt: true,
      updatedAt: true,
      signerDevice: {
        select: { signingPublicKeyJwk: true },
      },
      record: {
        select: {
          uid: true,
          fkUser: true,
          permissions: {
            where: {
              fkDevice: auth.deviceId,
              revokedAt: null,
              device: { revokedAt: null },
            },
            select: { encryptedDek: true },
            take: 1,
          },
          appointments: {
            where: {
              fkDoctor: auth.userId,
              status: "APPROVED",
            },
            select: { uid: true },
            take: 1,
          },
        },
      },
    },
  });
}

function hasFileRecordAccess(
  file: Awaited<ReturnType<typeof findFileForDevice>>,
  auth: NonNullable<FastifyRequest["auth"]>
) {
  if (!file || file.record.permissions.length === 0) {
    return false;
  }

  if (auth.role === "PATIENT" && file.record.fkUser === auth.userId) {
    return true;
  }

  return auth.role === "DOCTOR" && file.record.appointments.length > 0;
}

// ─── Multipart stream helpers ──────────────────────────────────────────────

interface ParsedUpload {
  metadata: UploadedMetadata;
  storageKey: string;
  bytesWritten: number;
  contentHash: string;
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

/**
 * Stream a multipart upload to disk while computing SHA-256 on the fly.
 * Returns the parsed metadata, the chosen storage key, the byte count
 * written, and the base64url-encoded hash.
 *
 * The caller is responsible for deleting the file on disk if validation
 * fails after this function returns.
 */
async function streamMultipartToDisk(
  request: FastifyRequest
): Promise<ParsedUpload> {
  await ensureStorageDir();

  const parts = request.parts();
  const fields: Partial<Record<string, string>> = {};
  let filePart: MultipartFile | null = null;

  for await (const part of parts) {
    if (part.type === "file") {
      if (filePart) {
        part.file.resume();
        throw Object.assign(new Error("Only one file allowed per upload"), {
          statusCode: 400,
        });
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
      throw Object.assign(new Error(`Missing required field: ${required}`), {
        statusCode: 400,
      });
    }
  }

  if (!filePart) {
    throw Object.assign(new Error("Missing file part"), { statusCode: 400 });
  }

  const declaredSize = Number(fields.sizeBytes);

  if (!Number.isFinite(declaredSize) || declaredSize <= 0) {
    filePart.file.resume();
    throw Object.assign(new Error("Invalid sizeBytes"), { statusCode: 400 });
  }

  if (declaredSize > MAX_ENCRYPTED_FILE_BYTES) {
    filePart.file.resume();
    throw Object.assign(new Error("Encrypted file exceeds configured size limit"), {
      statusCode: 413,
    });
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
      throw Object.assign(new Error("Encrypted file exceeds configured size limit"), {
        statusCode: 413,
      });
    }

    throw err;
  }

  if (filePart.file.truncated) {
    await safeUnlink(target);
    throw Object.assign(new Error("Encrypted file exceeds configured size limit"), {
      statusCode: 413,
    });
  }

  const contentHash = hash.digest("base64url");

  if (bytesWritten !== declaredSize) {
    await safeUnlink(target);
    throw Object.assign(new Error("Encrypted content size does not match metadata"), {
      statusCode: 400,
    });
  }

  if (contentHash !== fields.contentHash) {
    await safeUnlink(target);
    throw Object.assign(new Error("Encrypted content hash does not match metadata"), {
      statusCode: 400,
    });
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

// ─── Handlers ──────────────────────────────────────────────────────────────

export async function createRecordHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = requireAuth(request, reply);
  if (!auth) return;

  const body = request.body as CreateRecordBody;

  if (auth.role !== "PATIENT") {
    return reply.status(403).send({ message: "Only patients can own a medical record" });
  }

  if (!isValidEncryptedDekCiphertext(body.encryptedDek)) {
    request.server.audit.logFromRequest(request, {
      action: "RECORD_CREATED",
      outcome: "DENIED",
      details: {
        reason: "invalid_encrypted_dek_length",
      },
    });

    return reply.status(400).send({
      message: "encryptedDek has invalid length for RSA-OAEP-2048",
    });
  }

  const device = await getCurrentDevice(request, auth.userId, auth.deviceId);

  if (!device) {
    return reply.status(401).send({ message: "Current device is revoked or unknown" });
  }

  const existing = await request.server.prisma.record.findUnique({
    where: { fkUser: auth.userId },
    select: { uid: true },
  });

  if (existing) {
    return reply.status(409).send({ message: "Medical record already exists" });
  }

  const record = await request.server.prisma.record.create({
    data: {
      user: { connect: { uid: auth.userId } },
      permissions: {
        create: {
          encryptedDek: body.encryptedDek,
          device: { connect: { uid: auth.deviceId } },
        },
      },
    },
    select: { uid: true },
  });

  request.server.audit.logFromRequest(request, {
    action: "RECORD_CREATED",
    outcome: "SUCCESS",
    recordId: record.uid,
  });

  return reply.status(201).send({
    recordId: record.uid,
    encryptedDek: body.encryptedDek,
    status: "CREATED",
  });
}

export async function getMyRecordHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = requireAuth(request, reply);
  if (!auth) return;

  const record = await request.server.prisma.record.findUnique({
    where: { fkUser: auth.userId },
    select: { uid: true },
  });

  if (!record) {
    return reply.status(404).send({ message: "Medical record not found" });
  }

  const access = await getRecordAccess(request, record.uid, auth);

  if (!access) {
    return reply.status(403).send({ message: "Current device cannot decrypt this record" });
  }

  request.server.audit.logFromRequest(request, {
    action: "API_ACCESS",
    outcome: "SUCCESS",
    recordId: record.uid,
    details: { resource: "record_dek" },
  });

  return reply.send({ recordId: access.uid, encryptedDek: access.encryptedDek });
}

export async function listRecordFilesHandler(request: FastifyRequest, reply: FastifyReply) {
  const auth = requireAuth(request, reply);
  if (!auth) return;

  const params = request.params as RecordParams;

  const access = await getRecordAccess(request, params.recordId, auth);

  if (!access) {
    const exists = await request.server.prisma.record.findUnique({
      where: { uid: params.recordId },
      select: { uid: true },
    });

    return reply
      .status(exists ? 403 : 404)
      .send({ message: exists ? "Access to this record is not permitted" : "Record not found" });
  }

  const files = await request.server.prisma.files.findMany({
    where: { fkRecord: access.uid },
    orderBy: { createdAt: "desc" },
    select: FILE_SELECT,
  });

  request.server.audit.logFromRequest(request, {
    action: "FILE_METADATA_VIEWED",
    outcome: "SUCCESS",
    recordId: access.uid,
    details: { count: files.length },
  });

  return reply.send({
    recordId: access.uid,
    encryptedDek: access.encryptedDek,
    files: files.map((f) => formatFile(f, f.signerDevice)),
  });
}

export async function uploadRecordFileHandler(request: FastifyRequest, reply: FastifyReply) {
  const auth = requireAuth(request, reply);
  if (!auth) return;

  const params = request.params as RecordParams;

  const access = await getRecordAccess(request, params.recordId, auth);

  if (!access) {
    request.server.audit.logFromRequest(request, {
      action: "FILE_UPLOADED",
      outcome: "DENIED",
      recordId: params.recordId,
    });

    return reply.status(403).send({ message: "Access to this record is not permitted" });
  }

  if (!access.isOwner) {
    request.server.audit.logFromRequest(request, {
      action: "FILE_UPLOADED",
      outcome: "DENIED",
      recordId: access.uid,
      details: { reason: "doctor_file_actions_require_patient_approval" },
    });

    return reply.status(403).send({
      message: "Doctors must request upload approval from the patient",
    });
  }

  const device = await getCurrentDevice(request, auth.userId, auth.deviceId);

  if (!device?.signingPublicKeyJwk) {
    return reply.status(409).send({ message: "Current device has no signing public key" });
  }

  let parsed: ParsedUpload;

  try {
    parsed = await streamMultipartToDisk(request);
  } catch (error) {
    const statusCode = (error as { statusCode?: number }).statusCode ?? 400;
    request.log.error({ err: error }, "Upload failed");
    return reply.status(statusCode).send({ message: (error as Error).message });
  }

  try {
    const file = await request.server.prisma.files.create({
      data: {
        fkRecord: access.uid,
        encryptedName: parsed.metadata.encryptedName,
        encryptedMetadata: parsed.metadata.encryptedMetadata,
        storageKey: parsed.storageKey,
        cipherVersion: parsed.metadata.cipherVersion,
        iv: parsed.metadata.iv,
        sizeBytes: parsed.metadata.sizeBytes,
        contentHash: parsed.metadata.contentHash,
        signature: parsed.metadata.signature,
        fkSignerDevice: auth.deviceId,
      },
      select: FILE_SELECT,
    });

    request.server.audit.logFromRequest(request, {
      action: "FILE_UPLOADED",
      outcome: "SUCCESS",
      recordId: access.uid,
      fileId: file.uid,
      details: {
        sizeBytes: parsed.metadata.sizeBytes,
        cipherVersion: parsed.metadata.cipherVersion,
      },
    });

    return reply.status(201).send(formatFile(file, file.signerDevice));
  } catch (error) {
    await safeUnlink(storagePath(parsed.storageKey));
    request.log.error(error);
    return reply.status(500).send({ message: "Could not persist encrypted file metadata" });
  }
}

export async function downloadFileBlobHandler(request: FastifyRequest, reply: FastifyReply) {
  const auth = requireAuth(request, reply);
  if (!auth) return;

  const params = request.params as FileParams;

  const file = await findFileForDevice(request, params.fileId, auth);

  if (!file) {
    request.server.audit.logFromRequest(request, {
      action: "FILE_DOWNLOADED",
      outcome: "NOT_FOUND",
      fileId: params.fileId,
    });

    return reply.status(404).send({ message: "File not found" });
  }

  if (!hasFileRecordAccess(file, auth)) {
    request.server.audit.logFromRequest(request, {
      action: "FILE_DOWNLOADED",
      outcome: "DENIED",
      fileId: file.uid,
      recordId: file.record.uid,
    });

    return reply.status(403).send({ message: "Access to this file is not permitted" });
  }

  const target = storagePath(file.storageKey);

  if (canUseXAccelRedirect(request)) {
    request.server.audit.logFromRequest(request, {
      action: "FILE_DOWNLOADED",
      outcome: "SUCCESS",
      fileId: file.uid,
      recordId: file.record.uid,
      details: { sizeBytes: file.sizeBytes },
    });

    return reply
      .header("Content-Type", "application/octet-stream")
      .header("Cache-Control", "no-store")
      .header("Content-Disposition", `attachment; filename="${file.uid}.bin"`)
      .header("X-Accel-Redirect", `/internal/${file.storageKey}`)
      .send();
  }

  let stats;

  try {
    stats = await stat(target);
  } catch (error) {
    request.log.error({ err: error, fileId: file.uid }, "Encrypted blob missing from storage");

    request.server.audit.logFromRequest(request, {
      action: "FILE_DOWNLOADED",
      outcome: "ERROR",
      fileId: file.uid,
      recordId: file.record.uid,
    });

    return reply.status(500).send({ message: "Encrypted blob is missing from storage" });
  }

  if (!stats.isFile()) {
    request.log.error(
      { fileId: file.uid, storageKey: file.storageKey },
      "Storage entry is not a file"
    );

    request.server.audit.logFromRequest(request, {
      action: "FILE_DOWNLOADED",
      outcome: "ERROR",
      fileId: file.uid,
      recordId: file.record.uid,
    });

    return reply.status(500).send({ message: "Encrypted blob is not readable" });
  }

  request.server.audit.logFromRequest(request, {
    action: "FILE_DOWNLOADED",
    outcome: "SUCCESS",
    fileId: file.uid,
    recordId: file.record.uid,
    details: { sizeBytes: file.sizeBytes },
  });

  return reply
    .header("Content-Type", "application/octet-stream")
    .header("Cache-Control", "no-store")
    .header("Content-Disposition", `attachment; filename="${file.uid}.bin"`)
    .header("Content-Length", String(stats.size))
    .send(createReadStream(target));
}

export async function replaceFileHandler(request: FastifyRequest, reply: FastifyReply) {
  const auth = requireAuth(request, reply);
  if (!auth) return;

  const params = request.params as FileParams;

  const file = await findFileForDevice(request, params.fileId, auth);

  if (!file) {
    return reply.status(404).send({ message: "File not found" });
  }

  if (!hasFileRecordAccess(file, auth)) {
    return reply.status(403).send({ message: "Access to this file is not permitted" });
  }

  if (file.record.fkUser !== auth.userId) {
    return reply.status(403).send({ message: "Only the patient can replace files" });
  }

  const device = await getCurrentDevice(request, auth.userId, auth.deviceId);

  if (!device?.signingPublicKeyJwk) {
    return reply.status(409).send({ message: "Current device has no signing public key" });
  }

  let parsed: ParsedUpload;

  try {
    parsed = await streamMultipartToDisk(request);
  } catch (error) {
    const statusCode = (error as { statusCode?: number }).statusCode ?? 400;
    request.log.error({ err: error }, "Replace failed");
    return reply.status(statusCode).send({ message: (error as Error).message });
  }

  try {
    const updated = await request.server.prisma.files.update({
      where: { uid: file.uid },
      data: {
        encryptedName: parsed.metadata.encryptedName,
        encryptedMetadata: parsed.metadata.encryptedMetadata,
        storageKey: parsed.storageKey,
        cipherVersion: parsed.metadata.cipherVersion,
        iv: parsed.metadata.iv,
        sizeBytes: parsed.metadata.sizeBytes,
        contentHash: parsed.metadata.contentHash,
        signature: parsed.metadata.signature,
        fkSignerDevice: auth.deviceId,
      },
      select: FILE_SELECT,
    });

    await safeUnlink(storagePath(file.storageKey));

    request.server.audit.logFromRequest(request, {
      action: "FILE_REPLACED",
      outcome: "SUCCESS",
      recordId: file.record.uid,
      fileId: updated.uid,
      details: { sizeBytes: parsed.metadata.sizeBytes },
    });

    return reply.send(formatFile(updated, updated.signerDevice));
  } catch (error) {
    await safeUnlink(storagePath(parsed.storageKey));
    request.log.error(error);
    return reply.status(500).send({ message: "Could not replace encrypted file" });
  }
}

export async function deleteFileHandler(request: FastifyRequest, reply: FastifyReply) {
  const auth = requireAuth(request, reply);
  if (!auth) return;

  const params = request.params as FileParams;

  const file = await findFileForDevice(request, params.fileId, auth);

  if (!file) {
    return reply.status(404).send({ message: "File not found" });
  }

  if (!hasFileRecordAccess(file, auth)) {
    return reply.status(403).send({ message: "Access to this file is not permitted" });
  }

  if (file.record.fkUser !== auth.userId) {
    return reply.status(403).send({ message: "Only the patient can delete files" });
  }

  await request.server.prisma.files.delete({ where: { uid: file.uid } });
  await safeUnlink(storagePath(file.storageKey));

  request.server.audit.logFromRequest(request, {
    action: "FILE_DELETED",
    outcome: "SUCCESS",
    recordId: file.record.uid,
    fileId: file.uid,
  });

  return reply.send({ status: "DELETED" });
}

export async function syncRecordDeviceAccessHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = requireAuth(request, reply);
  if (!auth) return;

  const params = request.params as SyncRecordDeviceAccessParams;
  const body = request.body as SyncRecordDeviceAccessBody;

  const record = await request.server.prisma.record.findUnique({
    where: { uid: params.recordId },
    select: {
      uid: true,
      fkUser: true,
      permissions: {
        where: {
          fkDevice: auth.deviceId,
          revokedAt: null,
          device: { revokedAt: null },
        },
        select: { uid: true },
        take: 1,
      },
    },
  });

  if (!record) {
    request.server.audit.logFromRequest(request, {
      action: "PERMISSION_GRANTED",
      outcome: "NOT_FOUND",
      recordId: params.recordId,
      details: { targetDeviceId: params.deviceId },
    });

    return reply.status(404).send({ message: "Record not found" });
  }

  if (record.fkUser !== auth.userId) {
    request.server.audit.logFromRequest(request, {
      action: "PERMISSION_GRANTED",
      outcome: "DENIED",
      recordId: record.uid,
      details: { targetDeviceId: params.deviceId, reason: "not_record_owner" },
    });

    return reply.status(403).send({ message: "Only the record owner can sync device access" });
  }

  if (record.permissions.length === 0) {
    request.server.audit.logFromRequest(request, {
      action: "PERMISSION_GRANTED",
      outcome: "DENIED",
      recordId: record.uid,
      details: { targetDeviceId: params.deviceId, reason: "current_device_has_no_access" },
    });

    return reply.status(403).send({
      message: "Current device cannot share access to this record",
    });
  }

  const targetDevice = await request.server.prisma.device.findFirst({
    where: {
      uid: params.deviceId,
      fkUser: auth.userId,
      revokedAt: null,
    },
    select: { uid: true },
  });

  if (!targetDevice) {
    request.server.audit.logFromRequest(request, {
      action: "PERMISSION_GRANTED",
      outcome: "NOT_FOUND",
      recordId: record.uid,
      details: { targetDeviceId: params.deviceId, reason: "target_device_not_found_or_revoked" },
    });

    return reply.status(404).send({ message: "Target device not found or revoked" });
  }

  if (targetDevice.uid === auth.deviceId) {
    request.server.audit.logFromRequest(request, {
      action: "PERMISSION_GRANTED",
      outcome: "DENIED",
      recordId: record.uid,
      details: { targetDeviceId: targetDevice.uid, reason: "target_is_current_device" },
    });

    return reply.status(409).send({ message: "Current device already has access to this record" });
  }

  const existingPermission = await request.server.prisma.permissionsAccess.findUnique({
    where: {
      fkDevice_fkRecord: {
        fkDevice: targetDevice.uid,
        fkRecord: record.uid,
      },
    },
    select: {
      uid: true,
      revokedAt: true,
    },
  });

  if (existingPermission?.revokedAt) {
    request.server.audit.logFromRequest(request, {
      action: "PERMISSION_GRANTED",
      outcome: "DENIED",
      recordId: record.uid,
      details: {
        targetDeviceId: targetDevice.uid,
        reason: "permission_was_revoked",
      },
    });

    return reply.status(409).send({
      message: "Target device access was revoked and cannot be silently re-enabled",
    });
  }

  if (!isValidEncryptedDekCiphertext(body.encryptedDek)) {
    request.server.audit.logFromRequest(request, {
      action: "PERMISSION_GRANTED",
      outcome: "DENIED",
      recordId: record.uid,
      details: {
        targetDeviceId: targetDevice.uid,
        reason: "invalid_encrypted_dek_length",
      },
    });

    return reply.status(400).send({
      message: "encryptedDek has invalid length for RSA-OAEP-2048",
    });
  }

  await request.server.prisma.permissionsAccess.upsert({
    where: {
      fkDevice_fkRecord: {
        fkDevice: targetDevice.uid,
        fkRecord: record.uid,
      },
    },
    create: {
      fkDevice: targetDevice.uid,
      fkRecord: record.uid,
      encryptedDek: body.encryptedDek,
    },
    update: {
      encryptedDek: body.encryptedDek,
    },
  });

  request.server.audit.logFromRequest(request, {
    action: "PERMISSION_GRANTED",
    outcome: "SUCCESS",
    recordId: record.uid,
    details: {
      targetDeviceId: targetDevice.uid,
      mode: existingPermission ? "updated_existing_permission" : "created_new_permission",
    },
  });

  return reply.send({
    status: "SYNCED",
    recordId: record.uid,
    deviceId: targetDevice.uid,
  });
}
