import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "../store/auth";
import { apiPost, apiPostWithDpop } from "../api/client";
import { createDpopProof } from "../crypto/dpop";

const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ??
  (typeof window !== "undefined" ? window.location.origin : "");

export function useSession() {
  const navigate = useNavigate();
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const dpopKeyPair = useAuthStore((s) => s.dpopKeyPair);
  const setTokens = useAuthStore((s) => s.setTokens);
  const logout = useAuthStore((s) => s.logout);

  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  const handleRefresh = async () => {
    if (!refreshToken || !dpopKeyPair) return;
    setRefreshing(true);
    setRefreshError(null);
    try {
      const dpopProof = await createDpopProof(
        dpopKeyPair.privateKey,
        dpopKeyPair.publicKeyJwk,
        "POST",
        API_BASE_URL + "/api/auth/refresh"
      );
      const data = await apiPostWithDpop<{ accessToken: string; refreshToken: string }>(
        "/auth/refresh",
        { refreshToken },
        dpopProof
      );
      setTokens(data.accessToken, data.refreshToken);
    } catch (err) {
      setRefreshError((err as Error).message);
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogout = async () => {
    if (refreshToken) {
      await apiPost("/auth/logout", { refreshToken }).catch(() => {});
    }
    logout();
    navigate("/login");
  };

  return { handleRefresh, handleLogout, refreshing, refreshError };
}
