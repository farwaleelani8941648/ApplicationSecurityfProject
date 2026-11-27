const ErrorResponse = {
  type: "object",
  properties: {
    message: { type: "string" },
  },
  required: ["message"],
} as const;

const FileSummary = {
  type: "object",
  properties: {
    uid: { type: "string", format: "uuid" },
    encryptedName: { type: "string" },
    encryptedMetadata: { type: "string" },
    cipherVersion: { type: "string" },
    iv: { type: "string" },
    sizeBytes: { type: "integer" },
    contentHash: { type: "string" },
    signature: { type: "string" },
    signerDeviceId: { type: "string" },
    signerPublicKeyJwk: { type: "object", additionalProperties: true },
    createdAt: { type: "string", format: "date-time" },
    updatedAt: { type: "string", format: "date-time" },
  },
  required: [
    "uid",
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
    "updatedAt",
  ],
} as const;

export const createRecordSchema = {
  tags: ["Records"],
  summary: "Create encrypted medical record",
  description:
    "Creates the authenticated patient's encrypted medical record and stores the record DEK encrypted for the current trusted device.",
  body: {
    type: "object",
    properties: {
      encryptedDek: { type: "string", minLength: 1 },
    },
    required: ["encryptedDek"],
    additionalProperties: false,
  },
  response: {
    201: {
      type: "object",
      properties: {
        recordId: { type: "string", format: "uuid" },
        encryptedDek: { type: "string" },
        status: { type: "string", enum: ["CREATED"] },
      },
      required: ["recordId", "encryptedDek", "status"],
    },
    401: ErrorResponse,
    403: ErrorResponse,
    409: ErrorResponse,
  },
} as const;

export const getMyRecordSchema = {
  tags: ["Records"],
  summary: "Get current user's encrypted medical record",
  description:
    "Returns the authenticated user's medical record ID and the encrypted DEK for the current trusted device.",
  response: {
    200: {
      type: "object",
      properties: {
        recordId: { type: "string", format: "uuid" },
        encryptedDek: { type: "string" },
      },
      required: ["recordId", "encryptedDek"],
    },
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
  },
} as const;

export const listRecordFilesSchema = {
  tags: ["Records"],
  summary: "List encrypted files in a medical record",
  description:
    "Lists encrypted file metadata for a medical record when the current trusted device has active DEK access.",
  params: {
    type: "object",
    properties: {
      recordId: { type: "string", format: "uuid" },
    },
    required: ["recordId"],
    additionalProperties: false,
  },
  response: {
    200: {
      type: "object",
      properties: {
        recordId: { type: "string", format: "uuid" },
        encryptedDek: { type: "string" },
        files: {
          type: "array",
          items: FileSummary,
        },
      },
      required: ["recordId", "encryptedDek", "files"],
    },
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
  },
} as const;

// NOTE: upload/replace are multipart/form-data and CANNOT be validated by a
// JSON Schema. Validation of the individual multipart fields is done
// manually in the handler. We only declare params and responses here.

export const uploadRecordFileSchema = {
  tags: ["Records"],
  summary: "Upload encrypted medical record file",
  description:
    "Uploads one encrypted file blob and its encrypted metadata to an existing medical record. Multipart fields are validated manually in the handler.",
  consumes: ["multipart/form-data"],
  params: listRecordFilesSchema.params,
  response: {
    201: FileSummary,
    400: ErrorResponse,
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
    409: ErrorResponse,
    413: ErrorResponse,
  },
} as const;

export const downloadFileBlobSchema = {
  tags: ["Records"],
  summary: "Download encrypted file blob",
  description:
    "Downloads an encrypted file blob after verifying that the current trusted device has active access to the parent medical record.",
  params: {
    type: "object",
    properties: {
      fileId: { type: "string", format: "uuid" },
    },
    required: ["fileId"],
    additionalProperties: false,
  },
  response: {
    // Successful response body is empty or streamed as binary.
    // We do not declare a 200 schema so Fastify will not try to
    // validate/serialize the binary response.
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
  },
} as const;

export const replaceFileSchema = {
  tags: ["Records"],
  summary: "Replace encrypted file",
  description:
    "Replaces an encrypted file blob and metadata. Only the record owner can replace files.",
  consumes: ["multipart/form-data"],
  params: downloadFileBlobSchema.params,
  response: {
    200: FileSummary,
    400: ErrorResponse,
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
    409: ErrorResponse,
    413: ErrorResponse,
  },
} as const;

export const deleteFileSchema = {
  tags: ["Records"],
  summary: "Delete encrypted file",
  description:
    "Deletes an encrypted file and its metadata from the medical record. Only the record owner can delete files.",
  params: downloadFileBlobSchema.params,
  response: {
    200: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["DELETED"] },
      },
      required: ["status"],
    },
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
  },
} as const;

export const syncRecordDeviceAccessSchema = {
  tags: ["Records", "Devices"],
  summary: "Sync encrypted record DEK to another trusted device",
  description:
    "Stores the record DEK encrypted for another active trusted device belonging to the same user. Revoked device access is not silently re-enabled.",
  params: {
    type: "object",
    properties: {
      recordId: { type: "string", format: "uuid" },
      deviceId: { type: "string", format: "uuid" },
    },
    required: ["recordId", "deviceId"],
    additionalProperties: false,
  },
  body: {
    type: "object",
    properties: {
      encryptedDek: { type: "string", minLength: 1 },
    },
    required: ["encryptedDek"],
    additionalProperties: false,
  },
  response: {
    200: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["SYNCED"] },
        recordId: { type: "string", format: "uuid" },
        deviceId: { type: "string", format: "uuid" },
      },
      required: ["status", "recordId", "deviceId"],
    },
    400: ErrorResponse,
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
    409: ErrorResponse,
  },
} as const;