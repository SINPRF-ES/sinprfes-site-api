"use strict";

const {
  loadCadastro
} = require("./cadastro.institutional");

const {
  simulateDocuments
} = require("./documentary.simulation");

async function simulateInstitutional(
  db,
  paths,
  options = {}
) {
  if (!Array.isArray(paths) ||
      ![1, 2, 3].includes(paths.length)) {
    throw Error("DOCUMENT_COUNT_INVALID");
  }

  const cadastro = await loadCadastro(db);

  const result = simulateDocuments({
    cadastro,
    paths
  }, options);

  if (
    result.mode !== "SIMULATION" ||
    result.persistence !== "NONE" ||
    result.capabilities?.apply !== false ||
    result.capabilities?.persist !== false ||
    result.capabilities?.exportPersonalData !== false
  ) {
    throw Error("INSTITUTIONAL_SIMULATION_REQUIRED");
  }

  return {
    ...result,
    cadastroSource: "INSTITUTIONAL_POSTGRESQL"
  };
}

module.exports = {
  simulateInstitutional
};