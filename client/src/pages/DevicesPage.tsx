import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { startRegistration } from "@simplewebauthn/browser";
import type { PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/browser";
import {
  completeAddDevice,
  getAddDeviceOptions,
  listMyDevices,
  revokeDevice,
  type DeviceSummary,
} from "../api/devices";
import { getMyRecord, syncRecordDeviceAccess } from "../api/records";
import { base64urlToBuffer } from "../crypto/base64";
import {
  deriveKeyFromPrf,
  generateCryptoMaterial,
  importRsaPublicKey,
  unwrapRecordDekForSync,
  wrapRecordDek,
} from "../crypto/keys";
import { useAuthStore } from "../store/auth";
import DeviceList from "../components/devices/DeviceList";

function IconPlus() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}

export default function DevicesPage() {
  const navigate = useNavigate();
  const accessToken = useAuthStore((s) => s.accessToken);
  const dpopKeyPair = useAuthStore((s) => s.dpopKeyPair);
  const clientCrypto = useAuthStore((s) => s.crypto);
  const logout = useAuthStore((s) => s.logout);

  const [devices, setDevices] = useState<DeviceSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadDevices = useCallback(async () => {
    if (!accessToken || !dpopKeyPair) return;
    setLoading(true); setError(null);
    try {
      const result = await listMyDevices(accessToken, dpopKeyPair);
      setDevices(result.devices);
    } catch (err) { setError((err as Error).message); }
    finally { setLoading(false); }
  }, [accessToken, dpopKeyPair]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadDevices(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadDevices]);

  const handleAddTrustedDevice = async () => {
    if (!accessToken || !dpopKeyPair) { setError("Missing authenticated DPoP session. Please log in again."); return; }
    if (!clientCrypto) { setError("Client private keys are unavailable. Log in with a PRF-capable authenticator before adding another device."); return; }

    setBusy(true); setSuccess(null); setError(null);
    try {
      const { publicKey, prfSalt } = await getAddDeviceOptions(accessToken, dpopKeyPair);
      const opts = publicKey as PublicKeyCredentialCreationOptionsJSON & {
        extensions?: { prf?: { eval?: { first?: string | ArrayBuffer } } };
      };
      if (typeof opts.extensions?.prf?.eval?.first === "string") {
        (opts.extensions.prf.eval as Record<string, unknown>).first = base64urlToBuffer(opts.extensions.prf.eval.first as string);
      }

      const credential = await startRegistration({ optionsJSON: opts });
      const prfOutput = (credential.clientExtensionResults as { prf?: { results?: { first?: ArrayBuffer } } }).prf?.results?.first;
      if (!prfOutput) throw new Error("PRF extension returned no output. This authenticator cannot protect the new device keys.");

      const encryptionKey = await deriveKeyFromPrf(prfOutput);
      const newDeviceCryptoMaterial = await generateCryptoMaterial(encryptionKey);
      const added = await completeAddDevice(accessToken, dpopKeyPair, {
        credential, ...newDeviceCryptoMaterial, prfSalt,
        deviceName: navigator.userAgent.slice(0, 100),
      });

      try {
        const record = await getMyRecord(accessToken, dpopKeyPair);
        const recordDek = await unwrapRecordDekForSync(record.encryptedDek, clientCrypto.rsaPrivateKey);
        const newDeviceRsaPublicKey = await importRsaPublicKey(newDeviceCryptoMaterial.rsaPublicKeyJwk);
        const encryptedDekForNewDevice = await wrapRecordDek(recordDek, newDeviceRsaPublicKey);
        await syncRecordDeviceAccess(accessToken, dpopKeyPair, record.recordId, added.device.uid, encryptedDekForNewDevice);
        setSuccess("Trusted device added and encrypted record access synced.");
      } catch (syncErr) {
        if ((syncErr as Error).message === "Medical record not found") {
          setSuccess("Trusted device added. No medical record exists yet, so there was no DEK to sync.");
        } else {
          setSuccess(`Trusted device added, but record DEK sync failed: ${(syncErr as Error).message}`);
        }
      }
      await loadDevices();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  };

  const handleRevoke = async (device: DeviceSummary) => {
    if (!accessToken || !dpopKeyPair) { setError("Missing authenticated DPoP session. Please log in again."); return; }
    const warning = device.current
      ? "You are revoking this current device. You will be logged out. Continue?"
      : "Are you sure you want to revoke this device?";
    if (!window.confirm(warning)) return;

    setBusy(true); setSuccess(null); setError(null);
    try {
      await revokeDevice(accessToken, dpopKeyPair, device.uid);
      if (device.current) { logout(); navigate("/login"); return; }
      await loadDevices();
      setSuccess("Device revoked successfully.");
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  };

  const activeCount = devices.filter((d) => d.status === "ACTIVE").length;
  const revokedCount = devices.filter((d) => d.status === "REVOKED").length;

  return (
    <>
      <div className="page-header">
        <div className="page-header-info">
          <h1>My Devices</h1>
          <div className="page-header-sub">Trusted clients linked to your account</div>
        </div>
        <button className="btn btn-primary" type="button" onClick={() => void handleAddTrustedDevice()} disabled={busy}>
          <IconPlus />
          {busy ? "Working…" : "Add trusted device"}
        </button>
      </div>

      <div className="page-body">
        {success && <div className="alert alert-success">{success}</div>}
        {error && <div className="alert alert-error">{error}</div>}

        {/* Stats */}
        <div className="stat-grid">
          <div className="stat-card">
            <div className="stat-label">Active devices</div>
            <div className="stat-value">{activeCount}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Revoked devices</div>
            <div className="stat-value">{revokedCount}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Total</div>
            <div className="stat-value">{devices.length}</div>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <span className="card-title">Device list</span>
          </div>
          <div className="card-body" style={{ padding: 0 }}>
            {loading ? (
              <div className="loading" style={{ padding: "16px 18px" }}>Loading devices…</div>
            ) : (
              <DeviceList devices={devices} busy={busy} onRevoke={handleRevoke} />
            )}
          </div>
        </div>

        <div className="alert alert-info mt-12">
          Revoking a device blocks its sessions and removes its access to encrypted records.
        </div>
      </div>
    </>
  );
}
