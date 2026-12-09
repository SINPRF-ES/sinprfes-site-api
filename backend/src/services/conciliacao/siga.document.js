"use strict";

const {
  extractGeometry,
  groupRows,
  reconstructRow
} = require("./siga.coordinates");

const { parseSiga } = require("./siga.parser");

const {
  extractSigaCoordinates
} = require("./pdf.adapter");

const COLUMNS = [
  { key: "numero",    min: 15,  max: 38 },
  { key: "siape",     min: 38,  max: 87 },
  { key: "cpf",       min: 87,  max: 147 },
  { key: "nome",      min: 147, max: 337 },
  { key: "nomeGuerra",min: 337, max: 441 },
  { key: "lotacao",   min: 441, max: 524 },
  { key: "cargo",     min: 524, max: 655 },
  { key: "situacao",  min: 655, max: 759 },
  { key: "vinculo",   min: 759, max: 842 }
];

const normalize = value => String(value)
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toUpperCase()
  .replace(/\s+/g, " ")
  .trim();

function fail(code, page, row, field) {
  const error = Error(code);
  error.diagnostic = { page, row, field };
  throw error;
}

function reconstructSiga(xml, reference) {
  if (!String(reference ?? "").trim()) {
    throw Error("SIGA_REFERENCE_REQUIRED");
  }

  const geometry = extractGeometry(xml);
  let sequence = 0;

  return geometry.map(page => {
    const lines = groupRows(page.words);

    const headerCandidates = lines.filter(line =>
      line.words.some(w =>
        normalize(w.text) === "CPF" &&
        w.xMin >= 87 && w.xMax <= 147
      ) &&
      line.words.some(w =>
        normalize(w.text) === "MATRICULA" &&
        w.xMin >= 38 && w.xMax <= 87
      )
    );

    if (headerCandidates.length !== 1) {
      fail("SIGA_HEADER_INVALID", page.page);
    }

    const header = headerCandidates[0];

    const cells = reconstructRow(
      header.words, COLUMNS
    );

    const expected = {
      siape: "MATRICULA",
      cpf: "CPF",
      nome: "NOME",
      nomeGuerra: "NOME DE GUERRA",
      cargo: "CARGO",
      situacao: "SITUACAO FUNCIONAL",
      vinculo: "VINCULO ATIVO"
    };

    for (const [key, value] of Object.entries(expected)) {
      if (normalize(cells[key]) !== value) {
        fail("SIGA_HEADER_MISMATCH",
          page.page, null, key);
      }
    }

    if (!/LOTACAO|UNIDADE/.test(
      normalize(cells.lotacao)
    )) {
      fail("SIGA_UNIT_HEADER_UNKNOWN",
        page.page, null, "lotacao");
    }

    const rows = [];

    for (const line of lines) {
      if (line.y <= header.y + 3) continue;

      const anchor = line.words.find(w =>
        w.xMin >= 15 &&
        w.xMax <= 36 &&
        /^\d+$/.test(w.text)
      );

      const cpfAnchor = line.words.some(w =>
        w.xMin >= 87 &&
        w.xMax <= 147 &&
        /^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(w.text)
      );

      if (!anchor && !cpfAnchor) continue;

      if (!anchor || !cpfAnchor) {
        fail("SIGA_ROW_ANCHOR_INCOMPLETE",
          page.page, sequence + 1);
      }

      let row;

      try {
        row = reconstructRow(line.words, COLUMNS);
      } catch {
        fail("SIGA_ROW_GEOMETRY_INVALID",
          page.page, sequence + 1);
      }

      sequence++;

      if (Number(row.numero) !== sequence) {
        fail("SIGA_SEQUENCE_INVALID",
          page.page, sequence, "numero");
      }

      if (!/^\d{1,7}$/.test(row.siape)) {
        fail("SIGA_SIAPE_INVALID",
          page.page, sequence, "siape");
      }

      row.cargo = normalize(row.cargo);
      row.situacao = normalize(row.situacao);
      row.vinculo = normalize(row.vinculo);

      rows.push(row);
    }

    if (!rows.length) {
      fail("SIGA_NO_RECORDS", page.page);
    }

    return {
      page: page.page,
      pages: geometry.length,
      reference,
      rows
    };
  });
}

function parseSigaPdf(filename, options = {}) {
  const extracted = extractSigaCoordinates(
    filename, options
  );

  const pages = reconstructSiga(
    extracted.content,
    options.reference
  );

  const result = parseSiga(pages);

  return {
    ...result,
    document: {
      bytes: extracted.bytes,
      sha256: extracted.sha256,
      pages: pages.length
    }
  };
}

module.exports = {
  reconstructSiga,
  parseSigaPdf
};
