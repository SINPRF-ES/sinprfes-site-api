"use strict";

const { buildReview } = require("./review");

function buildInstitutionalResponse(result) {
  if (
    result?.mode !== "SIMULATION" ||
    result.persistence !== "NONE" ||
    result.capabilities?.apply !== false ||
    result.capabilities?.persist !== false ||
    result.capabilities?.exportPersonalData !== false ||
    !result.reviewContext
  ) {
    throw Error("INSTITUTIONAL_RESPONSE_INVALID");
  }

  const reviews = Object.create(null);

  for (const [category, count] of Object.entries(result.counts)) {
    const review = buildReview(
      result,
      result.reviewContext,
      category
    );

    if (review.rows.length !== count) {
      throw Error("INSTITUTIONAL_REVIEW_COUNT_INVALID");
    }

    reviews[category] = review;
  }

  return {
    mode: "SIMULATION",
    persistence: "NONE",
    cadastroSource: result.cadastroSource,
    competence: result.competence,
    coverage: result.coverage,
    sigaSha256: /^[0-9a-f]{64}$/.test(result.documents?.siga?.sha256 ?? "") ? result.documents.siga.sha256 : null,
    sources: result.sources,
    missingSources: result.missingSources,
    suppressedCategories: result.suppressedCategories,
    counts: result.counts,
    totalAlerts: result.alerts.length,
    capabilities: {
      apply: false,
      persist: false,
      exportPersonalData: false
    },
    reviews
  };
}

module.exports = {
  buildInstitutionalResponse
};