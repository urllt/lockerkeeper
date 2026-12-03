import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

process.env.TZ = "Europe/Berlin";
const require = createRequire(import.meta.url);
const { covers, reasonText } = require("../pb_hooks/lib/absences.js");

test("an absence covers whole days (local time)", () => {
  const a = { from: "2026-12-10 00:00:00.000Z", to: "2026-12-12 00:00:00.000Z" };
  assert.equal(covers(a, "2026-12-10 19:00:00.000Z"), true); // 20:00 Berlin
  assert.equal(covers(a, "2026-12-12 22:30:00.000Z"), true); // 23:30 Berlin, still the 12th
  assert.equal(covers(a, "2026-12-12 23:30:00.000Z"), false); // 00:30 on the 13th
  assert.equal(covers(a, "2026-12-09 19:00:00.000Z"), false);
});

test("reason text", () => {
  assert.equal(reasonText({ kind: "injured", note: "Bänderriss" }), "Verletzt: Bänderriss");
  assert.equal(reasonText({ kind: "away", note: "" }), "Abwesend");
});
