import type { FastifyInstance } from "fastify";
import {
  getDoctorCertificatesHandler,
  downloadDoctorCertificateHandler,
  downloadDoctorCertificateP12Handler,
  revokeCertificateHandler,
  requestCertificateHandler,
} from "../handlers/doctor.handlers.ts";
import {
  listDoctorCertificatesSchema,
  downloadDoctorCertificateSchema,
  downloadDoctorCertificateP12Schema,
  revokeCertificateSchema,
  requestCertificateSchema,
} from "../schemas/doctor.schemas.ts";

export default async function doctorRoutes(app: FastifyInstance) {
  // Static route first to avoid capture by parameterized routes
  app.post(
    "/api/doctors/certificates/request",
    { preHandler: app.authenticate, schema: requestCertificateSchema },
    requestCertificateHandler as any
  );

  app.get(
    "/api/doctors/certificates",
    { preHandler: app.authenticate, schema: listDoctorCertificatesSchema },
    getDoctorCertificatesHandler
  );

  app.get(
    "/api/doctors/certificates/:certId/download",
    { preHandler: app.authenticate, schema: downloadDoctorCertificateSchema },
    downloadDoctorCertificateHandler as any
  );

  app.post(
    "/api/doctors/certificates/:certId/p12",
    { preHandler: app.authenticate, schema: downloadDoctorCertificateP12Schema },
    downloadDoctorCertificateP12Handler as any
  );

  app.post(
    "/api/doctors/certificates/:certId/revoke",
    { preHandler: app.authenticate, schema: revokeCertificateSchema },
    revokeCertificateHandler as any
  );
}
