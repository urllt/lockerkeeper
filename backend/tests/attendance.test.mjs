// Unit tests for the answer rules. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { checkAnswer } = require("../pb_hooks/lib/attendance.js");

const start = "2026-12-03 19:00:00.000Z";
const deadline = "2026-12-02 19:00:00.000Z";
const before = new Date("2026-12-02T10:00:00Z").getTime();
const after = new Date("2026-12-02T20:00:00Z").getTime();
const base = { isCoach: false, isSelf: true, now: before, deadline, start };

test("a reason is optional for yes, required for maybe and no", () => {
  assert.equal(checkAnswer({ ...base, status: "yes", reason: "" }), null);
  assert.match(checkAnswer({ ...base, status: "maybe", reason: " " }), /Grund/);
  assert.match(checkAnswer({ ...base, status: "no", reason: "" }), /Grund/);
  assert.equal(checkAnswer({ ...base, status: "no", reason: "Krank" }), null);
  assert.match(checkAnswer({ ...base, status: "later", reason: "x" }), /Ungültig/);
});

test("after the deadline only the coach can answer", () => {
  assert.match(checkAnswer({ ...base, now: after, status: "yes" }), /Antwortfrist/);
  assert.equal(checkAnswer({ ...base, now: after, isCoach: true, status: "yes" }), null);
});

test("without a deadline the start time is the limit", () => {
  const later = new Date("2026-12-03T19:30:00Z").getTime();
  assert.equal(checkAnswer({ ...base, deadline: "", now: after, status: "yes" }), null);
  assert.match(checkAnswer({ ...base, deadline: "", now: later, status: "yes" }), /Antwortfrist/);
});

test("the coach answering for somebody else doesn't need a reason", () => {
  assert.equal(checkAnswer({ ...base, isSelf: false, isCoach: true, status: "no", reason: "" }), null);
  assert.equal(checkAnswer({ ...base, isSelf: false, isCoach: true, status: "maybe", reason: "" }), null);
  assert.match(checkAnswer({ ...base, isSelf: true, isCoach: true, status: "no", reason: "" }), /Grund/);
});

test("members only answer for themselves, the coach for everybody", () => {
  assert.match(checkAnswer({ ...base, isSelf: false, status: "yes" }), /selbst/);
  assert.equal(checkAnswer({ ...base, isSelf: false, isCoach: true, status: "no", reason: "verletzt" }), null);
});
