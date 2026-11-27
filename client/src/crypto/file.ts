import {
  bytesToBase64,
  bufferToBase64,
  base64ToBuffer,
  bufferToBase64Url,
  concatBytes,
} from "./base64";

export async function generateRecordDek(): Promise<CryptoKey> {
  const rawDek = crypto.getRandomValues(new Uint8Array(32));

  const dek = await crypto.subtle.importKey(
    "raw",
    rawDek,
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"]
  );

  rawDek.fill(0);
  return dek;
}

export async function generateWrappedRecordDek(
  rsaPublicKey: CryptoKey
): Promise<{ dek: CryptoKey; encryptedDek: string }> {
  const rawDek = crypto.getRandomValues(new Uint8Array(32));

  const [dek, encryptedDek] = await Promise.all([
    crypto.subtle.importKey(
      "raw",
      rawDek,
      { name: "AES-GCM" },
      false,
      ["encrypt", "decrypt"]
    ),
    crypto.subtle.encrypt({ name: "RSA-OAEP" }, rsaPublicKey, rawDek),
  ]);

  rawDek.fill(0);

  return {
    dek,
    encryptedDek: bufferToBase64(encryptedDek),
  };
}

export async function wrapRecordDek(dek: CryptoKey, rsaPublicKey: CryptoKey): Promise<string> {
  const rawDek = await crypto.subtle.exportKey("raw", dek);
  const rawDekBytes = new Uint8Array(rawDek);

  const encrypted = await crypto.subtle.encrypt(
    { name: "RSA-OAEP" },
    rsaPublicKey,
    rawDekBytes
  );

  rawDekBytes.fill(0);
  return bufferToBase64(encrypted);
}

async function unwrapRecordDekWithExtractability(
  encryptedDek: string,
  rsaPrivateKey: CryptoKey,
  extractable: boolean
): Promise<CryptoKey> {
  const rawDek = await crypto.subtle.decrypt(
    { name: "RSA-OAEP" },
    rsaPrivateKey,
    base64ToBuffer(encryptedDek)
  );

  const rawDekBytes = new Uint8Array(rawDek);

  const dek = await crypto.subtle.importKey(
    "raw",
    rawDekBytes,
    { name: "AES-GCM" },
    extractable,
    ["encrypt", "decrypt"]
  );

  rawDekBytes.fill(0);
  return dek;
}

export async function unwrapRecordDek(
  encryptedDek: string,
  rsaPrivateKey: CryptoKey
): Promise<CryptoKey> {
  return unwrapRecordDekWithExtractability(encryptedDek, rsaPrivateKey, false);
}

export async function unwrapRecordDekForSync(
  encryptedDek: string,
  rsaPrivateKey: CryptoKey
): Promise<CryptoKey> {
  return unwrapRecordDekWithExtractability(encryptedDek, rsaPrivateKey, true);
}

export async function encryptText(plaintext: string, key: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(plaintext)
  );
  return bytesToBase64(concatBytes(iv, new Uint8Array(ciphertext)));
}

export async function decryptText(ciphertext: string, key: CryptoKey): Promise<string> {
  const combined = new Uint8Array(base64ToBuffer(ciphertext));
  const iv = combined.slice(0, 12);
  const data = combined.slice(12);
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data);
  return new TextDecoder().decode(plaintext);
}

export interface FileSignaturePayload {
  encryptedName: string;
  encryptedMetadata: string;
  cipherVersion: string;
  iv: string;
  sizeBytes: number;
  contentHash: string;
  recordId: string;
}

export interface EncryptedFileEnvelope extends FileSignaturePayload {
  ciphertext: ArrayBuffer;
  signature: string;
}

function canonicalFilePayload(payload: FileSignaturePayload): string {
  return JSON.stringify({
    cipherVersion: payload.cipherVersion,
    contentHash: payload.contentHash,
    encryptedMetadata: payload.encryptedMetadata,
    encryptedName: payload.encryptedName,
    iv: payload.iv,
    recordId: payload.recordId,
    sizeBytes: payload.sizeBytes,
  });
}

export async function signFilePayload(
  payload: FileSignaturePayload,
  signingPrivateKey: CryptoKey
): Promise<string> {
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    signingPrivateKey,
    new TextEncoder().encode(canonicalFilePayload(payload))
  );
  return bufferToBase64(signature);
}

export async function verifyFileSignature(
  payload: FileSignaturePayload & { signature: string },
  signingPublicKey: CryptoKey
): Promise<boolean> {
  return crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    signingPublicKey,
    base64ToBuffer(payload.signature),
    new TextEncoder().encode(canonicalFilePayload(payload))
  );
}

export async function encryptFileForUpload(
  file: File,
  examinationDate: string,
  dek: CryptoKey,
  signingPrivateKey: CryptoKey,
  recordId: string
): Promise<EncryptedFileEnvelope> {
  const cipherVersion = "aes-256-gcm:v1";
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = await file.arrayBuffer();
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, dek, plaintext);
  const contentHash = bufferToBase64Url(await crypto.subtle.digest("SHA-256", ciphertext));
  const encryptedName = await encryptText(file.name, dek);
  const encryptedMetadata = await encryptText(
    JSON.stringify({
      examinationDate,
      mimeType: file.type || "application/octet-stream",
      originalSize: file.size,
      lastModified: file.lastModified,
    }),
    dek
  );

  const payload: FileSignaturePayload = {
    encryptedName,
    encryptedMetadata,
    cipherVersion,
    iv: bytesToBase64(iv),
    sizeBytes: ciphertext.byteLength,
    contentHash,
    recordId,
  };

  return {
    ...payload,
    ciphertext,
    signature: await signFilePayload(payload, signingPrivateKey),
  };
}

export async function decryptFileContent(
  ciphertext: ArrayBuffer,
  ivBase64: string,
  dek: CryptoKey
): Promise<ArrayBuffer> {
  return crypto.subtle.decrypt(
    { name: "AES-GCM", iv: new Uint8Array(base64ToBuffer(ivBase64)) },
    dek,
    ciphertext
  );
}

export async function hashEncryptedContent(ciphertext: ArrayBuffer): Promise<string> {
  return bufferToBase64Url(await crypto.subtle.digest("SHA-256", ciphertext));
}