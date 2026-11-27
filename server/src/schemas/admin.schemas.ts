const ErrorResponse = {
  type: "object",
  properties: {
    message: { type: "string" },
  },
  required: ["message"],
} as const;

const DoctorRegistrationRequest = {
  type: "object",
  properties: {
    uid: { type: "string", format: "uuid" },
    userId: { type: "string", format: "uuid" },
    email: { type: "string", format: "email" },
    displayName: { type: "string" },
    firstName: { type: "string" },
    lastName: { type: "string" },
    birthDate: { type: "string", format: "date" },
    organisation: { type: "string" },
    specialisation: { type: "string" },
    csr: { type: "string" },
    certificatePem: { type: "string" },
    status: { type: "string", enum: ["PENDING", "APPROVED", "REJECTED"] },
    reviewReason: { type: "string" },
    reviewedAt: { type: "string", format: "date-time" },
    createdAt: { type: "string", format: "date-time" },
    updatedAt: { type: "string", format: "date-time" },
  },
  required: [
    "uid",
    "userId",
    "email",
    "displayName",
    "firstName",
    "lastName",
    "birthDate",
    "organisation",
    "specialisation",
    "status",
    "createdAt",
    "updatedAt",
  ],
} as const;

export const listDoctorRegistrationsSchema = {
  tags: ["Admin"],
  querystring: {
    type: "object",
    properties: {
      status: { type: "string", enum: ["PENDING", "APPROVED", "REJECTED"] },
    },
    additionalProperties: false,
  },
  response: {
    200: {
      type: "object",
      properties: {
        requests: {
          type: "array",
          items: DoctorRegistrationRequest,
        },
      },
      required: ["requests"],
    },
    401: ErrorResponse,
    403: ErrorResponse,
  },
} as const;

export const approveDoctorRegistrationSchema = {
  tags: ["Admin"],
  params: {
    type: "object",
    properties: {
      requestId: { type: "string", format: "uuid" },
    },
    required: ["requestId"],
    additionalProperties: false,
  },
  response: {
    200: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["APPROVED"] },
      },
      required: ["status"],
    },
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
    409: ErrorResponse,
  },
} as const;

export const rejectDoctorRegistrationSchema = {
  tags: ["Admin"],
  params: approveDoctorRegistrationSchema.params,
  body: {
    type: "object",
    properties: {
      reason: { type: "string", maxLength: 500 },
    },
    additionalProperties: false,
  },
  response: {
    200: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["REJECTED"] },
      },
      required: ["status"],
    },
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
    409: ErrorResponse,
  },
} as const;
