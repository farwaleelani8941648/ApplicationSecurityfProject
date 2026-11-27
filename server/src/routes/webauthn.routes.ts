import type { FastifyInstance } from "fastify";
import {
  registerHandler,
  registerDoctorHandler,
  bootstrapAdminHandler,
  registerOptionsHandler,
  registerCompleteHandler,
  loginOptionsHandler,
  loginCompleteHandler,
} from "../handlers/webauthn.handlers.ts";
import {
  registerSchema,
  registerDoctorSchema,
  bootstrapAdminSchema,
  registerOptionsSchema,
  registerCompleteSchema,
  loginOptionsSchema,
  loginCompleteSchema,
} from "../schemas/webauthn.schemas.ts";

export default async function webauthnRoutes(app: FastifyInstance) {
  // Stricter per-route throttle on the unauthenticated credential endpoints,
  // overriding the lenient global limit. Keyed per client IP (needs trustProxy).
  const authRateLimit = { rateLimit: { max: 10, timeWindow: "1 minute" } };

  app.post("/api/auth/register", { config: authRateLimit, schema: registerSchema }, registerHandler);
  app.post(
    "/api/auth/register/doctor",
    { config: authRateLimit, schema: registerDoctorSchema },
    registerDoctorHandler
  );
  app.post(
    "/api/auth/admin/bootstrap",
    { config: authRateLimit, schema: bootstrapAdminSchema },
    bootstrapAdminHandler
  );

  app.post(
    "/api/auth/webauthn/register/options",
    { config: authRateLimit, schema: registerOptionsSchema },
    registerOptionsHandler
  );

  app.post(
    "/api/auth/webauthn/register/complete",
    { config: authRateLimit, schema: registerCompleteSchema },
    registerCompleteHandler
  );

  app.post(
    "/api/auth/webauthn/login/options",
    { config: authRateLimit, schema: loginOptionsSchema },
    loginOptionsHandler
  );

  app.post(
    "/api/auth/webauthn/login/complete",
    { config: authRateLimit, schema: loginCompleteSchema },
    loginCompleteHandler
  );
}
