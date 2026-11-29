/**
 * Minimal iCalendar (RFC 5545) builder for the duty calendar feed – pure logic.
 */

const { toTime } = require("./rotation.js");

const EVENT_DURATION_MS = 2 * 60 * 60 * 1000;

/**
 * @param {{
 *   team: { id: string, name: string },
 *   events: { id: string, title: string, start: string, location?: string, kind?: string }[],
 *   duties: { id: string, event: string, duty_type: string, member: string }[],
 *   dutyTypes: { id: string, name: string, icon?: string }[],
 *   members: { id: string, name: string }[],
 *   memberId?: string,   // only this member's duties ("my calendar")
 *   now?: Date,
 * }} input
 * @returns {string}
 */
function buildCalendar(input) {
  const typeById = indexBy(input.dutyTypes);
  const memberById = indexBy(input.members);
  const now = input.now || new Date();

  const dutiesByEvent = {};
  for (const d of input.duties) (dutiesByEvent[d.event] = dutiesByEvent[d.event] || []).push(d);

  const member = input.memberId ? memberById[input.memberId] : undefined;
  const calName = member ? `${input.team.name} – Dienste ${member.name}` : `${input.team.name} – Dienste`;

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//team-duty//DE",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:" + escapeText(calName),
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
    "X-PUBLISHED-TTL:PT6H",
  ];

  for (const ev of input.events) {
    const all = dutiesByEvent[ev.id] || [];
    const relevant = member ? all.filter((d) => d.member === member.id) : all;
    if (relevant.length === 0) continue;

    const label = (d) => {
      const t = typeById[d.duty_type];
      return t ? `${t.icon ? t.icon + " " : ""}${t.name}` : "Dienst";
    };
    const summary = member
      ? `${relevant.map(label).join(", ")} – ${ev.title}`
      : `${ev.title}: ${relevant.map((d) => `${label(d)} (${(memberById[d.member] || {}).name || "?"})`).join(", ")}`;
    const description = all
      .map((d) => `${label(d)}: ${(memberById[d.member] || {}).name || "?"}`)
      .join("\n");

    const start = toTime(ev.start);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${ev.id}${member ? "-" + member.id : ""}@team-duty`,
      "DTSTAMP:" + formatUtc(now.getTime()),
      "DTSTART:" + formatUtc(start),
      "DTEND:" + formatUtc(start + EVENT_DURATION_MS),
      "SUMMARY:" + escapeText(summary),
      "DESCRIPTION:" + escapeText(description),
    );
    if (ev.location) lines.push("LOCATION:" + escapeText(ev.location));
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

function indexBy(list) {
  const out = {};
  for (const x of list) out[x.id] = x;
  return out;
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

module.exports = { buildCalendar };
