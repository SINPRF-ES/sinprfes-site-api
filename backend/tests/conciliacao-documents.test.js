"use strict";

const { collectDocuments } =
  require("../src/services/conciliacao/documents");

const docs = {
  a: {
    model: "SIGA",
    document: { sha256: "a" }
  },
  b: {
    model: "D8_SERVIDOR",
    competence: "11/2026",
    document: { sha256: "b" }
  },
  c: {
    model: "D8_PENSIONISTA",
    competence: "11/2026",
    document: { sha256: "c" }
  },
  d: {
    model: "D8_PENSIONISTA",
    competence: "10/2026",
    document: { sha256: "d" }
  }
};

const collect = paths =>
  collectDocuments(paths, {
    recognize: p => docs[p]
  });

test("two documents have partial coverage", () => {
  expect(collect(["b", "a"])).toMatchObject({
    coverage: "PARTIAL",
    d8Pensionista: null
  });
});

test("three documents have complete coverage", () => {
  expect(collect(["c", "a", "b"]).coverage)
    .toBe("COMPLETE");
});

test("duplicate documents are rejected", () => {
  expect(() => collect(["a", "b", "b"]))
    .toThrow("DOCUMENT_DUPLICATE");
});

test("SIGA and pension D8 are accepted without server D8", () => {
  expect(collect(["a", "c"])).toMatchObject({ coverage: "PARTIAL", d8Servidor: null });
});

test("different competencies are rejected", () => {
  expect(() => collect(["a", "b", "d"]))
    .toThrow("DOCUMENT_COMPETENCE_MISMATCH");
});

test("invalid document count is rejected", () => {
  expect(() => collect([]))
    .toThrow("DOCUMENT_COUNT_INVALID");
});

test("unknown model is rejected", () => {
  expect(() => collect(["a", "x"]))
    .toThrow("DOCUMENT_MODEL_INVALID");
});