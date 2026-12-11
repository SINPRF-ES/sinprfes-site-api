"use strict";
const assert = require("node:assert/strict");
const { pilotAllows, requirePilotAccess } = require("../src/services/conciliacao/pilot.access");
const enabled = { CONCILIACAO_ENABLED: "true", CONCILIACAO_ALLOWED_USER_IDS: "123" };

test("pilot disabled by default even for an identified account", () => {
  assert.equal(pilotAllows({ id: 123 }, {}), false);
  assert.equal(pilotAllows({ id: 123 }, { ...enabled, CONCILIACAO_ENABLED: "false" }), false);
  assert.equal(pilotAllows({ id: 123 }, { ...enabled, CONCILIACAO_ENABLED: "TRUE" }), false);
});
test("pilot permits only the exact authenticated ID", () => {
  assert.equal(pilotAllows({ id: 123 }, enabled), true);
  assert.equal(pilotAllows({ id: "123" }, enabled), true);
  assert.equal(pilotAllows({ id: 124, perfil_acesso: "ADMIN" }, enabled), false);
  assert.equal(pilotAllows(undefined, enabled), false);
  assert.equal(pilotAllows({ id: "0123" }, enabled), false);
});
test("invalid or multiple configured identities fail closed", () => {
  for (const id of [undefined, "", "*", "123,124", "123 124", "123\n124"]) {
    assert.equal(pilotAllows({ id: 123 }, { ...enabled, CONCILIACAO_ALLOWED_USER_IDS: id }), false);
  }
});
test("middleware denies before next and returns no-store", () => {
  const keys = Object.keys(enabled);
  const saved = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  try {
    Object.assign(process.env, enabled);
    const res = { set(k,v) { assert.equal(k,"Cache-Control"); assert.equal(v,"no-store"); return this; }, status(n) { assert.equal(n,403); return this; }, json(body) { assert.equal(body.success,false); return this; } };
    let calls = 0;
    requirePilotAccess({ user: { id: 124 }, body: { id: 123 } }, res, () => calls++);
    assert.equal(calls,0);
    requirePilotAccess({ user: { id: 123 } }, res, () => calls++);
    assert.equal(calls,1);
    process.env.CONCILIACAO_ENABLED = "false";
    requirePilotAccess({ user: { id: 123 } }, res, () => calls++);
    assert.equal(calls,1);
  } finally {
    for (const k of keys) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  }
});
