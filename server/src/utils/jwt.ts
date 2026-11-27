import { SignJWT } from "jose";

export const ACCESS_TOKEN_EXPIRES_IN = 900;

// Issuer/audience claims, verified on every token check so tokens not minted by
// (or intended for) this service are rejected.
export const JWT_ISSUER = "care-folder";
export const JWT_AUDIENCE = "care-folder-api";

export function getJwtSecret(): Uint8Array {
  return new TextEncoder().encode(process.env.JWT_SECRET!);
}

export async function signAccessToken(payload: {
  userId: string;
  role: string;
  status: string;
  displayName: string;
  deviceId: string;
  dpopJkt: string;
  hasActiveCertificate?: boolean;
}): Promise<string> {
  return new SignJWT({
    sub: payload.userId,
    role: payload.role,
    status: payload.status,
    displayName: payload.displayName,
    deviceId: payload.deviceId,
    hasActiveCertificate: payload.hasActiveCertificate,
    cnf: { jkt: payload.dpopJkt },
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_EXPIRES_IN}s`)
    .sign(getJwtSecret());
}

export async function signRefreshToken(payload: {
  userId: string;
  deviceId: string;
}): Promise<string> {
  return new SignJWT({ sub: payload.userId, deviceId: payload.deviceId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getJwtSecret());
}
