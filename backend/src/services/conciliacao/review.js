"use strict";

const { matchIdentities } = require("./identity");

function buildContext(input) {
  const documents = [
    ...(input.siga?.rows || []).map(r => ({
      ...r, source: "SIGA"
    })),
    ...(input.d8Servidor?.rows || []).map(r => ({
      ...r, source: "D8"
    })),
    ...(input.d8Pensionista?.rows || []).map(r => ({
      ...r, source: "D8"
    }))
  ];

  const { proposals } = matchIdentities(
    input.cadastro, documents
  );

  return {
    records: new Map(
      input.cadastro.map(r => [String(r.id), r])
    ),
    proposals: new Map(
      proposals.map(p => [p.cpf, p])
    )
  };
}

function maskCpf(value) {
  const cpf = String(value ?? "")
    .replace(/\D/g, "");

  return cpf.length === 11
    ? "***.***.***-" + cpf.slice(-2)
    : null;
}

function cadastroView(record) {
  if (!record) return null;

  return {
    id: record.id,
    nome: record.nome,
    cpf: maskCpf(record.cpf),
    siape: record.siape ?? null,
    lotacao: record.lotacao ?? null,
    situacao: record.situacao ?? null,
    situacaoSindical:
      record.situacao_sindical ?? null,
    arquivado: Boolean(record.arquivado_em),
    ufSindicatoExterno: record.uf_sindicato_externo ?? null
  };
}

function documentView(row) {
  return {
    source: row.source,
    nome: row.nome ?? null,
    cpf: maskCpf(row.cpf),
    siape: row.siape ?? null,
    lotacao: row.lotacao ?? null,
    situacao: row.situacao ?? null,
    vinculoAtivo: row.vinculoAtivo ?? null,
    tipo: row.tipo ?? null,
    competence: row.competence ?? null,
    page: row.page ?? null
  };
}

function buildReview(result, context, category) {
  if (result.mode !== "SIMULATION" ||
      result.persistence !== "NONE") {
    throw Error("REVIEW_SIMULATION_REQUIRED");
  }

  if (!/^[A-Z][A-Z0-9_]*$/.test(category)) {
    throw Error("REVIEW_CATEGORY_INVALID");
  }

  const rows = result.alerts
    .filter(a => a.code === category)
    .map((alert, index) => {
      const proposal = context.proposals.get(
        alert.cpf
      );

      const record = alert.recordId == null
        ? null
        : context.records.get(
            String(alert.recordId)
          );

      const candidates = [
        ...new Set([
          ...(alert.candidateIds || []),
          ...(proposal?.candidateIds || [])
        ])
      ].map(id =>
        cadastroView(
          context.records.get(String(id))
        )
      ).filter(Boolean);

      const sources = (proposal?.links || [])
        .map(documentView);

      return {
        occurrence: index + 1,
        category,
        identityStatus:
          proposal?.status ?? null,
        cadastro: cadastroView(record),
        candidates,
        siga: sources.filter(
          r => r.source === "SIGA"
        ),
        d8: sources.filter(
          r => r.source === "D8"
        ),
        before: category === "CPF_COMPLETION_CANDIDATE"
          ? maskCpf(alert.before)
          : alert.before ?? null,
        after: category === "CPF_COMPLETION_CANDIDATE"
          ? maskCpf(alert.after)
          : alert.after ?? null,
        sourceUnit: alert.sourceUnit ?? null,
        status: "PENDING_REVIEW"
      };
    });

  return {
    mode: "SIMULATION",
    persistence: "NONE",
    category,
    total: rows.length,
    rows
  };
}

module.exports = {
  buildContext,
  buildReview,
  maskCpf
};
