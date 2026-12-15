// Unit tests for the change log texts. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { describe } = require("../pb_hooks/lib/audit.js");

const names = { "members/m1": "Alex", "duty_types/t1": "Trikots", "duty_types/t2": "Leibchen" };
const nameOf = (col, id) => names[`${col}/${id}`] ?? "(gelöscht)";

test("tick and untick", () => {
  const check = { team: "x", member: "m1", duty_type: "t1", round: 2, done_at: "2026-11-30 10:00:00.000Z" };
  assert.equal(describe({ collection: "duty_checks", action: "create", after: check, nameOf }).summary, "Haken gesetzt: Alex – Trikots 2");
  assert.equal(describe({ collection: "duty_checks", action: "delete", before: check, nameOf }).summary, "Haken entfernt: Alex – Trikots 2");
  const kindOf = () => "list";
  assert.equal(describe({ collection: "duty_checks", action: "create", after: check, nameOf, kindOf }).summary, "Auf die Liste „Trikots“: Alex");
  assert.equal(describe({ collection: "duty_checks", action: "delete", before: check, nameOf, kindOf }).summary, "Von der Liste „Trikots“ gestrichen: Alex");
});

test("member update lists only changed fields, with names instead of ids", () => {
  const before = { name: "Alex", roles: ["player"], excluded_duty_types: [], updated: "a" };
  const after = { name: "Alex", roles: ["player", "treasurer"], excluded_duty_types: ["t1", "t2"], updated: "b" };
  const r = describe({ collection: "members", action: "update", before, after, nameOf });
  assert.equal(r.summary, "Mitglied geändert: Alex");
  assert.deepEqual(r.changes, [
    { field: "roles", label: "Rollen", from: "Spieler", to: "Spieler, Kassenwart" },
    { field: "excluded_duty_types", label: "Ausgeschlossen von", from: "", to: "Trikots, Leibchen" },
  ]);
});

test("updates without visible change are not logged", () => {
  const v = { name: "A", updated: "1" };
  assert.equal(describe({ collection: "members", action: "update", before: v, after: { ...v, updated: "2" }, nameOf }), null);
});

test("new team link is described without revealing the key", () => {
  const r = describe({ collection: "teams", action: "update", before: { name: "T", public_key: "old" }, after: { name: "T", public_key: "new" }, nameOf });
  assert.equal(r.summary, "Team-Code geändert (alter Link ungültig)");
  assert.equal(JSON.stringify(r).includes("new"), false);
});

test("events show title and date", () => {
  const r = describe({ collection: "events", action: "create", after: { title: "Heimspiel", start: "2026-12-05 17:00:00.000Z", kind: "game", home: true }, nameOf });
  assert.equal(r.summary, "Termin hinzugefügt: Heimspiel (2026-12-05)");
  assert.ok(r.changes.some((c) => c.label === "Art" && c.to === "Spiel"));
});

test("treasury entries are readable", () => {
  const names2 = { ...names, "penalties/p1": "Zu spät" };
  const nameOf2 = (col, id) => names2[`${col}/${id}`] ?? "(gelöscht)";
  const tx = { amount: 20, category: "contribution", description: "Beitrag Januar", member: "m1", contribution: "c1", date: "2026-12-01 10:00:00.000Z" };
  const r = describe({ collection: "transactions", action: "create", after: tx, nameOf: nameOf2 });
  assert.equal(r.summary, "Buchung hinzugefügt: +20,00 € Beitrag Januar (Alex)");
  assert.ok(r.changes.some((c) => c.label === "Art" && c.to === "Beitrag"));
  const out = describe({ collection: "transactions", action: "delete", before: { amount: -12.5, category: "expense", description: "Bälle" }, nameOf: nameOf2 });
  assert.equal(out.summary, "Buchung storniert: −12,50 € Bälle");
  const p = describe({ collection: "penalties", action: "create", after: { title: "Zu spät", amount: 2, member: "m1" }, nameOf: nameOf2 });
  assert.equal(p.summary, "Strafe hinzugefügt: Zu spät – Alex (2,00 €)");
});

