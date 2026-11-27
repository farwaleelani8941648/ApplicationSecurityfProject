import { create } from "zustand";
import type { ClientCryptoMaterial } from "../crypto/keys";
import type { DpopKeyPair } from "../crypto/dpop";

interface User {
  id: string;
  displayName: string;
  role: string;
  status: string;
  hasActiveCertificate?: boolean;
  deviceId: string;
}

interface AuthState {
  pendingUserId: string | null;
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  crypto: ClientCryptoMaterial | null;
  prfDecryptionOk: boolean | null;
  dpopKeyPair: DpopKeyPair | null;
  setPendingUserId: (id: string) => void;
  setAuth: (
    user: User,
    accessToken: string,
    refreshToken: string,
    prfDecryptionOk: boolean,
    crypto: ClientCryptoMaterial | null,
    dpopKeyPair: DpopKeyPair
  ) => void;
  setTokens: (accessToken: string, refreshToken: string) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  pendingUserId: null,
  user: null,
  accessToken: null,
  refreshToken: null,
  crypto: null,
  prfDecryptionOk: null,
  dpopKeyPair: null,
  setPendingUserId: (id) => set({ pendingUserId: id }),
  setAuth: (user, accessToken, refreshToken, prfDecryptionOk, crypto, dpopKeyPair) =>
    set({ user, accessToken, refreshToken, prfDecryptionOk, crypto, dpopKeyPair, pendingUserId: null }),
  setTokens: (accessToken, refreshToken) => set({ accessToken, refreshToken }),
  logout: () =>
    set({
      user: null,
      accessToken: null,
      refreshToken: null,
      crypto: null,
      prfDecryptionOk: null,
      dpopKeyPair: null,
      pendingUserId: null,
    }),
}));
