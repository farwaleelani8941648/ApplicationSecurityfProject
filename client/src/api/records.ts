import { apiFetch, apiFetchArrayBuffer } from "./client";
import type { DpopKeyPair } from "../crypto/dpop";

export interface RecordAccessResponse {
  recordId: string;
  encryptedDek: string;
}

export interface FileSummary {
  uid: string;
  encryptedName: string;
  encryptedMetadata: string;
  cipherVersion: string;
  iv: string;
  sizeBytes: number;
  contentHash: string;
  signature: string;
  signerDeviceId: string;
  signerPublicKeyJwk: JsonWebKey;
  createdAt: string;
  updatedAt: string;
}

export interface ListRecordFilesResponse extends RecordAccessResponse {
  files: FileSummary[];
}

export interface UploadEnvelope {
  encryptedName: string;
  encryptedMetadata: string;
  cipherVersion: string;
  iv: string;
  sizeBytes: number;
  contentHash: string;
  signature: string;
  ciphertext: ArrayBuffer;
}

export interface SyncRecordDeviceAccessResponse {
  status: "SYNCED";
  recordId: string;
  deviceId: string;
}

export const getMyRecord = (token: string, dpopKeyPair: DpopKeyPair) =>
  apiFetch<RecordAccessResponse>("/records/me", token, dpopKeyPair);

export const createRecord = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  encryptedDek: string
) =>
  apiFetch<RecordAccessResponse & { status: string }>("/records", token, dpopKeyPair, {
    method: "POST",
    body: JSON.stringify({ encryptedDek }),
  });

export const listRecordFiles = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  recordId: string
) =>
  apiFetch<ListRecordFilesResponse>(`/records/${recordId}/files`, token, dpopKeyPair);

function envelopeToFormData(envelope: UploadEnvelope): FormData {
  const formData = new FormData();
  formData.append("encryptedName", envelope.encryptedName);
  formData.append("encryptedMetadata", envelope.encryptedMetadata);
  formData.append("cipherVersion", envelope.cipherVersion);
  formData.append("iv", envelope.iv);
  formData.append("sizeBytes", String(envelope.sizeBytes));
  formData.append("contentHash", envelope.contentHash);
  formData.append("signature", envelope.signature);
  formData.append(
    "file",
    new Blob([envelope.ciphertext], { type: "application/octet-stream" }),
    "blob"
  );
  return formData;
}

export const uploadRecordFile = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  recordId: string,
  envelope: UploadEnvelope
) =>
  apiFetch<FileSummary>(`/records/${recordId}/files`, token, dpopKeyPair, {
    method: "POST",
    body: envelopeToFormData(envelope),
  });

export const replaceRecordFile = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  fileId: string,
  envelope: UploadEnvelope
) =>
  apiFetch<FileSummary>(`/files/${fileId}`, token, dpopKeyPair, {
    method: "PUT",
    body: envelopeToFormData(envelope),
  });

export const deleteRecordFile = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  fileId: string
) =>
  apiFetch<{ status: "DELETED" }>(`/files/${fileId}`, token, dpopKeyPair, {
    method: "DELETE",
  });

export const downloadFileBlob = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  fileId: string
): Promise<ArrayBuffer> =>
  apiFetchArrayBuffer(`/files/${fileId}/blob`, token, dpopKeyPair);

export const syncRecordDeviceAccess = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  recordId: string,
  deviceId: string,
  encryptedDek: string
) =>
  apiFetch<SyncRecordDeviceAccessResponse>(
    `/records/${recordId}/devices/${deviceId}/access`,
    token,
    dpopKeyPair,
    {
      method: "POST",
      body: JSON.stringify({ encryptedDek }),
    }
  );