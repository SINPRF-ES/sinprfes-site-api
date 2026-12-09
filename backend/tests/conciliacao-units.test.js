"use strict";

const { mapUnit, preview } =
  require("../src/services/conciliacao/preview");

test.each([
  ["DEL01-ES", "DEL 01 - Viana"],
  ["NPF/DEL01-ES", "DEL 01 - Viana"],
  ["NPF01-ES", "DEL 01 - Viana"],
  ["NPF/DEL02", "DEL 02 - Serra"],
  ["DEL02-ES", "DEL 02 - Serra"],
  ["NPF/DEL03-ES", "DEL 03 - Guarapari"],
  ["DEL04", "DEL 04 - Linhares"],
  ["NPF04-ES", "DEL 04 - Linhares"],
  ["NOE-ES", "SEDE"],
  ["SEOP-ES", "SEDE"],
  ["C3R-ES", "SEDE"],
  ["SPRF-ES", "SEDE"],
  ["RECDEX-ES", "NENHUMA"],
  [" recdex-es ", "NENHUMA"],
  ["", null],
  [null, null],
  ["UNKNOWN", null],
  ["DEL05-ES", null],
  ["NOE-RJ", null]
])("maps %s to %s", (source, expected) => {
  expect(mapUnit(source)).toBe(expected);
});

function fixture(lotacao, current) {
  const record = {
    id: 1,
    nome: "PESSOA SINTETICA",
    cpf: "52998224725",
    siape: "1234567",
    situacao: "ATIVO",
    situacao_sindical: "FILIADO_SINPRF_ES",
    lotacao: current
  };

  return {
    cadastro: [record],
    siga: {
      reference: "SYNTHETIC",
      rows: [{
        cpf: record.cpf,
        siape: record.siape,
        nome: record.nome,
        situacao: "ATIVO PERMANENTE",
        vinculoAtivo: true,
        lotacao
      }]
    },
    d8Servidor: {
      type: "SERVIDOR",
      competence: "01/2099",
      rows: [{
        cpf: record.cpf,
        siape: record.siape,
        nome: record.nome,
        tipo: "SERVIDOR"
      }]
    },
    d8Pensionista: {
      type: "PENSIONISTA",
      competence: "01/2099",
      rows: []
    }
  };
}

test("proposes NENHUMA for ceded personnel", () => {
  const input = fixture("RECDEX-ES", "SEDE");
  const before = JSON.stringify(input);
  const result = preview(input);

  expect(result.alerts).toContainEqual(
    expect.objectContaining({
      code: "UNIT_REVIEW",
      before: "SEDE",
      after: "NENHUMA"
    })
  );

  expect(JSON.stringify(input)).toBe(before);
});

test("preserves correct NENHUMA", () => {
  expect(preview(
    fixture("RECDEX-ES", "NENHUMA")
  ).counts.UNIT_REVIEW).toBeUndefined();
});

test("preserves correct SEDE", () => {
  const result = preview(
    fixture("NOE-ES", "SEDE")
  );

  expect(result.counts.UNIT_REVIEW).toBeUndefined();
  expect(result.counts.UNMAPPED_UNIT).toBeUndefined();
});
