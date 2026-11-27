-- CreateTable
CREATE TABLE "dpop_replay" (
    "jti" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dpop_replay_pkey" PRIMARY KEY ("jti")
);

-- CreateIndex
CREATE INDEX "dpop_replay_expires_at_idx" ON "dpop_replay"("expires_at");
