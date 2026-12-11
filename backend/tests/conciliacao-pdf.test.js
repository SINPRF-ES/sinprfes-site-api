"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

jest.mock("node:child_process", () => ({
  execFileSync: jest.fn()
}));

const { execFileSync } = require("node:child_process");

const {
  inspectPdf,
  extractPdf,
  extractPages,
  extractSigaCoordinates
} = require("../src/services/conciliacao/pdf.adapter");

let dir;
let file;

beforeEach(() => {
  dir = fs.mkdtempSync(
    path.join(os.tmpdir(), "conciliacao-pdf-")
  );

  file = path.join(dir, "synthetic.pdf");

  fs.writeFileSync(file, "%PDF-1.7\nSYNTHETIC");

  execFileSync.mockReset();
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

test("PDF signature and metadata", () => {
  const r = inspectPdf(file);
  expect(r.bytes).toBeGreaterThan(0);
  expect(r.sha256).toMatch(/^[a-f0-9]{64}$/);
});

test("rejects invalid signature", () => {
  fs.writeFileSync(file, "INVALID");

  expect(() => inspectPdf(file))
    .toThrow("PDF_INVALID_SIGNATURE");
});

test("rejects directory", () => {
  expect(() => inspectPdf(dir))
    .toThrow("PDF_NOT_FILE");
});

test("rejects oversized PDF", () => {
  fs.truncateSync(file, 31 * 1024 * 1024);

  expect(() => inspectPdf(file))
    .toThrow("PDF_TOO_LARGE");
});

test("preserves page boundaries", () => {
  execFileSync.mockReturnValue("PAGE ONE\fPAGE TWO\f");

  expect(extractPages(file).pages)
    .toEqual(["PAGE ONE", "PAGE TWO"]);
});

test("rejects empty extracted text", () => {
  execFileSync.mockReturnValue(" ");

  expect(() => extractPdf(file))
    .toThrow("PDF_EMPTY_TEXT");
});

test("rejects blank intermediate page", () => {
  execFileSync.mockReturnValue("ONE\f\fTHREE\f");

  expect(() => extractPages(file))
    .toThrow("PDF_EMPTY_PAGE");
});

test("uses coordinate extraction for SIGA", () => {
  execFileSync.mockReturnValue("<html>synthetic</html>");

  extractSigaCoordinates(file);

  expect(execFileSync.mock.calls[0][1])
    .toContain("-bbox-layout");
});

test("uses layout extraction for D8", () => {
  execFileSync.mockReturnValue("SYNTHETIC");

  extractPages(file);

  expect(execFileSync.mock.calls[0][1])
    .toContain("-layout");
});
