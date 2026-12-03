import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

// The import must not depend on the server's time zone.
process.env.TZ = "UTC";
const require = createRequire(import.meta.url);
const { feedUrl, berlinToUtc, parseIcs, niceName, cleanLocation, gameOf, deadlineFor, eventFields, merge } = require("../pb_hooks/lib/gameimport.js");

// Same structure as the calendar feed of handball.net (made-up teams and halls).
const FEED = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "PRODID:-//MMCC-News//Spielplan//DE",
  "X-WR-CALNAME:HSG Musterstadt II",
  "X-WR-TIMEZONE:Europe/Berlin",
  "BEGIN:VEVENT",
  "UID:spiel-1001@mmcc-news",
  "DTSTART:20261205T160000",
  "DTEND:20261205T180000",
  "SUMMARY:TV BEISPIELDORF - HSG Musterstadt II",
  "DESCRIPTION:Bezirksliga Männer\\nSpieltag 9\\nSpielnummer 2627XYZ0904\\",
  " nPendiente\\nhttps://www.handball.net/match/1001",
  "URL:https://www.handball.net/match/1001",
  "STATUS:CONFIRMED",
  "LOCATION:SPORTHALLE AM SEE\\, SEESTR. 145\\, 12345 BEISPIELDORF\\, 12345 BEIS",
  " PIELDORF",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:spiel-1002@mmcc-news",
  "DTSTART:20261011T190000",
  "DTEND:20261011T210000",
  "SUMMARY:HSG Musterstadt II - SSK KöLNER WESTEN II (31:33)",
  "DESCRIPTION:Bezirksliga Männer\\nSpieltag 4\\nSpielnummer 2627XYZ0405\\nFinalizado\\nhttps://www.handball.net/match/1002",
  "URL:https://www.handball.net/match/1002",
  "LOCATION:SCHULE AN DER BERTHA-VON-SUTTNER-STRAßE\\, ESCHERSTRAßE 217\\, 50739 KöLN",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:spiel-1003@mmcc-news",
  "DTSTART:20270320T180000",
  "SUMMARY:HSG Musterstadt II - TV Abgesagt",
  "STATUS:CANCELLED",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

test("feed URL from the team page, the calendar link or the team number", () => {
  const ics = "https://www.handball.net/kalender/team/74734.ics";
  assert.equal(feedUrl("https://www.handball.net/team/74734"), ics);
  assert.equal(feedUrl("https://www.handball.net/team/74734?season_id=2627&phaseId=14029"), ics);
  assert.equal(feedUrl("webcal://www.handball.net/kalender/team/74734.ics"), ics);
  assert.equal(feedUrl(" 74734 "), ics);
  assert.equal(feedUrl("https://example.com/team/74734"), null);
  assert.equal(feedUrl("https://www.handball.net/club/1rz94gz"), null);
});

test("Berlin time to UTC, winter and summer", () => {
  assert.equal(new Date(berlinToUtc(2026, 11, 5, 16, 0)).toISOString(), "2026-12-05T15:00:00.000Z");
  assert.equal(new Date(berlinToUtc(2027, 5, 5, 16, 0)).toISOString(), "2027-06-05T14:00:00.000Z");
  assert.equal(new Date(berlinToUtc(2027, 2, 28, 3, 0)).toISOString(), "2027-03-28T01:00:00.000Z"); // first hour of summer time
});

test("parse the handball.net feed", () => {
  const cal = parseIcs(FEED);
  assert.equal(cal.name, "HSG Musterstadt II");
  assert.equal(cal.events.length, 3);
  const [a, b, c] = cal.events;
  assert.equal(new Date(a.start).toISOString(), "2026-12-05T15:00:00.000Z");
  assert.equal(new Date(a.end).toISOString(), "2026-12-05T17:00:00.000Z");
  assert.equal(a.location, "SPORTHALLE AM SEE, SEESTR. 145, 12345 BEISPIELDORF, 12345 BEISPIELDORF");
  assert.match(a.description, /Spieltag 9\nSpielnummer 2627XYZ0904\nPendiente/);
  assert.equal(b.summary, "HSG Musterstadt II - SSK KöLNER WESTEN II (31:33)");
  assert.equal(c.cancelled, true);
});

