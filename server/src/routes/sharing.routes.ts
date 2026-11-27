import type { FastifyInstance } from "fastify";
import {
  approveFileActionHandler,
  approveShareRequestHandler,
  createDeleteFileActionHandler,
  createRecordShareHandler,
  createReplaceFileActionHandler,
  createShareRequestHandler,
  createUploadFileActionHandler,
  downloadFileActionBlobHandler,
  getDoctorShareTargetHandler,
  listDoctorFileActionsHandler,
  listDoctorPatientsHandler,
  listDoctorsHandler,
  listMyShareRequestsHandler,
  listRecordFileActionsHandler,
  listRecordSharesHandler,
  rejectFileActionHandler,
  rejectShareRequestHandler,
  revokeRecordShareHandler,
  searchPatientsHandler,
} from "../handlers/sharing.handlers.ts";
import {
  approveFileActionSchema,
  approveShareRequestSchema,
  createDeleteFileActionSchema,
  createRecordShareSchema,
  createReplaceFileActionSchema,
  createShareRequestSchema,
  createUploadFileActionSchema,
  downloadFileActionBlobSchema,
  getDoctorShareTargetSchema,
  listDoctorFileActionsSchema,
  listDoctorPatientsSchema,
  listDoctorsSchema,
  listMyShareRequestsSchema,
  listRecordFileActionsSchema,
  listRecordSharesSchema,
  rejectFileActionSchema,
  rejectShareRequestSchema,
  revokeRecordShareSchema,
  searchPatientsSchema,
} from "../schemas/sharing.schemas.ts";

export default async function sharingRoutes(app: FastifyInstance) {
  app.get(
    "/api/doctors",
    { preHandler: [app.authenticate, app.requireMtls], schema: listDoctorsSchema },
    listDoctorsHandler
  );

  app.get(
    "/api/doctors/:doctorId/share-target",
    { preHandler: [app.authenticate, app.requireMtls], schema: getDoctorShareTargetSchema },
    getDoctorShareTargetHandler
  );

  app.get(
    "/api/patients",
    { preHandler: [app.authenticate, app.requireMtls], schema: searchPatientsSchema },
    searchPatientsHandler
  );

  app.get(
    "/api/doctors/me/patients",
    { preHandler: [app.authenticate, app.requireMtls], schema: listDoctorPatientsSchema },
    listDoctorPatientsHandler
  );

  app.get(
    "/api/doctors/me/file-actions",
    { preHandler: [app.authenticate, app.requireMtls], schema: listDoctorFileActionsSchema },
    listDoctorFileActionsHandler
  );

  app.post(
    "/api/records/:recordId/shares",
    { preHandler: [app.authenticate, app.requireMtls], schema: createRecordShareSchema },
    createRecordShareHandler
  );

  app.get(
    "/api/records/:recordId/shares",
    { preHandler: [app.authenticate, app.requireMtls], schema: listRecordSharesSchema },
    listRecordSharesHandler
  );

  app.delete(
    "/api/records/:recordId/shares/:doctorId",
    { preHandler: [app.authenticate, app.requireMtls], schema: revokeRecordShareSchema },
    revokeRecordShareHandler
  );

  app.post(
    "/api/records/share-requests",
    { preHandler: [app.authenticate, app.requireMtls], schema: createShareRequestSchema },
    createShareRequestHandler
  );

  app.get(
    "/api/records/share-requests/me",
    { preHandler: [app.authenticate, app.requireMtls], schema: listMyShareRequestsSchema },
    listMyShareRequestsHandler
  );

  app.post(
    "/api/records/share-requests/:requestId/approve",
    { preHandler: [app.authenticate, app.requireMtls], schema: approveShareRequestSchema },
    approveShareRequestHandler
  );

  app.post(
    "/api/records/share-requests/:requestId/reject",
    { preHandler: [app.authenticate, app.requireMtls], schema: rejectShareRequestSchema },
    rejectShareRequestHandler
  );

  app.post(
    "/api/records/:recordId/file-actions/uploads",
    { preHandler: [app.authenticate, app.requireMtls], schema: createUploadFileActionSchema },
    createUploadFileActionHandler
  );

  app.get(
    "/api/records/:recordId/file-actions",
    { preHandler: [app.authenticate, app.requireMtls], schema: listRecordFileActionsSchema },
    listRecordFileActionsHandler
  );

  app.post(
    "/api/files/:fileId/file-actions/replacements",
    { preHandler: [app.authenticate, app.requireMtls], schema: createReplaceFileActionSchema },
    createReplaceFileActionHandler
  );

  app.post(
    "/api/files/:fileId/file-actions/deletions",
    { preHandler: [app.authenticate, app.requireMtls], schema: createDeleteFileActionSchema },
    createDeleteFileActionHandler
  );

  app.get(
    "/api/file-actions/:requestId/blob",
    { preHandler: [app.authenticate, app.requireMtls], schema: downloadFileActionBlobSchema },
    downloadFileActionBlobHandler
  );

  app.post(
    "/api/file-actions/:requestId/approve",
    { preHandler: [app.authenticate, app.requireMtls], schema: approveFileActionSchema },
    approveFileActionHandler
  );

  app.post(
    "/api/file-actions/:requestId/reject",
    { preHandler: [app.authenticate, app.requireMtls], schema: rejectFileActionSchema },
    rejectFileActionHandler
  );
}
