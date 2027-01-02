"use strict";

// R1: document metadata only. Raw rows and export require a separate,
// explicitly authorized and audited contract. No database reads or writes.
function parseOptions(query = {}) {
  const result = {};
  if (query.competencia !== undefined) {
    if (typeof query.competencia !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(query.competencia))
      throw Error("INVALID_COMPETENCE");
    result.competence = query.competencia.slice(5) + "/" + query.competencia.slice(0,4);
  }
  if (query.referencia !== undefined) {
    const date = query.referencia;
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date))
      throw Error("INVALID_REFERENCE");
    const parsed = new Date(date + "T00:00:00Z");
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0,10) !== date)
      throw Error("INVALID_REFERENCE");
    result.referenceDate = date;
  }
  return result;
}

function describe(doc, referenceDate) {
  const siga = doc.model === "SIGA";
  return {
    model: doc.model,
    format: doc.document.format || "PDF",
    competence: siga ? null : doc.competence,
    referenceDate: siga ? referenceDate || null : null,
    records: doc.rows.length,
    totalCentavos: siga ? null : doc.totalCentavos,
    // Schema only, never values from individual rows.
    fields: Array.from(new Set(doc.rows.flatMap(row =>
      Object.keys(row).filter(key => key !== "native").concat(
        Object.keys(row.native || {}).map(key => "native." + key)
      )
    ))).sort()
  };
}

function describeSources(docs, source, options) {
  const competence = source.d8Servidor?.competence || source.d8Pensionista?.competence || null;
  return {
    mode: "DOCUMENT_INSPECTION",
    persistence: "NONE",
    competence: competence ? competence.slice(3) + "-" + competence.slice(0,2) : null,
    coverage: source.coverage,
    documents: docs.map(doc => describe(doc, options.referenceDate)),
    capabilities: { queryRows: false, exportPersonalData: false, apply: false, persist: false }
  };
}

async function inspectUploads(files, query) {
  const options = parseOptions(query);
  const { withUploadPaths } = require("./document.upload");
  const { collectDocuments, recognizeDocument } = require("./documents");
  return withUploadPaths(files, options, paths => {
    const ordered = [];
    const source = collectDocuments(paths, {
      ...options,
      recognize: path => {
        const doc = recognizeDocument(path, options);
        ordered.push(doc);
        return doc;
      }
    });
    return describeSources(ordered, source, options);
  });
}

async function inspectHandler(req,res) {
  res.set("Cache-Control","no-store");
  try {
    return res.json({success:true, data:await inspectUploads(req.files, req.query)});
  } catch (error) {
    const code = error?.code || error?.message || "";
    // No filename, row data, stack trace or parser diagnostics in response.
    const invalid = /^(?:INVALID_(?:COMPETENCE|REFERENCE)|D8_[A-Za-z0-9_]+|PDF_[A-Z_]+|DOCUMENT_[A-Z_]+|SIGA_[A-Z_]+|UPLOAD_[A-Z_]+)$/.test(code);
    return res.status(invalid ? 400 : 500).json({
      success:false,
      code:invalid ? "BASE_DOCUMENT_INVALID" : "BASE_INSPECTION_FAILED"
    });
  }
}

module.exports = {parseOptions, describeSources, inspectUploads, inspectHandler};
