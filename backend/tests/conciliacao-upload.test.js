"use strict";

jest.mock(
  "../src/services/conciliacao/institutional.simulation",
  () => ({
    simulateInstitutional: jest.fn()
  })
);

const fs = require("node:fs/promises");
const path = require("node:path");

const {
  simulateInstitutional
} = require("../src/services/conciliacao/institutional.simulation");

const {
  validateUploads,
  processUploads,
  MAX_FILE_BYTES
} = require("../src/services/conciliacao/document.upload");

function pdf(name = "document.pdf") {
  return {
    originalname: name,
    buffer: Buffer.from(
      "%PDF-1.7\nSYNTHETIC DOCUMENT"
    )
  };
}

function simulationResult() {
  return {
    mode: "SIMULATION",
    persistence: "NONE",
    capabilities: {
      apply: false,
      persist: false,
      exportPersonalData: false
    }
  };
}

beforeEach(() => {
  jest.resetAllMocks();
});

test("accepts two uploaded PDF documents", () => {
  expect(validateUploads([pdf(), pdf()]).files)
    .toBe(2);
});

test("accepts three uploaded PDF documents", () => {
  expect(validateUploads([
    pdf(), pdf(), pdf()
  ]).files).toBe(3);
});

test("rejects unsupported document counts", () => {
  expect(() => validateUploads([]))
    .toThrow("DOCUMENT_COUNT_INVALID");

  expect(() => validateUploads([
    pdf(), pdf(), pdf(), pdf()
  ])).toThrow("DOCUMENT_COUNT_INVALID");
});

test("rejects missing uploaded buffers", () => {
  expect(() => validateUploads([
    pdf(), { originalname: "document.pdf" }
  ])).toThrow("UPLOAD_BUFFER_REQUIRED");
});

test("rejects invalid PDF signatures", () => {
  expect(() => validateUploads([
    pdf(),
    { buffer: Buffer.from("NOT A PDF") }
  ])).toThrow("PDF_INVALID_SIGNATURE");
});

test("rejects oversized documents", () => {
  const buffer = Buffer.alloc(MAX_FILE_BYTES + 1);
  buffer.write("%PDF-");

  expect(() => validateUploads([
    pdf(), { buffer }
  ])).toThrow("PDF_TOO_LARGE");
});

test("validates inputs before calling simulation", async () => {
  await expect(processUploads({}, [])).rejects.toThrow("DOCUMENT_COUNT_INVALID");

  expect(simulateInstitutional)
    .not.toHaveBeenCalled();
});

test("processes documents and removes temporary files", async () => {
  let directory;

  const files = [
    pdf("SIGA.pdf"),
    pdf("D8.pdf")
  ];

  const db = {};

  simulateInstitutional.mockImplementation(
    async (connection, paths, options) => {
      expect(connection).toBe(db);
      expect(paths).toHaveLength(2);
      expect(options.includeReviewContext).toBe(true);

      directory = path.dirname(paths[0]);

      for (let i = 0; i < paths.length; i++) {
        expect(await fs.readFile(paths[i]))
          .toEqual(files[i].buffer);
      }

      return simulationResult();
    }
  );

  const result = await processUploads(
    db,
    files,
    { includeReviewContext: true }
  );

  expect(result).toEqual(simulationResult());

  await expect(fs.stat(directory))
    .rejects.toMatchObject({ code: "ENOENT" });
});

test("does not use original filenames as local paths", async () => {
  simulateInstitutional.mockImplementation(
    async (db, paths) => {
      expect(paths.map(p => path.basename(p)))
        .toEqual([
          "document-1.pdf",
          "document-2.pdf"
        ]);

      return simulationResult();
    }
  );

  await processUploads({}, [
    pdf("../synthetic.pdf"),
    pdf("same.pdf")
  ]);
});

test("isolates concurrent document processing", async () => {
  const directories = [];

  simulateInstitutional.mockImplementation(
    async (db, paths) => {
      directories.push(path.dirname(paths[0]));
      return simulationResult();
    }
  );

  await Promise.all([
    processUploads({}, [pdf(), pdf()]),
    processUploads({}, [pdf(), pdf()])
  ]);

  expect(new Set(directories).size).toBe(2);
});

test("removes temporary files after processing failure", async () => {
  let directory;

  simulateInstitutional.mockImplementation(
    async (db, paths) => {
      directory = path.dirname(paths[0]);

      throw Error("SYNTHETIC_PROCESSING_FAILURE");
    }
  );

  await expect(processUploads({}, [
    pdf(), pdf(), pdf()
  ])).rejects.toThrow(
    "SYNTHETIC_PROCESSING_FAILURE"
  );

  await expect(fs.stat(directory))
    .rejects.toMatchObject({ code: "ENOENT" });
});

test("rejects results outside simulation mode", async () => {
  simulateInstitutional.mockResolvedValue({
    ...simulationResult(),
    persistence: "UNEXPECTED"
  });

  await expect(processUploads({}, [
    pdf(), pdf()
  ])).rejects.toThrow("UPLOAD_SIMULATION_REQUIRED");
});