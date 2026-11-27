import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "../store/auth";
import { useSession } from "../hooks/useSession";
import {
  getDoctorCertificates,
  downloadDoctorCertificate,
  downloadDoctorCertificateP12,
  revokeDoctorCertificate,
  requestNewCertificate,
  type DoctorCertificate,
} from "../api/webauthn";
import {
  createDeleteFileAction,
  createReplaceFileAction,
  createShareRequest,
  createUploadFileAction,
  listDoctorFileActions,
  listDoctorPatients,
  searchPatients,
  type DoctorPatientSummary,
  type FileActionSummary,
  type PatientSearchResult,
} from "../api/sharing";
import {
  downloadFileBlob,
  listRecordFiles,
  type FileSummary,
} from "../api/records";
import {
  decryptFileContent,
  decryptText,
  encryptFileForUpload,
  hashEncryptedContent,
  importSigningPublicKey,
  unwrapRecordDek,
  verifyFileSignature,
} from "../crypto/keys";
import { generateCsr, assertPrivateKeyMatchesCertificate } from "../crypto/csr";
import { getPrivateKey, savePrivateKey, clearPrivateKey } from "../crypto/pki-storage";
import { validatePdfFile } from "../utils/validatePdf";
import FileUploadForm from "../components/records/FileUploadForm";
import FileList, { type DecryptedFileInfo } from "../components/records/FileList";

function statusBadge(value: string) {
  const cls: Record<string, string> = {
    ACTIVE: "badge badge-success",
    APPROVED: "badge badge-success",
    PENDING: "badge badge-warning",
    REVOKED: "badge badge-danger",
    REJECTED: "badge badge-danger",
    REMOVED: "badge badge-danger",
    EXPIRED: "badge badge-neutral",
    CANCELLED: "badge badge-neutral",
  };
  return <span className={cls[value] ?? "badge badge-neutral"}>{value}</span>;
}

