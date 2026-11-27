import { apiFetch, apiFetchArrayBuffer } from "./client";
import type { DpopKeyPair } from "../crypto/dpop";
import type { UploadEnvelope } from "./records";

export interface DoctorSummary {
  uid: string;
  displayName: string;
  organisation: string;
  specialisation: string;
  hasActiveCertificate: boolean;
}

export interface DoctorShareTargetDevice {
  deviceId: string;
  deviceName: string;
  rsaPublicKeyJwk: JsonWebKey;
}

export interface DeviceAccessInput {
  deviceId: string;
  encryptedDek: string;
}

export interface RecordShareSummary {
  requestId: string;
  doctor: DoctorSummary;
  status: "PENDING" | "APPROVED" | "REJECTED" | "REMOVED";
  reason: string | null;
  createdAt: string;
  reviewedAt: string | null;
  removedAt: string | null;
  activeDeviceCount: number;
  activePermissionCount: number;
  needsResync: boolean;
}

export interface ShareRequestSummary {
  requestId: string;
  recordId: string;
  doctor: DoctorSummary;
  reason: string | null;
  createdAt: string;
}

export interface PatientSearchResult {
  patientId: string;
  displayName: string;
}

export interface DoctorPatientSummary {
  requestId: string;
  patientId: string;
  displayName: string;
  recordId: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "REMOVED";
  encryptedFiles: number;
  createdAt: string;
}

export interface FileActionSummary {
  uid: string;
  recordId: string;
  fileId: string | null;
  doctorId: string;
  doctorName: string;
  action: "UPLOAD" | "REPLACE" | "DELETE";
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  encryptedName: string | null;
  encryptedMetadata: string | null;
  cipherVersion: string | null;
  iv: string | null;
  sizeBytes: number | null;
  contentHash: string | null;
  signature: string | null;
  signerDeviceId: string;
  signerPublicKeyJwk: JsonWebKey;
  createdAt: string;
  reviewedAt: string | null;
}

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

export const listDoctors = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  search: string
) =>
  apiFetch<{ doctors: DoctorSummary[]; total: number }>(
    `/doctors?search=${encodeURIComponent(search)}&limit=20`,
    token,
    dpopKeyPair
  );

export const getDoctorShareTarget = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  doctorId: string
) =>
  apiFetch<{ doctor: DoctorSummary; devices: DoctorShareTargetDevice[] }>(
    `/doctors/${doctorId}/share-target`,
    token,
    dpopKeyPair
  );

export const createRecordShare = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  recordId: string,
  doctorId: string,
  deviceAccess: DeviceAccessInput[]
) =>
  apiFetch<{ status: "SHARED"; recordId: string; doctorId: string }>(
    `/records/${recordId}/shares`,
    token,
    dpopKeyPair,
    {
      method: "POST",
      body: JSON.stringify({ doctorId, deviceAccess }),
    }
  );

export const listRecordShares = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  recordId: string
) =>
  apiFetch<{ shares: RecordShareSummary[] }>(
    `/records/${recordId}/shares`,
    token,
    dpopKeyPair
  );

export const revokeRecordShare = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  recordId: string,
  doctorId: string
) =>
  apiFetch<{ status: "REMOVED" }>(
    `/records/${recordId}/shares/${doctorId}`,
    token,
    dpopKeyPair,
    { method: "DELETE" }
  );

export const searchPatients = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  search: string
) =>
  apiFetch<{ patients: PatientSearchResult[]; total: number }>(
    `/patients?search=${encodeURIComponent(search)}&limit=10`,
    token,
    dpopKeyPair
  );

export const createShareRequest = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  patientId: string,
  reason?: string
) =>
  apiFetch<{ requestId: string; status: "PENDING" }>(
    "/records/share-requests",
    token,
    dpopKeyPair,
    {
      method: "POST",
      body: JSON.stringify({ patientId, reason }),
    }
  );

export const listMyShareRequests = (token: string, dpopKeyPair: DpopKeyPair) =>
  apiFetch<{ requests: ShareRequestSummary[] }>(
    "/records/share-requests/me",
    token,
    dpopKeyPair
  );

export const approveShareRequest = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  requestId: string,
  deviceAccess: DeviceAccessInput[]
) =>
  apiFetch<{ status: "APPROVED" }>(
    `/records/share-requests/${requestId}/approve`,
    token,
    dpopKeyPair,
    {
      method: "POST",
      body: JSON.stringify({ deviceAccess }),
    }
  );

export const rejectShareRequest = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  requestId: string
) =>
  apiFetch<{ status: "REJECTED" }>(
    `/records/share-requests/${requestId}/reject`,
    token,
    dpopKeyPair,
    { method: "POST" }
  );

export const listDoctorPatients = (token: string, dpopKeyPair: DpopKeyPair) =>
  apiFetch<{ patients: DoctorPatientSummary[] }>(
    "/doctors/me/patients",
    token,
    dpopKeyPair
  );

export const createUploadFileAction = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  recordId: string,
  envelope: UploadEnvelope
) =>
  apiFetch<FileActionSummary>(
    `/records/${recordId}/file-actions/uploads`,
    token,
    dpopKeyPair,
    {
      method: "POST",
      body: envelopeToFormData(envelope),
    }
  );

export const createReplaceFileAction = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  fileId: string,
  envelope: UploadEnvelope
) =>
  apiFetch<FileActionSummary>(
    `/files/${fileId}/file-actions/replacements`,
    token,
    dpopKeyPair,
    {
      method: "POST",
      body: envelopeToFormData(envelope),
    }
  );

export const createDeleteFileAction = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  fileId: string
) =>
  apiFetch<FileActionSummary>(
    `/files/${fileId}/file-actions/deletions`,
    token,
    dpopKeyPair,
    { method: "POST" }
  );

export const listRecordFileActions = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  recordId: string
) =>
  apiFetch<{ requests: FileActionSummary[] }>(
    `/records/${recordId}/file-actions`,
    token,
    dpopKeyPair
  );

export const listDoctorFileActions = (token: string, dpopKeyPair: DpopKeyPair) =>
  apiFetch<{ requests: FileActionSummary[]; total: number }>(
    "/doctors/me/file-actions",
    token,
    dpopKeyPair
  );

export const downloadFileActionBlob = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  requestId: string
): Promise<ArrayBuffer> =>
  apiFetchArrayBuffer(`/file-actions/${requestId}/blob`, token, dpopKeyPair);

export const approveFileAction = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  requestId: string
) =>
  apiFetch<{ status: "APPROVED" }>(
    `/file-actions/${requestId}/approve`,
    token,
    dpopKeyPair,
    { method: "POST" }
  );

export const rejectFileAction = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  requestId: string
) =>
  apiFetch<{ status: "REJECTED" }>(
    `/file-actions/${requestId}/reject`,
    token,
    dpopKeyPair,
    { method: "POST" }
  );
