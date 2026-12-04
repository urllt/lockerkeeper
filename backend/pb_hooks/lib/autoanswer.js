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

/** "no" for one event, with the reason (only visible to the person, Trainer and Betreuer). */
function setNo(app, teamId, eventId, memberId, by, reason) {
  upsert(app, "attendance", eventId, memberId, { team: teamId, status: "no", answered_by: by });
  upsert(app, "attendance_reasons", eventId, memberId, { team: teamId, reason });
}

module.exports = { setNo };
