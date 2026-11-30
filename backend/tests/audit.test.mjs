// Unit tests for the change log texts. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { describe } = require("../pb_hooks/lib/audit.js");

const names = { "members/m1": "Alex", "duty_types/t1": "Trikots", "duty_types/t2": "Leibchen", "team_roles/r1": "Kapitän:in" };
const nameOf = (col, id) => names[`${col}/${id}`] ?? "(gelöscht)";

test("tick and untick", () => {
  const check = { team: "x", member: "m1", duty_type: "t1", round: 2, done_at: "2026-11-30 10:00:00.000Z" };
  assert.equal(describe({ collection: "duty_checks", action: "create", after: check, nameOf }).summary, "Haken gesetzt: Alex – Trikots 2");
  assert.equal(describe({ collection: "duty_checks", action: "delete", before: check, nameOf }).summary, "Haken entfernt: Alex – Trikots 2");
});

test("member update lists only changed fields, with names instead of ids", () => {
  const before = { name: "Alex", active: true, excluded_duty_types: [], roles: [], sort: 1, updated: "a" };
  const after = { name: "Alex", active: false, excluded_duty_types: ["t1", "t2"], roles: ["r1"], sort: 1, updated: "b" };
  const r = describe({ collection: "members", action: "update", before, after, nameOf });
  assert.equal(r.summary, "Mitglied geändert: Alex");
  assert.deepEqual(r.changes, [
    { field: "active", label: "Aktiv", from: "ja", to: "nein" },
    { field: "excluded_duty_types", label: "Ausgeschlossen von", from: "", to: "Trikots, Leibchen" },
    { field: "roles", label: "Rollen", from: "", to: "Kapitän:in" },
  ]);
});

test("updates without visible change are not logged", () => {
  const v = { name: "A", updated: "1" };
  assert.equal(describe({ collection: "members", action: "update", before: v, after: { ...v, updated: "2" }, nameOf }), null);
});

test("new team link is described without revealing the key", () => {
  const r = describe({ collection: "teams", action: "update", before: { name: "T", public_key: "old" }, after: { name: "T", public_key: "new" }, nameOf });
  assert.equal(r.summary, "Neuer Team-Link erzeugt (alter Link ungültig)");
  assert.equal(JSON.stringify(r).includes("new"), false);
});

test("events show title and date", () => {
  const r = describe({ collection: "events", action: "create", after: { title: "Heimspiel", start: "2026-12-05 17:00:00.000Z", kind: "game", home: true }, nameOf });
  assert.equal(r.summary, "Termin hinzugefügt: Heimspiel (2026-12-05)");
  assert.ok(r.changes.some((c) => c.label === "Art" && c.to === "Spiel"));
});
