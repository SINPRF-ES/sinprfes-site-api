"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(
  path.join(
    __dirname,
    "../src/services/conciliacao/lab.html"
  ), "utf8"
);

const model = html.match(
  /<script id="r3-model">([\s\S]*?)<\/script>/
);

if (!model) throw Error("R3_MODEL_NOT_FOUND");

const ReviewWorkbench = vm.runInNewContext(
  model[1] + "\nReviewWorkbench;"
);

let work;

beforeEach(() => {
  work = new ReviewWorkbench();
});

test("all occurrences start pending", () => {
  expect(work.summary(335).pending).toBe(335);
  expect(work.summary(335).reviewed).toBe(0);
});

test("records simulated administrative decision", () => {
  work.set("UNIT_REVIEW",1,"ACCEPTED","Checked");

  expect(work.get("UNIT_REVIEW",1).status)
    .toBe("ACCEPTED");

  expect(work.get("UNIT_REVIEW",1).note)
    .toBe("Checked");

  expect(work.summary(335).reviewed).toBe(1);
});

test("separates occurrences from different categories", () => {
  work.set("UNIT_REVIEW",1,"ACCEPTED");
  work.set("NEW_CANDIDATE",1,"REJECTED");

  expect(work.summary(335).reviewed).toBe(2);
});

test("replaces decision without increasing reviewed count", () => {
  work.set("UNIT_REVIEW",1,"ACCEPTED");
  work.set("UNIT_REVIEW",1,"WAITING_DOCUMENTS");

  const s = work.summary(335);

  expect(s.reviewed).toBe(1);
  expect(s.counts.ACCEPTED).toBe(0);
  expect(s.counts.WAITING_DOCUMENTS).toBe(1);
});

test("supports returning to pending", () => {
  work.set("UNIT_REVIEW",1,"ACCEPTED");
  work.set("UNIT_REVIEW",1,"PENDING");

  expect(work.summary(335).reviewed).toBe(0);
  expect(work.hasWork()).toBe(false);
});

test("rejects invalid administrative decisions", () => {
  expect(() =>
    work.set("UNIT_REVIEW",1,"APPLY")
  ).toThrow("INVALID_REVIEW_STATUS");
});

test("rejects invalid occurrence references", () => {
  expect(() =>
    work.set("UNIT_REVIEW",0,"ACCEPTED")
  ).toThrow("INVALID_OCCURRENCE");
});

test("clears decisions for next simulation", () => {
  work.set("UNIT_REVIEW",1,"IDENTITY_UNCONFIRMED");
  work.clear();

  expect(work.hasWork()).toBe(false);
  expect(work.summary(335).pending).toBe(335);
});

test("preserves temporary notes on pending items", () => {
  work.set("UNIT_REVIEW",1,"PENDING","Check later");

  expect(work.hasWork()).toBe(true);
  expect(work.summary(335).reviewed).toBe(0);
});

test("separate workbench instances do not share decisions", () => {
  work.set("UNIT_REVIEW",1,"ACCEPTED");

  const other = new ReviewWorkbench();

  expect(other.summary(335).reviewed).toBe(0);
});

test("all embedded browser scripts compile", () => {
  const scripts = [
    ...html.matchAll(
      /<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g
    )
  ];

  expect(scripts.length).toBeGreaterThanOrEqual(4);

  for (const script of scripts)
    expect(() => new vm.Script(script[1]))
      .not.toThrow();
});
