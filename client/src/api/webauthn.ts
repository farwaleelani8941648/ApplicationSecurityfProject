import { apiFetch, apiFetchArrayBuffer, apiPost, apiPostWithDpop } from "./client";
import type { DpopKeyPair } from "../crypto/dpop";

export interface CreateUserResponse {
  userId: string;
  status: string;
}

export interface RegisterOptionsResponse {
  publicKey: object;
  prfSalt: string;
}

export interface LoginOptionsResponse {
  publicKey: object;
  prfSalts: Record<string, string>;
}

export interface LoginCompleteResponse {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  refreshToken: string;
  user: {
    id: string;
    displayName: string;
    role: string;
    status: string;
    hasActiveCertificate?: boolean;
    deviceId: string;
  };
  crypto: {
    encryptedRsaPrivateKey: string;
    encryptedSigningKey: string;
    rsaPublicKeyJwk: object;
    signingPublicKeyJwk: object;
    prfSalt: string;
  };
}

export interface DoctorCertificate {
  uid: string;
  serialNumber: string;
  status: "ACTIVE" | "REVOKED" | "EXPIRED";
  expiresAt: string;
  createdAt: string;
}

export const createUser = (email: string, displayName: string) =>
  apiPost<CreateUserResponse>("/auth/register", { email, displayName });

export const createDoctorRegistration = (data: {
  email: string;
  firstName: string;
  lastName: string;
  birthDate: string;
  organisation: string;
  specialisation: string;
  csr: string;
}) =>
  apiPost<{ userId: string; requestId: string; status: "PENDING_ADMIN_APPROVAL" }>(
    "/auth/register/doctor",
    data
  );

export const bootstrapAdmin = (email: string, bootstrapToken: string) =>
  apiPost<{ userId: string; status: "ADMIN_PASSKEY_SETUP_REQUIRED" }>(
    "/auth/admin/bootstrap",
    { email, bootstrapToken }
  );

export const getRegistrationOptions = (userId: string) =>
  apiPost<RegisterOptionsResponse>("/auth/webauthn/register/options", { userId });

export const completeRegistration = (data: {
  userId: string;
  credential: object;
  rsaPublicKeyJwk: object;
  signingPublicKeyJwk: object;
  encryptedRsaPrivateKey: string;
  encryptedSigningKey: string;
  prfSalt: string;
  deviceName?: string;
}) => apiPost<{ status: string; userId: string }>("/auth/webauthn/register/complete", data);

export const getLoginOptions = (email: string) =>
  apiPost<LoginOptionsResponse>("/auth/webauthn/login/options", { email });

export const completeLogin = (data: { email: string; credential: object }, dpopProof: string) =>
  apiPostWithDpop<LoginCompleteResponse>("/auth/webauthn/login/complete", data, dpopProof);

export const getDoctorCertificates = (token: string, dpopKeyPair: DpopKeyPair) =>
  apiFetch<{ certificates: DoctorCertificate[] }>("/doctors/certificates", token, dpopKeyPair);

export const downloadDoctorCertificate = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  certId: string
) =>
  apiFetch<{ certificatePem: string; rootCaPem: string }>(
    `/doctors/certificates/${certId}/download`,
    token,
    dpopKeyPair
  );

export const downloadDoctorCertificateP12 = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  certId: string,
  privateKeyPem: string,
  password: string
) =>
  apiFetchArrayBuffer(`/doctors/certificates/${certId}/p12`, token, dpopKeyPair, {
    method: "POST",
    body: JSON.stringify({ privateKeyPem, password }),
  });

export const revokeDoctorCertificate = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  certId: string
) =>
  apiFetch<{ status: "REVOKED" }>(
    `/doctors/certificates/${certId}/revoke`,
    token,
    dpopKeyPair,
    { method: "POST" }
  );

export const requestNewCertificate = (token: string, dpopKeyPair: DpopKeyPair, csr: string) =>
  apiFetch<{ requestId: string; status: "PENDING" }>(
    "/doctors/certificates/request",
    token,
    dpopKeyPair,
    { method: "POST", body: JSON.stringify({ csr }) }
  );
