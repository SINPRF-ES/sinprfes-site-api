"use strict";

const FIELDS = Object.freeze([
  "id",
  "nome",
  "cpf",
  "siape",
  "lotacao",
  "situacao",
  "situacao_sindical",
  "uf_sindicato_externo",
  "arquivado_em",
  "atualizado_em"
]);

const SQL = `
  SELECT
    f.id,
    f.nome,
    f.cpf,
    f.siape,
    f.lotacao,
    f.situacao,
    f.situacao_sindical,
    f.uf_sindicato_externo,
    f.arquivado_em,
    f.atualizado_em
  FROM filiados f
  ORDER BY f.id
`;

function normalizeText(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const text = String(value).trim();

  return text || null;
}

function normalizeDate(value) {
  if (value === null || value === undefined) {
    return null;
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  return normalizeText(value);
}

function normalizeCadastro(rows) {
  if (!Array.isArray(rows) || !rows.length) {
    throw Error("INSTITUTIONAL_CADASTRO_EMPTY");
  }

  const ids = new Set();

  return rows.map(row => {
    if (!row || typeof row !== "object") {
      throw Error("INSTITUTIONAL_CADASTRO_ROW_INVALID");
    }

    for (const field of FIELDS) {
      if (!Object.hasOwn(row, field)) {
        throw Error("INSTITUTIONAL_CADASTRO_SCHEMA_INVALID");
      }
    }

    const id = normalizeText(row.id);

    if (!id || ids.has(id)) {
      throw Error("INSTITUTIONAL_CADASTRO_ID_INVALID");
    }

    ids.add(id);

    return {
      id,
      nome: normalizeText(row.nome),
      cpf: normalizeText(row.cpf),
      siape: normalizeText(row.siape),
      lotacao: normalizeText(row.lotacao),
      situacao: normalizeText(row.situacao),
      situacao_sindical:
        normalizeText(row.situacao_sindical),
      uf_sindicato_externo:
        normalizeText(row.uf_sindicato_externo),
      arquivado_em:
        normalizeDate(row.arquivado_em),
      atualizado_em:
        normalizeDate(row.atualizado_em)
    };
  });
}

async function loadCadastro(db) {
  if (!db || typeof db.query !== "function") {
    throw Error("INSTITUTIONAL_CADASTRO_DB_REQUIRED");
  }

  const result = await db.query(SQL, []);

  return normalizeCadastro(result?.rows);
}

module.exports = {
  FIELDS,
  normalizeCadastro,
  loadCadastro
};