/*
  Warnings:

  - You are about to drop the column `certificate_pem` on the `doctor_registration_requests` table. All the data in the column will be lost.

*/
-- CreateEnum
CREATE TYPE "CertificateStatus" AS ENUM ('ACTIVE', 'REVOKED', 'EXPIRED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'CERTIFICATE_ISSUED';
ALTER TYPE "AuditAction" ADD VALUE 'CERTIFICATE_REVOKED';

-- AlterTable
ALTER TABLE "doctor_registration_requests" DROP COLUMN "certificate_pem",
ADD COLUMN     "csr" TEXT;

-- CreateTable
CREATE TABLE "doctor_certificates" (
    "uid" TEXT NOT NULL,
    "fk_doctor" TEXT NOT NULL,
    "serial_number" TEXT NOT NULL,
    "status" "CertificateStatus" NOT NULL DEFAULT 'ACTIVE',
    "file_name" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "doctor_certificates_pkey" PRIMARY KEY ("uid")
);

-- CreateIndex
CREATE UNIQUE INDEX "doctor_certificates_serial_number_key" ON "doctor_certificates"("serial_number");

-- CreateIndex
CREATE UNIQUE INDEX "doctor_certificates_file_name_key" ON "doctor_certificates"("file_name");

-- CreateIndex
CREATE INDEX "doctor_certificates_fk_doctor_idx" ON "doctor_certificates"("fk_doctor");

-- CreateIndex
CREATE INDEX "doctor_certificates_status_idx" ON "doctor_certificates"("status");

-- AddForeignKey
ALTER TABLE "doctor_certificates" ADD CONSTRAINT "doctor_certificates_fk_doctor_fkey" FOREIGN KEY ("fk_doctor") REFERENCES "doctors"("uid") ON DELETE CASCADE ON UPDATE CASCADE;
