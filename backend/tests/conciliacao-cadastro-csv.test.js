"use strict";

const {
  parseCsv,
  parseCadastroCsv
} = require(
  "../src/services/conciliacao/cadastro.csv"
);

const header =
  "id,nome,cpf,siape,lotacao,situacao," +
  "situacao_sindical,uf_sindicato_externo," +
  "status_cadastro,arquivado_em,ativo,atualizado_em";

const row =
  "1,PESSOA SINTETICA,00000000000,0000001," +
  ",ATIVO,FILIADO_SINPRF_ES,,ATUALIZADO,,true,";

test("preserves leading zeros", () => {
  const r = parseCadastroCsv(header+"\n"+row)[0];
  expect(r.cpf).toBe("00000000000");
  expect(r.siape).toBe("0000001");
});

test("converts empty fields and boolean values", () => {
  const r = parseCadastroCsv(header+"\n"+row)[0];
  expect(r.lotacao).toBeNull();
  expect(r.arquivado_em).toBeNull();
  expect(r.ativo).toBe(true);
});

test("supports BOM and CRLF", () => {
  expect(parseCadastroCsv(
    "\uFEFF"+header+"\r\n"+row+"\r\n"
  )).toHaveLength(1);
});

test("supports commas and escaped quotes", () => {
  expect(parseCsv('1,"A, ""B"""'))
    .toEqual([["1",'A, "B"']]);
});

test("supports multiline quoted fields", () => {
  expect(parseCsv('1,"A\nB"'))
    .toEqual([["1","A\nB"]]);
});

test("rejects malformed quoting", () => {
  expect(() => parseCsv('1,"A'))
    .toThrow("CSV_UNCLOSED_QUOTE");
});

test("rejects invalid schema", () => {
  expect(() => parseCadastroCsv("id,nome\n1,A"))
    .toThrow("CADASTRO_CSV_SCHEMA_INVALID");
});

test("rejects duplicate IDs", () => {
  expect(() => parseCadastroCsv(
    header+"\n"+row+"\n"+row
  )).toThrow("CADASTRO_CSV_ID_INVALID");
});

test("rejects invalid active value", () => {
  expect(() => parseCadastroCsv(
    header+"\n"+row.replace(",true,",",INVALID,")
  )).toThrow("CADASTRO_CSV_ACTIVE_INVALID");
});
