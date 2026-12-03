/**
 * Absences → automatic "no" for upcoming events in the period (pure helpers + PocketBase glue).
 */

const KIND_LABEL = { away: "Abwesend", injured: "Verletzt", sick: "Krank", other: "Abwesend" };
const BY = "automatisch (Abwesenheit)";

/** Local "YYYY-MM-DD" of a PocketBase date (server time zone, Europe/Berlin in Docker). */
function dayOf(value) {
  const d = new Date(String(value).replace(" ", "T"));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Does the absence (whole days from–to, stored as dates) cover the event start? */
function covers(absence, eventStart) {
  const day = dayOf(eventStart);
  return day >= String(absence.from).slice(0, 10) && day <= String(absence.to).slice(0, 10);
}

/** Reason text, e.g. "Verletzt: Bänderriss". */
function reasonText(absence) {
  const label = KIND_LABEL[absence.kind] || "Abwesend";
  return absence.note ? `${label}: ${absence.note}` : label;
}

function plain(rec) {
  return { kind: rec.getString("kind"), from: rec.getString("from"), to: rec.getString("to"), note: rec.getString("note") };
}

function upsert(app, collection, eventId, memberId, data) {
  const found = app.findRecordsByFilter(collection, "event = {:e} && member = {:m}", "", 1, 0, { e: eventId, m: memberId });
  const rec = found.length ? found[0] : new Record(app.findCollectionByNameOrId(collection));
  for (const k of Object.keys(data)) rec.set(k, data[k]);
  rec.set("event", eventId);
  rec.set("member", memberId);
  app.save(rec);
}

/**
 * Recompute a member's automatic absence answers for upcoming events: remove the old automatic
 * ones, then set "no" for every upcoming event covered by one of the member's absences.
 */
function refreshMember(app, teamId, memberId) {
  const now = new Date().toISOString().replace("T", " ");
  for (const a of app.findRecordsByFilter("attendance", "member = {:m} && answered_by = {:by} && event.start > {:now}", "", 0, 0, { m: memberId, by: BY, now })) {
    for (const r of app.findRecordsByFilter("attendance_reasons", "member = {:m} && event = {:e}", "", 1, 0, { m: memberId, e: a.getString("event") })) {
      app.delete(r);
    }
    app.delete(a);
  }
  // Inactive members keep their automatic "no" for every upcoming event.
  try {
    const member = app.findRecordById("members", memberId);
    const inactive = require("./inactive.js");
    if (inactive.isInactive(member)) inactive.markUpcoming(app, member);
  } catch (_) {}
  const absences = app.findRecordsByFilter("absences", "member = {:m}", "from", 0, 0, { m: memberId }).map(plain);
  if (!absences.length) return 0;
  let n = 0;
  for (const ev of app.findRecordsByFilter("events", "team = {:t} && start > {:now}", "start", 0, 0, { t: teamId, now })) {
    const hit = absences.find((a) => covers(a, ev.getString("start")));
    if (!hit) continue;
    upsert(app, "attendance", ev.id, memberId, { team: teamId, status: "no", answered_by: BY });
    upsert(app, "attendance_reasons", ev.id, memberId, { team: teamId, reason: reasonText(hit) });
    n++;
  }
  return n;
}

/** New event: members with an absence on that day get "no". */
function markNewEvent(app, event) {
  if (new Date(event.getString("start").replace(" ", "T")).getTime() <= Date.now()) return;
  const teamId = event.getString("team");
  for (const rec of app.findRecordsByFilter("absences", "team = {:t}", "", 0, 0, { t: teamId })) {
    const a = plain(rec);
    if (!covers(a, event.getString("start"))) continue;
    const memberId = rec.getString("member");
    upsert(app, "attendance", event.id, memberId, { team: teamId, status: "no", answered_by: BY });
    upsert(app, "attendance_reasons", event.id, memberId, { team: teamId, reason: reasonText(a) });
  }
}

module.exports = { covers, reasonText, dayOf, refreshMember, markNewEvent, KIND_LABEL };