test("readable names and places", () => {
  assert.equal(niceName("TV JAHN KÖLN-WAHN"), "TV Jahn Köln-Wahn");
  assert.equal(niceName("1.FSV Köln 1899 II"), "1.FSV Köln 1899 II");
  assert.equal(niceName("SCHULE AN DER BERTHA-VON-SUTTNER-STRAßE"), "Schule an der Bertha-von-Suttner-Straße");
  assert.equal(cleanLocation("SPORTHALLE AM SEE, SEESTR. 145, 12345 BEISPIELDORF, 12345 BEISPIELDORF"), "Sporthalle am See, Seestr. 145, 12345 Beispieldorf");
});

test("home and away games", () => {
  const [away, home] = parseIcs(FEED).events.map((e) => gameOf(e, "HSG Musterstadt II"));
  assert.equal(away.title, "Auswärts bei TV Beispieldorf");
  assert.equal(away.isHome, false);
  assert.equal(away.uid, "handball.net:spiel-1001@mmcc-news");
  assert.equal(away.location, "Sporthalle am See, Seestr. 145, 12345 Beispieldorf");
  assert.equal(away.notes, "Bezirksliga Männer · Spieltag 9 · Spielnummer 2627XYZ0904\nhttps://www.handball.net/match/1001");
  assert.equal(home.title, "Heimspiel gegen SSK Kölner Westen II");
  assert.equal(home.isHome, true);
});

test("deadline: last Wednesday 20:00 before the game, whatever day it is played", () => {
  const rule = { deadline_mode: "weekday", deadline_weekday: 3, deadline_time: "20:00" };
  const at = (y, mo, d, h, mi = 0) => berlinToUtc(y, mo, d, h, mi);
  const iso = (ms) => new Date(ms).toISOString();
  assert.equal(iso(deadlineFor(at(2026, 11, 5, 16), rule)), iso(at(2026, 11, 2, 20))); // Sat → Wed before
  assert.equal(iso(deadlineFor(at(2026, 11, 6, 17), rule)), iso(at(2026, 11, 2, 20))); // Sun → same Wed
  assert.equal(iso(deadlineFor(at(2026, 11, 9, 21), rule)), iso(at(2026, 11, 9, 20))); // Wed 21:00 → same day 20:00
  assert.equal(iso(deadlineFor(at(2026, 11, 9, 19, 30), rule)), iso(at(2026, 11, 2, 20))); // Wed 19:30 → week before
  assert.equal(iso(deadlineFor(at(2026, 11, 5, 16), { deadline_mode: "hours", deadline_hours: 48 })), iso(at(2026, 11, 3, 16)));
  assert.equal(deadlineFor(at(2026, 11, 5, 16), { deadline_mode: "" }), null);
});

test("rules: meeting time only for home games", () => {
  const [away, home] = parseIcs(FEED).events.map((e) => gameOf(e, "HSG Musterstadt II"));
  const rules = { deadline_mode: "", home_meet_minutes: 60, default_answer: "yes" };
  const h = eventFields(home, rules);
  assert.equal(h.start, "2026-10-11 17:00:00.000Z");
  assert.equal(h.meet, "2026-10-11 16:00:00.000Z");
  assert.equal(h.default_answer, "yes");
  assert.equal(h.kind, "game");
  assert.equal(eventFields(away, rules).meet, "");
});

test("merge: imported values follow the schedule, changes by hand are kept", () => {
  const last = { title: "Auswärts bei A", start: "2026-12-05 15:00:00.000Z", meet: "", location: "Halle 1" };
  const current = { title: "Auswärts bei A", start: "2026-12-05 15:00:00.000Z", meet: "", location: "Treffpunkt Parkplatz" };
  const incoming = { title: "Auswärts bei A", start: "2026-12-06 15:00:00.000Z", meet: "", location: "Halle 2" };
  const { changes } = merge(current, last, incoming);
  assert.deepEqual(changes, { start: "2026-12-06 15:00:00.000Z" }); // moved game; the location was changed by hand
});
