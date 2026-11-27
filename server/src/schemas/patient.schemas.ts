const ErrorResponse = {
  type: "object",
  properties: {
    message: { type: "string" },
  },
  required: ["message"],
} as const;

const PatientPublic = {
  type: "object",
  properties: {
    uid: { type: "string", format: "uuid" },
    nom: { type: "string" },
    prenom: { type: "string" },
    dateNaissance: { type: "string", format: "date-time" },
    publicKey: { type: "string" },
  },
  required: ["uid", "nom", "prenom", "dateNaissance", "publicKey"],
} as const;

const DoctorSummary = {
  type: "object",
  properties: {
    uid: { type: "string", format: "uuid" },
    nom: { type: "string" },
    prenom: { type: "string" },
    organisation: { type: "string" },
    specialisation: { type: "string" },
    status: {
      type: "string",
      enum: ["PENDING", "APPROVED", "REJECTED", "REMOVED"],
    },
  },
  required: [
    "uid",
    "nom",
    "prenom",
    "organisation",
    "specialisation",
    "status",
  ],
} as const;

const RecordFileSummary = {
  type: "object",
  properties: {
    uid: { type: "string", format: "uuid" },
    encryptedName: { type: "string" },
    encryptedPath: { type: "string" },
    date: { type: "string", format: "date-time" },
  },
  required: ["uid", "encryptedName", "encryptedPath", "date"],
} as const;

export const createPatientSchema = {
  body: {
    type: "object",
    properties: {
      nom: { type: "string", minLength: 1, maxLength: 255 },
      prenom: { type: "string", minLength: 1, maxLength: 255 },
      dateNaissance: { type: "string", format: "date" },
      publicKey: { type: "string", minLength: 1 },
      encryptedDek: { type: "string", minLength: 1 },
    },
    required: ["nom", "prenom", "dateNaissance", "publicKey", "encryptedDek"],
    additionalProperties: false,
  },
  response: {
    201: {
      type: "object",
      properties: {
        uid: { type: "string", format: "uuid" },
        recordId: { type: "string", format: "uuid" },
        role: { type: "string", enum: ["PATIENT"] },
        status: { type: "string", enum: ["CREATED"] },
      },
      required: ["uid", "recordId", "role", "status"],
    },
    400: ErrorResponse,
    409: ErrorResponse,
    429: ErrorResponse,
  },
} as const;

export const getPatientSchema = {
  params: {
    type: "object",
    properties: {
      patientId: { type: "string", format: "uuid" },
    },
    required: ["patientId"],
    additionalProperties: false,
  },
  response: {
    200: PatientPublic,
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
    429: ErrorResponse,
  },
} as const;

export const updatePatientSchema = {
  params: {
    type: "object",
    properties: {
      patientId: { type: "string", format: "uuid" },
    },
    required: ["patientId"],
    additionalProperties: false,
  },
  body: {
    type: "object",
    properties: {
      nom: { type: "string", minLength: 1, maxLength: 255 },
      prenom: { type: "string", minLength: 1, maxLength: 255 },
      dateNaissance: { type: "string", format: "date" },
      publicKey: { type: "string", minLength: 1 },
    },
    minProperties: 1,
    additionalProperties: false,
  },
  response: {
    200: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["UPDATED"] },
        patient: PatientPublic,
      },
      required: ["status", "patient"],
    },
    400: ErrorResponse,
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
    409: ErrorResponse,
    429: ErrorResponse,
  },
} as const;

export const getPatientDoctorsSchema = {
  params: {
    type: "object",
    properties: {
      patientId: { type: "string", format: "uuid" },
    },
    required: ["patientId"],
    additionalProperties: false,
  },
  querystring: {
    type: "object",
    properties: {
      status: {
        type: "string",
        enum: ["PENDING", "APPROVED", "REJECTED", "REMOVED"],
      },
    },
    additionalProperties: false,
  },
  response: {
    200: {
      type: "object",
      properties: {
        doctors: {
          type: "array",
          items: DoctorSummary,
        },
      },
      required: ["doctors"],
    },
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
    429: ErrorResponse,
  },
} as const;

export const getPatientRecordSchema = {
  params: {
    type: "object",
    properties: {
      patientId: { type: "string", format: "uuid" },
    },
    required: ["patientId"],
    additionalProperties: false,
  },
  response: {
    200: {
      type: "object",
      properties: {
        recordId: { type: "string", format: "uuid" },
        patientId: { type: "string", format: "uuid" },
        encryptedDek: { type: "string" },
        files: {
          type: "array",
          items: RecordFileSummary,
        },
      },
      required: ["recordId", "patientId", "encryptedDek", "files"],
    },
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
    429: ErrorResponse,
  },
} as const;

export const listPatientAppointmentRequestsSchema = {
  params: {
    type: "object",
    properties: {
      patientId: { type: "string", format: "uuid" },
    },
    required: ["patientId"],
    additionalProperties: false,
  },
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
              doctor: DoctorSummary,
              reason: { type: "string" },
              createdAt: { type: "string", format: "date-time" },
              status: {
                type: "string",
                enum: ["PENDING", "APPROVED", "REJECTED", "REMOVED"],
              },
            },
            required: ["requestId", "doctor", "createdAt", "status"],
          },
        },
      },
      required: ["requests"],
    },
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
    429: ErrorResponse,
  },
} as const;

export const deletePatientSchema = {
  params: {
    type: "object",
    properties: {
      patientId: { type: "string", format: "uuid" },
    },
    required: ["patientId"],
    additionalProperties: false,
  },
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
    429: ErrorResponse,
  },
} as const;
