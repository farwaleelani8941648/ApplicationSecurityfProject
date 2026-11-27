const ErrorResponse = {
  type: "object",
  properties: {
    message: { type: "string" },
  },
  required: ["message"],
} as const;

const DoctorPublic = {
  type: "object",
  properties: {
    uid: { type: "string", format: "uuid" },
    nom: { type: "string" },
    prenom: { type: "string" },
    organisation: { type: "string" },
    specialisation: { type: "string" },
  },
  required: ["uid", "nom", "prenom", "organisation", "specialisation"],
} as const;

export const listDoctorsSchema = {
  querystring: {
    type: "object",
    properties: {
      search: { type: "string", maxLength: 255 },
      organisation: { type: "string", maxLength: 255 },
      specialisation: { type: "string", maxLength: 255 },
      limit: { type: "integer", minimum: 1, maximum: 100, default: 20 },
      offset: { type: "integer", minimum: 0, default: 0 },
    },
    additionalProperties: false,
  },
  response: {
    200: {
      type: "object",
      properties: {
        doctors: {
          type: "array",
          items: DoctorPublic,
        },
        total: { type: "integer" },
      },
      required: ["doctors", "total"],
    },
    401: ErrorResponse,
    429: ErrorResponse,
  },
} as const;

export const getDoctorSchema = {
  params: {
    type: "object",
    properties: {
      doctorId: { type: "string", format: "uuid" },
    },
    required: ["doctorId"],
    additionalProperties: false,
  },
  response: {
    200: DoctorPublic,
    401: ErrorResponse,
    404: ErrorResponse,
    429: ErrorResponse,
  },
} as const;

export const createDoctorSchema = {
  body: {
    type: "object",
    properties: {
      nom: { type: "string", minLength: 1, maxLength: 255 },
      prenom: { type: "string", minLength: 1, maxLength: 255 },
      dateNaissance: { type: "string", format: "date" },
      publicKey: { type: "string", minLength: 1 },
      organisation: { type: "string", minLength: 1, maxLength: 255 },
      specialisation: { type: "string", minLength: 1, maxLength: 255 },
      csr: { type: "string", minLength: 1 },
    },
    required: [
      "nom",
      "prenom",
      "dateNaissance",
      "publicKey",
      "organisation",
      "specialisation",
      "csr",
    ],
    additionalProperties: false,
  },
  response: {
    201: {
      type: "object",
      properties: {
        uid: { type: "string", format: "uuid" },
        role: { type: "string", enum: ["DOCTOR"] },
        status: { type: "string", enum: ["CREATED"] },
      },
      required: ["uid", "role", "status"],
    },
    400: ErrorResponse,
    409: ErrorResponse,
    422: ErrorResponse,
    429: ErrorResponse,
  },
} as const;

export const appointDoctorSchema = {
  body: {
    type: "object",
    properties: {
      patientId: { type: "string", format: "uuid" },
      doctorId: { type: "string", format: "uuid" },
      encryptedDekForDoctor: { type: "string", minLength: 1 },
    },
    required: ["patientId", "doctorId", "encryptedDekForDoctor"],
    additionalProperties: false,
  },
  response: {
    201: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["APPOINTED"] },
        patientId: { type: "string", format: "uuid" },
        doctorId: { type: "string", format: "uuid" },
      },
      required: ["status", "patientId", "doctorId"],
    },
    400: ErrorResponse,
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
    409: ErrorResponse,
    429: ErrorResponse,
  },
} as const;

export const requestDoctorAppointmentSchema = {
  body: {
    type: "object",
    properties: {
      patientId: { type: "string", format: "uuid" },
      doctorId: { type: "string", format: "uuid" },
      reason: { type: "string", maxLength: 500 },
    },
    required: ["patientId", "doctorId"],
    additionalProperties: false,
  },
  response: {
    201: {
      type: "object",
      properties: {
        requestId: { type: "string", format: "uuid" },
        status: { type: "string", enum: ["PENDING_PATIENT_APPROVAL"] },
      },
      required: ["requestId", "status"],
    },
    400: ErrorResponse,
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
    409: ErrorResponse,
    429: ErrorResponse,
  },
} as const;

