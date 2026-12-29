"use strict";

const { collectDocuments } = require("./documents");
const { preview } = require("./preview");
const { buildContext } = require("./review");

function simulateDocuments(input, options = {}) {
  if (!input ||
      !Array.isArray(input.cadastro) ||
      !input.cadastro.length) {
    throw Error("EMPTY_CADASTRO");
  }

  const sources = collectDocuments(
    input.paths,
    options
  );

  const args = {
    cadastro: input.cadastro,
    siga: sources.siga,
    d8Servidor: sources.d8Servidor,
    d8Pensionista: sources.d8Pensionista,
    allowPartial: true
  };

  const result = preview(args);

  return {
    ...result,
    persistence: "NONE",
    coverage: sources.coverage,
    missingSources: [
      !sources.siga && "SIGA",
      !sources.d8Servidor && "D8_SERVIDOR",
      !sources.d8Pensionista && "D8_PENSIONISTA"
    ].filter(Boolean),
    suppressedCategories: [
      !(sources.d8Servidor && sources.d8Pensionista) && "MEMBER_ABSENT_D8",
      !(sources.d8Servidor && sources.d8Pensionista) && "CADASTRO_ABSENT_D8",
      !(sources.d8Servidor && sources.d8Pensionista) && "D8_ABSENCE_IDENTITY_REVIEW",
      sources.coverage !== "COMPLETE" && "CADASTRO_UNMATCHED_REVIEW",
      !(sources.siga && sources.d8Servidor) && "D8_SERVER_ABSENT_SIGA"
    ].filter(Boolean),
    sources: {
      cadastro: input.cadastro.length,
      siga: sources.siga?.rows.length ?? null,
      d8Servidor: sources.d8Servidor?.rows.length ?? null,
      d8Pensionista:
        sources.d8Pensionista?.rows.length ?? null
    },
    documents: {
      siga: sources.siga?.document ?? null,
      d8Servidor: sources.d8Servidor?.document ?? null,
      d8Pensionista:
        sources.d8Pensionista?.document ?? null
    },
    ...(options.includeReviewContext === true
      ? { reviewContext: buildContext(args) }
      : {}),
    capabilities: {
      apply: false,
      persist: false,
      exportPersonalData: false
    }
  };
}

module.exports = { simulateDocuments };