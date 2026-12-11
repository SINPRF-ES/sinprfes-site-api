"use strict";

const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const {
  simulateInstitutional
} = require("./institutional.simulation");

const MAX_FILE_BYTES = 30 * 1024 * 1024;
const MAX_TOTAL_BYTES = 90 * 1024 * 1024;

function validateUploads(files) {
  if (!Array.isArray(files) ||
      ![1, 2, 3].includes(files.length)) {
    throw Error("DOCUMENT_COUNT_INVALID");
  }

  let total = 0;

  for (const file of files) {
    if (!file || !Buffer.isBuffer(file.buffer)) {
      throw Error("UPLOAD_BUFFER_REQUIRED");
    }

    const buffer = file.buffer;

    if (buffer.length > MAX_FILE_BYTES) {
      throw Error("PDF_TOO_LARGE");
    }

    if (buffer.length < 5 ||
        buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
      throw Error("PDF_INVALID_SIGNATURE");
    }

    total += buffer.length;
  }

  if (total > MAX_TOTAL_BYTES) {
    throw Error("UPLOAD_TOTAL_TOO_LARGE");
  }

  return {
    files: files.length,
    bytes: total
  };
}

async function processUploads(
  db,
  files,
  options = {}
) {
  validateUploads(files);

  const directory = await fs.mkdtemp(
    path.join(os.tmpdir(), "sinprf-conciliacao-")
  );

  try {
    const paths = [];

    for (let i = 0; i < files.length; i++) {
      const filename = path.join(
        directory,
        "document-" + (i + 1) + ".pdf"
      );

      await fs.writeFile(
        filename,
        files[i].buffer,
        { flag: "wx", mode: 0o600 }
      );

      paths.push(filename);
    }

    const result = await simulateInstitutional(
      db,
      paths,
      {
        includeReviewContext:
          options.includeReviewContext === true
      }
    );

    if (
      result.mode !== "SIMULATION" ||
      result.persistence !== "NONE" ||
      result.capabilities?.apply !== false ||
      result.capabilities?.persist !== false ||
      result.capabilities?.exportPersonalData !== false
    ) {
      throw Error("UPLOAD_SIMULATION_REQUIRED");
    }

    return result;
  } finally {
    await fs.rm(directory, {
      recursive: true,
      force: true
    });
  }
}

module.exports = {
  MAX_FILE_BYTES,
  MAX_TOTAL_BYTES,
  validateUploads,
  processUploads
};