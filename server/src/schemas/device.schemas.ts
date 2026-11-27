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

const DeviceSummary = {
  type: "object",
  properties: {
    uid: { type: "string", format: "uuid" },
    deviceName: { type: "string" },
    current: { type: "boolean" },
    status: { type: "string", enum: ["ACTIVE", "REVOKED"] },
    passkeyCount: { type: "integer" },
    createdAt: { type: "string", format: "date-time" },
    lastSeenAt: DateTimeOrNull,
    revokedAt: DateTimeOrNull,
  },
  required: [
    "uid",
    "deviceName",
    "current",
    "status",
    "passkeyCount",
    "createdAt",
    "lastSeenAt",
    "revokedAt",
  ],
} as const;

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

const CredentialDescriptor = {
  type: "object",
  properties: {
    type: { type: "string" },
    id: { type: "string" },
    transports: { type: "array", items: { type: "string" } },
  },
} as const;

export const listMyDevicesSchema = {
  tags: ["Devices"],
  summary: "List my devices",
  description:
    "Returns all devices linked to the authenticated user account, including revoked devices.",
  response: {
    200: {
      type: "object",
      properties: {
        devices: {
          type: "array",
          items: DeviceSummary,
        },
      },
      required: ["devices"],
    },
    401: ErrorResponse,
  },
} as const;

export const revokeDeviceSchema = {
  tags: ["Devices"],
  summary: "Revoke a device",
  description:
    "Revokes a device, its refresh tokens, and its record permissions. The device can no longer access protected resources.",
  params: {
    type: "object",
    properties: {
      deviceId: { type: "string", format: "uuid" },
    },
    required: ["deviceId"],
    additionalProperties: false,
  },
  response: {
    200: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["REVOKED", "ALREADY_REVOKED"] },
        deviceId: { type: "string", format: "uuid" },
      },
      required: ["status", "deviceId"],
    },
    401: ErrorResponse,
    404: ErrorResponse,
    409: ErrorResponse,
  },
} as const;

export const addDeviceOptionsSchema = {
  tags: ["Devices", "WebAuthn"],
  summary: "Get WebAuthn options for adding a trusted device",
  description:
    "Creates a WebAuthn registration challenge for the authenticated user so a new trusted device can be added to the same account.",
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
            excludeCredentials: { type: "array", items: CredentialDescriptor },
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
    401: ErrorResponse,
    404: ErrorResponse,
  },
} as const;

export const addDeviceCompleteSchema = {
  tags: ["Devices", "WebAuthn"],
  summary: "Complete trusted device registration",
  description:
    "Verifies the WebAuthn registration ceremony and stores the new trusted device, its passkey credential, and encrypted private key material.",
  body: {
    type: "object",
    properties: {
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
        status: { type: "string", enum: ["ADDED"] },
        device: DeviceSummary,
      },
      required: ["status", "device"],
    },
    400: ErrorResponse,
    401: ErrorResponse,
    404: ErrorResponse,
    409: ErrorResponse,
  },
} as const;