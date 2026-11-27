import { describe, it, expect } from "vitest";
import { validatePdfFile, PDF_MAX_BYTES, PdfValidationError } from "./validatePdf";

// Minimal valid PDF bytes (header + body + xref + trailer with %%EOF).
const VALID_PDF_CONTENT = [
  "%PDF-1.4\n",
  "1 0 obj\n<< /Type /Catalog >>\nendobj\n",
  "xref\n0 1\n0000000000 65535 f \n",
  "trailer\n<< /Size 1 >>\nstartxref\n9\n%%EOF",
].join("");

function makeFile(
  content: string,
  options: { name?: string; type?: string } = {}
): File {
  const blob = new Blob([content], { type: options.type ?? "application/pdf" });
  return new File([blob], options.name ?? "document.pdf", {
    type: options.type ?? "application/pdf",
  });
}

function makeLargeFile(sizeBytes: number): File {
  const content = "%PDF-" + "A".repeat(sizeBytes - 5);
  return makeFile(content);
}

// ─── Acceptance ───────────────────────────────────────────────────────────────

describe("valid PDF", () => {
  it("accepts a well-formed PDF", async () => {
    const file = makeFile(VALID_PDF_CONTENT);
    await expect(validatePdfFile(file)).resolves.toBeUndefined();
  });
});

// ─── Extension check ──────────────────────────────────────────────────────────

describe("extension validation", () => {
  it("rejects a .exe file renamed to .exe", async () => {
    const file = makeFile(VALID_PDF_CONTENT, { name: "malware.exe" });
    await expect(validatePdfFile(file)).rejects.toThrow(PdfValidationError);
    await expect(validatePdfFile(file)).rejects.toThrow("Only .pdf files are accepted.");
  });

  it("rejects a file with no extension", async () => {
    const file = makeFile(VALID_PDF_CONTENT, { name: "nodotfile" });
    await expect(validatePdfFile(file)).rejects.toThrow(PdfValidationError);
  });

  it("accepts a .PDF uppercase extension", async () => {
    const file = makeFile(VALID_PDF_CONTENT, { name: "DOCUMENT.PDF" });
    await expect(validatePdfFile(file)).resolves.toBeUndefined();
  });
});

// ─── MIME type check ──────────────────────────────────────────────────────────

describe("MIME type validation", () => {
  it("rejects a wrong declared MIME type even with .pdf extension", async () => {
    const file = makeFile(VALID_PDF_CONTENT, {
      name: "document.pdf",
      type: "application/octet-stream",
    });
    await expect(validatePdfFile(file)).rejects.toThrow(PdfValidationError);
    await expect(validatePdfFile(file)).rejects.toThrow("application/pdf");
  });

  it("rejects text/plain MIME with .pdf extension", async () => {
    const file = makeFile(VALID_PDF_CONTENT, {
      name: "document.pdf",
      type: "text/plain",
    });
    await expect(validatePdfFile(file)).rejects.toThrow(PdfValidationError);
  });
});

// ─── Size check ───────────────────────────────────────────────────────────────

describe("size validation", () => {
  it("rejects an empty file", async () => {
    const file = makeFile("", { name: "document.pdf" });
    await expect(validatePdfFile(file)).rejects.toThrow(PdfValidationError);
  });

  it("rejects a file exceeding the size limit", async () => {
    const oversized = makeLargeFile(PDF_MAX_BYTES + 1);
    await expect(validatePdfFile(oversized)).rejects.toThrow(PdfValidationError);
    await expect(validatePdfFile(oversized)).rejects.toThrow("size limit");
  });

  it("accepts a file exactly at the size limit", async () => {
    // Build a fake file that has the right header/footer but is exactly at the limit.
    const header = "%PDF-1.4\n";
    const footer = "\n%%EOF";
    const padding = "A".repeat(PDF_MAX_BYTES - header.length - footer.length);
    const file = makeFile(header + padding + footer);
    await expect(validatePdfFile(file)).resolves.toBeUndefined();
  });
});

// ─── Magic bytes check ────────────────────────────────────────────────────────

describe("magic bytes validation", () => {
  it("rejects a file whose content does not start with %PDF-", async () => {
    // A .exe renamed to .pdf — wrong magic bytes.
    const fakeContent = "MZ\x90\x00\x03" + "A".repeat(200) + "%%EOF";
    const file = makeFile(fakeContent);
    await expect(validatePdfFile(file)).rejects.toThrow(PdfValidationError);
    await expect(validatePdfFile(file)).rejects.toThrow("%PDF-");
  });

  it("rejects a JPEG disguised as PDF", async () => {
    const jpegHeader = "\xFF\xD8\xFF\xE0" + "A".repeat(100) + "%%EOF";
    const file = makeFile(jpegHeader);
    await expect(validatePdfFile(file)).rejects.toThrow(PdfValidationError);
  });
});

// ─── EOF marker check ─────────────────────────────────────────────────────────

describe("EOF marker validation", () => {
  it("rejects a file missing the %%EOF marker", async () => {
    const truncated = "%PDF-1.4\nsome content without eof marker at all in this buffer";
    const file = makeFile(truncated);
    await expect(validatePdfFile(file)).rejects.toThrow(PdfValidationError);
    await expect(validatePdfFile(file)).rejects.toThrow("%%EOF");
  });
});