function downloadPlaintext(buffer: ArrayBuffer, filename: string, mimeType?: string) {
  const blob = new Blob([buffer], { type: mimeType || "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function IconPlus() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}

export default function DoctorDashboardPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const dpopKeyPair = useAuthStore((s) => s.dpopKeyPair);
  const prfDecryptionOk = useAuthStore((s) => s.prfDecryptionOk);
  const clientCrypto = useAuthStore((s) => s.crypto);
  const { handleLogout } = useSession();

  const [certs, setCerts] = useState<DoctorCertificate[]>([]);
  const [patients, setPatients] = useState<DoctorPatientSummary[]>([]);
  const [patientSearch, setPatientSearch] = useState("");
  const [patientResults, setPatientResults] = useState<PatientSearchResult[]>([]);
  const [fileActions, setFileActions] = useState<FileActionSummary[]>([]);
  const [selectedPatientName, setSelectedPatientName] = useState<string | null>(null);
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [selectedRecordDek, setSelectedRecordDek] = useState<CryptoKey | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<FileSummary[]>([]);
  const [fileInfo, setFileInfo] = useState<Record<string, DecryptedFileInfo>>({});
  const [replacementFile, setReplacementFile] = useState<FileSummary | null>(null);
  const [certsLoading, setCertsLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [recordBusy, setRecordBusy] = useState(false);
  const [certError, setCertError] = useState<string | null>(null);
  const [workflowError, setWorkflowError] = useState<string | null>(null);
  const [workflowSuccess, setWorkflowSuccess] = useState<string | null>(null);

  const loadCertificates = useCallback(async () => {
    if (!accessToken || !dpopKeyPair) return;
    setCertsLoading(true);
    try {
      const response = await getDoctorCertificates(accessToken, dpopKeyPair);
      setCerts(response.certificates);
    } catch (err) { setCertError((err as Error).message); }
    finally { setCertsLoading(false); }
  }, [accessToken, dpopKeyPair]);

  const loadDoctorWork = useCallback(async () => {
    if (!accessToken || !dpopKeyPair || user?.role !== "DOCTOR" || user.status !== "ACTIVE") return;
    try {
      const [patientList, actionList] = await Promise.all([
        listDoctorPatients(accessToken, dpopKeyPair),
        listDoctorFileActions(accessToken, dpopKeyPair),
      ]);
      setPatients(patientList.patients);
      setFileActions(actionList.requests);
    } catch (err) { setWorkflowError((err as Error).message); }
  }, [accessToken, dpopKeyPair, user]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadCertificates(); void loadDoctorWork(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadCertificates, loadDoctorWork]);

  useEffect(() => {
    let cancelled = false;
    async function decryptSelectedFileInfo() {
      if (!selectedRecordDek) { setFileInfo({}); return; }
      const entries = await Promise.all(
        selectedFiles.map(async (file) => {
          try {
            const [name, metadataText] = await Promise.all([
              decryptText(file.encryptedName, selectedRecordDek),
              decryptText(file.encryptedMetadata, selectedRecordDek),
            ]);
            const metadata = JSON.parse(metadataText) as Partial<DecryptedFileInfo>;
            return [file.uid, { name, ...metadata }] as const;
          } catch { return [file.uid, { name: "[decryption failed]" }] as const; }
        })
      );
      if (!cancelled) setFileInfo(Object.fromEntries(entries));
    }
    void decryptSelectedFileInfo();
    return () => { cancelled = true; };
  }, [selectedFiles, selectedRecordDek]);

  const handleDownloadCertificate = async (certId: string) => {
    if (!user || !accessToken || !dpopKeyPair) return;
    setActionLoading(certId); setCertError(null);
    try {
      const { certificatePem } = await downloadDoctorCertificate(accessToken, dpopKeyPair, certId);
      const passphrase = window.prompt("Enter the passphrase that protects your certificate key in this browser:");
      if (passphrase === null) return;
      let privateKeyPem: string | null;
      try {
        privateKeyPem = await getPrivateKey(user.id, passphrase);
      } catch {
        throw new Error("Incorrect passphrase — could not unlock the certificate key.");
      }
      if (!privateKeyPem) throw new Error("Private key not found in this browser. Download the certificate using the same browser used for registration.");
      const password = prompt("Enter a password to protect your certificate (.p12 file):");
      if (password === null) return;
      assertPrivateKeyMatchesCertificate(privateKeyPem, certificatePem);
      const p12Bytes = await downloadDoctorCertificateP12(accessToken, dpopKeyPair, certId, privateKeyPem, password);
      const blob = new Blob([p12Bytes], { type: "application/x-pkcs12" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `doctor-cert-${user.displayName.replace(/\s+/g, "-").toLowerCase()}.p12`; a.click();
      URL.revokeObjectURL(url);
      if (confirm("Certificate downloaded successfully. Clear the private key from this browser's storage?")) {
        await clearPrivateKey(user.id);
      }
    } catch (err) { setCertError((err as Error).message); }
    finally { setActionLoading(null); }
  };

  const handleRevoke = async (certId: string) => {
    if (!accessToken || !dpopKeyPair) return;
    if (!confirm("Are you sure you want to revoke this certificate?")) return;
    setActionLoading(certId);
    try {
      await revokeDoctorCertificate(accessToken, dpopKeyPair, certId);
      await loadCertificates();
    } catch (err) { setCertError((err as Error).message); }
    finally { setActionLoading(null); }
  };

  const handleRequestNew = async () => {
    if (!user || !accessToken || !dpopKeyPair) return;
    setActionLoading("new-request"); setCertError(null);
    try {
      const { csrPem, privateKeyPem } = await generateCsr(user.displayName);
      const passphrase = window.prompt(
        "Set a passphrase to protect your new certificate key in this browser:"
      );
      if (!passphrase) throw new Error("A passphrase is required to protect your certificate key.");
      await requestNewCertificate(accessToken, dpopKeyPair, csrPem);
      await savePrivateKey(user.id, privateKeyPem, passphrase);
      alert("New certificate request submitted. Please wait for admin approval.");
      await loadCertificates();
    } catch (err) { setCertError((err as Error).message); }
    finally { setActionLoading(null); }
  };

  const handlePatientSearch = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!accessToken || !dpopKeyPair) return;
    setRecordBusy(true); setWorkflowError(null); setWorkflowSuccess(null);
    try {
      const response = await searchPatients(accessToken, dpopKeyPair, patientSearch.trim());
      setPatientResults(response.patients);
    } catch (err) { setWorkflowError((err as Error).message); }
    finally { setRecordBusy(false); }
  };

  const handleRequestPatientAccess = async (patient: PatientSearchResult) => {
    if (!accessToken || !dpopKeyPair) return;
    setRecordBusy(true); setWorkflowError(null); setWorkflowSuccess(null);
    try {
      await createShareRequest(accessToken, dpopKeyPair, patient.patientId);
      setWorkflowSuccess(`Access request sent to ${patient.displayName}.`);
      await loadDoctorWork();
    } catch (err) { setWorkflowError((err as Error).message); }
    finally { setRecordBusy(false); }
  };

  const handleOpenRecord = async (patient: DoctorPatientSummary) => {
    if (!accessToken || !dpopKeyPair || !clientCrypto) return;
    setRecordBusy(true); setWorkflowError(null); setWorkflowSuccess(null); setReplacementFile(null);
    try {
      const listed = await listRecordFiles(accessToken, dpopKeyPair, patient.recordId);
      const dek = await unwrapRecordDek(listed.encryptedDek, clientCrypto.rsaPrivateKey);
      setSelectedPatientName(patient.displayName);
      setSelectedRecordId(patient.recordId);
      setSelectedRecordDek(dek);
      setSelectedFiles(listed.files);
    } catch (err) { setWorkflowError((err as Error).message); }
    finally { setRecordBusy(false); }
  };

  const handleDownloadFile = async (file: FileSummary) => {
    if (!accessToken || !dpopKeyPair || !selectedRecordDek || !selectedRecordId) return;
    setRecordBusy(true); setWorkflowError(null);
    try {
      const ciphertext = await downloadFileBlob(accessToken, dpopKeyPair, file.uid);
      if ((await hashEncryptedContent(ciphertext)) !== file.contentHash) throw new Error("Encrypted blob hash mismatch");
      const signingPublicKey = await importSigningPublicKey(file.signerPublicKeyJwk);
      const signatureOk = await verifyFileSignature({ ...file, recordId: selectedRecordId }, signingPublicKey);
      if (!signatureOk) throw new Error("Encrypted file signature verification failed");
      const plaintext = await decryptFileContent(ciphertext, file.iv, selectedRecordDek);
      const info = fileInfo[file.uid];
      downloadPlaintext(plaintext, info?.name ?? `${file.uid}.bin`, info?.mimeType);
    } catch (err) { setWorkflowError((err as Error).message); }
    finally { setRecordBusy(false); }
  };

  const handleDoctorUpload = async (file: File, examinationDate: string) => {
    if (!accessToken || !dpopKeyPair || !clientCrypto || !selectedRecordId || !selectedRecordDek)
      throw new Error("Open an approved patient record first");
    await validatePdfFile(file);
    const envelope = await encryptFileForUpload(file, examinationDate, selectedRecordDek, clientCrypto.signingPrivateKey, selectedRecordId);
    const request = await createUploadFileAction(accessToken, dpopKeyPair, selectedRecordId, envelope);
    setWorkflowSuccess("Upload request submitted and waiting for patient approval.");
    await loadDoctorWork();
    return request;
  };

  const handleReplacementUpload = async (file: File, examinationDate: string) => {
    if (!accessToken || !dpopKeyPair || !clientCrypto || !selectedRecordId || !selectedRecordDek || !replacementFile)
      throw new Error("Select a file to replace first");
    await validatePdfFile(file);
    const envelope = await encryptFileForUpload(file, examinationDate, selectedRecordDek, clientCrypto.signingPrivateKey, selectedRecordId);
    const request = await createReplaceFileAction(accessToken, dpopKeyPair, replacementFile.uid, envelope);
    setReplacementFile(null);
    setWorkflowSuccess("Replacement request submitted and waiting for patient approval.");
    await loadDoctorWork();
    return request;
  };

  const handleDeleteRequest = async (file: FileSummary) => {
    if (!accessToken || !dpopKeyPair) return;
    setRecordBusy(true); setWorkflowError(null); setWorkflowSuccess(null);
    try {
      await createDeleteFileAction(accessToken, dpopKeyPair, file.uid);
      setWorkflowSuccess("Delete request submitted and waiting for patient approval.");
      await loadDoctorWork();
    } catch (err) { setWorkflowError((err as Error).message); }
    finally { setRecordBusy(false); }
  };

  const activePatients = patients.filter((p) => p.status === "APPROVED");
  const waitingPatients = patients.filter((p) => p.status === "PENDING").length;
  const pendingActions = fileActions.filter((a) => a.status === "PENDING").length;
  const isCertified = user?.hasActiveCertificate || certs.some((c) => c.status === "ACTIVE");
  const latestActiveCertUid = certs.find((c) => c.status === "ACTIVE")?.uid;

  /* ── Early returns (non-active accounts) ─────────── */
  if (user?.status !== "ACTIVE") {
    return (
      <>
        <div className="page-header">
          <div className="page-header-info"><h1>Doctor Dashboard</h1></div>
          <button className="btn btn-ghost btn-sm" onClick={() => navigate("/dashboard")}>← Dashboard</button>
        </div>
        <div className="page-body">
          <div className="alert alert-warning">
            Your account is currently <strong>{user?.status}</strong>. You cannot access this page yet.
          </div>
          <button className="btn btn-secondary" onClick={() => void handleLogout()}>Sign out</button>
        </div>
      </>
    );
  }

  if (prfDecryptionOk === false) {
    return (
      <>
        <div className="page-header">
          <div className="page-header-info"><h1>Doctor Dashboard</h1></div>
        </div>
        <div className="page-body">
          <div className="alert alert-error">
            Your encryption keys could not be recovered. This usually happens if the PRF extension was not returned during login.
          </div>
          <button className="btn btn-secondary" onClick={() => void handleLogout()}>Sign out</button>
        </div>
      </>
    );
  }

  /* ── Main render ─────────────────────────────────── */
  return (
    <>
      <div className="page-header">
        <div className="page-header-info">
          <h1>Doctor Dashboard</h1>
          <div className="page-header-sub">{user?.displayName}</div>
        </div>
      </div>

      <div className="page-body">
        {user?.role !== "DOCTOR" && (
          <div className="alert alert-error">This page requires an approved doctor account.</div>
        )}
        {!isCertified && user?.role === "DOCTOR" && (
          <div className="alert alert-warning">Install an active mTLS certificate before opening shared patient records.</div>
        )}
        {workflowError && <div className="alert alert-error">{workflowError}</div>}
        {workflowSuccess && <div className="alert alert-success">{workflowSuccess}</div>}

        {/* Overview stats */}
        <div className="stat-grid">
          <div className="stat-card">
            <div className="stat-label">Active patients</div>
            <div className="stat-value">{activePatients.length}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Awaiting approval</div>
            <div className="stat-value">{waitingPatients}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Pending file actions</div>
            <div className="stat-value">{pendingActions}</div>
          </div>
        </div>

        {/* Certificates */}
        <div className="card section">
          <div className="card-header">
            <span className="card-title">mTLS Certificates</span>
            <button className="btn btn-secondary btn-sm" disabled={actionLoading !== null}
              onClick={() => void handleRequestNew()}>
              <IconPlus />
              {actionLoading === "new-request" ? "Generating…" : "Request new"}
            </button>
          </div>
          <div className="card-body" style={{ padding: 0 }}>
            {certError && <div className="alert alert-error" style={{ margin: "16px 18px 0" }}>{certError}</div>}
            {certsLoading ? (
              <div className="loading" style={{ padding: "14px 18px" }}>Loading certificates…</div>
            ) : certs.length === 0 ? (
              <div className="empty-state">No certificates issued yet.</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>Serial</th><th>Status</th><th>Expires</th><th>Actions</th></tr></thead>
                  <tbody>
                    {certs.map((cert) => {
                      const canDownload = cert.status === "ACTIVE" && cert.uid === latestActiveCertUid;
                      return (
                        <tr key={cert.uid}>
                          <td className="font-mono">{cert.serialNumber}</td>
                          <td>{statusBadge(cert.status)}</td>
                          <td className="text-sm text-muted">{new Date(cert.expiresAt).toLocaleDateString()}</td>
                          <td>
                            <div className="btn-row">
                              <button className="btn btn-secondary btn-sm"
                                disabled={actionLoading !== null || !canDownload}
                                onClick={() => void handleDownloadCertificate(cert.uid)}>
                                {actionLoading === cert.uid ? "…" : "Download .p12"}
                              </button>
                              {cert.status === "ACTIVE" && (
                                <button className="btn btn-danger btn-sm"
                                  disabled={actionLoading !== null}
                                  onClick={() => void handleRevoke(cert.uid)}>
                                  {actionLoading === cert.uid ? "…" : "Revoke"}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Patient search */}
        <div className="card section">
          <div className="card-header">
            <span className="card-title">Request patient access</span>
          </div>
          <div className="card-body">
            <form onSubmit={(e) => void handlePatientSearch(e)} className="search-bar">
              <input className="form-input" value={patientSearch}
                onChange={(e) => setPatientSearch(e.target.value)}
                placeholder="Search patient by name (min. 3 chars)…" minLength={3} />
              <button className="btn btn-secondary" type="submit" disabled={recordBusy || !isCertified}>Search</button>
            </form>
            {patientResults.length > 0 && (
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>Patient</th><th>Action</th></tr></thead>
                  <tbody>
                    {patientResults.map((p) => (
                      <tr key={p.patientId}>
                        <td>{p.displayName}</td>
                        <td>
                          <button className="btn btn-primary btn-sm"
                            disabled={recordBusy || !isCertified}
                            onClick={() => void handleRequestPatientAccess(p)}>
                            Request access
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Assigned patients */}
        <div className="card section">
          <div className="card-header">
            <span className="card-title">Assigned patients</span>
            <span className="badge badge-primary">{patients.length}</span>
          </div>
          <div className="card-body" style={{ padding: 0 }}>
            {patients.length === 0 ? (
              <div className="empty-state">No patients assigned yet.</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>Name</th><th>Status</th><th>Files</th><th>Actions</th></tr></thead>
                  <tbody>
                    {patients.map((p) => (
                      <tr key={p.requestId}>
                        <td style={{ fontWeight: 500 }}>{p.displayName}</td>
                        <td>{statusBadge(p.status)}</td>
                        <td className="font-mono">{p.encryptedFiles}</td>
                        <td>
                          <button className="btn btn-primary btn-sm"
                            disabled={p.status !== "APPROVED" || !isCertified || recordBusy}
                            onClick={() => void handleOpenRecord(p)}>
                            Open record
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Open patient record */}
        {selectedRecordId && selectedRecordDek && (
          <div className="card section">
            <div className="card-header">
              <span className="card-title">Record — {selectedPatientName}</span>
            </div>
            <div className="card-body">
              <FileList
                files={selectedFiles}
                fileInfo={fileInfo}
                busy={recordBusy}
                onDownload={(file) => void handleDownloadFile(file)}
                onReplaceRequest={(file) => setReplacementFile(file)}
                replaceLabel="Request replacement"
                onDelete={(file) => void handleDeleteRequest(file)}
                deleteLabel="Request deletion"
              />

              <div className="divider" />

              <div className="section-header">
                <span className="section-title">Request upload</span>
              </div>
              <FileUploadForm onUpload={handleDoctorUpload} />

              {replacementFile && (
                <>
                  <div className="divider" />
                  <div className="section-header">
                    <span className="section-title">
                      Request replacement — {fileInfo[replacementFile.uid]?.name ?? "file"}
                    </span>
                  </div>
                  <FileUploadForm onUpload={handleReplacementUpload} />
                </>
              )}
            </div>
          </div>
        )}

        {/* File actions */}
        <div className="card section">
          <div className="card-header">
            <span className="card-title">My file actions</span>
            {pendingActions > 0 && <span className="badge badge-warning">{pendingActions} pending</span>}
          </div>
          <div className="card-body" style={{ padding: 0 }}>
            {fileActions.length === 0 ? (
              <div className="empty-state">No file actions yet.</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>Action</th><th>Status</th><th>Created</th></tr></thead>
                  <tbody>
                    {fileActions.map((action) => (
                      <tr key={action.uid}>
                        <td><span className="badge badge-primary">{action.action}</span></td>
                        <td>{statusBadge(action.status)}</td>
                        <td className="text-sm text-muted">{new Date(action.createdAt).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
