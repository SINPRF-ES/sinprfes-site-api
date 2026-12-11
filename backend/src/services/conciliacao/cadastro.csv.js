"use strict";

const EXPECTED = [
  "id", "nome", "cpf", "siape",
  "lotacao", "situacao", "situacao_sindical",
  "uf_sindicato_externo", "status_cadastro",
  "arquivado_em", "ativo", "atualizado_em"
];

function parseCsv(input) {
  const text = String(input).replace(/^\uFEFF/, "");

  const rows = [];
  let row = [];
  let field = "";
  let state = "START";

  function endField() {
    row.push(field);
    field = "";
    state = "START";
  }

  function endRow() {
    endField();
    rows.push(row);
    row = [];
  }

  for (let i = 0; i < text.length; i++) {
    const c = text[i];

    if (state === "QUOTED") {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          state = "CLOSED";
        }
      } else {
        field += c;
      }
      continue;
    }

    if (c === ",") {
      endField();
      continue;
    }

    if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n")
        i++;

      endRow();
      continue;
    }

    if (state === "CLOSED")
      throw Error("CSV_INVALID_AFTER_QUOTE");

    if (c === '"') {
      if (state !== "START")
        throw Error("CSV_INVALID_QUOTE");

      state = "QUOTED";
      continue;
    }

    state = "UNQUOTED";
    field += c;
  }

  if (state === "QUOTED")
    throw Error("CSV_UNCLOSED_QUOTE");

  if (row.length || field || state !== "START")
    endRow();

  return rows;
}

function parseCadastroCsv(text) {
  const records = parseCsv(text);
  const headers = records.shift() || [];

  if (
    headers.length !== EXPECTED.length ||
    new Set(headers).size !== headers.length ||
    EXPECTED.some(h => !headers.includes(h))
  ) throw Error("CADASTRO_CSV_SCHEMA_INVALID");

  const ids = new Set();

  return records.map(fields => {
    if (fields.length !== headers.length)
      throw Error("CADASTRO_CSV_ROW_LENGTH");

    const record = Object.fromEntries(
      headers.map((h, i) => [h, fields[i].trim()])
    );

    if (!record.id || ids.has(record.id))
      throw Error("CADASTRO_CSV_ID_INVALID");

    ids.add(record.id);

    for (const key of EXPECTED) {
      if (record[key] === "") record[key] = null;
    }

    const active = String(record.ativo ?? "")
      .toLowerCase();

    if (["true", "t", "1", "sim"].includes(active))
      record.ativo = true;
    else if (["false", "f", "0", "nao"].includes(active))
      record.ativo = false;
    else
      throw Error("CADASTRO_CSV_ACTIVE_INVALID");

    return record;
  });
}

module.exports = { parseCsv, parseCadastroCsv };
