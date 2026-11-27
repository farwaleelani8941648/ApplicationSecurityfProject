import { apiFetch } from "./client";
import type { DpopKeyPair } from "../crypto/dpop";

export interface DeviceSummary {
  uid: string;
  deviceName: string;
  current: boolean;
  status: "ACTIVE" | "REVOKED";
  passkeyCount: number;
  createdAt: string;
  lastSeenAt: string | null;
  revokedAt: string | null;
}

export interface ListMyDevicesResponse {
  devices: DeviceSummary[];
}

export interface AddDeviceOptionsResponse {
  publicKey: object;
  prfSalt: string;
}

export interface AddDeviceCompletePayload {
  credential: object;
  rsaPublicKeyJwk: object;
  signingPublicKeyJwk: object;
  encryptedRsaPrivateKey: string;
  encryptedSigningKey: string;
  prfSalt: string;
  deviceName?: string;
}

export interface AddDeviceCompleteResponse {
  status: "ADDED";
  device: DeviceSummary;
}

export const listMyDevices = (token: string, dpopKeyPair: DpopKeyPair) =>
  apiFetch<ListMyDevicesResponse>("/devices/me", token, dpopKeyPair);

export const getAddDeviceOptions = (token: string, dpopKeyPair: DpopKeyPair) =>
  apiFetch<AddDeviceOptionsResponse>("/devices/options", token, dpopKeyPair, {
    method: "POST",
  });

export const completeAddDevice = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  payload: AddDeviceCompletePayload
) =>
  apiFetch<AddDeviceCompleteResponse>("/devices/complete", token, dpopKeyPair, {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const revokeDevice = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  deviceId: string
) =>
  apiFetch<{ status: "REVOKED" | "ALREADY_REVOKED"; deviceId: string }>(
    `/devices/${deviceId}`,
    token,
    dpopKeyPair,
    { method: "DELETE" }
  );