const ErrorResponse = {
  type: "object",
  properties: {
    message: { type: "string" },
  },
  required: ["message"],
} as const;

const DateTimeOrNull = {
  anyOf: [{ type: "string", format: "date-time" }, { type: "null" }],
} as const;

const DoctorSummary = {
  type: "object",
  properties: {
    uid: { type: "string", format: "uuid" },
    displayName: { type: "string" },
    organisation: { type: "string" },
    specialisation: { type: "string" },
    hasActiveCertificate: { type: "boolean" },
  },
  required: ["uid", "displayName", "organisation", "specialisation", "hasActiveCertificate"],
} as const;

const PatientSummary = {
  type: "object",
  properties: {
    patientId: { type: "string", format: "uuid" },
    displayName: { type: "string" },
  },
  required: ["patientId", "displayName"],
} as const;

const ShareTargetDevice = {
  type: "object",
  properties: {
    deviceId: { type: "string", format: "uuid" },
    deviceName: { type: "string" },
    rsaPublicKeyJwk: { type: "object", additionalProperties: true },
  },
  required: ["deviceId", "deviceName", "rsaPublicKeyJwk"],
} as const;

const DeviceAccessInput = {
  type: "object",
  properties: {
    deviceId: { type: "string", format: "uuid" },
    encryptedDek: { type: "string", minLength: 1 },
  },
  required: ["deviceId", "encryptedDek"],
  additionalProperties: false,
} as const;

const RecordParams = {
  type: "object",
  properties: {
    recordId: { type: "string", format: "uuid" },
  },
  required: ["recordId"],
  additionalProperties: false,
} as const;

const RequestParams = {
  type: "object",
  properties: {
    requestId: { type: "string", format: "uuid" },
  },
  required: ["requestId"],
  additionalProperties: false,
} as const;

const FileActionSummary = {
  type: "object",
  properties: {
    uid: { type: "string", format: "uuid" },
    recordId: { type: "string", format: "uuid" },
    fileId: { anyOf: [{ type: "string", format: "uuid" }, { type: "null" }] },
    doctorId: { type: "string", format: "uuid" },
    doctorName: { type: "string" },
    action: { type: "string", enum: ["UPLOAD", "REPLACE", "DELETE"] },
    status: { type: "string", enum: ["PENDING", "APPROVED", "REJECTED", "CANCELLED"] },
    encryptedName: { anyOf: [{ type: "string" }, { type: "null" }] },
    encryptedMetadata: { anyOf: [{ type: "string" }, { type: "null" }] },
    cipherVersion: { anyOf: [{ type: "string" }, { type: "null" }] },
    iv: { anyOf: [{ type: "string" }, { type: "null" }] },
    sizeBytes: { anyOf: [{ type: "integer" }, { type: "null" }] },
    contentHash: { anyOf: [{ type: "string" }, { type: "null" }] },
    signature: { anyOf: [{ type: "string" }, { type: "null" }] },
    signerDeviceId: { type: "string", format: "uuid" },
    signerPublicKeyJwk: { type: "object", additionalProperties: true },
    createdAt: { type: "string", format: "date-time" },
    reviewedAt: DateTimeOrNull,
  },
  required: [
    "uid",
    "recordId",
    "fileId",
    "doctorId",
    "doctorName",
    "action",
    "status",
    "encryptedName",
    "encryptedMetadata",
    "cipherVersion",
    "iv",
    "sizeBytes",
    "contentHash",
    "signature",
    "signerDeviceId",
    "signerPublicKeyJwk",
    "createdAt",
    "reviewedAt",
  ],
} as const;

export const listDoctorsSchema = {
  tags: ["Sharing"],
  summary: "Search approved doctors",
  querystring: {
    type: "object",
    properties: {
      search: { type: "string", minLength: 0, maxLength: 255 },
      organisation: { type: "string", maxLength: 255 },
      specialisation: { type: "string", maxLength: 255 },
      limit: { type: "integer", minimum: 1, maximum: 50, default: 20 },
      offset: { type: "integer", minimum: 0, default: 0 },
    },
    additionalProperties: false,
  },
  response: {
    200: {
      type: "object",
      properties: {
        doctors: { type: "array", items: DoctorSummary },
        total: { type: "integer" },
      },
      required: ["doctors", "total"],
    },
    401: ErrorResponse,
    403: ErrorResponse,
  },
} as const;

