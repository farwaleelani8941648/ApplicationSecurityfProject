import type { FastifyInstance } from "fastify";
import { refreshHandler, logoutHandler } from "../handlers/auth.handlers.ts";
import { refreshSchema, logoutSchema } from "../schemas/auth.schemas.ts";

export default async function authRoutes(app: FastifyInstance) {
  const authRateLimit = { rateLimit: { max: 10, timeWindow: "1 minute" } };
  app.post("/api/auth/refresh", { config: authRateLimit, schema: refreshSchema }, refreshHandler);
  app.post("/api/auth/logout", { config: authRateLimit, schema: logoutSchema }, logoutHandler);
}
