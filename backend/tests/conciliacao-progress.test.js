"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(
  path.join(__dirname,
    "../src/services/conciliacao/lab.html"
  ),"utf8"
);

const model = html.match(
  /<script id="r3-model">([\s\S]*?)<\/script>/
);

const progress = html.match(
  /<script id="r31-model">([\s\S]*?)<\/script>/
);

const api = vm.runInNewContext(
  model[1] + "\n" + progress[1] +
  "\n({ReviewWorkbench,categoryProgress});"
);

let work;

beforeEach(() => {
  work = new api.ReviewWorkbench();
});

test("all category occurrences begin pending", () => {
  const [r] = api.categoryProgress(
    work,{UNIT_REVIEW:17}
  );

  expect(r.pending).toBe(17);
  expect(r.concluded).toBe(0);
  expect(r.progress).toBe(0);
});

test("acceptance and rejection are conclusive", () => {
  work.set("UNIT_REVIEW",1,"ACCEPTED");
  work.set("UNIT_REVIEW",2,"REJECTED");

  const [r] = api.categoryProgress(
    work,{UNIT_REVIEW:17}
  );

  expect(r.concluded).toBe(2);
  expect(r.reviewed).toBe(2);
});

test("waiting documentation is not conclusive", () => {
  work.set("UNIT_REVIEW",1,"WAITING_DOCUMENTS");

  const [r] = api.categoryProgress(
    work,{UNIT_REVIEW:17}
  );

  expect(r.reviewed).toBe(1);
  expect(r.concluded).toBe(0);
  expect(r.waiting).toBe(1);
});

test("unconfirmed identity requires further review", () => {
  work.set("UNIT_REVIEW",1,"IDENTITY_UNCONFIRMED");

  const [r] = api.categoryProgress(
    work,{UNIT_REVIEW:17}
  );

  expect(r.waiting).toBe(1);
  expect(r.concluded).toBe(0);
});

test("category progress remains independent", () => {
  work.set("UNIT_REVIEW",1,"ACCEPTED");

  const rows = api.categoryProgress(
    work,{
      UNIT_REVIEW:17,
      NEW_CANDIDATE:143
    }
  );

  expect(rows[0].reviewed).toBe(1);
  expect(rows[1].reviewed).toBe(0);
});

test("returning to pending recalculates progress", () => {
  work.set("UNIT_REVIEW",1,"ACCEPTED");
  work.set("UNIT_REVIEW",1,"PENDING");

  const [r] = api.categoryProgress(
    work,{UNIT_REVIEW:17}
  );

  expect(r.reviewed).toBe(0);
  expect(r.pending).toBe(17);
});

test("fully concluded category reaches full progress", () => {
  work.set("UNIT_REVIEW",1,"ACCEPTED");
  work.set("UNIT_REVIEW",2,"REJECTED");

  const [r] = api.categoryProgress(
    work,{UNIT_REVIEW:2}
  );

  expect(r.progress).toBe(1);
  expect(r.concluded).toBe(2);
});

test("rejects invalid category totals", () => {
  expect(() =>
    api.categoryProgress(work,{UNIT_REVIEW:-1})
  ).toThrow("INVALID_CATEGORY_TOTAL");
});

test("progress calculation does not change decisions", () => {
  work.set("UNIT_REVIEW",1,"ACCEPTED","Checked");

  api.categoryProgress(work,{UNIT_REVIEW:17});

  expect(work.get("UNIT_REVIEW",1).note)
    .toBe("Checked");
});

test("handles categories without occurrences", () => {
  const [r] = api.categoryProgress(
    work,{UNIT_REVIEW:0}
  );

  expect(r.progress).toBe(0);
  expect(r.pending).toBe(0);
});