export const getDoctorShareTargetSchema = {
  tags: ["Sharing"],
  summary: "Get active doctor devices for DEK wrapping",
  params: {
    type: "object",
    properties: {
      doctorId: { type: "string", format: "uuid" },
    },
    required: ["doctorId"],
    additionalProperties: false,
  },
  response: {
    200: {
      type: "object",
      properties: {
        doctor: DoctorSummary,
        devices: { type: "array", items: ShareTargetDevice },
      },
      required: ["doctor", "devices"],
    },
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
    409: ErrorResponse,
  },
} as const;

export const createRecordShareSchema = {
  tags: ["Sharing"],
  summary: "Share a medical record with a doctor",
  params: RecordParams,
  body: {
    type: "object",
    properties: {
      doctorId: { type: "string", format: "uuid" },
      deviceAccess: { type: "array", minItems: 1, items: DeviceAccessInput },
    },
    required: ["doctorId", "deviceAccess"],
    additionalProperties: false,
  },
  response: {
    200: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["SHARED"] },
        recordId: { type: "string", format: "uuid" },
        doctorId: { type: "string", format: "uuid" },
      },
      required: ["status", "recordId", "doctorId"],
    },
    400: ErrorResponse,
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
    409: ErrorResponse,
  },
} as const;

export const listRecordSharesSchema = {
  tags: ["Sharing"],
  summary: "List doctor appointments for a record",
  params: RecordParams,
  response: {
    200: {
      type: "object",
      properties: {
        shares: {
          type: "array",
          items: {
            type: "object",
            properties: {
              requestId: { type: "string", format: "uuid" },
              doctor: DoctorSummary,
              status: { type: "string", enum: ["PENDING", "APPROVED", "REJECTED", "REMOVED"] },
              reason: { anyOf: [{ type: "string" }, { type: "null" }] },
              createdAt: { type: "string", format: "date-time" },
              reviewedAt: DateTimeOrNull,
              removedAt: DateTimeOrNull,
              activeDeviceCount: { type: "integer" },
              activePermissionCount: { type: "integer" },
              needsResync: { type: "boolean" },
            },
            required: [
              "requestId",
              "doctor",
              "status",
              "reason",
              "createdAt",
              "reviewedAt",
              "removedAt",
              "activeDeviceCount",
              "activePermissionCount",
              "needsResync",
            ],
          },
        },
      },
      required: ["shares"],
    },
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
  },
} as const;

export const revokeRecordShareSchema = {
  tags: ["Sharing"],
  summary: "Revoke a doctor's record access",
  params: {
    type: "object",
    properties: {
      recordId: { type: "string", format: "uuid" },
      doctorId: { type: "string", format: "uuid" },
    },
    required: ["recordId", "doctorId"],
    additionalProperties: false,
  },
  response: {
    200: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["REMOVED"] },
      },
      required: ["status"],
    },
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
  },
} as const;

export const searchPatientsSchema = {
  tags: ["Sharing"],
  summary: "Search patients for doctor appointment requests",
  querystring: {
    type: "object",
    properties: {
      search: { type: "string", minLength: 3, maxLength: 255 },
      limit: { type: "integer", minimum: 1, maximum: 20, default: 10 },
      offset: { type: "integer", minimum: 0, default: 0 },
    },
    required: ["search"],
    additionalProperties: false,
  },
  response: {
    200: {
      type: "object",
      properties: {
        patients: { type: "array", items: PatientSummary },
        total: { type: "integer" },
      },
      required: ["patients", "total"],
    },
    401: ErrorResponse,
    403: ErrorResponse,
  },
} as const;

export const createShareRequestSchema = {
  tags: ["Sharing"],
  summary: "Request access to a patient record",
  body: {
    type: "object",
    properties: {
      patientId: { type: "string", format: "uuid" },
      reason: { type: "string", maxLength: 500 },
    },
    required: ["patientId"],
    additionalProperties: false,
  },
  response: {
    201: {
      type: "object",
      properties: {
        requestId: { type: "string", format: "uuid" },
        status: { type: "string", enum: ["PENDING"] },
      },
      required: ["requestId", "status"],
    },
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
    409: ErrorResponse,
  },
} as const;

