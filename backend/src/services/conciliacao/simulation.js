"use strict";

const { parseD8Pdf, inspectPdf } =
  require("./pdf.adapter");

const { parseSigaPdf } =
  require("./siga.document");

const { parseCadastroCsv } =
  require("./cadastro.csv");

const { preview } =
  require("./preview");

function simulate(input, options = {}) {
  if (!input ||
      !input.sigaPath ||
      !input.d8ServidorPath ||
      !input.d8PensionistaPath ||
      typeof input.cadastroCsv !== "string") {
    throw Error("SIMULATION_SOURCES_REQUIRED");
  }

  const metadata = inspectPdf(input.sigaPath);

  const siga = parseSigaPdf(input.sigaPath, {
    reference: "DOCUMENT_SHA256:" + metadata.sha256
  });

  const d8Servidor =
    parseD8Pdf(input.d8ServidorPath);

  const d8Pensionista =
    parseD8Pdf(input.d8PensionistaPath);

  const cadastro =
    parseCadastroCsv(input.cadastroCsv);

  if (!cadastro.length) {
    throw Error("EMPTY_CADASTRO");
  }

  const result = preview({
    cadastro,
    siga,
    d8Servidor,
    d8Pensionista
  });

  if (result.mode !== "SIMULATION") {
    throw Error("INVALID_SIMULATION_MODE");
  }

  return {
    ...result,
    ...(options.includeReviewContext === true
      ? {
          reviewContext:
            require("./review").buildContext({
              cadastro,
              siga,
              d8Servidor,
              d8Pensionista
            })
        }
      : {}),
    persistence: "NONE",
    sources: {
      cadastro: cadastro.length,
      siga: siga.rows.length,
      d8Servidor: d8Servidor.rows.length,
      d8Pensionista: d8Pensionista.rows.length
    },
    documents: {
      siga: siga.document,
      d8Servidor: d8Servidor.document,
      d8Pensionista: d8Pensionista.document
    },
    capabilities: {
      apply: false,
      persist: false,
      exportPersonalData: false
    }
  };
}

module.exports = { simulate };
