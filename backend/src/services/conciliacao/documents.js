"use strict";

const {
  extractPages,
  inspectPdf
} = require("./pdf.adapter");

const { parseD8 } = require("./d8.parser");
const { parseSigaPdf } = require("./siga.document");

function recognizePdf(filename, options = {}) {
  const meta = inspectPdf(filename);
  const extracted = extractPages(filename, options);

  if (extracted.pages.some(
    page => /Relatório Analítico D8/i.test(page)
  )) {
    const result = parseD8(extracted.pages);

    return {
      ...result,
      model: result.type === "SERVIDOR"
        ? "D8_SERVIDOR"
        : "D8_PENSIONISTA",
      document: {
        bytes: meta.bytes,
        sha256: meta.sha256,
        pages: extracted.pages.length
      }
    };
  }

  return {
    ...parseSigaPdf(filename, {
      ...options,
      reference: "DOCUMENT_SHA256:" + meta.sha256
    }),
    model: "SIGA"
  };
}

function collectDocuments(paths, options = {}) {
  if (!Array.isArray(paths) ||
      ![1, 2, 3].includes(paths.length)) {
    throw Error("DOCUMENT_COUNT_INVALID");
  }

  const recognize = options.recognize || recognizePdf;
  const models = new Map();
  const hashes = new Set();

  for (const path of paths) {
    const doc = recognize(path);

    if (!doc ||
        !["SIGA", "D8_SERVIDOR", "D8_PENSIONISTA"]
          .includes(doc.model)) {
      throw Error("DOCUMENT_MODEL_INVALID");
    }

    if (models.has(doc.model) ||
        hashes.has(doc.document.sha256)) {
      throw Error("DOCUMENT_DUPLICATE");
    }

    models.set(doc.model, doc);
    hashes.add(doc.document.sha256);
  }

  const siga = models.get("SIGA") || null;
  const d8Servidor = models.get("D8_SERVIDOR") || null;
  const d8Pensionista =
    models.get("D8_PENSIONISTA") || null;

  if (d8Servidor && d8Pensionista &&
      d8Servidor.competence !==
      d8Pensionista.competence) {
    throw Error("DOCUMENT_COMPETENCE_MISMATCH");
  }

  return {
    siga,
    d8Servidor,
    d8Pensionista,
    coverage: siga && d8Servidor && d8Pensionista
      ? "COMPLETE"
      : "PARTIAL"
  };
}

module.exports = {
  recognizePdf,
  collectDocuments
};