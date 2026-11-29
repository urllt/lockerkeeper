// Unit tests for the pure hook libraries. Run with: node --test backend/tests
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { planRotation } = require("../pb_hooks/lib/rotation.js");
const { buildCalendar } = require("../pb_hooks/lib/ical.js");

const members = [
  { id: "anna", name: "Anna", active: true },
  { id: "ben", name: "Ben", active: true },
  { id: "carl", name: "Carl", active: true },
  { id: "dora", name: "Dora", active: false },
];
const events = [
  { id: "e1", start: "2026-01-10 18:00:00.000Z" },
  { id: "e2", start: "2026-01-17 18:00:00.000Z" },
  { id: "e3", start: "2026-01-24 18:00:00.000Z" },
  { id: "e4", start: "2026-01-31 18:00:00.000Z" },
  { id: "e5", start: "2026-02-07 18:00:00.000Z" },
  { id: "e6", start: "2026-02-14 18:00:00.000Z" },
];
const ids = (list) => list.map((d) => d.member);

test("rotates through active members only, in fair order", () => {
  const planned = planRotation({
    members,
    events,
    duties: [],
    targetEventIds: events.map((e) => e.id),
    dutyTypeIds: ["jersey"],
  });
  assert.deepEqual(ids(planned), ["anna", "ben", "carl", "anna", "ben", "carl"]);
});

test("whoever washed longest ago goes next", () => {
  const planned = planRotation({
    members,
    events,
    duties: [
      { event: "e1", duty_type: "jersey", member: "carl" },
      { event: "e2", duty_type: "jersey", member: "anna" },
    ],
    targetEventIds: ["e3", "e4", "e5"],
    dutyTypeIds: ["jersey"],
  });
  assert.deepEqual(ids(planned), ["ben", "carl", "anna"]);
});

test("keeps existing assignments and gives one duty per event per person", () => {
  const planned = planRotation({
    members,
    events,
    duties: [{ event: "e1", duty_type: "jersey", member: "anna" }],
    targetEventIds: ["e1", "e2"],
    dutyTypeIds: ["jersey", "bibs"],
  });
  assert.deepEqual(planned, [
    { event: "e1", duty_type: "bibs", member: "ben" }, // anna already has jerseys at e1
    { event: "e2", duty_type: "jersey", member: "carl" }, // ben already had a duty -> carl
    { event: "e2", duty_type: "bibs", member: "anna" }, // carl is busy, anna never washed bibs
  ]);
});

test("returns nothing without active members", () => {
  const planned = planRotation({
    members: [{ id: "x", name: "X", active: false }],
    events,
    duties: [],
    targetEventIds: ["e1"],
    dutyTypeIds: ["jersey"],
  });
  assert.deepEqual(planned, []);
});

test("builds a valid calendar with folded lines", () => {
  const ics = buildCalendar({
    team: { id: "t", name: "HSG Beispiel" },
    events: [{ id: "e1", title: "Heimspiel gegen TV Musterstadt, 1. Herren", start: "2026-01-10 18:00:00.000Z", location: "Halle; Süd" }],
    duties: [{ id: "d1", event: "e1", duty_type: "jersey", member: "anna" }],
    dutyTypes: [{ id: "jersey", name: "Trikots waschen", icon: "👕" }],
    members: [{ id: "anna", name: "Anna" }],
    now: new Date("2026-01-01T00:00:00Z"),
  });
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART:20260110T180000Z/);
  assert.match(ics, /LOCATION:Halle\\; Süd/);
  for (const line of ics.split("\r\n")) {
    assert.ok(Buffer.byteLength(line) <= 75, `line too long: ${line}`);
  }
  const unfolded = ics.replace(/\r\n /g, "");
  assert.match(unfolded, /SUMMARY:Heimspiel gegen TV Musterstadt\\, 1\. Herren: 👕 Trikots waschen \(Anna\)/);
});

test("member calendar only contains that member's duties", () => {
  const ics = buildCalendar({
    team: { id: "t", name: "T" },
    events: [
      { id: "e1", title: "Spiel 1", start: "2026-01-10 18:00:00.000Z" },
      { id: "e2", title: "Spiel 2", start: "2026-01-17 18:00:00.000Z" },
    ],
    duties: [
      { id: "d1", event: "e1", duty_type: "jersey", member: "anna" },
      { id: "d2", event: "e2", duty_type: "jersey", member: "ben" },
    ],
    dutyTypes: [{ id: "jersey", name: "Trikots", icon: "" }],
    members: [{ id: "anna", name: "Anna" }, { id: "ben", name: "Ben" }],
    memberId: "anna",
  });
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 1);
  assert.match(ics, /SUMMARY:Trikots – Spiel 1/);
});
