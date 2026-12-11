"use strict";

const {
  extractGeometry,
  groupRows,
  reconstructRow
} = require(
  "../src/services/conciliacao/siga.coordinates"
);

const w = (text, xMin, xMax, y) => ({
  text, xMin, xMax, y
});

const columns = [
  { key: "numero", min: 20, max: 40 },
  { key: "siape", min: 40, max: 85 },
  { key: "cpf", min: 85, max: 150 },
  { key: "nome", min: 150, max: 310 },
  { key: "nomeGuerra", min: 310, max: 400 }
];

test("reconstructs column-major extraction", () => {
  const words = [
    w("1", 30, 35, 170),
    w("2", 30, 35, 181),
    w("SINTETICO", 152, 200, 170),
    w("TESTE", 152, 180, 181)
  ];

  const rows = groupRows(words);

  expect(rows).toHaveLength(2);
  expect(rows[0].words.map(x => x.text))
    .toEqual(["1", "SINTETICO"]);
});

test("preserves empty cells", () => {
  const result = reconstructRow([
    w("1", 30, 35, 170),
    w("00000000000", 90, 143, 170),
    w("NOME", 152, 180, 170),
    w("SINTETICO", 185, 230, 170)
  ], columns);

  expect(result).toEqual({
    numero: "1",
    siape: "",
    cpf: "00000000000",
    nome: "NOME SINTETICO",
    nomeGuerra: ""
  });
});

test("groups small vertical variations", () => {
  expect(groupRows([
    w("1", 30, 35, 170),
    w("TESTE", 152, 180, 170.8),
    w("2", 30, 35, 181)
  ])).toHaveLength(2);
});

test("rejects overlapping columns", () => {
  expect(() => reconstructRow([], [
    { key: "a", min: 0, max: 100 },
    { key: "b", min: 90, max: 200 }
  ])).toThrow("SIGA_INVALID_COLUMNS");
});

test("rejects words crossing boundaries", () => {
  expect(() => reconstructRow([
    w("TESTE", 145, 155, 170)
  ], columns)).toThrow("SIGA_COLUMN_AMBIGUOUS");
});

test("extracts and decodes XML coordinates", () => {
  const xml = '<page width="842" height="595">' +
    '<word xMin="10" yMin="20" ' +
    'xMax="30" yMax="28">A&amp;B</word>' +
    '</page>';

  const result = extractGeometry(xml);

  expect(result[0].words[0].text).toBe("A&B");
  expect(result[0].words[0].y).toBe(24);
});

test("rejects empty coordinate document", () => {
  expect(() => extractGeometry("<html/>"))
    .toThrow("SIGA_NO_PAGES");
});

test("rejects missing coordinate", () => {
  expect(() => extractGeometry(
    '<page><word xMin="10">TESTE</word></page>'
  )).toThrow("SIGA_INVALID_COORDINATE");
});
