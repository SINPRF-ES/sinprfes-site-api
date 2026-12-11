"use strict";

const {
  normalizeCadastro,
  loadCadastro
} = require("../src/services/conciliacao/cadastro.institutional");

const {
  simulateInstitutional
} = require("../src/services/conciliacao/institutional.simulation");

const {
  validCpf
} = require("../src/services/conciliacao/identity");

function syntheticCpf(base) {
  let value = base;

  for (let n = 9; n <= 10; n++) {
    let sum = 0;

    for (let i = 0; i < n; i++) {
      sum += Number(value[i]) * (n + 1 - i);
    }

    value += String(((sum * 10) % 11) % 10);
  }

  return value;
}

const cpf = syntheticCpf("123456789");

function fixture(overrides = {}) {
  return {
    id: 1,
    nome: "PESSOA TESTE",
    cpf,
    siape: "0000001",
    lotacao: "SEDE",
    situacao: "ATIVO",
    situacao_sindical: "FILIADO_SINPRF_ES",
    uf_sindicato_externo: null,
    arquivado_em: null,
    atualizado_em: new Date("2026-12-09T00:00:00Z"),
    ...overrides
  };
}

function database(rows) {
  return {
    query: jest.fn().mockResolvedValue({ rows })
  };
}

test("normalizes identifiers and preserves leading zeros", () => {
  const [record] = normalizeCadastro([fixture()]);

  expect(record.id).toBe("1");
  expect(record.siape).toBe("0000001");
  expect(validCpf(record.cpf)).toBe(cpf);
});

test("preserves archived records", () => {
  const rows = [
    fixture(),
    fixture({
      id: 2,
      arquivado_em: new Date("2026-11-01T00:00:00Z")
    })
  ];

  const result = normalizeCadastro(rows);

  expect(result).toHaveLength(2);
  expect(result[0].arquivado_em).toBeNull();
  expect(result[1].arquivado_em)
    .toBe("2026-11-01T00:00:00.000Z");
});

test("preserves missing identifiers as null", () => {
  const [record] = normalizeCadastro([
    fixture({ cpf: null, siape: "" })
  ]);

  expect(record.cpf).toBeNull();
  expect(record.siape).toBeNull();
});

test("rejects duplicate record identifiers", () => {
  expect(() => normalizeCadastro([
    fixture({ id: 1 }),
    fixture({ id: "1" })
  ])).toThrow("INSTITUTIONAL_CADASTRO_ID_INVALID");
});

test("rejects missing contract fields", () => {
  const row = fixture();

  delete row.situacao_sindical;

  expect(() => normalizeCadastro([row]))
    .toThrow("INSTITUTIONAL_CADASTRO_SCHEMA_INVALID");
});

test("rejects empty institutional source", () => {
  expect(() => normalizeCadastro([]))
    .toThrow("INSTITUTIONAL_CADASTRO_EMPTY");
});

test("does not copy unrelated fields or mutate input", () => {
  const row = fixture({
    extraField: "SYNTHETIC",
    dep1_nome: "SYNTHETIC"
  });

  const before = JSON.stringify(row);

  const [result] = normalizeCadastro([row]);

  expect(result).not.toHaveProperty("extraField");
  expect(result).not.toHaveProperty("dep1_nome");
  expect(JSON.stringify(row)).toBe(before);
});

test("executes one restricted cadastral SELECT", async () => {
  const db = database([fixture()]);

  const result = await loadCadastro(db);

  expect(result).toHaveLength(1);
  expect(db.query).toHaveBeenCalledTimes(1);

  const [sql, params] = db.query.mock.calls[0];

  expect(sql.trim()).toMatch(/^SELECT\b/i);
  expect(sql).toMatch(/FROM filiados f/i);
  expect(sql).not.toMatch(/\b(INSERT|UPDATE|DELETE|ALTER|TRUNCATE|DROP)\b/i);
  expect(sql).not.toMatch(/SELECT\s+\*/i);
  expect(sql).not.toMatch(/WHERE/i);
  expect(params).toEqual([]);
});

test("propagates database failure without retrying", async () => {
  const db = {
    query: jest.fn().mockRejectedValue(
      Error("SYNTHETIC_DB_FAILURE")
    )
  };

  await expect(loadCadastro(db))
    .rejects.toThrow("SYNTHETIC_DB_FAILURE");

  expect(db.query).toHaveBeenCalledTimes(1);
});

test("requires a database dependency", async () => {
  await expect(loadCadastro(null))
    .rejects.toThrow("INSTITUTIONAL_CADASTRO_DB_REQUIRED");
});

test("rejects invalid document count before database query", async () => {
  const db = database([fixture()]);

  await expect(
    simulateInstitutional(db, [])
  ).rejects.toThrow("DOCUMENT_COUNT_INVALID");

  expect(db.query).not.toHaveBeenCalled();
});

test("institutional source feeds partial simulation", async () => {
  const db = database([fixture()]);

  const docs = {
    siga: {
      model: "SIGA",
      reference: "SYNTHETIC",
      document: { sha256: "a" },
      rows: [{
        nome: "PESSOA TESTE",
        cpf,
        siape: "0000001",
        situacao: "ATIVO PERMANENTE",
        vinculoAtivo: true,
        lotacao: "SEOP-ES"
      }]
    },
    servidor: {
      model: "D8_SERVIDOR",
      type: "SERVIDOR",
      competence: "11/2026",
      document: { sha256: "b" },
      rows: [{
        nome: "PESSOA TESTE",
        cpf,
        siape: "0000001",
        tipo: "SERVIDOR"
      }]
    }
  };

  const result = await simulateInstitutional(
    db,
    ["servidor", "siga"],
    {
      recognize: name => docs[name],
      includeReviewContext: true
    }
  );

  expect(result).toMatchObject({
    cadastroSource: "INSTITUTIONAL_POSTGRESQL",
    mode: "SIMULATION",
    persistence: "NONE",
    coverage: "PARTIAL",
    sources: {
      cadastro: 1,
      siga: 1,
      d8Servidor: 1,
      d8Pensionista: null
    },
    capabilities: {
      apply: false,
      persist: false,
      exportPersonalData: false
    }
  });

  expect(result.reviewContext).toBeDefined();
  expect(db.query).toHaveBeenCalledTimes(1);
});