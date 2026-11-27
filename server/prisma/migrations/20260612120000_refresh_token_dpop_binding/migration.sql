-- Bind refresh tokens to the DPoP key (jkt) they were issued to, so a stolen
-- refresh token cannot be redeemed with a different key.
ALTER TABLE "refresh_tokens" ADD COLUMN "dpop_jkt" TEXT;
