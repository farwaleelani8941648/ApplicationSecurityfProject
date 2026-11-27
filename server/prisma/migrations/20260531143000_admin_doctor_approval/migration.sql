-- Add admin accounts and doctor registration approval workflow.
ALTER TYPE "Role" ADD VALUE 'ADMIN';

CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'PENDING_DOCTOR_APPROVAL', 'REJECTED');
CREATE TYPE "DoctorRegistrationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

ALTER TYPE "AuditAction" ADD VALUE 'ADMIN_BOOTSTRAPPED';
ALTER TYPE "AuditAction" ADD VALUE 'DOCTOR_REGISTRATION_REQUESTED';
ALTER TYPE "AuditAction" ADD VALUE 'DOCTOR_REGISTRATION_APPROVED';
ALTER TYPE "AuditAction" ADD VALUE 'DOCTOR_REGISTRATION_REJECTED';

ALTER TABLE "users"
ADD COLUMN "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE';

CREATE TABLE "doctor_registration_requests" (
    "uid" TEXT NOT NULL,
    "fk_user" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT NOT NULL,
    "birth_date" TIMESTAMP(3) NOT NULL,
    "organisation" TEXT NOT NULL,
    "specialisation" TEXT NOT NULL,
    "certificate_pem" TEXT NOT NULL,
    "status" "DoctorRegistrationStatus" NOT NULL DEFAULT 'PENDING',
    "review_reason" TEXT,
    "reviewed_by" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "doctor_registration_requests_pkey" PRIMARY KEY ("uid")
);

CREATE UNIQUE INDEX "doctor_registration_requests_fk_user_key"
ON "doctor_registration_requests"("fk_user");

CREATE INDEX "doctor_registration_requests_status_created_at_idx"
ON "doctor_registration_requests"("status", "created_at");

CREATE INDEX "doctor_registration_requests_reviewed_by_idx"
ON "doctor_registration_requests"("reviewed_by");

ALTER TABLE "doctor_registration_requests"
ADD CONSTRAINT "doctor_registration_requests_fk_user_fkey"
FOREIGN KEY ("fk_user") REFERENCES "users"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "doctor_registration_requests"
ADD CONSTRAINT "doctor_registration_requests_reviewed_by_fkey"
FOREIGN KEY ("reviewed_by") REFERENCES "users"("uid") ON DELETE SET NULL ON UPDATE CASCADE;