test("non-monetary fines", () => {
  const before = { title: "Kuchen mitbringen", amount: 0, member: "m1", done_at: "" };
  const created = describe({ collection: "penalties", action: "create", after: before, nameOf });
  assert.equal(created.summary, "Strafe hinzugefügt: Kuchen mitbringen – Alex (Sachstrafe)");
  const done = describe({ collection: "penalties", action: "update", before, after: { ...before, done_at: "2026-12-01 12:00:00.000Z" }, nameOf });
  assert.equal(done.summary, "Strafe erledigt: Kuchen mitbringen – Alex");
  const type = describe({ collection: "penalty_types", action: "create", after: { name: "Kuchen", kind: "other", amount: 0 }, nameOf });
  assert.ok(type.changes.some((c) => c.label === "Art" && c.to === "Sachstrafe"));
});

test("account approval and permission changes", () => {
  const before = { name: "Lena", email: "lena@example.com", status: "pending", role: "player", tokenKey: "secret", verified: false };
  const approved = describe({ collection: "users", action: "update", before, after: { ...before, status: "approved", verified: true }, nameOf });
  assert.equal(approved.summary, "Konto freigegeben: Lena");
  assert.deepEqual(approved.changes, [{ field: "status", label: "Status", from: "wartet auf Freigabe", to: "freigegeben" }]);
  const promoted = describe({ collection: "users", action: "update", before: { ...before, status: "approved" }, after: { ...before, status: "approved", role: "treasurer" }, nameOf });
  assert.equal(promoted.summary, "Konto geändert: Lena");
  assert.equal(promoted.changes[0].to, "Kassenwart");
  assert.equal(JSON.stringify(promoted).includes("secret"), false);
});

test("event tasks: added, taken, given back, reassigned, removed", () => {
  const n = { ...names, "events/e1": "Heimspiel", "members/m2": "Bo" };
  const nameOf3 = (col, id) => n[`${col}/${id}`] ?? "(gelöscht)";
  const open = { team: "x", event: "e1", name: "Thekendienst", member: "" };
  const d = (action, before, after) => describe({ collection: "event_tasks", action, before, after, nameOf: nameOf3 }).summary;
  assert.equal(d("create", null, open), "Aufgabe hinzugefügt: Thekendienst bei „Heimspiel“");
  assert.equal(d("create", null, { ...open, member: "m1" }), "Aufgabe hinzugefügt: Thekendienst bei „Heimspiel“ – Alex");
  assert.equal(d("update", open, { ...open, member: "m1" }), "Aufgabe übernommen: Thekendienst bei „Heimspiel“ – Alex");
  assert.equal(d("update", { ...open, member: "m1" }, open), "Aufgabe wieder offen: Thekendienst bei „Heimspiel“ (war Alex)");
  assert.equal(d("update", { ...open, member: "m1" }, { ...open, member: "m2" }), "Aufgabe neu vergeben: Thekendienst bei „Heimspiel“ – Bo (war Alex)");
  assert.equal(d("update", open, { ...open, name: "Kasse" }), "Aufgabe geändert: Kasse bei „Heimspiel“");
  assert.equal(d("delete", { ...open, member: "m2" }, null), "Aufgabe entfernt: Thekendienst bei „Heimspiel“ – Bo");
});

test("guest players: added and removed with the event", () => {
  const nameOf2 = (col, id) => ({ "events/e1": "Training" })[`${col}/${id}`] ?? "(gelöscht)";
  const g = { team: "x", event: "e1", name: "Jonas (A-Jugend)", note: "" };
  const d = (action, before, after) => describe({ collection: "event_guests", action, before, after, nameOf: nameOf2 }).summary;
  assert.equal(d("create", null, g), "Gast eingetragen: Jonas (A-Jugend) bei „Training“");
  assert.equal(d("delete", g, null), "Gast entfernt: Jonas (A-Jugend) bei „Training“");
});
