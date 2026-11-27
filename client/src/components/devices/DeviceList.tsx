import type { DeviceSummary } from "../../api/devices";

interface Props {
  devices: DeviceSummary[];
  busy: boolean;
  onRevoke: (device: DeviceSummary) => void;
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

function deviceBadge(status: string, current: boolean) {
  if (current && status === "ACTIVE") return <span className="badge badge-success">Current</span>;
  if (status === "ACTIVE") return <span className="badge badge-success">Active</span>;
  if (status === "REVOKED") return <span className="badge badge-danger">Revoked</span>;
  return <span className="badge badge-neutral">{status}</span>;
}

export default function DeviceList({ devices, busy, onRevoke }: Props) {
  if (devices.length === 0) {
    return <div className="empty-state">No devices found.</div>;
  }

  const activeDeviceCount = devices.filter((d) => d.status === "ACTIVE").length;

  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            <th>Device</th>
            <th>Status</th>
            <th>Passkeys</th>
            <th>Created</th>
            <th>Last seen</th>
            <th>Revoked</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {devices.map((device) => {
            const cannotRevoke = device.current && device.status === "ACTIVE" && activeDeviceCount <= 1;
            return (
              <tr key={device.uid}>
                <td>
                  <div style={{ fontWeight: 500 }}>{device.deviceName}</div>
                </td>
                <td>{deviceBadge(device.status, device.current)}</td>
                <td className="font-mono">{device.passkeyCount}</td>
                <td className="text-sm text-muted">{formatDate(device.createdAt)}</td>
                <td className="text-sm text-muted">{formatDate(device.lastSeenAt)}</td>
                <td className="text-sm text-muted">{formatDate(device.revokedAt)}</td>
                <td>
                  <button
                    className="btn btn-danger btn-sm"
                    type="button"
                    onClick={() => onRevoke(device)}
                    disabled={busy || device.status === "REVOKED" || cannotRevoke}
                    title={cannotRevoke ? "Cannot revoke the only active device" : undefined}
                  >
                    Revoke
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
