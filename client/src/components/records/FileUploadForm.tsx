import { useRef, useState } from "react";

interface Props {
  onUpload: (file: File, examinationDate: string) => Promise<unknown>;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function IconPaperclip() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" />
    </svg>
  );
}

export default function FileUploadForm({ onUpload }: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [examinationDate, setExaminationDate] = useState(today());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSelectedFile(e.target.files?.[0] ?? null);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedFile) return;

    setBusy(true);
    setError(null);
    try {
      await onUpload(selectedFile, examinationDate);
      setSelectedFile(null);
      setExaminationDate(today());
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <div className="flex gap-12" style={{ flexWrap: "wrap", alignItems: "flex-end" }}>
        <div className="form-group" style={{ minWidth: 180 }}>
          <label className="form-label" htmlFor="exam-date">Examination date</label>
          <input
            id="exam-date"
            className="form-input"
            type="date"
            value={examinationDate}
            onChange={(e) => setExaminationDate(e.target.value)}
            required
          />
        </div>

        <div className="form-group" style={{ flex: 1, minWidth: 200 }}>
          <label className="form-label">PDF file</label>
          {/* Hidden native input */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileChange}
            style={{ display: "none" }}
            required
          />
          {/* Styled trigger */}
          <button
            type="button"
            className="btn btn-secondary"
            style={{ width: "100%", justifyContent: "flex-start" }}
            onClick={() => fileInputRef.current?.click()}
          >
            <IconPaperclip />
            {selectedFile ? (
              <span className="truncate" style={{ maxWidth: 240 }}>{selectedFile.name}</span>
            ) : (
              <span className="text-muted">Choose PDF file…</span>
            )}
          </button>
        </div>

        <div className="form-group">
          <button
            className="btn btn-primary btn-sm"
            type="submit"
            disabled={busy || !selectedFile}
          >
            {busy ? "Encrypting…" : "Encrypt & upload"}
          </button>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
    </form>
  );
}
