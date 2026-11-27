import { createDpopProof, type DpopKeyPair } from "../crypto/dpop";

const BASE = "/api";

// Used only for htu construction in DPoP proofs — not for fetch URLs.
// Must match RP_ORIGIN on the server.
const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ??
  (typeof window !== "undefined" ? window.location.origin : "");
const MTLS_API_BASE_URL =
  (import.meta.env.VITE_MTLS_API_BASE_URL as string | undefined) ??
  "https://api.foldersecure.local";

function usesMtlsApi(path: string): boolean {
  return (
    path.startsWith("/records") ||
    path.startsWith("/files") ||
    path.startsWith("/devices") ||
    path.startsWith("/patients") ||
    // Sharing routes under /doctors require mTLS, but certificate management
    // (/doctors/certificates) is reached before the client cert exists.
    (path.startsWith("/doctors") && !path.startsWith("/doctors/certificates")) ||
    path.startsWith("/file-actions")
  );
}

function getFetchUrl(path: string): string {
  return `${usesMtlsApi(path) ? MTLS_API_BASE_URL : ""}${BASE}${path}`;
}

function getCredentials(path: string, init?: RequestInit): RequestCredentials | undefined {
  return usesMtlsApi(path) ? "include" : init?.credentials;
}

function getHtu(path: string): string {
  const origin = usesMtlsApi(path) ? MTLS_API_BASE_URL : API_BASE_URL;
  return origin + BASE + path.split("?")[0];
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: res.statusText }));
    throw new Error((err as { message?: string }).message ?? res.statusText);
  }
  return res.json() as Promise<T>;
}

// Unauthenticated POST (no DPoP, no auth token) — for registration and login options.
export async function apiPost<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(getFetchUrl(path), {
    method: "POST",
    credentials: getCredentials(path),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return handleResponse<T>(res);
}

// POST with a pre-generated DPoP proof and no access token.
// Used for token-endpoint calls (login/complete, refresh) where no bearer token exists yet.
export async function apiPostWithDpop<T>(
  path: string,
  body: unknown,
  dpopProof: string
): Promise<T> {
  const res = await fetch(getFetchUrl(path), {
    method: "POST",
    credentials: getCredentials(path),
    headers: {
      "Content-Type": "application/json",
      "DPoP": dpopProof,
    },
    body: JSON.stringify(body),
  });
  return handleResponse<T>(res);
}

// Authenticated fetch with DPoP proof generated per-request.
export async function apiFetch<T>(
  path: string,
  token: string,
  dpopKeyPair: DpopKeyPair,
  init: RequestInit = {}
): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const dpopProof = await createDpopProof(dpopKeyPair.privateKey, dpopKeyPair.publicKeyJwk, method, getHtu(path));
  const res = await fetch(getFetchUrl(path), {
    ...init,
    credentials: getCredentials(path, init),
    headers: {
      "Authorization": `DPoP ${token}`,
      "DPoP": dpopProof,
      ...(init.body && typeof init.body === "string" ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });
  return handleResponse<T>(res);
}

// Authenticated ArrayBuffer fetch with DPoP proof (used for file blob downloads).
export async function apiFetchArrayBuffer(
  path: string,
  token: string,
  dpopKeyPair: DpopKeyPair,
  init: RequestInit = {}
): Promise<ArrayBuffer> {
  const method = (init.method ?? "GET").toUpperCase();
  const dpopProof = await createDpopProof(dpopKeyPair.privateKey, dpopKeyPair.publicKeyJwk, method, getHtu(path));
  const res = await fetch(getFetchUrl(path), {
    ...init,
    credentials: getCredentials(path, init),
    headers: {
      "Authorization": `DPoP ${token}`,
      "DPoP": dpopProof,
      ...(init.body && typeof init.body === "string" ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: res.statusText }));
    throw new Error((err as { message?: string }).message ?? res.statusText);
  }
  return res.arrayBuffer();
}
