/**
 * Game schedule import from handball.net (official calendar feed of a team:
 * https://www.handball.net/kalender/team/<id>.ics).
 *
 * The pure helpers (parsing, names, rules, merging) are tested in backend/tests/gameimport.test.mjs;
 * `runImport` is the PocketBase glue (fetch, create / update events).
 */

const SOURCE = "handball.net";
const USER_AGENT = "lockerkeeper (Spielplan-Import)";

// ---- Feed URL ------------------------------------------------------------------------------------

/**
 * Accepts what a coach copies from handball.net – the team page, the calendar link (https or
 * webcal) or just the team number – and returns the calendar feed URL. null if it isn't one.
 */
function feedUrl(input) {
  const s = String(input || "").trim();
  if (/^\d+$/.test(s)) return `https://www.handball.net/kalender/team/${s}.ics`;
  const m = s.match(/^(?:https?|webcal):\/\/(?:www\.)?handball\.net\/(?:kalender\/)?team\/(\d+)(?:\.ics)?(?:[/?#].*)?$/i);
  return m ? `https://www.handball.net/kalender/team/${m[1]}.ics` : null;
}

// ---- Time (Europe/Berlin) ------------------------------------------------------------------------

/** UTC ms of the last Sunday of a month at 01:00 UTC (start / end of summer time in the EU). */
function lastSundayUtc(year, month) {
  const d = new Date(Date.UTC(year, month + 1, 0, 1));
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return d.getTime();
}
function isSummerTime(utcMs) {
  const y = new Date(utcMs).getUTCFullYear();
  return utcMs >= lastSundayUtc(y, 2) && utcMs < lastSundayUtc(y, 9);
}
/** Berlin wall-clock time → UTC ms. */
function berlinToUtc(y, mo, d, h, mi) {
  const asUtc = Date.UTC(y, mo, d, h, mi);
  const summer = asUtc - 2 * 3600000;
  return isSummerTime(summer) ? summer : asUtc - 3600000;
}
/** UTC ms → Berlin wall-clock parts { y, mo, d, h, mi, weekday (1 = Mon … 7 = Sun) }. */
function berlinParts(utcMs) {
  const d = new Date(utcMs + (isSummerTime(utcMs) ? 2 : 1) * 3600000);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), weekday: d.getUTCDay() || 7 };
}
/** PocketBase date string. */
function toPb(ms) {
  return new Date(ms).toISOString().replace("T", " ");
}

// ---- iCalendar -----------------------------------------------------------------------------------

function unescapeText(s) {
  return s.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");
}

/** DTSTART / DTEND value → UTC ms. Times without zone are Berlin time (X-WR-TIMEZONE of handball.net). */
function parseDate(value, params) {
  const m = String(value).match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return NaN;
  const [y, mo, d, h, mi] = [+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)];
  if (m[7] === "Z") return Date.UTC(y, mo, d, h, mi);
  const tz = (params.match(/TZID=([^;:]+)/i) || [])[1];
  if (tz && !/Berlin|Europe\/(Berlin|Vienna|Zurich|Amsterdam|Paris)/i.test(tz)) return NaN;
  return berlinToUtc(y, mo, d, h, mi);
}

/** Parses a calendar feed: { name, events: [{ uid, start, end, summary, description, location, url, cancelled }] }. */
function parseIcs(text) {
  const lines = String(text).replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  const out = { name: "", events: [] };
  let ev = null;
  for (const line of lines) {
    const i = line.indexOf(":");
    if (i < 0) continue;
    const head = line.slice(0, i);
    const value = line.slice(i + 1);
    const key = head.split(";")[0].toUpperCase();
    const params = head.slice(key.length);
    if (key === "BEGIN" && value === "VEVENT") ev = { uid: "", start: NaN, end: NaN, summary: "", description: "", location: "", url: "", cancelled: false };
    else if (key === "END" && value === "VEVENT") {
      if (ev && ev.uid && !isNaN(ev.start)) out.events.push(ev);
      ev = null;
    } else if (!ev) {
      if (key === "X-WR-CALNAME") out.name = unescapeText(value).trim();
    } else if (key === "UID") ev.uid = value.trim();
    else if (key === "DTSTART") ev.start = parseDate(value, params);
    else if (key === "DTEND") ev.end = parseDate(value, params);
    else if (key === "SUMMARY") ev.summary = unescapeText(value).trim();
    else if (key === "DESCRIPTION") ev.description = unescapeText(value);
    else if (key === "LOCATION") ev.location = unescapeText(value).trim();
    else if (key === "URL") ev.url = value.trim();
    else if (key === "STATUS") ev.cancelled = value.trim().toUpperCase() === "CANCELLED";
  }
  return out;
}

