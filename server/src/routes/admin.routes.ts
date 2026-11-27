import type { FastifyInstance } from "fastify";
import {
  approveDoctorRegistrationHandler,
  listDoctorRegistrationsHandler,
  rejectDoctorRegistrationHandler,
} from "../handlers/admin.handlers.ts";
import {
  approveDoctorRegistrationSchema,
  listDoctorRegistrationsSchema,
  rejectDoctorRegistrationSchema,
} from "../schemas/admin.schemas.ts";

export default async function adminRoutes(app: FastifyInstance) {
  app.get(
    "/api/admin/doctor-registrations",
    { preHandler: app.authenticate, schema: listDoctorRegistrationsSchema },
    listDoctorRegistrationsHandler
  );

  app.post(
    "/api/admin/doctor-registrations/:requestId/approve",
    { preHandler: app.authenticate, schema: approveDoctorRegistrationSchema },
    approveDoctorRegistrationHandler
  );

  app.post(
    "/api/admin/doctor-registrations/:requestId/reject",
    { preHandler: app.authenticate, schema: rejectDoctorRegistrationSchema },
    rejectDoctorRegistrationHandler
  );
}
