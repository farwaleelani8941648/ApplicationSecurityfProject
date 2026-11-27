import { bytesToBase64, base64ToBuffer, concatBytes } from "./base64";

async function encryptJwk(jwk: JsonWebKey, key: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(JSON.stringify(jwk))
  );

  return bytesToBase64(concatBytes(iv, new Uint8Array(ciphertext)));
}

export async function decryptJwk(ciphertext: string, key: CryptoKey): Promise<JsonWebKey> {
  const combined = new Uint8Array(base64ToBuffer(ciphertext));
  const iv = combined.slice(0, 12);
  const data = combined.slice(12);

  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data);

  return JSON.parse(new TextDecoder().decode(plaintext)) as JsonWebKey;
}

export async function generateCryptoMaterial(encryptionKey: CryptoKey) {
  const [rsaKeyPair, signingKeyPair] = await Promise.all([
    crypto.subtle.generateKey(
      {
        name: "RSA-OAEP",
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: "SHA-256",
      },
      true,
      ["encrypt", "decrypt"]
    ),
    crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"]
    ),
  ]);

  const [rsaPublicKeyJwk, rsaPrivateJwk, signingPublicKeyJwk, signingPrivateJwk] =
    await Promise.all([
      crypto.subtle.exportKey("jwk", rsaKeyPair.publicKey),
      crypto.subtle.exportKey("jwk", rsaKeyPair.privateKey),
      crypto.subtle.exportKey("jwk", signingKeyPair.publicKey),
      crypto.subtle.exportKey("jwk", signingKeyPair.privateKey),
    ]);

  const [encryptedRsaPrivateKey, encryptedSigningKey] = await Promise.all([
    encryptJwk(rsaPrivateJwk, encryptionKey),
    encryptJwk(signingPrivateJwk, encryptionKey),
  ]);

  return {
    rsaPublicKeyJwk,
    signingPublicKeyJwk,
    encryptedRsaPrivateKey,
    encryptedSigningKey,
  };
}

export interface ClientCryptoMaterial {
  rsaPrivateKey: CryptoKey;
  rsaPublicKey: CryptoKey;
  signingPrivateKey: CryptoKey;
  signingPublicKey: CryptoKey;
}

export async function importClientCryptoMaterial(data: {
  rsaPrivateJwk: JsonWebKey;
  rsaPublicJwk: JsonWebKey;
  signingPrivateJwk: JsonWebKey;
  signingPublicJwk: JsonWebKey;
}): Promise<ClientCryptoMaterial> {
  const [rsaPrivateKey, rsaPublicKey, signingPrivateKey, signingPublicKey] = await Promise.all([
    crypto.subtle.importKey(
      "jwk",
      data.rsaPrivateJwk,
      { name: "RSA-OAEP", hash: "SHA-256" },
      false,
      ["decrypt"]
    ),
    crypto.subtle.importKey(
      "jwk",
      data.rsaPublicJwk,
      { name: "RSA-OAEP", hash: "SHA-256" },
      false,
      ["encrypt"]
    ),
    crypto.subtle.importKey(
      "jwk",
      data.signingPrivateJwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"]
    ),
    crypto.subtle.importKey(
      "jwk",
      data.signingPublicJwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"]
    ),
  ]);

  return {
    rsaPrivateKey,
    rsaPublicKey,
    signingPrivateKey,
    signingPublicKey,
  };
}

export async function importSigningPublicKey(jwk: JsonWebKey): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"]
  );
}

export async function importRsaPublicKey(jwk: JsonWebKey): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["encrypt"]
  );
}