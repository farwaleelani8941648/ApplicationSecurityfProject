import type { FastifyRequest } from "fastify";
import {
  decodeProtectedHeader,
  importJWK,
  jwtVerify,
  calculateJwkThumbprint,
  decodeJwt,
  type JWTPayload,
} from "jose";

export class DpopError extends Error {
  constructor(
    public readonly code: "invalid_dpop_proof" | "missing_dpop_proof",
    message?: string
  ) {
    super(message ?? code);
    this.name = "DpopError";
  }
}

export type DpopReplayStore = (
  jti: string,
  iatSeconds: number
) => Promise<void> | void;

const REPLAY_WINDOW_SECONDS = 120;
const CLOCK_TOLERANCE_SECONDS = 60;

// Local fallback: useful for tests/single-process usage.
// In the real Fastify app, we pass a DB-backed replay store.
const jtiCache = new Map<string, number>();
let cleanupCounter = 0;

function checkAndStoreJtiLocally(jti: string, iatSeconds: number): void {
  if (++cleanupCounter % 100 === 0) {
    const now = Date.now();
    for (const [id, exp] of jtiCache) {
      if (exp < now) jtiCache.delete(id);
    }
  }

  if (jtiCache.has(jti)) {
    throw new DpopError("invalid_dpop_proof", "jti replay detected");
  }

  jtiCache.set(jti, (iatSeconds + REPLAY_WINDOW_SECONDS) * 1000);
}

function validateIat(iatSeconds: number): void {
  const nowSeconds = Math.floor(Date.now() / 1000);

  if (iatSeconds < nowSeconds - CLOCK_TOLERANCE_SECONDS) {
    throw new DpopError("invalid_dpop_proof", "dpop proof is too old");
  }

  if (iatSeconds > nowSeconds + CLOCK_TOLERANCE_SECONDS) {
    throw new DpopError("invalid_dpop_proof", "dpop proof is from the future");
  }
}

export function getHtu(request: FastifyRequest): string {
  const host = request.headers.host ?? "localhost:3000";
  const forwardedProto = request.headers["x-forwarded-proto"];
  let scheme = (Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto)
    ?.split(",")[0]
    ?.trim() || "http";

  const rpOrigin = process.env.RP_ORIGIN;
  if (scheme === "http" && rpOrigin) {
    try {
      const origin = new URL(rpOrigin);
      if (origin.host === host) {
        scheme = origin.protocol.slice(0, -1);
      }
    } catch {
      // Keep the proxy-derived scheme when RP_ORIGIN is not a valid URL.
    }
  }

  return `${scheme}://${host}${request.url.split("?")[0]}`;
}

// Verifies a DPoP proof JWS and returns the JWK thumbprint (jkt).
export async function verifyDpopProof(
  proof: string,
  htm: string,
  htu: string,
  replayStore?: DpopReplayStore
): Promise<string> {
  let header: ReturnType<typeof decodeProtectedHeader>;

  try {
    header = decodeProtectedHeader(proof);
  } catch {
    throw new DpopError("invalid_dpop_proof", "cannot decode header");
  }

  if (header.typ !== "dpop+jwt") {
    throw new DpopError("invalid_dpop_proof", "typ must be dpop+jwt");
  }

  if (header.alg !== "ES256") {
    throw new DpopError("invalid_dpop_proof", "alg must be ES256");
  }

  const jwk = (header as Record<string, unknown>).jwk as Record<string, unknown> | undefined;

  if (!jwk || typeof jwk !== "object") {
    throw new DpopError("invalid_dpop_proof", "missing jwk in header");
  }

  if (jwk.kty !== "EC" || jwk.crv !== "P-256") {
    throw new DpopError("invalid_dpop_proof", "jwk must be EC P-256");
  }

  if ("d" in jwk) {
    throw new DpopError("invalid_dpop_proof", "jwk must not contain private key");
  }

  let publicKey: Awaited<ReturnType<typeof importJWK>>;

  try {
    publicKey = await importJWK(jwk as Parameters<typeof importJWK>[0], "ES256");
  } catch {
    throw new DpopError("invalid_dpop_proof", "cannot import jwk");
  }

  let payload: JWTPayload;

  try {
    ({ payload } = await jwtVerify(proof, publicKey, {
      typ: "dpop+jwt",
      clockTolerance: CLOCK_TOLERANCE_SECONDS,
    }));
  } catch {
    throw new DpopError("invalid_dpop_proof", "signature or claims invalid");
  }

  if (typeof payload.jti !== "string" || !payload.jti) {
    throw new DpopError("invalid_dpop_proof", "missing jti");
  }

  if (payload.htm !== htm) {
    throw new DpopError("invalid_dpop_proof", `htm mismatch: got ${payload.htm}, expected ${htm}`);
  }

  if (payload.htu !== htu) {
    throw new DpopError("invalid_dpop_proof", `htu mismatch: got ${payload.htu}, expected ${htu}`);
  }

  if (typeof payload.iat !== "number") {
    throw new DpopError("invalid_dpop_proof", "missing iat");
  }

  validateIat(payload.iat);

  if (replayStore) {
    await replayStore(payload.jti, payload.iat);
  } else {
    checkAndStoreJtiLocally(payload.jti, payload.iat);
  }

  return calculateJwkThumbprint(jwk as Parameters<typeof calculateJwkThumbprint>[0], "sha256");
}

// Verifies a DPoP proof AND checks it matches the cnf.jkt claim in the access token.
export async function verifyDpopBinding(
  token: string,
  proof: string,
  htm: string,
  htu: string,
  replayStore?: DpopReplayStore
): Promise<void> {
  const jkt = await verifyDpopProof(proof, htm, htu, replayStore);
  const claims = decodeJwt(token);
  const cnf = claims.cnf as { jkt?: string } | undefined;

  if (!cnf || cnf.jkt !== jkt) {
    throw new DpopError("invalid_dpop_proof", "jkt mismatch");
  }
}