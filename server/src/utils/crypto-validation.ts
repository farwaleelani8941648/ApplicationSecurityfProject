import { webcrypto } from "node:crypto";

const subtle = webcrypto.subtle;

export class CryptoValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CryptoValidationError";
  }
}

type PublicJwk = Record<string, unknown>;

type ImportedKeyLike = {
  algorithm: unknown;
};

type ImportJwkFunction = (
  format: "jwk",
  keyData: PublicJwk,
  algorithm: Record<string, unknown>,
  extractable: boolean,
  keyUsages: string[]
) => Promise<ImportedKeyLike>;

const importJwk = subtle.importKey.bind(subtle) as unknown as ImportJwkFunction;

function isObject(value: unknown): value is PublicJwk {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireString(jwk: PublicJwk, key: string, label: string): string {
  const value = jwk[key];

  if (typeof value !== "string" || value.length === 0) {
    throw new CryptoValidationError(`${label} is missing required JWK field "${key}"`);
  }

  return value;
}

function rejectPrivateMaterial(jwk: PublicJwk, label: string): void {
  const privateFields = ["d", "p", "q", "dp", "dq", "qi", "oth", "k"];

  for (const field of privateFields) {
    if (field in jwk) {
      throw new CryptoValidationError(`${label} must not contain private key material`);
    }
  }
}

function validateKeyOps(
  jwk: PublicJwk,
  requiredOperation: string,
  forbiddenOperations: string[],
  label: string
): void {
  const keyOps = jwk.key_ops;

  if (keyOps === undefined) {
    return;
  }

  if (!Array.isArray(keyOps) || !keyOps.every((op) => typeof op === "string")) {
    throw new CryptoValidationError(`${label} has invalid key_ops`);
  }

  if (!keyOps.includes(requiredOperation)) {
    throw new CryptoValidationError(`${label} must allow "${requiredOperation}" usage`);
  }

  for (const forbidden of forbiddenOperations) {
    if (keyOps.includes(forbidden)) {
      throw new CryptoValidationError(`${label} must not allow "${forbidden}" usage`);
    }
  }
}

function validateOptionalAlg(
  jwk: PublicJwk,
  allowedAlgorithms: string[],
  label: string
): void {
  const alg = jwk.alg;

  if (alg === undefined) {
    return;
  }

  if (typeof alg !== "string" || !allowedAlgorithms.includes(alg)) {
    throw new CryptoValidationError(
      `${label} has invalid alg. Expected one of: ${allowedAlgorithms.join(", ")}`
    );
  }
}

function validateOptionalUse(jwk: PublicJwk, expectedUse: string, label: string): void {
  const use = jwk.use;

  if (use === undefined) {
    return;
  }

  if (use !== expectedUse) {
    throw new CryptoValidationError(`${label} has invalid use. Expected "${expectedUse}"`);
  }
}

function normalizeBase64(input: string): string {
  const value = input.trim();

  if (value.length === 0) {
    throw new CryptoValidationError("encryptedDek must not be empty");
  }

  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);

  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(padded)) {
    throw new CryptoValidationError("encryptedDek must be valid base64");
  }

  return padded;
}

export async function validateRsaOaepPublicJwk(jwk: unknown): Promise<void> {
  const label = "rsaPublicKeyJwk";

  if (!isObject(jwk)) {
    throw new CryptoValidationError(`${label} must be an object`);
  }

  if (jwk.kty !== "RSA") {
    throw new CryptoValidationError(`${label} must be an RSA public key`);
  }

  requireString(jwk, "n", label);
  requireString(jwk, "e", label);
  rejectPrivateMaterial(jwk, label);

  validateOptionalAlg(jwk, ["RSA-OAEP", "RSA-OAEP-256"], label);
  validateOptionalUse(jwk, "enc", label);

  validateKeyOps(
    jwk,
    "encrypt",
    ["decrypt", "sign", "verify", "deriveKey", "deriveBits", "unwrapKey", "wrapKey"],
    label
  );

  let importedKey: ImportedKeyLike;

  try {
    importedKey = await importJwk(
      "jwk",
      jwk,
      {
        name: "RSA-OAEP",
        hash: "SHA-256",
      },
      false,
      ["encrypt"]
    );
  } catch {
    throw new CryptoValidationError(`${label} is not a valid RSA-OAEP SHA-256 public key`);
  }

  const algorithm = importedKey.algorithm as {
    name?: string;
    modulusLength?: number;
    hash?: { name?: string };
  };

  if (algorithm.name !== "RSA-OAEP") {
    throw new CryptoValidationError(`${label} must use RSA-OAEP`);
  }

  if (algorithm.modulusLength !== 2048) {
    throw new CryptoValidationError(`${label} must be RSA-2048`);
  }

  if (algorithm.hash?.name !== "SHA-256") {
    throw new CryptoValidationError(`${label} must use SHA-256`);
  }
}

export async function validateEcdsaP256PublicJwk(jwk: unknown): Promise<void> {
  const label = "signingPublicKeyJwk";

  if (!isObject(jwk)) {
    throw new CryptoValidationError(`${label} must be an object`);
  }

  if (jwk.kty !== "EC") {
    throw new CryptoValidationError(`${label} must be an EC public key`);
  }

  if (jwk.crv !== "P-256") {
    throw new CryptoValidationError(`${label} must use curve P-256`);
  }

  requireString(jwk, "x", label);
  requireString(jwk, "y", label);
  rejectPrivateMaterial(jwk, label);

  validateOptionalAlg(jwk, ["ES256"], label);
  validateOptionalUse(jwk, "sig", label);

  validateKeyOps(
    jwk,
    "verify",
    ["decrypt", "encrypt", "sign", "deriveKey", "deriveBits", "unwrapKey", "wrapKey"],
    label
  );

  let importedKey: ImportedKeyLike;

  try {
    importedKey = await importJwk(
      "jwk",
      jwk,
      {
        name: "ECDSA",
        namedCurve: "P-256",
      },
      false,
      ["verify"]
    );
  } catch {
    throw new CryptoValidationError(`${label} is not a valid ECDSA P-256 public key`);
  }

  const algorithm = importedKey.algorithm as {
    name?: string;
    namedCurve?: string;
  };

  if (algorithm.name !== "ECDSA") {
    throw new CryptoValidationError(`${label} must use ECDSA`);
  }

  if (algorithm.namedCurve !== "P-256") {
    throw new CryptoValidationError(`${label} must use curve P-256`);
  }
}

export function validateEncryptedDekForRsa2048(encryptedDek: unknown): void {
  if (typeof encryptedDek !== "string") {
    throw new CryptoValidationError("encryptedDek must be a string");
  }

  const decoded = Buffer.from(normalizeBase64(encryptedDek), "base64");

  if (decoded.length !== 256) {
    throw new CryptoValidationError("encryptedDek has invalid length for RSA-2048");
  }
}