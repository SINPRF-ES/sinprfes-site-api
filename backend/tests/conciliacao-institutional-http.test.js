"use strict";

const express = require("express");
const fs = require("node:fs");
const path = require("node:path");

const {
  createConciliacaoRouter
} = require("../src/services/conciliacao/institutional.router");

const {
  parseCadastroCsv
} = require("../src/services/conciliacao/cadastro.csv");

const {
  simulate
} = require("../src/services/conciliacao/simulation");

jest.setTimeout(120000);

const dir = process.env.CONCILIACAO_DOCS;

const hasDocuments = Boolean(dir);

const realTest = hasDocuments ? test : test.skip;

function fixture() {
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
    }
  };
}

async function withServer(options, callback) {
  const app = express();

  const authenticate = (req, res, next) => {
    if (req.get("x-lab-user") !== "synthetic") {
      return res.status(401).json({
        success: false
      });
    }

    next();
  };

  const authorize = (req, res, next) => {
    if (req.get("x-lab-permission") !== "allowed") {
      return res.status(403).json({
        success: false
      });
    }

    next();
  };

  app.use(
    "/api/filiados/conciliacao",
    createConciliacaoRouter({
      authenticate,
      authorize,
      ...options
    })
  );

  const server = await new Promise((resolve,reject) => {
    const instance = app.listen(
      0,
      "127.0.0.1",
      () => resolve(instance)
    );

    instance.once("error", reject);
  });

  try {
    const base =
      "http://127.0.0.1:" + server.address().port;

    await callback(
      base + "/api/filiados/conciliacao/simular"
    );
  } finally {
    await new Promise(resolve =>
      server.close(resolve)
    );
  }
}

function headers() {
  return {
    "x-lab-user": "synthetic",
    "x-lab-permission": "allowed"
  };
}

function syntheticForm(count = 2) {
  const form = new FormData();

  for (let i = 0; i < count; i++) {
    form.append(
      "documents",
      new Blob(
        ["%PDF-1.7\nSYNTHETIC"],
        { type: "application/pdf" }
      ),
      "synthetic-" + i + ".pdf"
    );
  }

  return form;
}

function realForm(names) {
  const form = new FormData();

  names.forEach((name,index) => {
    form.append(
      "documents",
      new Blob(
        [fs.readFileSync(path.join(dir,name))],
        { type: "application/pdf" }
      ),
      "document-" + index + ".pdf"
    );
  });

  return form;
}

function assertSimulation(data) {
  expect(data.mode).toBe("SIMULATION");
  expect(data.persistence).toBe("NONE");

  expect(data.capabilities).toEqual({
    apply: false,
    persist: false,
    exportPersonalData: false
  });

  expect(data).not.toHaveProperty("alerts");
  expect(data).not.toHaveProperty("reviewContext");

  const reviewed = Object.values(data.reviews)
    .reduce((sum,review) =>
      sum + review.rows.length, 0);

  expect(reviewed).toBe(data.totalAlerts);
}

test("HTTP multipart forwards the received PDF buffers", async () => {
  const processor = jest.fn()
    .mockResolvedValue(fixture());

  await withServer(
    { db: {}, processor },
    async url => {
      const response = await fetch(url, {
        method: "POST",
        headers: headers(),
        body: syntheticForm()
      });

      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control"))
        .toBe("no-store");

      const body = await response.json();

      expect(body.success).toBe(true);
      assertSimulation(body.data);

      expect(processor).toHaveBeenCalledTimes(1);

      const files = processor.mock.calls[0][1];

      expect(files).toHaveLength(2);
      expect(Buffer.isBuffer(files[0].buffer))
        .toBe(true);
    }
  );
});

test("HTTP accepts three document parts", async () => {
  const processor = jest.fn()
    .mockResolvedValue(fixture());

  await withServer(
    { db: {}, processor },
    async url => {
      const response = await fetch(url, {
        method: "POST",
        headers: headers(),
        body: syntheticForm(3)
      });

      expect(response.status).toBe(200);
      expect(processor.mock.calls[0][1])
        .toHaveLength(3);
    }
  );
});

