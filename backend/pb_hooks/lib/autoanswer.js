/**
 * Automatic "no" answers – shared by the two sources of them: inactive members
 * (lib/inactive.js) and absences (lib/absences.js). Both write the answer and its reason here, so
 * they always look the same; `by` (answered_by) tells them apart when they are removed again.
 */

function upsert(app, collection, eventId, memberId, data) {
  const found = app.findRecordsByFilter(collection, "event = {:e} && member = {:m}", "", 1, 0, { e: eventId, m: memberId });
  const rec = found.length ? found[0] : new Record(app.findCollectionByNameOrId(collection));
  for (const k of Object.keys(data)) rec.set(k, data[k]);
  rec.set("event", eventId);
  rec.set("member", memberId);
  app.save(rec);
}

/** Answers that were set automatically (start of answered_by, see lib/absences.js and lib/inactive.js). */
const AUTO = "automatisch";

/**
 * "no" for one event, with the reason (only visible to the person, Trainer and Betreuer).
 * A "no" the person (or the coach) gave themselves is kept with its own reason – otherwise it
 * would be lost when the absence is deleted again, because then the automatic answers are removed.
 */
function setNo(app, teamId, eventId, memberId, by, reason) {
  const existing = app.findRecordsByFilter("attendance", "event = {:e} && member = {:m}", "", 1, 0, { e: eventId, m: memberId });
  if (existing.length && existing[0].getString("status") === "no" && existing[0].getString("answered_by").indexOf(AUTO) !== 0) return;
  upsert(app, "attendance", eventId, memberId, { team: teamId, status: "no", answered_by: by });
  upsert(app, "attendance_reasons", eventId, memberId, { team: teamId, reason });
}

module.exports = { setNo };