export const approveDoctorAppointmentSchema = {
  params: {
    type: "object",
    properties: {
      requestId: { type: "string", format: "uuid" },
    },
    required: ["requestId"],
    additionalProperties: false,
  },
  body: {
    type: "object",
    properties: {
      encryptedDekForDoctor: { type: "string", minLength: 1 },
    },
    required: ["encryptedDekForDoctor"],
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
    429: ErrorResponse,
  },
} as const;

export const rejectDoctorAppointmentSchema = {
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
        status: { type: "string", enum: ["REJECTED"] },
      },
      required: ["status"],
    },
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
    409: ErrorResponse,
    429: ErrorResponse,
  },
} as const;

export const removeDoctorAppointmentSchema = {
  body: {
    type: "object",
    properties: {
      patientId: { type: "string", format: "uuid" },
      doctorId: { type: "string", format: "uuid" },
    },
    required: ["patientId", "doctorId"],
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
    400: ErrorResponse,
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
    429: ErrorResponse,
  },
} as const;

const Certificate = {
  type: "object",
  properties: {
    uid: { type: "string", format: "uuid" },
    serialNumber: { type: "string" },
    status: { type: "string", enum: ["ACTIVE", "REVOKED", "EXPIRED"] },
    expiresAt: { type: "string", format: "date-time" },
    createdAt: { type: "string", format: "date-time" },
  },
  required: ["uid", "serialNumber", "status", "expiresAt", "createdAt"],
} as const;

export const listDoctorCertificatesSchema = {
  tags: ["Doctor"],
  summary: "List issued mTLS certificates",
  response: {
    200: {
      type: "object",
      properties: {
        certificates: { type: "array", items: Certificate },
      },
      required: ["certificates"],
    },
    401: ErrorResponse,
  },
} as const;

export const downloadDoctorCertificateSchema = {
  tags: ["Doctor"],
  summary: "Download signed mTLS certificate",
  params: {
    type: "object",
    properties: {
      certId: { type: "string", format: "uuid" },
    },
    required: ["certId"],
  },
  response: {
    200: {
      type: "object",
      properties: {
        certificatePem: { type: "string" },
        rootCaPem: { type: "string" },
      },
      required: ["certificatePem", "rootCaPem"],
    },
    401: ErrorResponse,
    404: ErrorResponse,
  },
} as const;

export const downloadDoctorCertificateP12Schema = {
  tags: ["Doctor"],
  summary: "Download signed mTLS certificate as PKCS#12",
  params: {
    type: "object",
    properties: {
      certId: { type: "string", format: "uuid" },
    },
    required: ["certId"],
  },
  body: {
    type: "object",
    properties: {
      privateKeyPem: { type: "string", minLength: 1 },
      password: { type: "string" },
    },
    required: ["privateKeyPem", "password"],
    additionalProperties: false,
  },
  response: {
    401: ErrorResponse,
    404: ErrorResponse,
  },
} as const;

export const revokeCertificateSchema = {
  tags: ["Doctor"],
  summary: "Revoke an mTLS certificate",
  params: {
    type: "object",
    properties: {
      certId: { type: "string", format: "uuid" },
    },
    required: ["certId"],
  },
  response: {
    200: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["REVOKED"] },
      },
      required: ["status"],
    },
    401: ErrorResponse,
    404: ErrorResponse,
  },
} as const;

export const requestCertificateSchema = {
  tags: ["Doctor"],
  summary: "Request a new mTLS certificate",
  description: "Submits a new CSR for admin approval.",
  body: {
    type: "object",
    properties: {
      csr: { type: "string", minLength: 1 },
    },
    required: ["csr"],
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
    409: ErrorResponse,
  },
} as const;