test("HTTP requires a laboratory authenticated user", async () => {
  const processor = jest.fn();

  await withServer(
    { db: {}, processor },
    async url => {
      const response = await fetch(url, {
        method: "POST",
        body: syntheticForm()
      });

      expect(response.status).toBe(401);
      expect(processor).not.toHaveBeenCalled();
    }
  );
});

test("HTTP requires the laboratory management permission", async () => {
  const processor = jest.fn();

  await withServer(
    { db: {}, processor },
    async url => {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "x-lab-user": "synthetic"
        },
        body: syntheticForm()
      });

      expect(response.status).toBe(403);
      expect(processor).not.toHaveBeenCalled();
    }
  );
});

test("HTTP rejects a fourth document", async () => {
  const processor = jest.fn();

  await withServer(
    { db: {}, processor },
    async url => {
      const response = await fetch(url, {
        method: "POST",
        headers: headers(),
        body: syntheticForm(4)
      });

      expect(response.status).toBe(400);
      expect(processor).not.toHaveBeenCalled();
    }
  );
});

test("HTTP reports a known documentary failure", async () => {
  const processor = jest.fn().mockRejectedValue(
    Error("DOCUMENT_DUPLICATE")
  );

  await withServer(
    { db: {}, processor },
    async url => {
      const response = await fetch(url, {
        method: "POST",
        headers: headers(),
        body: syntheticForm()
      });

      expect(response.status).toBe(400);
      expect(await response.json())
        .toMatchObject({
          success: false,
          code: "DOCUMENT_DUPLICATE"
        });
    }
  );
});

function realCadastro() {
  const csv = fs.readFileSync(
    path.join(
      dir,
      "sinprfes-cadastro-20261209T204747Z.csv"
    ),
    "utf8"
  );

  const rows = parseCadastroCsv(csv);

  return { csv, rows };
}

function database(rows) {
  return {
    query: jest.fn().mockImplementation(
      async sql => {
        if (!/^\s*SELECT\b/i.test(sql)) {
          throw Error("LAB_SELECT_REQUIRED");
        }

        return { rows };
      }
    )
  };
}

realTest("real HTTP pipeline preserves complete homologation", async () => {
  const { csv, rows } = realCadastro();
  const before = JSON.stringify(rows);

  const db = database(rows);

  const legacy = simulate({
    sigaPath: path.join(dir,"SIGA.pdf"),
    d8ServidorPath: path.join(dir,"D8 - 11-2026.pdf"),
    d8PensionistaPath: path.join(
      dir,
      "D8 -11-2026 -pensionista.pdf"
    ),
    cadastroCsv: csv
  });

  await withServer({ db }, async url => {
    const response = await fetch(url, {
      method: "POST",
      headers: headers(),
      body: realForm([
        "D8 -11-2026 -pensionista.pdf",
        "SIGA.pdf",
        "D8 - 11-2026.pdf"
      ])
    });

    expect(response.status).toBe(200);

    const { data } = await response.json();

    assertSimulation(data);

    expect(data.coverage).toBe("COMPLETE");
    expect(data.totalAlerts).toBe(335);
    expect(data.counts).toEqual(legacy.counts);

    expect(data.sources).toEqual({
      cadastro: 544,
      siga: 649,
      d8Servidor: 435,
      d8Pensionista: 4
    });

    expect(db.query).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(rows)).toBe(before);
  });
});

realTest("real HTTP pipeline preserves partial homologation", async () => {
  const { rows } = realCadastro();

  const db = database(rows);

  await withServer({ db }, async url => {
    const response = await fetch(url, {
      method: "POST",
      headers: headers(),
      body: realForm([
        "D8 - 11-2026.pdf",
        "SIGA.pdf"
      ])
    });

    expect(response.status).toBe(200);

    const { data } = await response.json();

    assertSimulation(data);

    expect(data.coverage).toBe("PARTIAL");
    expect(data.totalAlerts).toBe(304);

    expect(data.sources.d8Pensionista)
      .toBeNull();

    expect(data.missingSources)
      .toEqual(["D8_PENSIONISTA"]);

    expect(data.counts)
      .not.toHaveProperty("MEMBER_ABSENT_D8");

    expect(data.counts)
      .not.toHaveProperty(
        "CADASTRO_UNMATCHED_REVIEW"
      );

    expect(db.query).toHaveBeenCalledTimes(1);
  });
});

