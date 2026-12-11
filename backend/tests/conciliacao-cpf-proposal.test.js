"use strict";

const { preview } = require(
  "../src/services/conciliacao/preview"
);

const { buildContext, buildReview } = require(
  "../src/services/conciliacao/review"
);

function fixture() {
  return {
    cadastro: [{
      id: 1,
      cpf: null,
      siape: "1234567",
      nome: "PESSOA SINTETICA",
      situacao: "ATIVO",
      lotacao: "SEDE",
      situacao_sindical: "FILIADO_SINPRF_ES"
    }],
    siga: {
      reference: "SYNTHETIC",
      rows: [{
        cpf: "52998224725",
        siape: "1234567",
        nome: "PESSOA SINTETICA",
        situacao: "ATIVO PERMANENTE",
        vinculoAtivo: true,
        lotacao: "NOE-ES"
      }]
    },
    d8Servidor: {
      type: "SERVIDOR",
      competence: "01/2099",
      rows: []
    },
    d8Pensionista: {
      type: "PENSIONISTA",
      competence: "01/2099",
      rows: []
    }
  };
}

test("CPF proposal contains current and proposed values", () => {
  const input = fixture();
  const before = JSON.stringify(input);
  const result = preview(input);

  expect(result.alerts).toContainEqual(
    expect.objectContaining({
      code: "CPF_COMPLETION_CANDIDATE",
      before: null,
      after: "52998224725"
    })
  );

  expect(JSON.stringify(input)).toBe(before);
});

test("individual CPF proposal remains masked", () => {
  const input = fixture();

  const result = {
    ...preview(input),
    persistence: "NONE"
  };

  const review = buildReview(
    result,
    buildContext(input),
    "CPF_COMPLETION_CANDIDATE"
  );

  expect(review.total).toBe(1);
  expect(review.rows[0].before).toBeNull();
  expect(review.rows[0].after).toBe("***.***.***-25");

  expect(JSON.stringify(review))
    .not.toContain("52998224725");
});