export const listMyShareRequestsSchema = {
  tags: ["Sharing"],
  summary: "List pending doctor requests for the authenticated patient",
  response: {
    200: {
      type: "object",
      properties: {
        requests: {
          type: "array",
          items: {
            type: "object",
            properties: {
              requestId: { type: "string", format: "uuid" },
              recordId: { type: "string", format: "uuid" },
              doctor: DoctorSummary,
              reason: { anyOf: [{ type: "string" }, { type: "null" }] },
              createdAt: { type: "string", format: "date-time" },
            },
            required: ["requestId", "recordId", "doctor", "reason", "createdAt"],
          },
        },
      },
      required: ["requests"],
    },
    401: ErrorResponse,
    403: ErrorResponse,
  },
} as const;

export const approveShareRequestSchema = {
  tags: ["Sharing"],
  summary: "Approve a doctor's record access request",
  params: RequestParams,
  body: {
    type: "object",
    properties: {
      deviceAccess: { type: "array", minItems: 1, items: DeviceAccessInput },
    },
    required: ["deviceAccess"],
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
    400: ErrorResponse,
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
    409: ErrorResponse,
  },
} as const;

export const rejectShareRequestSchema = {
  tags: ["Sharing"],
  summary: "Reject a doctor's record access request",
  params: RequestParams,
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

export const listDoctorPatientsSchema = {
  tags: ["Sharing"],
  summary: "List the authenticated doctor's appointed patients",
  response: {
    200: {
      type: "object",
      properties: {
        patients: {
          type: "array",
          items: {
            type: "object",
            properties: {
              requestId: { type: "string", format: "uuid" },
              patientId: { type: "string", format: "uuid" },
              displayName: { type: "string" },
              recordId: { type: "string", format: "uuid" },
              status: { type: "string", enum: ["PENDING", "APPROVED", "REJECTED", "REMOVED"] },
              encryptedFiles: { type: "integer" },
              createdAt: { type: "string", format: "date-time" },
            },
            required: [
              "requestId",
              "patientId",
              "displayName",
              "recordId",
              "status",
              "encryptedFiles",
              "createdAt",
            ],
          },
        },
      },
      required: ["patients"],
    },
    401: ErrorResponse,
    403: ErrorResponse,
  },
} as const;

export const createUploadFileActionSchema = {
  tags: ["FileActions"],
  summary: "Request a doctor upload on a patient record",
  consumes: ["multipart/form-data"],
  params: RecordParams,
  response: {
    201: FileActionSummary,
    400: ErrorResponse,
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
    409: ErrorResponse,
    413: ErrorResponse,
  },
} as const;

export const createReplaceFileActionSchema = {
  tags: ["FileActions"],
  summary: "Request a doctor replacement of a patient file",
  consumes: ["multipart/form-data"],
  params: {
    type: "object",
    properties: {
      fileId: { type: "string", format: "uuid" },
    },
    required: ["fileId"],
    additionalProperties: false,
  },
  response: createUploadFileActionSchema.response,
} as const;

export const createDeleteFileActionSchema = {
  tags: ["FileActions"],
  summary: "Request a doctor deletion of a patient file",
  params: createReplaceFileActionSchema.params,
  response: {
    201: FileActionSummary,
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
    409: ErrorResponse,
  },
} as const;

export const listRecordFileActionsSchema = {
  tags: ["FileActions"],
  summary: "List file action requests for a record",
  params: RecordParams,
  response: {
    200: {
      type: "object",
      properties: {
        requests: { type: "array", items: FileActionSummary },
      },
      required: ["requests"],
    },
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
  },
} as const;

export const listDoctorFileActionsSchema = {
  tags: ["FileActions"],
  summary: "List current doctor's file action requests",
  querystring: {
    type: "object",
    properties: {
      limit: { type: "integer", minimum: 1, maximum: 100, default: 50 },
      offset: { type: "integer", minimum: 0, default: 0 },
    },
    additionalProperties: false,
  },
  response: {
    200: {
      type: "object",
      properties: {
        requests: { type: "array", items: FileActionSummary },
        total: { type: "integer" },
      },
      required: ["requests", "total"],
    },
    401: ErrorResponse,
    403: ErrorResponse,
  },
} as const;

export const downloadFileActionBlobSchema = {
  tags: ["FileActions"],
  summary: "Download a staged encrypted file-action blob",
  params: RequestParams,
  response: {
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
    409: ErrorResponse,
  },
} as const;

export const approveFileActionSchema = {
  tags: ["FileActions"],
  summary: "Approve a pending doctor file action",
  params: RequestParams,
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

export const rejectFileActionSchema = {
  tags: ["FileActions"],
  summary: "Reject a pending doctor file action",
  params: RequestParams,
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
