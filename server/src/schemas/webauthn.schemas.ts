// ─── Shared sub-schemas ───────────────────────────────────────────────────

const RelyingParty = {
  type: "object",
  properties: {
    name: { type: "string" },
    id: { type: "string" },
  },
} as const;

const UserInfo = {
  type: "object",
  properties: {
    id: { type: "string" },
    name: { type: "string" },
    displayName: { type: "string" },
  },
} as const;

const PubKeyCredParam = {
  type: "object",
  properties: {
    type: { type: "string" },
    alg: { type: "integer" },
  },
} as const;

const AllowCredential = {
  type: "object",
  properties: {
    type: { type: "string" },
    id: { type: "string" },
    transports: { type: "array", items: { type: "string" } },
  },
} as const;

const ErrorResponse = {
  type: "object",
  properties: {
    message: { type: "string" },
  },
  required: ["message"],
} as const;

// ─── POST /api/auth/register ───────────────────────────────────────────────

export const registerSchema = {
  tags: ["Auth"],
  summary: "Register a new user",
  description:
    "Creates a new user account with email and displayName. Returns a userId to continue the WebAuthn registration ceremony.",
  body: {
    type: "object",
    properties: {
      email: { type: "string", format: "email", maxLength: 254 },
      displayName: { type: "string", minLength: 1, maxLength: 255 },
    },
    required: ["email", "displayName"],
    additionalProperties: false,
  },
  response: {
    201: {
      type: "object",
      properties: {
        userId: { type: "string", format: "uuid" },
        status: { type: "string" },
      },
      required: ["userId", "status"],
    },
    409: ErrorResponse,
    429: ErrorResponse,
    500: ErrorResponse,
  },
} as const;

export const registerDoctorSchema = {
  tags: ["Auth"],
  summary: "Register a doctor account request",
  description:
    "Creates a doctor account in pending approval state. The doctor may enroll a passkey and log in to a limited dashboard until an admin approves the request.",
  body: {
    type: "object",
    properties: {
      email: { type: "string", format: "email" },
      firstName: { type: "string", minLength: 1, maxLength: 255 },
      lastName: { type: "string", minLength: 1, maxLength: 255 },
      birthDate: { type: "string", format: "date" },
      organisation: { type: "string", minLength: 1, maxLength: 255 },
      specialisation: { type: "string", minLength: 1, maxLength: 255 },
      csr: { type: "string", minLength: 1, maxLength: 8192 },
    },
    required: [
      "email",
      "firstName",
      "lastName",
      "birthDate",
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
        userId: { type: "string", format: "uuid" },
        requestId: { type: "string", format: "uuid" },
        status: { type: "string", enum: ["PENDING_ADMIN_APPROVAL"] },
      },
      required: ["userId", "requestId", "status"],
    },
    409: {
      type: "object",
      properties: { message: { type: "string" } },
      required: ["message"],
    },
  },
} as const;

export const bootstrapAdminSchema = {
  tags: ["Auth", "WebAuthn"],
  summary: "Start passkey enrollment for the bootstrapped admin account",
  body: {
    type: "object",
    properties: {
      email: { type: "string", format: "email" },
      bootstrapToken: { type: "string", minLength: 1 },
    },
    required: ["email", "bootstrapToken"],
    additionalProperties: false,
  },
  response: {
    200: {
      type: "object",
      properties: {
        userId: { type: "string", format: "uuid" },
        status: { type: "string", enum: ["ADMIN_PASSKEY_SETUP_REQUIRED"] },
      },
      required: ["userId", "status"],
    },
    403: {
      type: "object",
      properties: { message: { type: "string" } },
      required: ["message"],
    },
    404: {
      type: "object",
      properties: { message: { type: "string" } },
      required: ["message"],
    },
    409: {
      type: "object",
      properties: { message: { type: "string" } },
      required: ["message"],
    },
  },
} as const;

// ─── POST /api/auth/webauthn/register/options ──────────────────────────────

export const registerOptionsSchema = {
  tags: ["Auth", "WebAuthn"],
  summary: "Get WebAuthn registration options",
  description:
    "Returns PublicKeyCredentialCreationOptions for the WebAuthn registration ceremony, including the challenge, RP info, and a PRF salt for key derivation.",
  body: {
    type: "object",
    properties: {
      userId: { type: "string", format: "uuid" },
    },
    required: ["userId"],
    additionalProperties: false,
  },
  response: {
    200: {
      type: "object",
      properties: {
        publicKey: {
          type: "object",
          properties: {
            rp: RelyingParty,
            user: UserInfo,
            challenge: { type: "string" },
            pubKeyCredParams: { type: "array", items: PubKeyCredParam },
            timeout: { type: "integer" },
            excludeCredentials: { type: "array", items: AllowCredential },
            authenticatorSelection: {
              type: "object",
              properties: {
                residentKey: { type: "string" },
                userVerification: { type: "string" },
              },
            },
            attestation: { type: "string" },
            extensions: { type: "object", additionalProperties: true },
          },
        },
        prfSalt: { type: "string" },
      },
      required: ["publicKey", "prfSalt"],
    },
    404: ErrorResponse,
    409: ErrorResponse,
    429: ErrorResponse,
    500: ErrorResponse,
  },
} as const;

// ─── POST /api/auth/webauthn/register/complete ─────────────────────────────

