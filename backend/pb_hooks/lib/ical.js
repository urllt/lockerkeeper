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
 *             notes?: string, location?: string, address?: string, kind?: string }[],
 *   now?: Date,
 * }} input
 * @returns {string}
 */
function buildCalendar(input) {
  const now = input.now || new Date();
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//team-duty//DE",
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
    // Place and street address stay readable in LOCATION; the map link goes into URL
    // (clickable in Apple Calendar) and at the end of the description (clickable in
    // Google Calendar, Outlook and most other apps).
    const where = [ev.location, ev.address].filter(Boolean).join(", ");
    const map = where ? mapsUrl(where) : "";
    let description = details.join(" · ");
    if (ev.notes) description += "\n\n" + ev.notes;
    if (map) description += "\n\nKarte: " + map;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${ev.id}@team-duty`,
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

module.exports = { buildCalendar, toTime };
