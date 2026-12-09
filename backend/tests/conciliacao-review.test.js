"use strict";

const {
  buildReview, maskCpf
} = require("../src/services/conciliacao/review");

const result = {
  mode: "SIMULATION",
  persistence: "NONE",
  alerts: [{
    code: "UNIT_REVIEW",
    recordId: 1,
    cpf: "52998224725",
    before: "SEDE",
    after: "NENHUMA",
    sourceUnit: "RECDEX-ES"
  }]
};

const context = {
  records: new Map([["1", {
    id: 1,
    nome: "PESSOA SINTETICA",
    cpf: "52998224725",
    lotacao: "SEDE"
  }]]),
  proposals: new Map([["52998224725", {
    status: "CPF_MATCH",
    candidateIds: [1],
    links: [{
      source: "SIGA",
      nome: "PESSOA SINTETICA",
      cpf: "52998224725",
      lotacao: "RECDEX-ES"
    },{
      source: "D8",
      nome: "PESSOA SINTETICA",
      cpf: "52998224725",
      tipo: "SERVIDOR"
    }]
  }]])
};

test("masks CPF", () => {
  expect(maskCpf("52998224725"))
    .toBe("***.***.***-25");
});

test("separates comparison sources", () => {
  const r = buildReview(
    result,context,"UNIT_REVIEW"
  ).rows[0];

  expect(r.cadastro.nome)
    .toBe("PESSOA SINTETICA");

  expect(r.siga).toHaveLength(1);
  expect(r.d8).toHaveLength(1);
});

test("preserves ceded-person proposal", () => {
  const r = buildReview(
    result,context,"UNIT_REVIEW"
  ).rows[0];

  expect(r.after).toBe("NENHUMA");
  expect(r.sourceUnit).toBe("RECDEX-ES");
  expect(r.status).toBe("PENDING_REVIEW");
});

test("filters alert categories", () => {
  expect(buildReview(
    result,context,"NEW_CANDIDATE"
  ).total).toBe(0);
});

test("rejects non-simulation mode", () => {
  expect(() => buildReview(
    {...result,mode:"APPLY"},
    context,"UNIT_REVIEW"
  )).toThrow("REVIEW_SIMULATION_REQUIRED");
});

test("does not mutate source information", () => {
  const before = JSON.stringify(result);

  const response = buildReview(
    result,context,"UNIT_REVIEW"
  );

  expect(JSON.stringify(result)).toBe(before);

  expect(JSON.stringify(response))
    .not.toContain("52998224725");
});
