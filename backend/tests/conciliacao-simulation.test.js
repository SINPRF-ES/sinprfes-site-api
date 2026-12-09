"use strict";

jest.mock("../src/services/conciliacao/pdf.adapter", () => ({
  inspectPdf: jest.fn(),
  parseD8Pdf: jest.fn()
}));

jest.mock("../src/services/conciliacao/siga.document", () => ({
  parseSigaPdf: jest.fn()
}));

jest.mock("../src/services/conciliacao/cadastro.csv", () => ({
  parseCadastroCsv: jest.fn()
}));

jest.mock("../src/services/conciliacao/preview", () => ({
  preview: jest.fn()
}));

const base = "../src/services/conciliacao/";

const { inspectPdf, parseD8Pdf } =
  require(base + "pdf.adapter");

const { parseSigaPdf } =
  require(base + "siga.document");

const { parseCadastroCsv } =
  require(base + "cadastro.csv");

const { preview } =
  require(base + "preview");

const { simulate } =
  require(base + "simulation");

const input = {
  sigaPath: "synthetic-siga.pdf",
  d8ServidorPath: "synthetic-d8.pdf",
  d8PensionistaPath: "synthetic-pension.pdf",
  cadastroCsv: "SYNTHETIC"
};

beforeEach(() => {
  jest.resetAllMocks();

  inspectPdf.mockReturnValue({
    sha256: "a".repeat(64)
  });

  parseSigaPdf.mockReturnValue({
    rows: [{}],
    document: { pages: 1 }
  });

  parseD8Pdf.mockReturnValue({
    rows: [{}],
    document: { pages: 1 }
  });

  parseCadastroCsv.mockReturnValue([{}]);

  preview.mockReturnValue({
    mode: "SIMULATION",
    alerts: [],
    counts: {}
  });
});

test("requires all four sources", () => {
  expect(() => simulate({}))
    .toThrow("SIMULATION_SOURCES_REQUIRED");
});

test("returns simulation result with persistence disabled", () => {
  const r = simulate(input);

  expect(r.mode).toBe("SIMULATION");
  expect(r.persistence).toBe("NONE");
  expect(r.capabilities.apply).toBe(false);
  expect(r.capabilities.persist).toBe(false);
});

test("reports source counts", () => {
  expect(simulate(input).sources).toEqual({
    cadastro: 1,
    siga: 1,
    d8Servidor: 1,
    d8Pensionista: 1
  });
});

test("passes reference derived from document identity", () => {
  simulate(input);

  expect(parseSigaPdf).toHaveBeenCalledWith(
    input.sigaPath,
    { reference: "DOCUMENT_SHA256:" + "a".repeat(64) }
  );
});

test("rejects non-simulation modes", () => {
  preview.mockReturnValue({ mode: "APPLY" });

  expect(() => simulate(input))
    .toThrow("INVALID_SIMULATION_MODE");
});

test("rejects empty cadastro", () => {
  parseCadastroCsv.mockReturnValue([]);

  expect(() => simulate(input))
    .toThrow("EMPTY_CADASTRO");
});

test("does not swallow extraction failures", () => {
  parseSigaPdf.mockImplementation(() => {
    throw Error("SIGA_ROW_INVALID");
  });

  expect(() => simulate(input))
    .toThrow("SIGA_ROW_INVALID");

  expect(preview).not.toHaveBeenCalled();
});
