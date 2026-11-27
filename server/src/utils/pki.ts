import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { writeFile, readFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomBytes, X509Certificate } from "node:crypto";

const execFileAsync = promisify(execFile);

export async function signDoctorCsr(csrPem: string): Promise<{
  certificatePem: string;
  serialNumber: string;
  expiresAt: Date;
  fileName: string;
  certPath: string;
}> {
  const caUrl = process.env.STEP_CA_URL ?? "https://step-ca:9000";
  const password = process.env.STEP_CA_PROVISIONER_PASSWORD;

  if (!password) {
    throw new Error("mTLS PKI configuration is incomplete (password missing)");
  }

  const id = randomBytes(8).toString("hex");
  const csrPath = join(tmpdir(), `request-${id}.csr`);
  const certPath = join(tmpdir(), `issued-${id}.crt`);
  const pwdPath = join(tmpdir(), `pwd-${id}.txt`);
  const rootPath = "/stepca_data/certs/root_ca.crt";

  try {
    await Promise.all([
      writeFile(csrPath, csrPem),
      writeFile(pwdPath, password),
    ]);

    const stepEnv = { ...process.env, HOME: "/tmp", STEPPATH: "/tmp" };

    await execFileAsync(
      "step",
      [
        "ca",
        "sign",
        "--provisioner",
        "admin",
        "--password-file",
        pwdPath,
        "--not-after=8760h",
        "--ca-url",
        caUrl,
        "--root",
        rootPath,
        csrPath,
        certPath,
        "--force",
      ],
      { env: stepEnv }
    );

    const [certificatePem, serialResult] = await Promise.all([
      readFile(certPath, "utf8"),
      execFileAsync("step", ["certificate", "inspect", certPath, "--format", "json"], {
        env: stepEnv,
      }),
    ]);

    const certData = JSON.parse(serialResult.stdout);
    const serialNumber = certData.serial_number;
    const expiresAt = new Date(certData.validity.end);
    const fileName = `issued-${id}.crt`;

    return { certificatePem, serialNumber, expiresAt, fileName, certPath };
  } finally {
    // Cleanup temporary files
    await Promise.all([
      unlink(csrPath).catch(() => {}),
      unlink(pwdPath).catch(() => {}),
    ]);
  }
}

export async function revokeDoctorCertificate(serialNumber: string): Promise<void> {
  const caUrl = process.env.STEP_CA_URL ?? "https://step-ca:9000";
  const password = process.env.STEP_CA_PROVISIONER_PASSWORD;
  const id = randomBytes(8).toString("hex");
  const pwdPath = join(tmpdir(), `pwd-revoke-${id}.txt`);
  const rootPath = "/stepca_data/certs/root_ca.crt";

  try {
    await writeFile(pwdPath, password!);
    await execFileAsync(
      "step",
      [
        "ca",
        "revoke",
        serialNumber,
        "--provisioner",
        "admin",
        "--password-file",
        pwdPath,
        "--ca-url",
        caUrl,
        "--root",
        rootPath,
      ],
      { env: { ...process.env, HOME: "/tmp", STEPPATH: "/tmp" } }
    );
  } finally {
    await unlink(pwdPath).catch(() => {});
  }
}

export async function getRootCertificate(): Promise<string> {
  const rootPath = "/stepca_data/certs/root_ca.crt";
  return await readFile(rootPath, "utf8");
}

export async function getCaCertificateChain(): Promise<string> {
  const intermediatePath = "/stepca_data/certs/intermediate_ca.crt";
  const rootPath = "/stepca_data/certs/root_ca.crt";
  const [intermediatePem, rootPem] = await Promise.all([
    readFile(intermediatePath, "utf8"),
    readFile(rootPath, "utf8"),
  ]);
  return `${intermediatePem.trim()}\n${rootPem}`;
}

function normalizeSerialNumber(serialNumber: string): string {
  const hex = serialNumber.toLowerCase().replace(/[^0-9a-f]/g, "");
  return BigInt(`0x${hex}`).toString(10);
}

function assertCertificateDates(certificate: X509Certificate, name: string): void {
  const now = Date.now();
  const validFrom = Date.parse(certificate.validFrom);
  const validTo = Date.parse(certificate.validTo);

  if (Number.isNaN(validFrom) || Number.isNaN(validTo) || now < validFrom || now > validTo) {
    throw new Error(`${name} certificate is not currently valid`);
  }
}

export function decodeForwardedClientCertificate(value: string): string | Buffer {
  const decoded = decodeURIComponent(value);
  if (decoded.includes("-----BEGIN CERTIFICATE-----")) {
    return decoded;
  }

  const fallbackDecoded = decodeURIComponent(value.replace(/\+/g, " "));
  if (fallbackDecoded.includes("-----BEGIN CERTIFICATE-----")) {
    return fallbackDecoded;
  }

  const base64Der = decoded.replace(/[^A-Za-z0-9+/=]/g, "");
  return Buffer.from(base64Der, "base64");
}

export async function verifyForwardedClientCertificate(certificatePem: string | Buffer): Promise<{
  serialNumber: string;
}> {
  const certificate = new X509Certificate(certificatePem);
  const intermediate = new X509Certificate(await readFile("/stepca_data/certs/intermediate_ca.crt", "utf8"));
  const root = new X509Certificate(await readFile("/stepca_data/certs/root_ca.crt", "utf8"));

  assertCertificateDates(certificate, "Client");
  assertCertificateDates(intermediate, "Intermediate CA");
  assertCertificateDates(root, "Root CA");

  if (certificate.issuer !== intermediate.subject || !certificate.verify(intermediate.publicKey)) {
    throw new Error("Client certificate was not signed by the configured intermediate CA");
  }

  if (intermediate.issuer !== root.subject || !intermediate.verify(root.publicKey)) {
    throw new Error("Intermediate CA was not signed by the configured root CA");
  }

  if (root.issuer !== root.subject || !root.verify(root.publicKey)) {
    throw new Error("Root CA is not self-signed");
  }

  return { serialNumber: normalizeSerialNumber(certificate.serialNumber) };
}
