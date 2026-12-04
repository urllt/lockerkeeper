// Unit tests for the calendar feed builder. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { buildCalendar } = require("../pb_hooks/lib/ical.js");

test("builds a valid calendar with escaped text and folded lines", () => {
  const ics = buildCalendar({
    team: { id: "t", name: "HSG Beispiel" },
    events: [
      {
        id: "e1",
        title: "Heimspiel gegen TV Musterstadt, 1. Herren – Saisonauftakt mit Rahmenprogramm",
        start: "2026-01-10 18:00:00.000Z",
        location: "Halle; Süd",
        kind: "game",
        home: true,
      },
    ],
    now: new Date("2026-01-01T00:00:00Z"),
  });
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART:20260110T180000Z/);
  assert.match(ics, /DTEND:20260110T200000Z/);
  assert.match(ics, /LOCATION:Halle\\; Süd/);
  assert.match(ics, /DESCRIPTION:Spiel/);
  for (const line of ics.split("\r\n")) {
    assert.ok(Buffer.byteLength(line) <= 75, `line too long: ${line}`);
  }
  assert.match(ics.replace(/\r\n /g, ""), /SUMMARY:HSG Beispiel: Heimspiel gegen TV Musterstadt\\, 1\. Herren/);
});

test("one VEVENT per event", () => {
  const ics = buildCalendar({
    team: { id: "t", name: "T" },
    events: [
      { id: "e1", title: "Spiel 1", start: "2026-01-10 18:00:00.000Z", kind: "game" },
      { id: "e2", title: "Training", start: "2026-01-12 19:00:00.000Z", kind: "training" },
    ],
  });
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 2);
  assert.match(ics, /DESCRIPTION:Training/);
});

test("uses the real end, meeting time, deadline and notes", () => {
  process.env.TZ = "UTC";
  const ics = buildCalendar({
    team: { id: "t", name: "T" },
    events: [{ id: "e1", title: "Training", kind: "training", start: "2026-12-03 19:00:00.000Z", end: "2026-12-03 20:30:00.000Z",
      meet: "2026-12-03 18:45:00.000Z", deadline: "2026-12-02 19:00:00.000Z", notes: "Hallenschuhe mitbringen" }],
  });
  assert.match(ics, /DTEND:20261203T203000Z/);
  const unfolded = ics.replace(/\r\n /g, "");
  assert.match(unfolded, /Treffpunkt 18:45 Uhr/);
  assert.match(unfolded, /Antworten bis 02\.12\. 19:00 Uhr/);
  assert.match(unfolded, /Hallenschuhe mitbringen/);
});

test("place / address ends up in LOCATION with a map link", () => {
  const ics = buildCalendar({
    team: { id: "t", name: "T" },
    events: [{ id: "e1", title: "Training", kind: "training", start: "2026-12-03 19:00:00.000Z", location: "Sporthalle am Park, Parkstraße 5, 67059 Ludwigshafen" }],
  });
  const unfolded = ics.replace(/\r\n /g, "");
  assert.match(unfolded, /LOCATION:Sporthalle am Park\\, Parkstraße 5\\, 67059 Ludwigshafen/);
  const url = "https://www.google.com/maps/search/?api=1&query=Sporthalle%20am%20Park%2C%20Parkstra%C3%9Fe%205%2C%2067059%20Ludwigshafen";
  assert.ok(unfolded.includes("URL:" + url + "\r\n"), "the map link is the event URL");
  assert.ok(unfolded.includes("Karte: " + url), "…and at the end of the description");
});

test("no map link without a place", () => {
  const ics = buildCalendar({ team: { id: "t", name: "T" }, events: [{ id: "e1", title: "Training", kind: "training", start: "2026-12-03 19:00:00.000Z" }] });
  assert.doesNotMatch(ics, /URL:|LOCATION:|Karte/);
});

test("tasks of an event appear in the description", () => {
  const ics = buildCalendar({
    team: { id: "t", name: "T" },
    events: [
      {
        id: "e1", title: "Heimspiel", start: "2026-01-10 18:00:00.000Z", kind: "game",
        tasks: [{ name: "Thekendienst", who: "Marc O." }, { name: "Kasse", who: "" }],
      },
    ],
  });
  assert.match(ics.replace(/\r\n /g, ""), /Aufgaben:\\nThekendienst: Marc O\.\\nKasse: noch offen/);
});
