import { SignJWT } from "jose";

export interface DpopKeyPair {
  privateKey: CryptoKey;
  publicKeyJwk: JsonWebKey;
}

// Generates a fresh session-ephemeral EC P-256 DPoP key pair.
// The private key is non-extractable; the public key is exported as JWK.
export async function generateDpopKeyPair(): Promise<DpopKeyPair> {
  const keyPair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false, // private key non-extractable
    ["sign", "verify"]
  );
  const publicKeyJwk = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
  return { privateKey: keyPair.privateKey, publicKeyJwk };
}

// Creates a DPoP proof JWT for a given HTTP method and absolute URL.
// htm: uppercase HTTP method, e.g. "GET", "POST"
// htu: absolute URL without query string, e.g. "http://localhost:3000/api/records/me"
export async function createDpopProof(
  privateKey: CryptoKey,
  publicKeyJwk: JsonWebKey,
  htm: string,
  htu: string
): Promise<string> {
  return new SignJWT({ htm, htu, jti: crypto.randomUUID() })
    .setProtectedHeader({ alg: "ES256", typ: "dpop+jwt", jwk: publicKeyJwk })
    .setIssuedAt()
    .sign(privateKey);
}
