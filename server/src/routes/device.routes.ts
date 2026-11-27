import type { FastifyInstance } from "fastify";
import {
  addDeviceCompleteHandler,
  addDeviceOptionsHandler,
  listMyDevicesHandler,
  revokeDeviceHandler,
} from "../handlers/device.handlers.ts";
import {
  addDeviceCompleteSchema,
  addDeviceOptionsSchema,
  listMyDevicesSchema,
  revokeDeviceSchema,
} from "../schemas/device.schemas.ts";

export default async function deviceRoutes(app: FastifyInstance) {
  app.get(
    "/api/devices/me",
    { preHandler: [app.authenticate, app.requireMtls], schema: listMyDevicesSchema },
    listMyDevicesHandler
  );

  app.post(
    "/api/devices/options",
    { preHandler: [app.authenticate, app.requireMtls], schema: addDeviceOptionsSchema },
    addDeviceOptionsHandler
  );

  app.post(
    "/api/devices/complete",
    { preHandler: [app.authenticate, app.requireMtls], schema: addDeviceCompleteSchema },
    addDeviceCompleteHandler
  );

  app.delete(
    "/api/devices/:deviceId",
    { preHandler: [app.authenticate, app.requireMtls], schema: revokeDeviceSchema },
    revokeDeviceHandler
  );
}