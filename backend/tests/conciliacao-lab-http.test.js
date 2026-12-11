"use strict";

const { summarize, createLabServer } =
  require("../src/services/conciliacao/lab.http");

function fixture() {
  return {
    mode: "SIMULATION",
    persistence: "NONE",
    competence: "11/2026",
    sources: {
      cadastro: 1,
      siga: 1,
      d8Servidor: 1,
      d8Pensionista: 1
    },
    counts: { NEW_CANDIDATE: 1 },
    alerts: [{
      cpf: "00000000000",
      nome: "SYNTHETIC"
    }]
  };
}

test("returns aggregate results without individual alerts", () => {
  const result = summarize(fixture());

  expect(result.totalAlerts).toBe(1);
  expect(result.alerts).toBeUndefined();
  expect(JSON.stringify(result))
    .not.toContain("00000000000");
});

test("rejects non-simulation modes", () => {
  expect(() => summarize({
    ...fixture(), mode: "APPLY"
  })).toThrow("INVALID_SIMULATION_RESULT");
});

test("rejects invalid alert counts", () => {
  expect(() => summarize({
    ...fixture(), counts: { TEST: -1 }
  })).toThrow("INVALID_ALERT_COUNT");
});

async function withServer(run, callback) {
  const server = createLabServer(run);

  await new Promise((resolve,reject) => {
    server.once("error",reject);
    server.listen(0,"127.0.0.1",resolve);
  });

  try {
    await callback(
      "http://127.0.0.1:"+server.address().port
    );
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

test("serves the laboratory interface", async () => {
  await withServer(fixture, async url => {
    const response = await fetch(url);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("Executar");
  });
});

test("executes HTTP simulation", async () => {
  await withServer(fixture, async url => {
    const response = await fetch(
      url+"/conciliacao/simular",
      { method: "POST" }
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.mode).toBe("SIMULATION");
    expect(body.persistence).toBe("NONE");
  });
});

test("returns controlled processing failure", async () => {
  await withServer(() => {
    throw Error("SYNTHETIC_INTERNAL_ERROR");
  }, async url => {
    const response = await fetch(
      url+"/conciliacao/simular",
      { method: "POST" }
    );

    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
      error: "SIMULATION_FAILED"
    });
  });
});
