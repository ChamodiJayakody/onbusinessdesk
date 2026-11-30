import { describe, expect, it } from "vitest";
import { checkFile, cleanFileName, formatBytes, MAX_FILE_BYTES, storageLimitFor } from "./files";

const bytes = (...xs: number[]) => new Uint8Array([...xs, ...new Array(20).fill(0x20)]);
// the domain package has no browser or Node types, so build bytes from ASCII by hand
const text = (s: string) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)));

describe("file rules", () => {
  it("accepts files whose content matches their extension", () => {
    expect(checkFile("receipt.pdf", text("%PDF-1.7 ...")).mime).toBe("application/pdf");
    expect(checkFile("photo.JPG", bytes(0xff, 0xd8, 0xff, 0xe0)).mime).toBe("image/jpeg");
    expect(checkFile("logo.png", bytes(0x89, 0x50, 0x4e, 0x47)).label).toBe("Image");
    expect(checkFile("scan.webp", text("RIFF....WEBPVP8 ")).mime).toBe("image/webp");
    expect(checkFile("quote.docx", bytes(0x50, 0x4b, 0x03, 0x04)).label).toBe("Word");
    expect(checkFile("list.csv", text("a,b\n1,2")).mime).toBe("text/csv");
  });

  it("refuses unknown types, fakes, empty and oversized files", () => {
    const bad = (name: string, b: Uint8Array) => () => checkFile(name, b);
    expect(bad("virus.exe", text("MZ"))).toThrow(/isn't accepted/);
    expect(bad("noextension", text("%PDF-"))).toThrow(/isn't accepted/);
    expect(bad("fake.pdf", text("MZ this is a program"))).toThrow(/doesn't look like a real \.pdf/);
    expect(bad("fake.png", text("%PDF-"))).toThrow(/real \.png/);
    expect(bad("binary.txt", new Uint8Array([0x41, 0x00, 0x42]))).toThrow(/real \.txt/);
    expect(bad("empty.pdf", new Uint8Array())).toThrow(/empty/);
    const big = new Uint8Array(MAX_FILE_BYTES + 1);
    big.set(text("%PDF-"));
    expect(bad("big.pdf", big)).toThrow(/10 MB/);
  });

  it("cleans names, formats sizes and knows the plan limit", () => {
    expect(cleanFileName("C:\\Users\\me\\Desktop\\bill  May.pdf")).toBe("bill May.pdf");
    expect(cleanFileName("../../etc/passwd")).toBe("passwd");
    expect(cleanFileName('a"b\u0007c.png')).toBe("abc.png");
    expect(cleanFileName("")).toBe("file");
    const long = cleanFileName(`${"x".repeat(300)}.pdf`);
    expect([long.length, long.endsWith(".pdf")]).toEqual([150, true]);
    expect([
      formatBytes(500),
      formatBytes(1536),
      formatBytes(3_250_000),
      formatBytes(2 ** 30),
    ]).toEqual(["500 B", "1.5 KB", "3.1 MB", "1 GB"]);
    expect(storageLimitFor("starter")).toBe(2 ** 30);
    expect(storageLimitFor("unknown-plan")).toBe(2 ** 30);
  });
});
