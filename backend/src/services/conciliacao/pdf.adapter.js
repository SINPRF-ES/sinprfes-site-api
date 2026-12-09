"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { parseD8 } = require("./d8.parser");

function inspectPdf(filename) {
  const absolute = path.resolve(filename);
  const stat = fs.statSync(absolute);

  if (!stat.isFile()) throw Error("PDF_NOT_FILE");
  if (stat.size > 30 * 1024 * 1024)
    throw Error("PDF_TOO_LARGE");

  const buffer = fs.readFileSync(absolute);

  if (buffer.subarray(0, 5).toString() !== "%PDF-")
    throw Error("PDF_INVALID_SIGNATURE");

  return {
    absolute,
    bytes: buffer.length,
    sha256: crypto.createHash("sha256")
      .update(buffer).digest("hex")
  };
}

function extractPdf(filename, options = {}) {
  const metadata = inspectPdf(filename);

  const content = execFileSync(
    options.executable || "pdftotext",
    [
      options.coordinates ? "-bbox-layout" : "-layout",
      "-enc", "UTF-8", metadata.absolute, "-"
    ],
    {
      encoding: "utf8",
      timeout: 30000,
      maxBuffer: 64 * 1024 * 1024,
      windowsHide: true
    }
  );

  if (!content.trim()) throw Error("PDF_EMPTY_TEXT");

  return {
    bytes: metadata.bytes,
    sha256: metadata.sha256,
    content
  };
}

function extractPages(filename, options = {}) {
  const result = extractPdf(filename, {
    ...options,
    coordinates: false
  });

  const pages = result.content.split("\f");

  if (pages.at(-1)?.trim() === "") pages.pop();

  if (!pages.length || pages.some(p => !p.trim()))
    throw Error("PDF_EMPTY_PAGE");

  return {
    bytes: result.bytes,
    sha256: result.sha256,
    pages
  };
}

function parseD8Pdf(filename, options = {}) {
  const extracted = extractPages(filename, options);

  return {
    ...parseD8(extracted.pages),
    document: {
      bytes: extracted.bytes,
      sha256: extracted.sha256,
      pages: extracted.pages.length
    }
  };
}

function extractSigaCoordinates(filename, options = {}) {
  return extractPdf(filename, {
    ...options,
    coordinates: true
  });
}

module.exports = {
  inspectPdf,
  extractPdf,
  extractPages,
  parseD8Pdf,
  extractSigaCoordinates
};