// ---- Names and places ----------------------------------------------------------------------------

const SMALL_WORDS = ["am", "an", "auf", "bei", "der", "die", "das", "dem", "den", "im", "in", "und", "von", "vom", "zu", "zum", "zur"];

/**
 * "KöLN-BICKENDORF" → "Köln-Bickendorf". Short all-caps words stay as they are: in team names up to
 * three letters (TV, SSK, II), in places up to two (the halls rarely use abbreviations).
 */
function niceWord(word, first, keep) {
  return word
    .split("-")
    .map((part) => {
      const letters = part.replace(/[^A-Za-zÄÖÜäöüß]/g, "");
      if (/[a-z]/.test(part) || !/[A-ZÄÖÜ]/.test(part)) return part; // already mixed case or no letters
      if (!first && SMALL_WORDS.indexOf(part.toLowerCase()) >= 0) return part.toLowerCase();
      if (letters.length <= keep) return part;
      const lower = part.toLowerCase();
      const i = lower.search(/[a-zäöüß]/);
      return lower.slice(0, i) + lower.charAt(i).toUpperCase() + lower.slice(i + 1);
    })
    .join("-");
}
function niceName(s, keep = 3) {
  return String(s || "")
    .trim()
    .split(/\s+/)
    .map((w, i) => niceWord(w, i === 0, keep))
    .join(" ");
}

/** "HALLE, STR. 1, 50737 KöLN, 50737 KöLN" → "Halle, Str. 1, 50737 Köln" (repeated parts removed). */
function cleanLocation(s) {
  const parts = [];
  for (const raw of String(s || "").split(",")) {
    const p = niceName(raw, 2);
    if (p && !parts.some((x) => x.toLowerCase() === p.toLowerCase())) parts.push(p);
  }
  return parts.join(", ");
}

const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9äöüß]/g, "");

/**
 * One game of the feed → event fields. `ourTeam` is the team's name on handball.net (the feed's
 * calendar name). Home game = our team is named first ("Heim - Gast").
 */
function gameOf(ev, ourTeam) {
  const summary = ev.summary.replace(/\s*\(\s*\d+\s*:\s*\d+\s*\)\s*$/, ""); // result of played games
  const sides = summary.split(/\s+[-–]\s+/);
  const home = sides.length === 2 ? sides[0] : "";
  const away = sides.length === 2 ? sides[1] : "";
  const us = norm(ourTeam);
  const isHome = !!us && norm(home) === us;
  const isAway = !!us && norm(away) === us;
  let title;
  if (isHome) title = `Heimspiel gegen ${niceName(away)}`;
  else if (isAway) title = `Auswärts bei ${niceName(home)}`;
  else title = sides.length === 2 ? `${niceName(home)} – ${niceName(away)}` : niceName(summary);

  const info = ev.description
    .split("\n")
    .map((l) => l.trim())
    .filter((l, i) => l && (i === 0 || /^(Spieltag|Spielnummer)\b/i.test(l)) && !/^https?:/i.test(l));
  const notes = [info.join(" · "), ev.url].filter(Boolean).join("\n");

  return { uid: `${SOURCE}:${ev.uid}`, start: ev.start, end: ev.end, title, isHome, location: cleanLocation(ev.location), notes };
}

// ---- Rules ---------------------------------------------------------------------------------------

/**
 * Response deadline of a game.
 * rules.deadline_mode: "weekday" (last given weekday + time before the game, e.g. Wednesday 20:00),
 * "hours" (hours before the begin) or "" (none → answers until the begin).
 */
