"use strict";

const fs = require("node:fs");
const path = require("node:path");

const {
  buildInstitutionalResponse
} = require("../src/services/conciliacao/institutional.response");

const {
  createSimulationHandler
} = require("../src/services/conciliacao/institutional.controller");

function fixture(overrides = {}) {
  return {
    mode: "SIMULATION",
    persistence: "NONE",
    cadastroSource: "INSTITUTIONAL_POSTGRESQL",
    competence: "11/2026",
    coverage: "PARTIAL",
    sources: {
      cadastro: 1,
      siga: 1,
      d8Servidor: 1,
      d8Pensionista: null
    },
    missingSources: ["D8_PENSIONISTA"],
    suppressedCategories: [
      "MEMBER_ABSENT_D8",
      "CADASTRO_UNMATCHED_REVIEW"
    ],
    counts: {},
    alerts: [],
    capabilities: {
      apply: false,
      persist: false,
      exportPersonalData: false
    },
    reviewContext: {
      records: new Map(),
      proposals: new Map()
    },
    ...overrides
  };
}

function responseMock() {
  const res = {
    set: jest.fn(),
    status: jest.fn(),
    json: jest.fn()
  };

  res.status.mockReturnValue(res);
  return res;
}

test("returns an institutional simulation response", () => {
  const result = buildInstitutionalResponse(fixture());

  expect(result).toMatchObject({
    mode: "SIMULATION",
    persistence: "NONE",
    coverage: "PARTIAL",
    totalAlerts: 0
  });
});

test("does not expose raw review context or alerts", () => {
  const result = buildInstitutionalResponse(fixture());

  expect(result).not.toHaveProperty("reviewContext");
  expect(result).not.toHaveProperty("alerts");
});

test("requires simulation mode", () => {
  expect(() => buildInstitutionalResponse(
    fixture({ mode: "INVALID" })
  )).toThrow("INSTITUTIONAL_RESPONSE_INVALID");
});

test("requires no persistence", () => {
  expect(() => buildInstitutionalResponse(
    fixture({ persistence: "INVALID" })
  )).toThrow("INSTITUTIONAL_RESPONSE_INVALID");
});

test("preserves blocked capabilities", () => {
  expect(buildInstitutionalResponse(fixture())
    .capabilities).toEqual({
      apply: false,
      persist: false,
      exportPersonalData: false
    });
});

test("builds masked individual review rows", () => {
  const result = fixture({
    counts: { CPF_COMPLETION_CANDIDATE: 1 },
    alerts: [{
      code: "CPF_COMPLETION_CANDIDATE",
      recordId: null,
      cpf: "12345678909",
      after: "12345678909"
    }]
  });

  const response = buildInstitutionalResponse(result);

  const row =
    response.reviews.CPF_COMPLETION_CANDIDATE.rows[0];

  expect(row.after).toBe("***.***.***-09");

  expect(JSON.stringify(response))
    .not.toContain("12345678909");
});

test("rejects inconsistent review counts", () => {
  expect(() => buildInstitutionalResponse(fixture({
    counts: { UNIT_REVIEW: 1 }
  }))).toThrow(
    "INSTITUTIONAL_REVIEW_COUNT_INVALID"
  );
});

test("controller forwards documents to the processor", async () => {
  const db = {};
  const files = [{ buffer: Buffer.from("%PDF-") }];
  const processor = jest.fn()
    .mockResolvedValue(fixture());

  const res = responseMock();

  await createSimulationHandler(db, processor)(
    { files },
    res
  );

  expect(processor).toHaveBeenCalledWith(
    db,
    files,
    { includeReviewContext: true }
  );

  expect(res.set).toHaveBeenCalledWith(
    "Cache-Control",
    "no-store"
  );

  expect(res.json).toHaveBeenCalledWith(
    expect.objectContaining({
      success: true
    })
  );
});

test("controller returns a known documentary error", async () => {
  const processor = jest.fn().mockRejectedValue(
    Error("DOCUMENT_DUPLICATE")
  );

  const res = responseMock();

  await createSimulationHandler({}, processor)(
    { files: [] },
    res
  );

  expect(res.status).toHaveBeenCalledWith(400);
  expect(res.json).toHaveBeenCalledWith(
    expect.objectContaining({
      success: false,
      code: "DOCUMENT_DUPLICATE"
    })
  );
});

test("controller returns a generic processing error", async () => {
  const processor = jest.fn().mockRejectedValue(
    Error("SYNTHETIC_INTERNAL_ERROR")
  );

  const res = responseMock();

  await createSimulationHandler({}, processor)(
    { files: [] },
    res
  );

  expect(res.status).toHaveBeenCalledWith(500);

  expect(JSON.stringify(res.json.mock.calls))
    .not.toContain("SYNTHETIC_INTERNAL_ERROR");
});

const html = fs.readFileSync(
  path.resolve(
    __dirname,
    "../../site/public/conciliacao-institucional.html"
  ),
  "utf8"
);

test("institutional interface receives uploaded documents", () => {
  expect(html).toContain('id="documents"');
  expect(html).toContain('id="document-drop"');
  expect(html).toContain('form.append("documents", file)');
});

test("institutional interface uses the new endpoint", () => {
  expect(html).toContain(
    "/api/filiados/conciliacao/simular"
  );

  expect(html).not.toContain(
    'fetch("/conciliacao/simular"'
  );
});

test("preserves the administrative workbench", () => {
  expect(html).toContain("class ReviewWorkbench");
  expect(html).toContain("function categoryProgress");
  expect(html).toContain("WAITING_DOCUMENTS");
  expect(html).toContain("IDENTITY_UNCONFIRMED");
});

test("review uses the current simulation response", () => {
  expect(html).toContain(
    "result?.reviews?.[code]"
  );
});

test("interface displays partial documentary coverage", () => {
  expect(html).toContain(
    "Cobertura parcial:"
  );

  expect(html).toContain(
    "Nao fornecido"
  );
});