-- Add patient/doctor appointment sharing and doctor-initiated file action workflow.

CREATE TYPE "DoctorAppointmentStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'REMOVED');
CREATE TYPE "FileActionType" AS ENUM ('UPLOAD', 'REPLACE', 'DELETE');
CREATE TYPE "FileActionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'DOCTOR_APPOINTMENT_REQUESTED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'DOCTOR_APPOINTMENT_APPROVED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'DOCTOR_APPOINTMENT_REJECTED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'FILE_ACTION_REQUESTED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'FILE_ACTION_APPROVED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'FILE_ACTION_REJECTED';

CREATE TABLE "doctor_appointments" (
  "uid" TEXT NOT NULL,
  "fk_record" TEXT NOT NULL,
  "fk_patient" TEXT NOT NULL,
  "fk_doctor" TEXT NOT NULL,
  "requested_by" TEXT,
  "status" "DoctorAppointmentStatus" NOT NULL DEFAULT 'PENDING',
  "reason" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  "reviewed_at" TIMESTAMP(3),
  "removed_at" TIMESTAMP(3),
  CONSTRAINT "doctor_appointments_pkey" PRIMARY KEY ("uid")
);

CREATE TABLE "file_action_requests" (
  "uid" TEXT NOT NULL,
  "fk_record" TEXT NOT NULL,
  "fk_file" TEXT,
  "fk_doctor" TEXT NOT NULL,
  "fk_doctor_device" TEXT NOT NULL,
  "action" "FileActionType" NOT NULL,
  "status" "FileActionStatus" NOT NULL DEFAULT 'PENDING',
  "encrypted_name" TEXT,
  "encrypted_metadata" TEXT,
  "storage_key" TEXT,
  "cipher_version" TEXT,
  "iv" TEXT,
  "size_bytes" INTEGER,
  "content_hash" TEXT,
  "signature" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  "reviewed_at" TIMESTAMP(3),
  CONSTRAINT "file_action_requests_pkey" PRIMARY KEY ("uid")
);

CREATE UNIQUE INDEX "doctor_appointments_fk_record_fk_doctor_key"
ON "doctor_appointments"("fk_record", "fk_doctor");

CREATE INDEX "doctor_appointments_fk_patient_status_created_at_idx"
ON "doctor_appointments"("fk_patient", "status", "created_at");

CREATE INDEX "doctor_appointments_fk_doctor_status_created_at_idx"
ON "doctor_appointments"("fk_doctor", "status", "created_at");

CREATE UNIQUE INDEX "file_action_requests_storage_key_key"
ON "file_action_requests"("storage_key");

CREATE INDEX "file_action_requests_fk_record_status_created_at_idx"
ON "file_action_requests"("fk_record", "status", "created_at");

CREATE INDEX "file_action_requests_fk_doctor_status_created_at_idx"
ON "file_action_requests"("fk_doctor", "status", "created_at");

CREATE INDEX "file_action_requests_fk_file_idx"
ON "file_action_requests"("fk_file");

ALTER TABLE "doctor_appointments"
ADD CONSTRAINT "doctor_appointments_fk_record_fkey"
FOREIGN KEY ("fk_record") REFERENCES "records"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "doctor_appointments"
ADD CONSTRAINT "doctor_appointments_fk_patient_fkey"
FOREIGN KEY ("fk_patient") REFERENCES "users"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "doctor_appointments"
ADD CONSTRAINT "doctor_appointments_fk_doctor_fkey"
FOREIGN KEY ("fk_doctor") REFERENCES "doctors"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "doctor_appointments"
ADD CONSTRAINT "doctor_appointments_requested_by_fkey"
FOREIGN KEY ("requested_by") REFERENCES "users"("uid") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "file_action_requests"
ADD CONSTRAINT "file_action_requests_fk_record_fkey"
FOREIGN KEY ("fk_record") REFERENCES "records"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "file_action_requests"
ADD CONSTRAINT "file_action_requests_fk_file_fkey"
FOREIGN KEY ("fk_file") REFERENCES "files"("uid") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "file_action_requests"
ADD CONSTRAINT "file_action_requests_fk_doctor_fkey"
FOREIGN KEY ("fk_doctor") REFERENCES "doctors"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "file_action_requests"
ADD CONSTRAINT "file_action_requests_fk_doctor_device_fkey"
FOREIGN KEY ("fk_doctor_device") REFERENCES "devices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