function deadlineFor(startMs, rules) {
  if (rules.deadline_mode === "hours" && rules.deadline_hours > 0) return startMs - rules.deadline_hours * 3600000;
  if (rules.deadline_mode !== "weekday") return null;
  const wd = Number(rules.deadline_weekday) || 3;
  const [h, mi] = String(rules.deadline_time || "20:00").split(":").map(Number);
  const p = berlinParts(startMs);
  for (let back = 0; back <= 7; back++) {
    const day = new Date(Date.UTC(p.y, p.mo, p.d - back));
    if ((day.getUTCDay() || 7) !== wd) continue;
    const at = berlinToUtc(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), h || 0, mi || 0);
    if (at < startMs) return at;
  }
  return null;
}

/** All imported fields of one game, with the coach's rules applied. */
function eventFields(game, rules) {
  const deadline = deadlineFor(game.start, rules);
  const meetMinutes = Number(rules.home_meet_minutes) || 0;
  return {
    title: game.title,
    kind: "game",
    start: toPb(game.start),
    end: !isNaN(game.end) && game.end > game.start ? toPb(game.end) : "",
    meet: game.isHome && meetMinutes > 0 ? toPb(game.start - meetMinutes * 60000) : "",
    deadline: deadline ? toPb(deadline) : "",
    location: game.location,
    notes: game.notes,
    default_answer: rules.default_answer || "",
  };
}

const FIELDS = ["title", "kind", "start", "end", "meet", "deadline", "location", "notes", "default_answer"];
const same = (a, b) => String(a || "").slice(0, 19) === String(b || "").slice(0, 19);

/**
 * What to change on an existing imported event. A field is only updated while it still has the
 * value of the last import – if the coach changed it by hand, the import leaves it alone.
 * Returns { changes, data } (data = the imported values to remember for next time).
 */
function merge(current, last, incoming) {
  const changes = {};
  for (const f of FIELDS) {
    if (!same(current[f], last[f])) continue; // edited by hand
    if (!same(current[f], incoming[f])) changes[f] = incoming[f];
  }
  return { changes, data: incoming };
}

// ---- Settings ------------------------------------------------------------------------------------

const MSG = {
  BAD_URL: "Bitte den Link zu eurer Mannschaft auf handball.net einfügen (z. B. https://www.handball.net/team/12345).",
  DEADLINE_TIME: "Bitte eine Uhrzeit für die Antwortfrist angeben.",
  DEADLINE_HOURS: "Bitte angeben, wie viele Stunden vor Beginn die Antwortfrist endet.",
};

/** Settings check before saving (the app shows the same messages). */
function checkSettings(rec) {
  if (!feedUrl(rec.getString("url"))) throw new BadRequestError(MSG.BAD_URL);
  const mode = rec.getString("deadline_mode");
  if (mode === "weekday" && !rec.getString("deadline_time")) throw new BadRequestError(MSG.DEADLINE_TIME);
  if (mode === "hours" && !(rec.getFloat("deadline_hours") > 0)) throw new BadRequestError(MSG.DEADLINE_HOURS);
}

// ---- PocketBase glue -----------------------------------------------------------------------------

/** Rules of an import record as plain values. */
function rulesOf(rec) {
  return {
    deadline_mode: rec.getString("deadline_mode"),
    deadline_weekday: rec.getInt("deadline_weekday"),
    deadline_time: rec.getString("deadline_time"),
    deadline_hours: rec.getFloat("deadline_hours"),
    home_meet_minutes: rec.getInt("home_meet_minutes"),
    default_answer: rec.getString("default_answer"),
  };
}

function plainEvent(rec) {
  const o = {};
  for (const f of FIELDS) o[f] = rec.getString(f);
  return o;
}

function lastData(rec) {
  try {
    return JSON.parse(rec.getString("import_data") || "{}") || {};
  } catch (_) {
    return {};
  }
}

/**
 * Fetches the feed of one import record and brings the team's upcoming games up to date.
 * Past games are never touched. Returns { created, updated, gone, games, team }.
 */
