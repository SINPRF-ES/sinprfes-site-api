"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const { simulate } = require("./simulation");

function summarize(result) {
  if (result.mode !== "SIMULATION" ||
      result.persistence !== "NONE") {
    throw Error("INVALID_SIMULATION_RESULT");
  }

  const counts = {};

  for (const [key, value] of Object.entries(result.counts)) {
    if (!/^[A-Z][A-Z0-9_]*$/.test(key) ||
        !Number.isSafeInteger(value) ||
        value < 0) {
      throw Error("INVALID_ALERT_COUNT");
    }

    counts[key] = value;
  }

  const sources = {};

  for (const key of [
    "cadastro", "siga", "d8Servidor", "d8Pensionista"
  ]) {
    const n = result.sources[key];

    if (!Number.isSafeInteger(n) || n < 0)
      throw Error("INVALID_SOURCE_COUNT");

    sources[key] = n;
  }

  return {
    mode: "SIMULATION",
    persistence: "NONE",
    competence: result.competence,
    sources,
    totalAlerts: Object.values(counts)
      .reduce((a,b) => a+b, 0),
    counts,
    capabilities: {
      apply: false,
      persist: false
    }
  };
}

function createLabServer(runSimulation) {
  if (typeof runSimulation !== "function")
    throw Error("SIMULATION_CALLBACK_REQUIRED");

  const html = fs.readFileSync(
    path.join(__dirname, "lab.html"), "utf8"
  );

  let latest = null;

  return http.createServer((req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");

    const json = (status, body) => {
      res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8"
      });
      res.end(JSON.stringify(body));
    };

    const url = new URL(req.url, "http://127.0.0.1");

    if (req.method === "GET" &&
        url.pathname === "/conciliacao/revisar") {

      if (!latest?.reviewContext) {
        return json(409, {
          error: "SIMULATION_REQUIRED"
        });
      }

      try {
        const category =
          url.searchParams.get("categoria");

        const review = require("./review")
          .buildReview(
            latest,
            latest.reviewContext,
            category
          );

        return json(200, review);
      } catch {
        return json(400, {
          error: "REVIEW_FAILED"
        });
      }
    }

    if (req.method === "GET" && url.pathname === "/") {
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8"
      });
      return res.end(html);
    }

    if (req.method !== "POST" ||
        req.url !== "/conciliacao/simular") {
      return json(404, { error: "NOT_FOUND" });
    }

    if (req.headers["transfer-encoding"] ||
        Number(req.headers["content-length"] || 0) !== 0) {
      return json(400, { error: "BODY_NOT_ALLOWED" });
    }

    try {
      latest = null;
      const result = runSimulation();
      const summary = summarize(result);
      latest = result;
      return json(200, summary);
    } catch {
      return json(422, {
        error: "SIMULATION_FAILED"
      });
    }
  });
}

if (require.main === module) {
  const root = process.env.CONCILIACAO_DOCS;

  if (!root)
    throw Error("DOCUMENT_DIRECTORY_REQUIRED");

  const file = name => path.join(root, name);

  const server = createLabServer(() => simulate({
    sigaPath: file("SIGA.pdf"),
    d8ServidorPath: file("D8 - 11-2026.pdf"),
    d8PensionistaPath: file("D8 -11-2026 -pensionista.pdf"),
    cadastroCsv: fs.readFileSync(
      file("sinprfes-cadastro-20261209T204747Z.csv"),
      "utf8"
    )
  }, { includeReviewContext: true }));

  server.listen(18765, "127.0.0.1", () => {
    console.log("LAB=http://127.0.0.1:18765");
    console.log("MODE=SIMULATION");
    console.log("PERSISTENCE=NONE");
  });
}

module.exports = {
  summarize,
  createLabServer
};