export const registerCompleteSchema = {
  tags: ["Auth", "WebAuthn"],
  summary: "Complete WebAuthn registration",
  description:
    "Verifies the authenticator attestation, stores the credential and encrypted key material, and marks the user as registered.",
  body: {
    type: "object",
    properties: {
      userId: { type: "string", format: "uuid" },
      credential: {
        type: "object",
        properties: {
          id: { type: "string" },
          rawId: { type: "string" },
          response: {
            type: "object",
            properties: {
              attestationObject: { type: "string" },
              clientDataJSON: { type: "string" },
            },
            required: ["attestationObject", "clientDataJSON"],
          },
          type: { type: "string", enum: ["public-key"] },
          clientExtensionResults: { type: "object", additionalProperties: true },
          authenticatorAttachment: { type: "string" },
        },
        required: ["id", "rawId", "response", "type"],
      },
      rsaPublicKeyJwk: { type: "object", additionalProperties: true },
      signingPublicKeyJwk: { type: "object", additionalProperties: true },
      encryptedRsaPrivateKey: { type: "string", minLength: 1 },
      encryptedSigningKey: { type: "string", minLength: 1 },
      prfSalt: { type: "string", minLength: 1 },
      deviceName: { type: "string", maxLength: 255 },
    },
    required: [
      "userId",
      "credential",
      "rsaPublicKeyJwk",
      "signingPublicKeyJwk",
      "encryptedRsaPrivateKey",
      "encryptedSigningKey",
      "prfSalt",
    ],
    additionalProperties: false,
  },
  response: {
    201: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["REGISTERED"] },
        userId: { type: "string", format: "uuid" },
      },
      required: ["status", "userId"],
    },
    400: ErrorResponse,
    404: ErrorResponse,
    409: ErrorResponse,
    429: ErrorResponse,
    500: ErrorResponse,
  },
} as const;

// ─── POST /api/auth/webauthn/login/options ─────────────────────────────────

export const loginOptionsSchema = {
  tags: ["Auth", "WebAuthn"],
  summary: "Get WebAuthn authentication options",
  description:
    "Returns PublicKeyCredentialRequestOptions for the WebAuthn authentication ceremony, including the challenge, allowed credentials, and per-credential PRF salts.",
  body: {
    type: "object",
    properties: {
      email: { type: "string", format: "email" },
    },
    required: ["email"],
    additionalProperties: false,
  },
  response: {
    200: {
      type: "object",
      properties: {
        publicKey: {
          type: "object",
          properties: {
            challenge: { type: "string" },
            rpId: { type: "string" },
            allowCredentials: { type: "array", items: AllowCredential },
            timeout: { type: "integer" },
            userVerification: { type: "string" },
            extensions: { type: "object", additionalProperties: true },
          },
        },
        prfSalts: {
          type: "object",
          additionalProperties: { type: "string" },
          description: "Map credential_id → prf_salt",
        },
      },
      required: ["publicKey", "prfSalts"],
    },
    403: ErrorResponse,
    404: ErrorResponse,
    429: ErrorResponse,
  },
} as const;

// ─── POST /api/auth/webauthn/login/complete ────────────────────────────────

export const loginCompleteSchema = {
  tags: ["Auth", "WebAuthn"],
  summary: "Complete WebAuthn authentication",
  description:
    "Verifies the authenticator assertion and returns a JWT access token, refresh token, and the user's encrypted cryptographic material for client-side key derivation.",
  body: {
    type: "object",
    properties: {
      email: { type: "string", format: "email" },
      credential: {
        type: "object",
        properties: {
          id: { type: "string" },
          rawId: { type: "string" },
          response: {
            type: "object",
            properties: {
              authenticatorData: { type: "string" },
              clientDataJSON: { type: "string" },
              signature: { type: "string" },
              userHandle: { type: "string" },
            },
            required: ["authenticatorData", "clientDataJSON", "signature"],
          },
          type: { type: "string", enum: ["public-key"] },
          clientExtensionResults: { type: "object", additionalProperties: true },
        },
        required: ["id", "rawId", "response", "type"],
      },
    },
    required: ["email", "credential"],
    additionalProperties: false,
  },
  response: {
    200: {
      type: "object",
      properties: {
        accessToken: { type: "string" },
        tokenType: { type: "string", enum: ["DPoP"] },
        expiresIn: { type: "integer" },
        refreshToken: { type: "string" },
        scope: { type: "string" },
        user: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            displayName: { type: "string" },
            role: { type: "string", enum: ["PATIENT", "DOCTOR", "ADMIN"] },
            status: {
              type: "string",
              enum: ["ACTIVE", "PENDING_DOCTOR_APPROVAL", "REJECTED"],
            },
            hasActiveCertificate: { type: "boolean" },
            deviceId: { type: "string", format: "uuid" },
          },
          required: ["id", "displayName", "role", "status", "deviceId"],
        },
        crypto: {
          type: "object",
          properties: {
            encryptedRsaPrivateKey: { type: "string" },
            encryptedSigningKey: { type: "string" },
            rsaPublicKeyJwk: { type: "object", additionalProperties: true },
            signingPublicKeyJwk: { type: "object", additionalProperties: true },
            prfSalt: { type: "string" },
          },
          required: [
            "encryptedRsaPrivateKey",
            "encryptedSigningKey",
            "rsaPublicKeyJwk",
            "signingPublicKeyJwk",
            "prfSalt",
          ],
        },
      },
      required: ["accessToken", "tokenType", "expiresIn", "refreshToken", "user", "crypto"],
    },
    400: ErrorResponse,
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
    409: ErrorResponse,
    429: ErrorResponse,
  },
} as const;