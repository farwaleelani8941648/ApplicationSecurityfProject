// src/plugins/prisma.ts
import fp from "fastify-plugin";
import { PrismaClient } from "../generated/prisma/index.js";

export default fp(async (fastify) => {
  const prisma = new PrismaClient();
  await prisma.$connect();

  fastify.decorate("prisma", prisma);

  fastify.addHook("onClose", async () => {
    await prisma.$disconnect();
  });
});

// Pour que TypeScript connaisse fastify.prisma :
declare module "fastify" {
  interface FastifyInstance {
    prisma: PrismaClient;
  }
}
