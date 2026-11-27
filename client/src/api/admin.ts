import { apiFetch } from "./client";
import type { DpopKeyPair } from "../crypto/dpop";

export interface DoctorRegistrationRequest {
  uid: string;
  userId: string;
  email: string;
  displayName: string;
  firstName: string;
  lastName: string;
  birthDate: string;
  organisation: string;
  specialisation: string;
  csr?: string;
  certificatePem?: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  reviewReason?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export const listDoctorRegistrations = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  status: "PENDING" | "APPROVED" | "REJECTED" = "PENDING"
) =>
  apiFetch<{ requests: DoctorRegistrationRequest[] }>(
    `/admin/doctor-registrations?status=${status}`,
    token,
    dpopKeyPair
  );

export const approveDoctorRegistration = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  requestId: string
) =>
  apiFetch<{ status: "APPROVED" }>(
    `/admin/doctor-registrations/${requestId}/approve`,
    token,
    dpopKeyPair,
    { method: "POST" }
  );

export const rejectDoctorRegistration = (
  token: string,
  dpopKeyPair: DpopKeyPair,
  requestId: string,
  reason = ""
) =>
  apiFetch<{ status: "REJECTED" }>(
    `/admin/doctor-registrations/${requestId}/reject`,
    token,
    dpopKeyPair,
    { method: "POST", body: JSON.stringify({ reason }) }
  );
