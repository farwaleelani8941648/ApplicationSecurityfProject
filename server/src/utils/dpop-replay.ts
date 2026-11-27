import type { PrismaClient } from "../generated/prisma/index.js";
import { DpopError, type DpopReplayStore } from "./dpop.ts";

const DPOP_REPLAY_WINDOW_SECONDS = 120;

export function createDpopReplayStore(prisma: PrismaClient): DpopReplayStore {
  return async (jti: string, iatSeconds: number) => {
    const now = new Date();
    const expiresAt = new Date((iatSeconds + DPOP_REPLAY_WINDOW_SECONDS) * 1000);

    if (expiresAt.getTime() <= now.getTime()) {
      throw new DpopError("invalid_dpop_proof", "dpop proof is outside replay window");
    }

    try {
      await prisma.$transaction([
        prisma.dpopReplay.deleteMany({
          where: {
            expiresAt: { lt: now },
          },
        }),
        prisma.dpopReplay.create({
          data: {
            jti,
            expiresAt,
          },
        }),
      ]);
    } catch (error) {
      if ((error as { code?: string }).code === "P2002") {
        throw new DpopError("invalid_dpop_proof", "jti replay detected");
      }

      throw error;
    }
  };
}