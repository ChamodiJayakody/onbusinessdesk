/**
 * Rules for uploaded files (Blueprint: Files). Pure functions, no I/O.
 *  - Only listed types are accepted. The type is decided by the file's extension AND, where the
 *    format has one, its first bytes ("magic number"), so a renamed .exe can't pass as a .pdf.
 *  - At most MAX_FILE_BYTES per file; each plan has a storage limit for the whole business.
 */

import { planFor } from "./plans";

// 4 MB: uploads travel through one serverless request, which Netlify limits to about 6 MB
export const MAX_FILE_BYTES = 4 * 1024 * 1024;

/** Storage per business comes from its plan (Blueprint §7.1: Starter 1 GB, Growth 5 GB, Business 20 GB). */
export const storageLimitFor = (planKey: string) => planFor(planKey).storageBytes;

type Rule = { mime: string; label: string; magic?: (b: Uint8Array) => boolean };

const startsWith = (b: Uint8Array, ...bytes: number[]) => bytes.every((x, i) => b[i] === x);
const ascii = (b: Uint8Array, from: number, text: string) =>
  [...text].every((ch, i) => b[from + i] === ch.charCodeAt(0));
const zip = (b: Uint8Array) => startsWith(b, 0x50, 0x4b, 0x03, 0x04); // .docx/.xlsx are zip files

const RULES: Record<string, Rule> = {
  pdf: { mime: "application/pdf", label: "PDF", magic: (b) => ascii(b, 0, "%PDF-") },
  png: { mime: "image/png", label: "Image", magic: (b) => startsWith(b, 0x89, 0x50, 0x4e, 0x47) },
  jpg: { mime: "image/jpeg", label: "Image", magic: (b) => startsWith(b, 0xff, 0xd8, 0xff) },
  jpeg: { mime: "image/jpeg", label: "Image", magic: (b) => startsWith(b, 0xff, 0xd8, 0xff) },
  webp: {
    mime: "image/webp",
    label: "Image",
    magic: (b) => ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP"),
  },
  docx: {
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    label: "Word",
    magic: zip,
  },
  xlsx: {
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    label: "Excel",
    magic: zip,
  },
  csv: { mime: "text/csv", label: "CSV" },
  txt: { mime: "text/plain", label: "Text" },
};

export const ACCEPTED_EXTENSIONS = Object.keys(RULES);

export class FileRuleError extends Error {}

/**
 * Checks a file and returns its type, or throws FileRuleError with a message for the person.
 * Text files must not contain NUL bytes (a quick "is this really text?" check).
 */
export function checkFile(
  name: string,
  bytes: Uint8Array,
): { mime: string; label: string; ext: string } {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  const rule = name.includes(".") ? RULES[ext] : undefined;
  if (!rule) {
    throw new FileRuleError(
      `This kind of file isn't accepted. Use ${ACCEPTED_EXTENSIONS.join(", ")}.`,
    );
  }
  if (bytes.length === 0) throw new FileRuleError("The file is empty.");
  if (bytes.length > MAX_FILE_BYTES) throw new FileRuleError("Files can be at most 4 MB.");
  const looksRight = rule.magic ? rule.magic(bytes) : !bytes.subarray(0, 4096).includes(0);
  if (!looksRight) throw new FileRuleError(`This file doesn't look like a real .${ext} file.`);
  return { mime: rule.mime, label: rule.label, ext };
}

/**
 * A safe name to store and show: no folders, no control characters, at most 150 characters
 * (keeping the extension).
 */
export function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f"]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length <= 150) return cleaned || "file";
  const dot = cleaned.lastIndexOf(".");
  const ext = dot > 0 ? cleaned.slice(dot) : "";
  return cleaned.slice(0, 150 - ext.length) + ext;
}

/** 1536 → "1.5 KB", 3_250_000 → "3.1 MB" */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 10 ? Math.round(v) : Math.round(v * 10) / 10} ${units[i]}`;
}
