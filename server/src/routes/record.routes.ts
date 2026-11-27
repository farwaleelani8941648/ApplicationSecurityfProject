import type { FastifyInstance } from "fastify";
import {
  createRecordHandler,
  deleteFileHandler,
  downloadFileBlobHandler,
  getMyRecordHandler,
  listRecordFilesHandler,
  replaceFileHandler,
  syncRecordDeviceAccessHandler,
  uploadRecordFileHandler,
} from "../handlers/record.handlers.ts";
import {
  createRecordSchema,
  deleteFileSchema,
  downloadFileBlobSchema,
  getMyRecordSchema,
  listRecordFilesSchema,
  replaceFileSchema,
  syncRecordDeviceAccessSchema,
  uploadRecordFileSchema,
} from "../schemas/record.schemas.ts";

export default async function recordRoutes(app: FastifyInstance) {
  app.get(
    "/api/records/me",
    { preHandler: [app.authenticate, app.requireMtls], schema: getMyRecordSchema },
    getMyRecordHandler
  );

  app.post(
    "/api/records",
    { preHandler: [app.authenticate, app.requireMtls], schema: createRecordSchema },
    createRecordHandler
  );

  app.get(
    "/api/records/:recordId/files",
    { preHandler: [app.authenticate, app.requireMtls], schema: listRecordFilesSchema },
    listRecordFilesHandler
  );

  app.post(
    "/api/records/:recordId/files",
    {
      preHandler: [app.authenticate, app.requireMtls],
      schema: uploadRecordFileSchema,
    },
    uploadRecordFileHandler
  );

  app.post(
    "/api/records/:recordId/devices/:deviceId/access",
    { preHandler: [app.authenticate, app.requireMtls], schema: syncRecordDeviceAccessSchema },
    syncRecordDeviceAccessHandler
  );

  app.get(
    "/api/files/:fileId/blob",
    { preHandler: [app.authenticate, app.requireMtls], schema: downloadFileBlobSchema },
    downloadFileBlobHandler
  );

  app.put(
    "/api/files/:fileId",
    {
      preHandler: [app.authenticate, app.requireMtls],
      schema: replaceFileSchema,
    },
    replaceFileHandler
  );

  app.delete(
    "/api/files/:fileId",
    { preHandler: [app.authenticate, app.requireMtls], schema: deleteFileSchema },
    deleteFileHandler
  );
}