/**
 * Minimal iCalendar (RFC 5545) builder for the team's event calendar – pure logic,
 * no PocketBase APIs, so it can be unit tested with Node (see backend/tests).
 */

const EVENT_DURATION_MS = 2 * 60 * 60 * 1000;
const KIND_LABEL = { game: "Spiel", training: "Training", other: "Termin" };

/**
 * @param {{
 *   team: { id: string, name: string },
 *   events: { id: string, title: string, start: string, end?: string, meet?: string, deadline?: string,
 *             notes?: string, location?: string, kind?: string,
 *             tasks?: { name: string, who: string }[] }[],   // who: '' = still open
 *   now?: Date,
 * }} input
 * @returns {string}
 */
function buildCalendar(input) {
  const now = input.now || new Date();
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//lockerkeeper//DE",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:" + escapeText(`${input.team.name} – Termine`),
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
    "X-PUBLISHED-TTL:PT6H",
  ];

  for (const ev of input.events) {
    const start = toTime(ev.start);
    const end = ev.end && toTime(ev.end) > start ? toTime(ev.end) : start + EVENT_DURATION_MS;
    const details = [KIND_LABEL[ev.kind] || "Termin"];
    if (ev.meet) details.push(`Treffpunkt ${clock(ev.meet)} Uhr`);
    if (ev.deadline) details.push(`Antworten bis ${day(ev.deadline)} ${clock(ev.deadline)} Uhr`);
    // Place / address stays readable in LOCATION; the map link goes into URL
    // (clickable in Apple Calendar) and at the end of the description (clickable in
    // Google Calendar, Outlook and most other apps).
    const where = (ev.location || "").trim();
    const map = where ? mapsUrl(where) : "";
    let description = details.join(" · ");
    if (ev.notes) description += "\n\n" + ev.notes;
    if (ev.tasks && ev.tasks.length) {
      description += "\n\nAufgaben:\n" + ev.tasks.map((t) => `${t.name}: ${t.who || "noch offen"}`).join("\n");
    }
    if (map) description += "\n\nKarte: " + map;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${ev.id}@lockerkeeper`,
      "DTSTAMP:" + formatUtc(now.getTime()),
      "DTSTART:" + formatUtc(start),
      "DTEND:" + formatUtc(end),
      "SUMMARY:" + escapeText(`${input.team.name}: ${ev.title}`),
      "DESCRIPTION:" + escapeText(description),
    );
    if (where) lines.push("LOCATION:" + escapeText(where), "URL:" + map);
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** Google Maps search link – opens the maps app on phones, the website on computers. */
function mapsUrl(where) {
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(where);
}

/** Local (server time zone, Europe/Berlin in Docker) "19:45" and "03.12." for descriptions. */
function clock(value) {
  const d = new Date(toTime(value));
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
function day(value) {
  const d = new Date(toTime(value));
  return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.`;
}

/** Accepts PocketBase dates ("2026-01-31 18:00:00.000Z") and ISO strings. */
function toTime(value) {
  return new Date(String(value).replace(" ", "T")).getTime();
}

function formatUtc(ms) {
  return new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function escapeText(s) {
  return String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Fold lines to max. 75 octets (UTF-8), never splitting a character. */
function fold(line) {
  const parts = [];
  let current = "";
  let bytes = 0;
  for (const ch of Array.from(line)) {
    const size = utf8Length(ch);
    const limit = parts.length === 0 ? 75 : 74; // continuation lines start with a space
    if (bytes + size > limit) {
      parts.push(current);
      current = "";
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

function utf8Length(ch) {
  const cp = ch.codePointAt(0);
  return cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
}

/**
 * Answers a calendar feed request (GET …/ical/{key}): the team's games and trainings of the
 * last 30 days and everything in the future.
 */
function serveCalendar(e, app) {
  const key = e.request.pathValue("key");
  let team;
  try {
    team = app.findFirstRecordByData("teams", "public_key", key);
  } catch (_) {
    throw new NotFoundError("Unbekanntes Team.");
  }

  // Last 30 days and everything in the future.
  const since = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString().replace("T", " ");
  const events = app
    .findRecordsByFilter("events", "team = {:team} && start >= {:since}", "start", 0, 0, { team: team.id, since })
    .map((ev) => ({
      id: ev.id,
      title: ev.getString("title"),
      start: ev.getString("start"),
      location: ev.getString("location"),
      kind: ev.getString("kind"),
      home: ev.getBool("home"),
      meet: ev.getString("meet"),
      end: ev.getString("end"),
      deadline: ev.getString("deadline"),
      notes: ev.getString("notes"),
    }));

  // Tasks per event, with short names as on the public team link.
  const { shortName } = require(`${__hooks}/lib/names.js`);
  const memberName = {};
  for (const m of app.findRecordsByFilter("members", "team = {:team}", "", 0, 0, { team: team.id })) memberName[m.id] = shortName(m.getString("name"));
  const tasksOf = {};
  for (const t of app.findRecordsByFilter("event_tasks", "team = {:team} && event.start >= {:since}", "sort,created", 0, 0, { team: team.id, since })) {
    const list = (tasksOf[t.getString("event")] = tasksOf[t.getString("event")] || []);
    list.push({ name: t.getString("name"), who: memberName[t.getString("member")] || "" });
  }
  for (const ev of events) ev.tasks = tasksOf[ev.id] || [];

  const calendar = buildCalendar({ team: { id: team.id, name: team.getString("name") }, events });

  e.response.header().set("Content-Type", "text/calendar; charset=utf-8");
  e.response.header().set("Content-Disposition", 'inline; filename="team-termine.ics"');
  return e.string(200, calendar);
}

module.exports = { buildCalendar, toTime, serveCalendar };
