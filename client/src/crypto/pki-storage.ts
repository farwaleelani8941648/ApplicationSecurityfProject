import { bytesToBase64, base64ToBuffer } from "./base64";

const DB_NAME = "pki-storage";
const STORE_NAME = "private-keys";

// PBKDF2 work factor for deriving the wrapping key from the doctor's passphrase.
const PBKDF2_ITERATIONS = 210_000;

// The certificate private key is stored encrypted so that a script running on
// the origin (e.g. via XSS) cannot read it: decryption requires the doctor's
// passphrase, which is never persisted. Only this envelope touches IndexedDB.
interface EncryptedKeyEnvelope {
  v: 1;
  salt: string; // base64 — PBKDF2 salt
  iv: string; // base64 — AES-GCM IV
  ct: string; // base64 — AES-GCM ciphertext of the PEM
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function isEnvelope(value: unknown): value is EncryptedKeyEnvelope {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { v?: unknown }).v === 1 &&
    typeof (value as EncryptedKeyEnvelope).salt === "string" &&
    typeof (value as EncryptedKeyEnvelope).iv === "string" &&
    typeof (value as EncryptedKeyEnvelope).ct === "string"
  );
}

async function deriveWrapKey(passphrase: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

function putValue(userId: string, value: EncryptedKeyEnvelope): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, "readwrite");
        const request = transaction.objectStore(STORE_NAME).put(value, userId);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      })
  );
}

function readValue(userId: string): Promise<unknown> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, "readonly");
        const request = transaction.objectStore(STORE_NAME).get(userId);
        request.onsuccess = () => resolve(request.result ?? null);
        request.onerror = () => reject(request.error);
      })
  );
}

export async function savePrivateKey(
  userId: string,
  privateKeyPem: string,
  passphrase: string
): Promise<void> {
  if (!passphrase) {
    throw new Error("A passphrase is required to protect the certificate key");
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveWrapKey(passphrase, salt);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(privateKeyPem)
  );

  await putValue(userId, {
    v: 1,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(ciphertext)),
  });
}

export async function getPrivateKey(userId: string, passphrase: string): Promise<string | null> {
  const stored = await readValue(userId);
  if (stored == null) return null;

  // Backward compatibility: keys saved before encryption was added were stored
  // as a raw PEM string. Return as-is so existing doctors can still export once.
  if (typeof stored === "string") return stored;

  if (!isEnvelope(stored)) return null;

  const salt = new Uint8Array(base64ToBuffer(stored.salt));
  const iv = new Uint8Array(base64ToBuffer(stored.iv));
  const key = await deriveWrapKey(passphrase, salt);

  // AES-GCM throws on a wrong passphrase (auth-tag mismatch); the caller maps
  // that to a "wrong passphrase" message.
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    key,
    base64ToBuffer(stored.ct)
  );

  return new TextDecoder().decode(plaintext);
}

export async function clearPrivateKey(userId: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    const request = transaction.objectStore(STORE_NAME).delete(userId);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}
