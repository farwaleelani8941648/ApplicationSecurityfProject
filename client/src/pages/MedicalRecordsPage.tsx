import { useCallback, useEffect, useState } from "react";
import {
  createRecord,
  deleteRecordFile,
  downloadFileBlob,
  getMyRecord,
  listRecordFiles,
  uploadRecordFile,
  type FileSummary,
} from "../api/records";
import {
  approveFileAction,
  approveShareRequest,
  createRecordShare,
  downloadFileActionBlob,
  getDoctorShareTarget,
  listDoctors,
  listMyShareRequests,
  listRecordFileActions,
  listRecordShares,
  rejectFileAction,
  rejectShareRequest,
  revokeRecordShare,
  type DoctorSummary,
  type FileActionSummary,
  type RecordShareSummary,
  type ShareRequestSummary,
} from "../api/sharing";
import {
  decryptFileContent,
  decryptText,
  encryptFileForUpload,
  generateWrappedRecordDek,
  hashEncryptedContent,
  importRsaPublicKey,
  importSigningPublicKey,
  unwrapRecordDekForSync,
  verifyFileSignature,
  wrapRecordDek,
} from "../crypto/keys";
import { validatePdfFile } from "../utils/validatePdf";
import { useAuthStore } from "../store/auth";
import FileUploadForm from "../components/records/FileUploadForm";
import FileList, { type DecryptedFileInfo } from "../components/records/FileList";

interface FileActionInfo extends Partial<DecryptedFileInfo> {
  name: string;
}

