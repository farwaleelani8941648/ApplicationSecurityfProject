// Max plaintext size for a PDF upload (configurable via import, matches server default).
export const PDF_MAX_BYTES = 10 * 1024 * 1024; // 10 MB
export const PDF_MIN_BYTES = 32;

const ALLOWED_EXTENSION = ".pdf";
const ALLOWED_MIME = "application/pdf";
const MAGIC_BYTES = "%PDF-";
const EOF_MARKER = "%%EOF";
const EOF_SEARCH_WINDOW = 1024;

export class PdfValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PdfValidationError";
  }
}

function checkExtension(file: File): void {
  const name = file.name.toLowerCase();
  if (!name.endsWith(ALLOWED_EXTENSION)) {
    throw new PdfValidationError("Only .pdf files are accepted.");
  }
}

function checkMimeType(file: File): void {
  if (file.type !== ALLOWED_MIME) {
    throw new PdfValidationError("File MIME type must be application/pdf.");
  }
}

function checkSize(file: File): void {
  if (file.size < PDF_MIN_BYTES) {
    throw new PdfValidationError("File is too small to be a valid PDF.");
  }
  if (file.size > PDF_MAX_BYTES) {
    throw new PdfValidationError(
      `File exceeds the ${PDF_MAX_BYTES / (1024 * 1024)} MB size limit.`
    );
  }
}

async function checkMagicBytes(file: File): Promise<void> {
  const headerSlice = file.slice(0, MAGIC_BYTES.length);
  const buffer = await headerSlice.arrayBuffer();
  const header = new TextDecoder("latin1").decode(buffer);
  if (header !== MAGIC_BYTES) {
    throw new PdfValidationError("File does not have a valid PDF header (%PDF-).");
  }
}

async function checkEof(file: File): Promise<void> {
  const offset = Math.max(0, file.size - EOF_SEARCH_WINDOW);
  const tailSlice = file.slice(offset);
  const buffer = await tailSlice.arrayBuffer();
  const tail = new TextDecoder("latin1").decode(buffer);
  if (!tail.includes(EOF_MARKER)) {
    throw new PdfValidationError("File does not contain a valid PDF end-of-file marker (%%EOF).");
  }
}

/**
 * Validates that a File is a genuine PDF before it is encrypted and uploaded.
 * Runs all checks on the plaintext bytes — must be called before encryptFileForUpload.
 *
 * Throws PdfValidationError with a user-facing message on any failure.
 */
export async function validatePdfFile(file: File): Promise<void> {
  checkExtension(file);
  checkMimeType(file);
  checkSize(file);
  await checkMagicBytes(file);
  await checkEof(file);
}
