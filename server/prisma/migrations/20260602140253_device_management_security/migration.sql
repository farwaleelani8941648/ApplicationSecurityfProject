-- AlterEnum
ALTER TYPE "ChallengeType" ADD VALUE 'DEVICE_REGISTRATION';

-- AlterTable
ALTER TABLE "challenges" ADD COLUMN     "prf_salt" TEXT;