test("institutional page inline scripts are syntactically valid", () => {
  const vm = require("node:vm");

  const html = fs.readFileSync(
    path.resolve(
      __dirname,
      "../../site/public/conciliacao-institucional.html"
    ),
    "utf8"
  );

  const scripts = [
    ...html.matchAll(
      /<script\b[^>]*>([\s\S]*?)<\/script>/gi
    )
  ];

  expect(scripts.length).toBeGreaterThan(0);

  for (const script of scripts) {
    expect(() => new vm.Script(script[1]))
      .not.toThrow();
  }
});

const flexibleCases = [
  ["SIGA", ["SIGA.pdf"], ["D8_SERVIDOR", "D8_PENSIONISTA"]],
  ["D8_SERVIDOR", ["D8 - 11-2026.pdf"], ["SIGA", "D8_PENSIONISTA"]],
  ["D8_PENSIONISTA", ["D8 -11-2026 -pensionista.pdf"], ["SIGA", "D8_SERVIDOR"]],
  ["SIGA+D8_SERVIDOR", ["SIGA.pdf", "D8 - 11-2026.pdf"], ["D8_PENSIONISTA"]],
  ["SIGA+D8_PENSIONISTA", ["SIGA.pdf", "D8 -11-2026 -pensionista.pdf"], ["D8_SERVIDOR"]],
  ["D8_SERVIDOR+D8_PENSIONISTA", ["D8 - 11-2026.pdf", "D8 -11-2026 -pensionista.pdf"], ["SIGA"]],
  ["COMPLETE", ["SIGA.pdf", "D8 - 11-2026.pdf", "D8 -11-2026 -pensionista.pdf"], []]
];
realTest.each(flexibleCases)("flexible real HTTP: %s", async (label, names, missing) => {
  const {rows} = realCadastro();
  const before = JSON.stringify(rows);
  const db = database(rows);
  await withServer({db}, async url => {
    const res = await fetch(url, {method:"POST", headers:headers(), body:realForm(names)});
    expect(res.status).toBe(200);
    const {data} = await res.json();
    assertSimulation(data);
    expect(data.missingSources).toEqual(missing);
    expect(data.coverage).toBe(missing.length ? "PARTIAL" : "COMPLETE");
    for (const [model,key,n] of [["SIGA","siga",649],["D8_SERVIDOR","d8Servidor",435],["D8_PENSIONISTA","d8Pensionista",4]]) {
      expect(data.sources[key]).toBe(missing.includes(model) ? null : n);
    }
    expect(data.competence).toBe(label === "SIGA" ? null : "11/2026");
    for (const code of data.suppressedCategories) expect(data.counts).not.toHaveProperty(code);
    if (missing.length) expect(data.counts).not.toHaveProperty("CADASTRO_UNMATCHED_REVIEW");
    if (missing.includes("SIGA")) for (const code of ["D8_SERVER_ABSENT_SIGA","UNIT_REVIEW","FUNCTIONAL_STATUS_REVIEW","UNMAPPED_UNIT","NO_ACTIVE_FUNCTIONAL_LINK","MULTIPLE_FUNCTIONAL_LINKS","PENSION_ORIGINATOR_REVIEW"]) expect(data.counts).not.toHaveProperty(code);
    if (missing.includes("D8_SERVIDOR") || missing.includes("D8_PENSIONISTA")) expect(data.counts).not.toHaveProperty("MEMBER_ABSENT_D8");
    if (label === "COMPLETE") expect(data.totalAlerts).toBe(335);
    if (label === "SIGA+D8_SERVIDOR") expect(data.totalAlerts).toBe(304);
    expect(db.query).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(rows)).toBe(before);
    console.log("FLEXIBLE_HTTP="+label+" ALERTS="+data.totalAlerts+" CATEGORIES="+Object.keys(data.counts).length);
  });
});
