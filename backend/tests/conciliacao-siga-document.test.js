"use strict";

const { parseSiga } = require(
  "../src/services/conciliacao/siga.parser"
);

const { reconstructSiga } = require(
  "../src/services/conciliacao/siga.document"
);

function fixture(situacao) {
  return [{
    page: 1,
    pages: 1,
    reference: "SYNTHETIC",
    rows: [{
      numero: 1,
      cpf: "00000000000",
      siape: "0000001",
      nome: "PESSOA SINTETICA",
      nomeGuerra: "",
      lotacao: "",
      cargo: "POLICIAL RODOVIARIO FEDERAL",
      situacao,
      vinculo: "NAO"
    }]
  }];
}

function word(text, x, width, y) {
  return `<word xMin="${x}" xMax="${x+width}" yMin="${y}" yMax="${y+7}">${text}</word>`;
}

function xmlFixture() {
  const header = [
    ["N",28,7],
    ["MATRICULA",42,40],
    ["CPF",91,14],
    ["NOME",152,20],
    ["NOME",341,20],
    ["DE",364,10],
    ["GUERRA",376,30],
    ["LOTACAO",445,35],
    ["CARGO",528,26],
    ["SITUACAO",659,36],
    ["FUNCIONAL",698,40],
    ["VINCULO",763,31],
    ["ATIVO",796,21]
  ];

  const data = [
    ["1",31,4],
    ["0000001",42,35],
    ["000.000.000-00",91,52],
    ["PESSOA",152,35],
    ["SINTETICA",190,40],
    ["POLICIAL",528,35],
    ["RODOVIARIO",566,45],
    ["FEDERAL",614,35],
    ["INSTITUIDOR",659,48],
    ["PENSAO",710,30],
    ["NAO",763,16]
  ];

  return "<page>" +
    header.map(a=>word(...a,20)).join("") +
    data.map(a=>word(...a,31)).join("") +
    "</page>";
}

test("normalizes observed SIGA pension-originator alias", () => {
  const result = parseSiga(
    fixture("INSTITUIDOR PENSAO")
  );

  expect(result.rows[0].situacao)
    .toBe("INSTITUIDOR DE PENSAO");
});

test("preserves canonical pension-originator state", () => {
  expect(parseSiga(
    fixture("INSTITUIDOR DE PENSAO")
  ).rows[0].situacao)
    .toBe("INSTITUIDOR DE PENSAO");
});

test("rejects unknown functional states", () => {
  expect(() => parseSiga(
    fixture("DESCONHECIDO")
  )).toThrow("SIGA_ROW_INVALID");
});

test("integrates XML geometry with functional parser", () => {
  const result = parseSiga(
    reconstructSiga(xmlFixture(), "SYNTHETIC")
  );

  expect(result.rows).toHaveLength(1);
  expect(result.rows[0].situacao)
    .toBe("INSTITUIDOR DE PENSAO");
  expect(result.rows[0].nomeGuerra).toBeNull();
  expect(result.rows[0].lotacao).toBeNull();
  expect(result.rows[0].vinculoAtivo).toBe(false);
});

test("requires a document reference", () => {
  expect(() => reconstructSiga(xmlFixture(), ""))
    .toThrow("SIGA_REFERENCE_REQUIRED");
});

test("rejects unexpected record sequence", () => {
  const xml = xmlFixture().replace(
    '>1</word>', '>2</word>'
  );

  expect(() => reconstructSiga(xml, "SYNTHETIC"))
    .toThrow("SIGA_SEQUENCE_INVALID");
});
