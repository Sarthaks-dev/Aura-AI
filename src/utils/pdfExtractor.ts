import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const MAX_RESUME_PDF_BYTES = 10 * 1024 * 1024; // 10 MB

export interface ExtractedPdfResult {
  text: string;
  fileName: string;
  fileSizeBytes: number;
  pageCount: number;
}

interface PdfTextChunk {
  str: string;
  hasEOL?: boolean;
  transform?: number[];
  width?: number;
}

function isPdfTextChunk(item: unknown): item is PdfTextChunk {
  return (
    typeof item === "object" &&
    item !== null &&
    "str" in item &&
    typeof (item as { str: unknown }).str === "string"
  );
}

function formatPageTextItems(items: unknown[]): string {
  const lines: string[] = [];
  let currentLine = "";
  let lastY: number | null = null;
  let lastEndX: number | null = null;

  const flushLine = () => {
    const trimmed = currentLine.replace(/[ \t]+$/g, "");
    if (trimmed.length > 0 || (lines.length > 0 && lines[lines.length - 1] !== "")) {
      lines.push(trimmed);
    }
    currentLine = "";
    lastEndX = null;
  };

  for (const rawItem of items) {
    if (!isPdfTextChunk(rawItem)) continue;

    const str = rawItem.str;
    const x = Array.isArray(rawItem.transform) ? Number(rawItem.transform[4] ?? 0) : null;
    const y = Array.isArray(rawItem.transform) ? Number(rawItem.transform[5] ?? 0) : null;

    // Detect vertical line change when PDF coordinates jump by more than ~3pt
    if (lastY !== null && y !== null && Math.abs(y - lastY) > 3) {
      flushLine();
      // Preserve paragraph spacing when vertical gap is large
      if (Math.abs(y - lastY) > 18 && lines.length > 0 && lines[lines.length - 1] !== "") {
        lines.push("");
      }
    }

    if (str.length > 0) {
      if (currentLine.length > 0 && x !== null && lastEndX !== null) {
        const horizontalGap = x - lastEndX;
        const needsSpace =
          horizontalGap > 1.5 &&
          !/\s$/.test(currentLine) &&
          !/^\s/.test(str);
        if (needsSpace) {
          currentLine += " ";
        }
      }
      currentLine += str;
    }

    if (y !== null) {
      lastY = y;
    }
    if (x !== null) {
      const width = typeof rawItem.width === "number" ? rawItem.width : 0;
      lastEndX = x + width;
    }

    if (rawItem.hasEOL) {
      flushLine();
    }
  }

  if (currentLine.trim().length > 0) {
    flushLine();
  }

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function validateResumePdfFile(file: File): string | null {
  const lowerName = file.name.toLowerCase();
  const hasPdfExtension = lowerName.endsWith(".pdf");
  const mime = (file.type || "").toLowerCase();
  const isAllowedMime =
    mime === "" || mime === "application/pdf" || mime === "application/x-pdf";

  if (!hasPdfExtension || !isAllowedMime) {
    return "Invalid file type. Please upload a .pdf resume file.";
  }

  if (file.size === 0) {
    return "The selected PDF file is empty (0 bytes).";
  }

  if (file.size > MAX_RESUME_PDF_BYTES) {
    return "File is too large. Please upload a PDF smaller than 10 MB.";
  }

  return null;
}

export async function extractTextFromPdfFile(file: File): Promise<ExtractedPdfResult> {
  const validationError = validateResumePdfFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // Quick structural sanity check for PDF header within first 1024 bytes
  const headerSlice = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
  if (!headerSlice.includes("%PDF-")) {
    throw new Error("This file does not appear to be a valid PDF document.");
  }

  let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
  let pdfDocument: pdfjsLib.PDFDocumentProxy | null = null;
  try {
    loadingTask = pdfjsLib.getDocument({ data: bytes });
    pdfDocument = await loadingTask.promise;

    const pageTexts: string[] = [];
    for (let pageNum = 1; pageNum <= pdfDocument.numPages; pageNum++) {
      const page = await pdfDocument.getPage(pageNum);
      const textContent = await page.getTextContent();
      const formattedPage = formatPageTextItems(textContent.items);
      if (formattedPage) {
        pageTexts.push(formattedPage);
      }
      page.cleanup();
    }

    const combinedText = pageTexts.join("\n\n").trim();
    if (!combinedText) {
      throw new Error(
        "No readable text was found in this PDF. It may be a scanned image or blank file — please upload a text-based PDF or paste your resume text."
      );
    }

    return {
      text: combinedText,
      fileName: file.name,
      fileSizeBytes: file.size,
      pageCount: pdfDocument.numPages,
    };
  } catch (err) {
    if (err instanceof Error) {
      if (err.name === "PasswordException") {
        throw new Error(
          "This PDF is password-protected. Please unlock it before uploading."
        );
      }
      if (err.name === "InvalidPDFException") {
        throw new Error("This PDF could not be parsed. Please check the file and try again.");
      }
      throw err;
    }
    throw new Error("Failed to extract text from the selected PDF.");
  } finally {
    if (pdfDocument) {
      await pdfDocument.cleanup().catch(() => undefined);
    }
    if (loadingTask) {
      await loadingTask.destroy().catch(() => undefined);
    }
  }
}