function downloadPlaintext(buffer: ArrayBuffer, filename: string, mimeType?: string) {
  const blob = new Blob([buffer], { type: mimeType || "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function actionBadge(status: string) {
  const cls: Record<string, string> = {
    PENDING: "badge badge-warning",
    APPROVED: "badge badge-success",
    REJECTED: "badge badge-danger",
  };
  return <span className={cls[status] ?? "badge badge-neutral"}>{status}</span>;
}

function shareBadge(status: string) {
  const cls: Record<string, string> = {
    APPROVED: "badge badge-success",
    PENDING: "badge badge-warning",
    REVOKED: "badge badge-danger",
  };
  return <span className={cls[status] ?? "badge badge-neutral"}>{status}</span>;
}

export default function MedicalRecordsPage() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const dpopKeyPair = useAuthStore((s) => s.dpopKeyPair);
  const clientCrypto = useAuthStore((s) => s.crypto);

  const [recordId, setRecordId] = useState<string | null>(null);
  const [recordDek, setRecordDek] = useState<CryptoKey | null>(null);
  const [recordMissing, setRecordMissing] = useState(false);
  const [files, setFiles] = useState<FileSummary[]>([]);
  const [fileInfo, setFileInfo] = useState<Record<string, DecryptedFileInfo>>({});
  const [shares, setShares] = useState<RecordShareSummary[]>([]);
  const [shareRequests, setShareRequests] = useState<ShareRequestSummary[]>([]);
  const [fileActions, setFileActions] = useState<FileActionSummary[]>([]);
  const [fileActionInfo, setFileActionInfo] = useState<Record<string, FileActionInfo>>({});
  const [doctorSearch, setDoctorSearch] = useState("");
  const [doctorResults, setDoctorResults] = useState<DoctorSummary[]>([]);
  const [recordLoading, setRecordLoading] = useState(false);
  const [fileBusy, setFileBusy] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadRecord = useCallback(async () => {
    if (!accessToken || !dpopKeyPair || !clientCrypto) return;

    setRecordLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const record = await getMyRecord(accessToken, dpopKeyPair);
      const dek = await unwrapRecordDekForSync(record.encryptedDek, clientCrypto.rsaPrivateKey);
      const [listed, shareList, requestList, actionList] = await Promise.all([
        listRecordFiles(accessToken, dpopKeyPair, record.recordId),
        listRecordShares(accessToken, dpopKeyPair, record.recordId),
        listMyShareRequests(accessToken, dpopKeyPair),
        listRecordFileActions(accessToken, dpopKeyPair, record.recordId),
      ]);

      setRecordId(record.recordId);
      setRecordDek(dek);
      setRecordMissing(false);
      setFiles(listed.files);
      setShares(shareList.shares);
      setShareRequests(requestList.requests);
      setFileActions(actionList.requests);
    } catch (err) {
      if ((err as Error).message === "Medical record not found") {
        setRecordMissing(true);
        setRecordId(null);
        setRecordDek(null);
        setFiles([]);
        setShares([]);
        setShareRequests([]);
        setFileActions([]);
      } else {
        setError((err as Error).message);
      }
    } finally {
      setRecordLoading(false);
    }
  }, [accessToken, dpopKeyPair, clientCrypto]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadRecord(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadRecord]);

  useEffect(() => {
    let cancelled = false;
    async function decryptFileInfo() {
      if (!recordDek) { setFileInfo({}); return; }
      const entries = await Promise.all(
        files.map(async (file) => {
          try {
            const [name, metadataText] = await Promise.all([
              decryptText(file.encryptedName, recordDek),
              decryptText(file.encryptedMetadata, recordDek),
            ]);
            const metadata = JSON.parse(metadataText) as Partial<DecryptedFileInfo>;
            return [file.uid, { name, ...metadata }] as const;
          } catch {
            return [file.uid, { name: "[decryption failed]" }] as const;
          }
        })
      );
      if (!cancelled) setFileInfo(Object.fromEntries(entries));
    }
    void decryptFileInfo();
    return () => { cancelled = true; };
  }, [files, recordDek]);

  useEffect(() => {
    let cancelled = false;
    async function decryptActionInfo() {
      if (!recordDek) { setFileActionInfo({}); return; }
      const entries = await Promise.all(
        fileActions.map(async (action) => {
          if (!action.encryptedName || !action.encryptedMetadata) {
            return [action.uid, { name: action.action }] as const;
          }
          try {
            const [name, metadataText] = await Promise.all([
              decryptText(action.encryptedName, recordDek),
              decryptText(action.encryptedMetadata, recordDek),
            ]);
            const metadata = JSON.parse(metadataText) as Partial<FileActionInfo>;
            return [action.uid, { name, ...metadata }] as const;
          } catch {
            return [action.uid, { name: "[decryption failed]" }] as const;
          }
        })
      );
      if (!cancelled) setFileActionInfo(Object.fromEntries(entries));
    }
    void decryptActionInfo();
    return () => { cancelled = true; };
  }, [fileActions, recordDek]);

  const buildDoctorDeviceAccess = async (doctorId: string) => {
    if (!accessToken || !dpopKeyPair || !recordDek) throw new Error("Record key is not available");
    const target = await getDoctorShareTarget(accessToken, dpopKeyPair, doctorId);
    const deviceAccess = await Promise.all(
      target.devices.map(async (device) => {
        const rsaPublicKey = await importRsaPublicKey(device.rsaPublicKeyJwk);
        return { deviceId: device.deviceId, encryptedDek: await wrapRecordDek(recordDek, rsaPublicKey) };
      })
    );
    return { target, deviceAccess };
  };

  const handleCreateRecord = async () => {
    if (!accessToken || !dpopKeyPair || !clientCrypto) return;
    setFileBusy(true); setError(null); setSuccess(null);
    try {
      const { encryptedDek } = await generateWrappedRecordDek(clientCrypto.rsaPublicKey);
      const created = await createRecord(accessToken, dpopKeyPair, encryptedDek);
      const dek = await unwrapRecordDekForSync(created.encryptedDek, clientCrypto.rsaPrivateKey);
      setRecordId(created.recordId); setRecordDek(dek); setRecordMissing(false);
      setFiles([]); setShares([]); setShareRequests([]); setFileActions([]);
    } catch (err) { setError((err as Error).message); }
    finally { setFileBusy(false); }
  };

  const handleUpload = async (file: File, examinationDate: string): Promise<FileSummary> => {
    if (!accessToken || !dpopKeyPair || !clientCrypto || !recordId || !recordDek)
      throw new Error("Not ready to upload");
    await validatePdfFile(file);
    const envelope = await encryptFileForUpload(file, examinationDate, recordDek, clientCrypto.signingPrivateKey, recordId);
    const uploaded = await uploadRecordFile(accessToken, dpopKeyPair, recordId, envelope);
    setFiles((current) => [uploaded, ...current]);
    return uploaded;
  };

  const handleDownload = async (file: FileSummary) => {
    if (!accessToken || !dpopKeyPair || !recordDek) return;
    setFileBusy(true); setError(null);
    try {
      const ciphertext = await downloadFileBlob(accessToken, dpopKeyPair, file.uid);
      if ((await hashEncryptedContent(ciphertext)) !== file.contentHash) throw new Error("Encrypted blob hash mismatch");
      const signingPublicKey = await importSigningPublicKey(file.signerPublicKeyJwk);
      const signatureOk = await verifyFileSignature({ ...file, recordId: recordId! }, signingPublicKey);
      if (!signatureOk) throw new Error("Encrypted file signature verification failed");
      const plaintext = await decryptFileContent(ciphertext, file.iv, recordDek);
      const info = fileInfo[file.uid];
      downloadPlaintext(plaintext, info?.name ?? `${file.uid}.bin`, info?.mimeType);
    } catch (err) { setError((err as Error).message); }
    finally { setFileBusy(false); }
  };

  const handleDelete = async (file: FileSummary) => {
    if (!accessToken || !dpopKeyPair) return;
    setFileBusy(true); setError(null);
    try {
      await deleteRecordFile(accessToken, dpopKeyPair, file.uid);
      setFiles((current) => current.filter((item) => item.uid !== file.uid));
    } catch (err) { setError((err as Error).message); }
    finally { setFileBusy(false); }
  };

  const handleDoctorSearch = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!accessToken || !dpopKeyPair) return;
    setShareBusy(true); setError(null); setSuccess(null);
    try {
      const response = await listDoctors(accessToken, dpopKeyPair, doctorSearch.trim());
      setDoctorResults(response.doctors);
    } catch (err) { setError((err as Error).message); }
    finally { setShareBusy(false); }
  };

  const handleShareWithDoctor = async (doctor: DoctorSummary) => {
    if (!accessToken || !dpopKeyPair || !recordId) return;
    setShareBusy(true); setError(null); setSuccess(null);
    try {
      const { deviceAccess } = await buildDoctorDeviceAccess(doctor.uid);
      await createRecordShare(accessToken, dpopKeyPair, recordId, doctor.uid, deviceAccess);
      setSuccess(`Record shared with ${doctor.displayName}.`);
      await loadRecord();
    } catch (err) { setError((err as Error).message); }
    finally { setShareBusy(false); }
  };

  const handleApproveShareRequest = async (request: ShareRequestSummary) => {
    if (!accessToken || !dpopKeyPair) return;
    setShareBusy(true); setError(null); setSuccess(null);
    try {
      const { deviceAccess } = await buildDoctorDeviceAccess(request.doctor.uid);
      await approveShareRequest(accessToken, dpopKeyPair, request.requestId, deviceAccess);
      setSuccess(`Access approved for ${request.doctor.displayName}.`);
      await loadRecord();
    } catch (err) { setError((err as Error).message); }
    finally { setShareBusy(false); }
  };

  const handleRejectShareRequest = async (request: ShareRequestSummary) => {
    if (!accessToken || !dpopKeyPair) return;
    setShareBusy(true); setError(null); setSuccess(null);
    try {
      await rejectShareRequest(accessToken, dpopKeyPair, request.requestId);
      setSuccess(`Access request rejected for ${request.doctor.displayName}.`);
      await loadRecord();
    } catch (err) { setError((err as Error).message); }
    finally { setShareBusy(false); }
  };

  const handleRevokeShare = async (share: RecordShareSummary) => {
    if (!accessToken || !dpopKeyPair || !recordId) return;
    setShareBusy(true); setError(null); setSuccess(null);
    try {
      await revokeRecordShare(accessToken, dpopKeyPair, recordId, share.doctor.uid);
      setSuccess(`Access revoked for ${share.doctor.displayName}.`);
      await loadRecord();
    } catch (err) { setError((err as Error).message); }
    finally { setShareBusy(false); }
  };

  const handleDownloadFileAction = async (action: FileActionSummary) => {
    if (!accessToken || !dpopKeyPair || !recordDek) return;
    if (!action.encryptedName || !action.encryptedMetadata || !action.cipherVersion || !action.iv ||
        action.sizeBytes === null || !action.contentHash || !action.signature) {
      setError("This file action has no staged encrypted file."); return;
    }
    setFileBusy(true); setError(null);
    try {
      const ciphertext = await downloadFileActionBlob(accessToken, dpopKeyPair, action.uid);
      if ((await hashEncryptedContent(ciphertext)) !== action.contentHash) throw new Error("Staged encrypted blob hash mismatch");
      const signingPublicKey = await importSigningPublicKey(action.signerPublicKeyJwk);
      const signatureOk = await verifyFileSignature({
        encryptedName: action.encryptedName, encryptedMetadata: action.encryptedMetadata,
        cipherVersion: action.cipherVersion, iv: action.iv, sizeBytes: action.sizeBytes,
        contentHash: action.contentHash, recordId: action.recordId, signature: action.signature,
      }, signingPublicKey);
      if (!signatureOk) throw new Error("Staged file signature verification failed");
      const plaintext = await decryptFileContent(ciphertext, action.iv, recordDek);
      const info = fileActionInfo[action.uid];
      downloadPlaintext(plaintext, info?.name ?? `${action.uid}.bin`, info?.mimeType);
    } catch (err) { setError((err as Error).message); }
    finally { setFileBusy(false); }
  };

  const handleApproveFileAction = async (action: FileActionSummary) => {
    if (!accessToken || !dpopKeyPair) return;
    setFileBusy(true); setError(null); setSuccess(null);
    try {
      await approveFileAction(accessToken, dpopKeyPair, action.uid);
      setSuccess(`${action.action} request approved.`);
      await loadRecord();
    } catch (err) { setError((err as Error).message); }
    finally { setFileBusy(false); }
  };

  const handleRejectFileAction = async (action: FileActionSummary) => {
    if (!accessToken || !dpopKeyPair) return;
    setFileBusy(true); setError(null); setSuccess(null);
    try {
      await rejectFileAction(accessToken, dpopKeyPair, action.uid);
      setSuccess(`${action.action} request rejected.`);
      await loadRecord();
    } catch (err) { setError((err as Error).message); }
    finally { setFileBusy(false); }
  };

  const pendingRequests = shareRequests.length;

  return (
    <>
      <div className="page-header">
        <div className="page-header-info">
          <h1>Medical Records</h1>
        </div>
        {recordMissing && clientCrypto && (
          <button className="btn btn-primary" onClick={handleCreateRecord} disabled={fileBusy}>
            {fileBusy ? "Creating…" : "Create encrypted record"}
          </button>
        )}
      </div>

      <div className="page-body">
        {!clientCrypto && (
          <div className="alert alert-warning">
            Client private keys are unavailable. Log in with a PRF-capable authenticator to use files.
          </div>
        )}
        {recordLoading && <div className="loading">Loading encrypted record…</div>}
        {error && <div className="alert alert-error">{error}</div>}
        {success && <div className="alert alert-success">{success}</div>}

        {recordId && recordDek && (
          <>
            {/* Files */}
            <div className="card section">
              <div className="card-header">
                <span className="card-title">Files</span>
                <span className="text-sm text-muted">{files.length} encrypted file{files.length !== 1 ? "s" : ""}</span>
              </div>
              <div className="card-body">
                <div className="section mb-14">
                  <div className="section-header">
                    <span className="section-title">Upload new file</span>
                  </div>
                  <FileUploadForm onUpload={handleUpload} />
                </div>
                <FileList
                  files={files}
                  fileInfo={fileInfo}
                  busy={fileBusy}
                  onDownload={(file) => void handleDownload(file)}
                  onDelete={(file) => void handleDelete(file)}
                />
              </div>
            </div>

            {/* Doctor access */}
            <div className="card section">
              <div className="card-header">
                <span className="card-title">Doctor access</span>
                {pendingRequests > 0 && (
                  <span className="badge badge-warning">{pendingRequests} pending</span>
                )}
              </div>
              <div className="card-body">
                {/* Search & share */}
                <div className="section-header mt-4">
                  <span className="section-title">Share with a doctor</span>
                </div>
                <form onSubmit={(e) => void handleDoctorSearch(e)} className="search-bar">
                  <input
                    className="form-input"
                    value={doctorSearch}
                    onChange={(e) => setDoctorSearch(e.target.value)}
                    placeholder="Search doctor by name…"
                  />
                  <button className="btn btn-secondary" type="submit" disabled={shareBusy}>Search</button>
                </form>

                {doctorResults.length > 0 && (
                  <div className="table-wrap mb-16">
                    <table className="data-table">
                      <thead><tr><th>Doctor</th><th>Organisation</th><th>Specialisation</th><th>Action</th></tr></thead>
                      <tbody>
                        {doctorResults.map((doctor) => (
                          <tr key={doctor.uid}>
                            <td>{doctor.displayName}</td>
                            <td>{doctor.organisation}</td>
                            <td>{doctor.specialisation}</td>
                            <td>
                              <button className="btn btn-primary btn-sm" type="button" disabled={shareBusy}
                                onClick={() => void handleShareWithDoctor(doctor)}>
                                Share
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Pending requests */}
                {shareRequests.length > 0 && (
                  <>
                    <div className="section-header">
                      <span className="section-title">Pending access requests</span>
                    </div>
                    <div className="table-wrap mb-16">
                      <table className="data-table">
                        <thead><tr><th>Doctor</th><th>Reason</th><th>Requested</th><th>Actions</th></tr></thead>
                        <tbody>
                          {shareRequests.map((req) => (
                            <tr key={req.requestId}>
                              <td>{req.doctor.displayName}</td>
                              <td>{req.reason ?? "—"}</td>
                              <td className="text-sm text-muted">{new Date(req.createdAt).toLocaleString()}</td>
                              <td>
                                <div className="btn-row">
                                  <button className="btn btn-primary btn-sm" disabled={shareBusy}
                                    onClick={() => void handleApproveShareRequest(req)}>Approve</button>
                                  <button className="btn btn-danger btn-sm" disabled={shareBusy}
                                    onClick={() => void handleRejectShareRequest(req)}>Reject</button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}

                {/* Active shares */}
                <div className="section-header">
                  <span className="section-title">Authorised doctors</span>
                </div>
                {shares.length === 0 ? (
                  <div className="empty-state">No doctor has been granted access yet.</div>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead><tr><th>Doctor</th><th>Status</th><th>Devices</th><th>Actions</th></tr></thead>
                      <tbody>
                        {shares.map((share) => (
                          <tr key={share.requestId}>
                            <td>{share.doctor.displayName}</td>
                            <td>{shareBadge(share.status)}</td>
                            <td className="font-mono">
                              {share.activePermissionCount}/{share.activeDeviceCount}
                              {share.needsResync && <span className="badge badge-warning" style={{ marginLeft: 6 }}>Resync needed</span>}
                            </td>
                            <td>
                              {share.status === "APPROVED" && (
                                <div className="btn-row">
                                  {share.needsResync && (
                                    <button className="btn btn-secondary btn-sm" disabled={shareBusy}
                                      onClick={() => void handleShareWithDoctor(share.doctor)}>Resync</button>
                                  )}
                                  <button className="btn btn-danger btn-sm" disabled={shareBusy}
                                    onClick={() => void handleRevokeShare(share)}>Revoke</button>
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* File actions */}
            <div className="card section">
              <div className="card-header">
                <span className="card-title">Doctor file actions</span>
                {fileActions.filter((a) => a.status === "PENDING").length > 0 && (
                  <span className="badge badge-warning">
                    {fileActions.filter((a) => a.status === "PENDING").length} pending
                  </span>
                )}
              </div>
              <div className="card-body">
                {fileActions.length === 0 ? (
                  <div className="empty-state">No file action requests.</div>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead><tr><th>Doctor</th><th>Action</th><th>File</th><th>Status</th><th>Actions</th></tr></thead>
                      <tbody>
                        {fileActions.map((action) => (
                          <tr key={action.uid}>
                            <td>{action.doctorName}</td>
                            <td><span className="badge badge-primary">{action.action}</span></td>
                            <td>{fileActionInfo[action.uid]?.name ?? "—"}</td>
                            <td>{actionBadge(action.status)}</td>
                            <td>
                              <div className="btn-row">
                                {action.action !== "DELETE" && (
                                  <button className="btn btn-secondary btn-sm" disabled={fileBusy}
                                    onClick={() => void handleDownloadFileAction(action)}>Preview</button>
                                )}
                                {action.status === "PENDING" && (
                                  <>
                                    <button className="btn btn-primary btn-sm" disabled={fileBusy}
                                      onClick={() => void handleApproveFileAction(action)}>Approve</button>
                                    <button className="btn btn-danger btn-sm" disabled={fileBusy}
                                      onClick={() => void handleRejectFileAction(action)}>Reject</button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}
