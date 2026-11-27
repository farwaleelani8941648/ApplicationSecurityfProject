-- CreateEnum
CREATE TYPE "Role" AS ENUM ('PATIENT', 'DOCTOR');

-- CreateEnum
CREATE TYPE "ChallengeType" AS ENUM ('REGISTRATION', 'AUTHENTICATION');

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('USER_REGISTERED', 'USER_LOGIN', 'USER_LOGOUT', 'DEVICE_ADDED', 'DEVICE_REVOKED', 'RECORD_CREATED', 'RECORD_SHARED', 'RECORD_ACCESS_REVOKED', 'FILE_UPLOADED', 'FILE_DOWNLOADED', 'FILE_REPLACED', 'FILE_DELETED', 'FILE_METADATA_VIEWED', 'PERMISSION_GRANTED', 'PERMISSION_REVOKED', 'AUTH_FAILED', 'API_ACCESS');

-- CreateEnum
CREATE TYPE "AuditOutcome" AS ENUM ('SUCCESS', 'DENIED', 'NOT_FOUND', 'ERROR');

-- CreateTable
CREATE TABLE "users" (
    "uid" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'PATIENT',

    CONSTRAINT "users_pkey" PRIMARY KEY ("uid")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "fk_device" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webauthn_credentials" (
    "id" TEXT NOT NULL,
    "fk_device" TEXT NOT NULL,
    "public_key" BYTEA NOT NULL,
    "counter" BIGINT NOT NULL DEFAULT 0,
    "transports" TEXT[],
    "prf_salt" TEXT NOT NULL,
    "encrypted_rsa_private_key" TEXT NOT NULL,
    "encrypted_signing_key" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "webauthn_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "challenges" (
    "id" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "fk_user" TEXT NOT NULL,
    "type" "ChallengeType" NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "doctors" (
    "uid" TEXT NOT NULL,
    "specialisation" TEXT NOT NULL,
    "organisation" TEXT NOT NULL,

    CONSTRAINT "doctors_pkey" PRIMARY KEY ("uid")
);

-- CreateTable
CREATE TABLE "records" (
    "uid" TEXT NOT NULL,
    "fk_user" TEXT NOT NULL,

    CONSTRAINT "records_pkey" PRIMARY KEY ("uid")
);

-- CreateTable
CREATE TABLE "files" (
    "uid" TEXT NOT NULL,
    "encrypted_name" TEXT NOT NULL,
    "encrypted_metadata" TEXT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "fk_record" TEXT NOT NULL,
    "fk_signer_device" TEXT NOT NULL,
    "cipher_version" TEXT NOT NULL DEFAULT 'aes-256-gcm:v1',
    "iv" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "content_hash" TEXT NOT NULL,
    "signature" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "files_pkey" PRIMARY KEY ("uid")
);

-- CreateTable
CREATE TABLE "permissions_access" (
    "uid" TEXT NOT NULL,
    "fk_device" TEXT NOT NULL,
    "fk_record" TEXT NOT NULL,
    "encrypted_dek" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "permissions_access_pkey" PRIMARY KEY ("uid")
);

-- CreateTable
CREATE TABLE "devices" (
    "id" TEXT NOT NULL,
    "device_name" TEXT,
    "rsa_public_key_jwk" TEXT,
    "signing_public_key_jwk" TEXT,
    "fk_user" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "uid" TEXT NOT NULL,
    "fk_user" TEXT,
    "fk_device" TEXT,
    "fk_record" TEXT,
    "fk_file" TEXT,
    "target_user_id" TEXT,
    "action" "AuditAction" NOT NULL,
    "outcome" "AuditOutcome" NOT NULL,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "method" TEXT,
    "path" TEXT,
    "status_code" INTEGER,
    "details" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("uid")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_tokens_fk_device_idx" ON "refresh_tokens"("fk_device");

-- CreateIndex
CREATE INDEX "webauthn_credentials_fk_device_idx" ON "webauthn_credentials"("fk_device");

-- CreateIndex
CREATE INDEX "challenges_fk_user_type_expires_at_idx" ON "challenges"("fk_user", "type", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "records_fk_user_key" ON "records"("fk_user");

-- CreateIndex
CREATE UNIQUE INDEX "files_storage_key_key" ON "files"("storage_key");

-- CreateIndex
CREATE INDEX "files_fk_record_created_at_idx" ON "files"("fk_record", "created_at");

-- CreateIndex
CREATE INDEX "files_fk_signer_device_idx" ON "files"("fk_signer_device");

-- CreateIndex
CREATE INDEX "permissions_access_fk_record_idx" ON "permissions_access"("fk_record");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_access_fk_device_fk_record_key" ON "permissions_access"("fk_device", "fk_record");

-- CreateIndex
CREATE INDEX "devices_fk_user_idx" ON "devices"("fk_user");

-- CreateIndex
CREATE INDEX "audit_logs_fk_user_created_at_idx" ON "audit_logs"("fk_user", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_fk_record_created_at_idx" ON "audit_logs"("fk_record", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_fk_file_created_at_idx" ON "audit_logs"("fk_file", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_action_created_at_idx" ON "audit_logs"("action", "created_at");

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_fk_device_fkey" FOREIGN KEY ("fk_device") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "webauthn_credentials" ADD CONSTRAINT "webauthn_credentials_fk_device_fkey" FOREIGN KEY ("fk_device") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenges" ADD CONSTRAINT "challenges_fk_user_fkey" FOREIGN KEY ("fk_user") REFERENCES "users"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctors" ADD CONSTRAINT "doctors_uid_fkey" FOREIGN KEY ("uid") REFERENCES "users"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "records" ADD CONSTRAINT "records_fk_user_fkey" FOREIGN KEY ("fk_user") REFERENCES "users"("uid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "files" ADD CONSTRAINT "files_fk_record_fkey" FOREIGN KEY ("fk_record") REFERENCES "records"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "files" ADD CONSTRAINT "files_fk_signer_device_fkey" FOREIGN KEY ("fk_signer_device") REFERENCES "devices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "permissions_access" ADD CONSTRAINT "permissions_access_fk_device_fkey" FOREIGN KEY ("fk_device") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "permissions_access" ADD CONSTRAINT "permissions_access_fk_record_fkey" FOREIGN KEY ("fk_record") REFERENCES "records"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devices" ADD CONSTRAINT "devices_fk_user_fkey" FOREIGN KEY ("fk_user") REFERENCES "users"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_fk_user_fkey" FOREIGN KEY ("fk_user") REFERENCES "users"("uid") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_fk_device_fkey" FOREIGN KEY ("fk_device") REFERENCES "devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_fk_record_fkey" FOREIGN KEY ("fk_record") REFERENCES "records"("uid") ON DELETE SET NULL ON UPDATE CASCADE;