function runImport(app, importRec) {
  const url = feedUrl(importRec.getString("url"));
  const teamId = importRec.getString("team");
  const now = Date.now();
  let result;
  try {
    if (!url) throw new Error("Das ist kein Link zu einer Mannschaft auf handball.net.");
    const res = $http.send({ url, method: "GET", headers: { "User-Agent": USER_AGENT, Accept: "text/calendar" }, timeout: 30 });
    if (res.statusCode !== 200) throw new Error(`handball.net antwortet mit Fehler ${res.statusCode}.`);
    const cal = parseIcs(toString(res.body));
    if (!cal.name && !cal.events.length) throw new Error("Unter diesem Link ist kein Spielplan zu finden.");
    const rules = rulesOf(importRec);
    const eventsCol = app.findCollectionByNameOrId("events");
    const seen = {};
    let created = 0;
    let updated = 0;
    let gone = 0;
    let games = 0;

    for (const ev of cal.events) {
      if (ev.start <= now) continue;
      const game = gameOf(ev, cal.name);
      if (ev.cancelled) continue; // treated like a game that is no longer in the schedule
      games++;
      seen[game.uid] = true;
      const incoming = eventFields(game, rules);
      const found = app.findRecordsByFilter("events", "team = {:t} && import_uid = {:u}", "", 1, 0, { t: teamId, u: game.uid });
      if (!found.length) {
        const rec = new Record(eventsCol);
        rec.set("team", teamId);
        rec.set("series", "");
        for (const f of FIELDS) rec.set(f, incoming[f]);
        rec.set("import_uid", game.uid);
        rec.set("import_data", JSON.stringify(incoming));
        rec.set("import_gone", false);
        app.save(rec);
        created++;
        continue;
      }
      const rec = found[0];
      if (rec.getDateTime("start").unix() * 1000 <= now) continue; // already played
      const { changes, data } = merge(plainEvent(rec), lastData(rec), incoming);
      const keys = Object.keys(changes);
      const wasGone = rec.getBool("import_gone");
      if (!keys.length && !wasGone && rec.getString("import_data") === JSON.stringify(data)) continue;
      for (const k of keys) rec.set(k, changes[k]);
      rec.set("import_data", JSON.stringify(data));
      rec.set("import_gone", false);
      app.save(rec);
      if (keys.length || wasGone) updated++;
    }

    // Upcoming imported games that are no longer in the schedule: keep them, but mark them.
    for (const rec of app.findRecordsByFilter("events", "team = {:t} && import_uid != '' && start > {:now}", "", 0, 0, { t: teamId, now: toPb(now) })) {
      if (seen[rec.getString("import_uid")] || rec.getBool("import_gone")) continue;
      rec.set("import_gone", true);
      app.save(rec);
      gone++;
    }

    result = { created, updated, gone, games, team: cal.name };
    importRec.set("team_name", cal.name);
    importRec.set("last_error", "");
    importRec.set(
      "last_result",
      `${games} kommende Spiele – ${created} neu, ${updated} aktualisiert${gone ? `, ${gone} nicht mehr im Spielplan` : ""}`,
    );
  } catch (err) {
    importRec.set("last_error", String((err && err.message) || err));
    result = { error: String((err && err.message) || err) };
  }
  importRec.set("last_run", toPb(now));
  app.save(importRec);
  if (result && !result.error && (result.created || result.updated || result.gone)) {
    require(`${__hooks}/lib/accounts.js`).logEntry(app, {
      team: teamId,
      actor_name: "Spielplan-Import",
      action: "update",
      collection: "events",
      record_id: importRec.id,
      summary: `Spielplan von handball.net: ${result.created} neu, ${result.updated} aktualisiert` + (result.gone ? `, ${result.gone} nicht mehr im Spielplan` : ""),
    });
  }
  return result;
}

module.exports = {
  feedUrl,
  berlinToUtc,
  berlinParts,
  parseIcs,
  niceName,
  cleanLocation,
  gameOf,
  deadlineFor,
  eventFields,
  merge,
  runImport,
  checkSettings,
  MSG,
  FIELDS,
};
