"use strict";

const { preview } =
  require("../src/services/conciliacao/preview");

const { simulateDocuments } =
  require("../src/services/conciliacao/documentary.simulation");

const { buildContext } =
  require("../src/services/conciliacao/review");

const cadastro = [{
  id: "synthetic-1",
  nome: "PESSOA TESTE",
  cpf: "12345678909",
  siape: "0000001",
  situacao: "ATIVO",
  lotacao: "SEDE",
  situacao_sindical: "FILIADO_SINPRF_ES"
}, {
  id: "synthetic-2",
  nome: "SEGUNDA PESSOA TESTE",
  cpf: "98765432100",
  siape: "0000002",
  situacao_sindical: "FILIADO_SINPRF_ES"
}];

const siga = {
  model: "SIGA",
  reference: "SYNTHETIC",
  document: { sha256: "a" },
  rows: [{
    nome: "PESSOA TESTE",
    cpf: "12345678909",
    siape: "0000001",
    situacao: "ATIVO PERMANENTE",
    vinculoAtivo: true,
    lotacao: "SEOP-ES"
  }]
};

const d8Servidor = {
  model: "D8_SERVIDOR",
  type: "SERVIDOR",
  competence: "11/2026",
  document: { sha256: "b" },
  rows: [{
    nome: "TERCEIRA PESSOA TESTE",
    cpf: "11122233396",
    siape: "0000003",
    tipo: "SERVIDOR"
  }]
};

const d8Pensionista = {
  model: "D8_PENSIONISTA",
  type: "PENSIONISTA",
  competence: "11/2026",
  document: { sha256: "c" },
  rows: [{
    nome: "QUARTA PESSOA TESTE",
    cpf: "22233344405",
    siape: "0000004",
    tipo: "PENSIONISTA"
  }]
};

const input = { cadastro, siga, d8Servidor };
const documents = { a: siga, b: d8Servidor, c: d8Pensionista };
const recognize = p => documents[p];

test("legacy preview requires all three documents", () => {
  expect(() => preview(input))
    .toThrow("INCOMPLETE_OR_INCONSISTENT_SOURCES");
});

test("partial mode suppresses contribution absence", () => {
  const result = preview({
    ...input,
    allowPartial: true
  });

  expect(result.alerts.some(
    a => a.code === "MEMBER_ABSENT_D8"
  )).toBe(false);
});

test("partial mode suppresses unmatched cadastro conclusion", () => {
  const result = preview({
    ...input,
    allowPartial: true
  });

  expect(result.alerts.some(
    a => a.code === "CADASTRO_UNMATCHED_REVIEW"
  )).toBe(false);
});

test("complete mode preserves absence alert", () => {
  const result = preview({
    ...input,
    d8Pensionista
  });

  expect(result.alerts.some(
    a => a.code === "MEMBER_ABSENT_D8"
  )).toBe(true);
});

test("review context accepts missing pension document", () => {
  expect(() => buildContext(input)).not.toThrow();
});

test("documentary simulation exposes partial coverage", () => {
  const result = simulateDocuments({
    cadastro,
    paths: ["b", "a"]
  }, {
    recognize,
    includeReviewContext: true
  });

  expect(result).toMatchObject({
    mode: "SIMULATION",
    persistence: "NONE",
    coverage: "PARTIAL",
    missingSources: ["D8_PENSIONISTA"],
    sources: { d8Pensionista: null },
    capabilities: {
      apply: false,
      persist: false
    }
  });

  expect(result.reviewContext).toBeDefined();
});

test("complete documentary simulation preserves alerts", () => {
  const result = simulateDocuments({
    cadastro,
    paths: ["c", "b", "a"]
  }, { recognize });

  const legacy = preview({
    ...input,
    d8Pensionista
  });

  expect(result.coverage).toBe("COMPLETE");
  expect(result.alerts).toEqual(legacy.alerts);
  expect(result.counts).toEqual(legacy.counts);
});

test("documentary simulation does not mutate cadastro", () => {
  const before = JSON.stringify(cadastro);

  simulateDocuments({
    cadastro,
    paths: ["a", "b"]
  }, { recognize });

  expect(JSON.stringify(cadastro)).toBe(before);
});