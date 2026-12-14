import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { queryProblem, redactAbsence } = require("../pb_hooks/lib/privacy.js");

const pub = (collection, filter, sort = "") => queryProblem({ collection, filter, sort, isPublic: true, mayReadHealth: false });
const player = (collection, filter, sort = "") => queryProblem({ collection, filter, sort, isPublic: false, mayReadHealth: false });
const betreuer = (collection, filter) => queryProblem({ collection, filter, sort: "", isPublic: false, mayReadHealth: true });

test("public link: what the app itself asks for is allowed", () => {
  assert.equal(pub("members", 'team = "abc"'), "");
  assert.equal(pub("duty_types", 'team = "abc"', "sort,name"), "");
  assert.equal(pub("events", 'team = "abc"', "start"), "");
  assert.equal(pub("duty_checks", 'team = "abc"'), "");
  assert.equal(pub("teams", 'public_key = "k"'), "");
});

test("public link: no searching or sorting by full names", () => {
  assert.notEqual(pub("members", 'name ~ "Muster"'), "");
  assert.notEqual(pub("members", 'name:lower ~ "muster"'), "");
  assert.notEqual(pub("members", "", "-name"), "");
  assert.notEqual(pub("duty_checks", 'checked_by ~ "Muster"'), "");
  assert.notEqual(pub("duty_checks", 'member.name ~ "Muster"'), "");
  assert.notEqual(pub("duty_checks", 'member . name ~ "Muster"'), "");
  assert.notEqual(pub("duty_types", 'duty_checks_via_duty_type.checked_by ~ "M"'), "");
  assert.notEqual(pub("teams", 'members_via_team.name ~ "M"'), "");
});

test("absences: kind and note only for the Trainer and Betreuer", () => {
  assert.equal(player("absences", 'team = "abc"'), "");
  assert.notEqual(player("absences", 'note ~ "Bänder"'), "");
  assert.notEqual(player("absences", 'kind = "injured"'), "");
  assert.notEqual(player("members", 'absences_via_member.note ~ "B"'), "");
  assert.notEqual(player("events", 'attendance_reasons_via_event.reason ~ "Verletzt"'), "");
  assert.equal(betreuer("absences", 'note ~ "Bänder"'), "");
  // logged-in team members may search names
  assert.equal(player("members", 'name ~ "Muster"'), "");
});

test("others see an injury or illness only as an absence", () => {
  assert.deepEqual(redactAbsence("injured"), { kind: "", note: "" });
  assert.deepEqual(redactAbsence("sick"), { kind: "", note: "" });
  assert.deepEqual(redactAbsence("away"), { kind: "away", note: "" });
  assert.deepEqual(redactAbsence("other"), { kind: "other", note: "" });
});

test("change log: nobody but the Trainer searches through the author's login", () => {
  assert.equal(player("audit_log", 'team = "abc" && collection = "events" && summary ~ "Training"'), "");
  assert.equal(player("audit_log", 'actor_name = "Tom"'), "");
  assert.notEqual(player("audit_log", 'actor.email ~ "@gmail"'), "");
  assert.notEqual(player("audit_log", "", "actor.email"), "");
  const coach = queryProblem({ collection: "audit_log", filter: 'actor.email ~ "x"', sort: "", isPublic: false, mayReadHealth: true, mayReadAccounts: true });
  assert.equal(coach, "");
});

test("no joins into other collections", () => {
  assert.notEqual(player("audit_log", '@collection.users.email ~ "x"'), "");
  assert.notEqual(pub("events", '@collection.members.name ~ "M"'), "");
});
