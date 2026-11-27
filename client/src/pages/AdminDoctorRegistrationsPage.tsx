import { useCallback, useEffect, useState } from "react";
import {
  approveDoctorRegistration,
  listDoctorRegistrations,
  rejectDoctorRegistration,
  type DoctorRegistrationRequest,
} from "../api/admin";
import { useAuthStore } from "../store/auth";

export default function AdminDoctorRegistrationsPage() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const dpopKeyPair = useAuthStore((s) => s.dpopKeyPair);
  const user = useAuthStore((s) => s.user);
  const [requests, setRequests] = useState<DoctorRegistrationRequest[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRequests = useCallback(async () => {
    if (!accessToken || !dpopKeyPair) return;
    setBusy(true); setError(null);
    try {
      const response = await listDoctorRegistrations(accessToken, dpopKeyPair, "PENDING");
      setRequests(response.requests);
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }, [accessToken, dpopKeyPair]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadRequests(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadRequests]);

  const handleApprove = async (requestId: string) => {
    if (!accessToken || !dpopKeyPair) return;
    setBusy(true); setError(null);
    try {
      await approveDoctorRegistration(accessToken, dpopKeyPair, requestId);
      await loadRequests();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  };

  const handleReject = async (requestId: string) => {
    if (!accessToken || !dpopKeyPair) return;
    setBusy(true); setError(null);
    try {
      await rejectDoctorRegistration(accessToken, dpopKeyPair, requestId);
      await loadRequests();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <>
      <div className="page-header">
        <div className="page-header-info">
          <h1>Doctor Approvals</h1>
          <div className="page-header-sub">Review pending doctor registration requests</div>
        </div>
        {requests.length > 0 && (
          <span className="badge badge-warning" style={{ fontSize: 13, padding: "4px 12px" }}>
            {requests.length} pending
          </span>
        )}
      </div>

      <div className="page-body">
        {user?.role !== "ADMIN" && (
          <div className="alert alert-error">This page requires an admin account.</div>
        )}
        {error && <div className="alert alert-error">{error}</div>}
        {busy && !requests.length && <div className="loading">Loading requests…</div>}

        <div className="card">
          <div className="card-header">
            <span className="card-title">Pending registrations</span>
          </div>
          <div className="card-body" style={{ padding: 0 }}>
            {requests.length === 0 ? (
              <div className="empty-state">No pending doctor registration requests.</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Birth date</th>
                      <th>Organisation</th>
                      <th>Specialisation</th>
                      <th>CSR / Cert</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {requests.map((request) => (
                      <tr key={request.uid}>
                        <td style={{ fontWeight: 500 }}>{request.displayName}</td>
                        <td>{request.email}</td>
                        <td className="text-sm text-muted">{request.birthDate}</td>
                        <td>{request.organisation}</td>
                        <td>{request.specialisation}</td>
                        <td>
                          {request.csr && (
                            <details className="collapsible" style={{ marginBottom: request.certificatePem ? 6 : 0 }}>
                              <summary>View CSR</summary>
                              <div className="collapsible-body">
                                <pre className="mono">{request.csr}</pre>
                              </div>
                            </details>
                          )}
                          {request.certificatePem && (
                            <details className="collapsible">
                              <summary>View Certificate</summary>
                              <div className="collapsible-body">
                                <pre className="mono">{request.certificatePem}</pre>
                              </div>
                            </details>
                          )}
                        </td>
                        <td>
                          <div className="btn-row">
                            <button className="btn btn-primary btn-sm"
                              disabled={busy || user?.role !== "ADMIN"}
                              onClick={() => void handleApprove(request.uid)}>
                              Approve
                            </button>
                            <button className="btn btn-danger btn-sm"
                              disabled={busy || user?.role !== "ADMIN"}
                              onClick={() => void handleReject(request.uid)}>
                              Reject
                            </button>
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
      </div>
    </>
  );
}
