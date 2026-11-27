import type { FileSummary } from "../../api/records";

export interface DecryptedFileInfo {
  name: string;
  examinationDate?: string;
  mimeType?: string;
  originalSize?: number;
}

interface Props {
  files: FileSummary[];
  fileInfo: Record<string, DecryptedFileInfo>;
  busy: boolean;
  onDownload: (file: FileSummary) => void;
  onDelete?: (file: FileSummary) => void;
  deleteLabel?: string;
  onReplaceRequest?: (file: FileSummary) => void;
  replaceLabel?: string;
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function FileList({
  files,
  fileInfo,
  busy,
  onDownload,
  onDelete,
  deleteLabel = "Delete",
  onReplaceRequest,
  replaceLabel = "Replace",
}: Props) {
  if (files.length === 0) {
    return <div className="empty-state">No encrypted files yet.</div>;
  }

  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Examination date</th>
            <th>Encrypted size</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {files.map((file) => {
            const info = fileInfo[file.uid];
            return (
              <tr key={file.uid}>
                <td>{info?.name ?? <span className="text-muted">Decrypting…</span>}</td>
                <td>{info?.examinationDate ?? "—"}</td>
                <td className="font-mono">{formatBytes(file.sizeBytes)}</td>
                <td>
                  <div className="btn-row">
                    <button className="btn btn-secondary btn-sm" type="button" onClick={() => onDownload(file)} disabled={busy}>
                      Download
                    </button>
                    {onReplaceRequest && (
                      <button className="btn btn-secondary btn-sm" type="button" onClick={() => onReplaceRequest(file)} disabled={busy}>
                        {replaceLabel}
                      </button>
                    )}
                    {onDelete && (
                      <button className="btn btn-danger btn-sm" type="button" onClick={() => onDelete(file)} disabled={busy}>
                        {deleteLabel}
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
  );
}
