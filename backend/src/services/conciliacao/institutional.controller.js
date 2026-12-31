"use strict";

const {
  processUploads
} = require("./document.upload");

const {
  buildInstitutionalResponse
} = require("./institutional.response");

const INPUT_ERRORS = new Set([
  "DOCUMENT_COUNT_INVALID",
  "DOCUMENT_DUPLICATE",
  "D8_SEMANTIC_EQUIVALENCE_REVIEW",
  "DOCUMENT_REQUIRED",
  "DOCUMENT_MODEL_INVALID",
  "DOCUMENT_COMPETENCE_MISMATCH",
  "UPLOAD_BUFFER_REQUIRED",
  "PDF_INVALID_SIGNATURE",
  "PDF_TOO_LARGE",
  "PDF_EMPTY_TEXT",
  "PDF_EMPTY_PAGE",
  "UPLOAD_TOTAL_TOO_LARGE",
  "D8_HEADER",
  "D8_PAGE",
  "D8_EMPTY",
  "D8_ROW_FORMAT",
  "D8_TOTAL_MISMATCH",
  "D8_MIXED_SOURCE",
  "D8_FOOTER_CONFLICT",
  "D8_COMPETENCE",
  "D8_INVALID_AMOUNT"
]);

function parseCompetence(value) {
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value))
    throw Error("D8_COMPETENCIA_INVALIDA");
  return value.slice(5) + "/" + value.slice(0, 4);
}

function createSimulationHandler(
  db,
  processor = processUploads
) {
  return async function simulateHandler(req, res) {
    res.set("Cache-Control", "no-store");

    try {
      const result = await processor(
        db,
        req.files,
        { includeReviewContext: true,
          ...(req.query?.competencia ? { competence: parseCompetence(req.query.competencia) } : {}) }
      );

      return res.json({
        success: true,
        data: buildInstitutionalResponse(result)
      });
    } catch (error) {
      const nativeCode = /^D8_(?:ARQUIVO_VAZIO|LIMITE_EXCEDIDO|CODIFICACAO_INVALIDA|TERMINADOR_INVALIDO|COMPETENCIA_INVALIDA|LEIAUTE_INVALIDO|LARGURA_INVALIDA|CAMPO_INVALIDO_[a-z]+|NOME_VAZIO|UF_INVALIDA|TOTAL_FORA_DO_LIMITE)$/.test(error?.code || error?.message || "");
      const code = nativeCode ? (error.code || error.message) : INPUT_ERRORS.has(error?.message)
        ? error.message
        : "INSTITUTIONAL_SIMULATION_FAILED";

      return res.status(
        code === "INSTITUTIONAL_SIMULATION_FAILED"
          ? 500
          : 400
      ).json({
        success: false,
        code,
        ...(nativeCode && Number.isInteger(error.line) ? { line: error.line } : {}),
        message:
          "Nao foi possivel concluir a conciliacao."
      });
    }
  };
}

module.exports = {
  createSimulationHandler
};