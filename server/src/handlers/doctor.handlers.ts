import { execFile } from "node:child_process";
import { createPrivateKey, createPublicKey, randomBytes, X509Certificate } from "node:crypto";
import { readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { promisify } from "node:util";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { FromSchema } from "json-schema-to-ts";
import { getCaCertificateChain, revokeDoctorCertificate } from "../utils/pki.ts";
import { downloadDoctorCertificateP12Schema, downloadDoctorCertificateSchema, revokeCertificateSchema } from "../schemas/doctor.schemas.ts";

const execFileAsync = promisify(execFile);

interface DownloadParams {
  certId: string;
}
interface RevokeParams {
  certId: string;
}

interface DownloadP12Params {
  certId: string;
}

interface DownloadP12Body {
  privateKeyPem: string;
  password: string;
}

export async function getDoctorCertificatesHandler(
  request: FastifyRequest,
  reply: FastifyReply
) {
  if (!request.auth) {
    return reply.status(401).send({ message: "Authentication required" });
  }

  const certificates = await request.server.prisma.doctorCertificate.findMany({
    where: { fkDoctor: request.auth.userId },
    orderBy: { createdAt: "desc" },
  });

  request.server.audit.logFromRequest(request, {
    action: "API_ACCESS",
    outcome: "SUCCESS",
    details: { resource: "certificates" },
  });

  return reply.send({ certificates });
}

export async function downloadDoctorCertificateHandler(
  request: FastifyRequest<{ Params: DownloadParams }>,
  reply: FastifyReply
) {
  if (!request.auth) {
    return reply.status(401).send({ message: "Authentication required" });
  }

  const cert = await request.server.prisma.doctorCertificate.findFirst({
    where: { uid: request.params.certId, fkDoctor: request.auth.userId },
  });

  if (!cert) {
    return reply.status(404).send({ message: "Certificate not found" });
  }

  const certsPath = join(process.env.SECURE_STORAGE_DIR ?? "./secure_storage", "certs");
  const certificatePem = await readFile(join(certsPath, cert.fileName), "utf8");
  const rootCaPem = await getCaCertificateChain();

  request.server.audit.logFromRequest(request, {
    action: "API_ACCESS",
    outcome: "SUCCESS",
    details: { resource: "certificate", certId: cert.uid, format: "PEM" },
  });

  return reply.send({
    certificatePem,
    rootCaPem,
  });
}

function assertPrivateKeyMatchesCertificate(privateKeyPem: string, certificatePem: string): void {
  const certificate = new X509Certificate(certificatePem);
  const privateKey = createPrivateKey(privateKeyPem);
  const publicFromPrivate = createPublicKey(privateKey).export({ format: "pem", type: "spki" });
  const publicFromCertificate = certificate.publicKey.export({ format: "pem", type: "spki" });

  if (publicFromPrivate !== publicFromCertificate) {
    throw new Error("Private key does not match this certificate");
  }
}

export async function downloadDoctorCertificateP12Handler(
  request: FastifyRequest<{ Params: DownloadP12Params; Body: DownloadP12Body }>,
  reply: FastifyReply
) {
  if (!request.auth) {
    return reply.status(401).send({ message: "Authentication required" });
  }

  const cert = await request.server.prisma.doctorCertificate.findFirst({
    where: {
      uid: request.params.certId,
      fkDoctor: request.auth.userId,
      status: "ACTIVE",
    },
  });

  if (!cert) {
    return reply.status(404).send({ message: "Active certificate not found" });
  }

  const certsPath = join(process.env.SECURE_STORAGE_DIR ?? "./secure_storage", "certs");
  const certificatePem = await readFile(join(certsPath, cert.fileName), "utf8");
  const chainPem = await getCaCertificateChain();

  try {
    assertPrivateKeyMatchesCertificate(request.body.privateKeyPem, certificatePem);
  } catch {
    return reply.status(400).send({ message: "Private key does not match this certificate" });
  }

  const id = randomBytes(16).toString("hex");
  const keyPath = join(tmpdir(), `doctor-${id}.key`);
  const certPath = join(tmpdir(), `doctor-${id}.crt`);
  const chainPath = join(tmpdir(), `doctor-${id}-chain.crt`);
  const passwordPath = join(tmpdir(), `doctor-${id}.pwd`);
  const p12Path = join(tmpdir(), `doctor-${id}.p12`);

  try {
    await Promise.all([
      writeFile(keyPath, request.body.privateKeyPem),
      writeFile(certPath, certificatePem),
      writeFile(chainPath, chainPem),
      writeFile(passwordPath, request.body.password),
    ]);

    await execFileAsync("openssl", [
      "pkcs12",
      "-export",
      "-inkey",
      keyPath,
      "-in",
      certPath,
      "-certfile",
      chainPath,
      "-out",
      p12Path,
      "-passout",
      `file:${passwordPath}`,
      "-name",
      "FolderSecure doctor certificate",
    ]);

    const p12 = await readFile(p12Path);

    request.server.audit.logFromRequest(request, {
      action: "API_ACCESS",
      outcome: "SUCCESS",
      details: { resource: "certificate", certId: cert.uid, format: "P12" },
    });

    return reply
      .header("Content-Type", "application/x-pkcs12")
      .header("Content-Disposition", `attachment; filename="doctor-cert-${cert.uid}.p12"`)
      .send(p12);
  } catch (error) {
    request.server.log.error(error);
    return reply.status(500).send({ message: "Failed to create PKCS#12 certificate" });
  } finally {
    await Promise.all([
      unlink(keyPath).catch(() => {}),
      unlink(certPath).catch(() => {}),
      unlink(chainPath).catch(() => {}),
      unlink(passwordPath).catch(() => {}),
      unlink(p12Path).catch(() => {}),
    ]);
  }
}

export async function revokeCertificateHandler(
  request: FastifyRequest<{ Params: RevokeParams }>,
  reply: FastifyReply
) {
  if (!request.auth) {
    return reply.status(401).send({ message: "Authentication required" });
  }

  const cert = await request.server.prisma.doctorCertificate.findFirst({
    where: { uid: request.params.certId, fkDoctor: request.auth.userId },
  });

  if (!cert || cert.status !== "ACTIVE") {
    return reply.status(404).send({ message: "Active certificate not found" });
  }

  try {
    await revokeDoctorCertificate(cert.serialNumber);
  } catch (error) {
    request.server.log.error(error);
    // Continue even if step-ca fails, we want to mark it as revoked in our DB
  }

  await request.server.prisma.doctorCertificate.update({
    where: { uid: cert.uid },
    data: { status: "REVOKED", revokedAt: new Date() },
  });

  request.server.audit.logFromRequest(request, {
    action: "CERTIFICATE_REVOKED",
    outcome: "SUCCESS",
    details: { serialNumber: cert.serialNumber },
  });

  return reply.send({ status: "REVOKED" });
}

export async function requestCertificateHandler(
  request: FastifyRequest<{ Body: { csr: string } }>,
  reply: FastifyReply
) {
  if (!request.auth) {
    return reply.status(401).send({ message: "Authentication required" });
  }

  const doctor = await request.server.prisma.doctor.findUnique({
    where: { uid: request.auth.userId },
    include: { user: true },
  });

  if (!doctor) {
    return reply.status(403).send({ message: "Only doctors can request certificates" });
  }

  // Check if there is already a pending request
  const existingPending = await request.server.prisma.doctorRegistrationRequest.findFirst({
    where: { fkUser: request.auth.userId, status: "PENDING" },
  });

  if (existingPending) {
    return reply.status(409).send({ message: "You already have a pending certificate request" });
  }

  // Create or update registration request
  const registrationRequest = await request.server.prisma.doctorRegistrationRequest.upsert({
    where: { fkUser: request.auth.userId },
    create: {
      fkUser: request.auth.userId,
      firstName: doctor.user.displayName.split(" ")[0] || "",
      lastName: doctor.user.displayName.split(" ").slice(1).join(" ") || "",
      birthDate: new Date(0), // Placeholder, not strictly needed for renewal
      organisation: doctor.organisation,
      specialisation: doctor.specialisation,
      csr: request.body.csr,
      status: "PENDING",
    },
    update: {
      csr: request.body.csr,
      status: "PENDING",
      reviewReason: null,
      reviewedBy: null,
      reviewedAt: null,
    },
  });

  request.server.audit.logFromRequest(request, {
    action: "DOCTOR_REGISTRATION_REQUESTED",
    outcome: "SUCCESS",
    details: { requestId: registrationRequest.uid, type: "RENEWAL" },
  });

  return reply.status(201).send({
    requestId: registrationRequest.uid,
    status: "PENDING",
  });
}
