// ─── POST /api/auth/refresh ───────────────────────────────────────────────

export const refreshSchema = {
  tags: ["Auth"],
  summary: "Refresh access token",
  description:
    "Validates the refresh token, revokes it, and issues a new access token and rotated refresh token.",
  body: {
    type: "object",
    properties: {
      refreshToken: { type: "string" },
    },
    required: ["refreshToken"],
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
      },
      required: ["accessToken", "tokenType", "expiresIn", "refreshToken"],
    },
    401: {
      type: "object",
      properties: { message: { type: "string" } },
      required: ["message"],
    },
  },
} as const;

// ─── POST /api/auth/logout ────────────────────────────────────────────────

export const logoutSchema = {
  tags: ["Auth"],
  summary: "Logout",
  description: "Revokes the refresh token, ending the session server-side.",
  body: {
    type: "object",
    properties: {
      refreshToken: { type: "string" },
    },
    required: ["refreshToken"],
    additionalProperties: false,
  },
  response: {
    200: {
      type: "object",
      properties: { message: { type: "string" } },
      required: ["message"],
    },
    401: {
      type: "object",
      properties: { message: { type: "string" } },
      required: ["message"],
    },
  },
} as const;
