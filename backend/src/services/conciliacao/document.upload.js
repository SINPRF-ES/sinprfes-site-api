"use strict";

const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const {
  simulateInstitutional
} = require("./institutional.simulation");

const { parseNativeD8 } = require("./d8.native.parser");
const isPdf = buffer => buffer.subarray(0, 5).equals(Buffer.from("%PDF-"));

const MAX_FILE_BYTES = 30 * 1024 * 1024;
const MAX_TOTAL_BYTES = 90 * 1024 * 1024;

function validateUploads(files, options = {}) {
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

    if (!isPdf(buffer)) {
      // Native operational import is allowed only by explicit route capability.
      if (options.operational === true && options.allowNativeOperational !== true) throw Error("D8_NATIVE_SIMULATION_ONLY");
      const width = buffer.subarray(0, 154).toString("latin1").split(/\r?\n/)[0].length;
      if (![149, 152].includes(width)) throw Error("PDF_INVALID_SIGNATURE");
      parseNativeD8(buffer, options.competence);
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

async function withUploadPaths(files, options, consume) {
  validateUploads(files, options);

  const directory = await fs.mkdtemp(
    path.join(os.tmpdir(), "sinprf-conciliacao-")
  );

  try {
    const paths = [];

    for (let i = 0; i < files.length; i++) {
      const filename = path.join(
        directory,
        "document-" + (i + 1) + (isPdf(files[i].buffer) ? ".pdf" : ".d8")
      );

      await fs.writeFile(
        filename,
        files[i].buffer,
        { flag: "wx", mode: 0o600 }
      );

      paths.push(filename);
    }

    return await consume(paths);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
}

async function processUploads(db, files, options = {}) {
  return withUploadPaths(files, options, async paths => {
    const result = await simulateInstitutional(db, paths, {
      competence: options.competence,
      includeReviewContext: options.includeReviewContext === true
    });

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
  });
}

module.exports = {
  MAX_FILE_BYTES,
  MAX_TOTAL_BYTES,
  validateUploads,
  withUploadPaths,
  processUploads
};