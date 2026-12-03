/**
 * Inactive members: automatically "no" with reason "Inaktiv" for every upcoming event.
 * When the Inaktiv tick is removed again, their answers for upcoming events are deleted
 * (as if they hadn't answered yet). Past events are never touched.
 */

const REASON = "Inaktiv";
const BY = "automatisch (inaktiv)";

const nowPb = () => new Date().toISOString().replace("T", " ");

function upsert(app, collection, eventId, memberId, data) {
  const found = app.findRecordsByFilter(collection, "event = {:e} && member = {:m}", "", 1, 0, { e: eventId, m: memberId });
  const rec = found.length ? found[0] : new Record(app.findCollectionByNameOrId(collection));
  for (const k of Object.keys(data)) rec.set(k, data[k]);
  rec.set("event", eventId);
  rec.set("member", memberId);
  app.save(rec);
}

function absent(app, teamId, eventId, memberId) {
  upsert(app, "attendance", eventId, memberId, { team: teamId, status: "no", answered_by: BY });
  upsert(app, "attendance_reasons", eventId, memberId, { team: teamId, reason: REASON });
}

/** Member became inactive: "no" for all upcoming events of the team. Returns the number of events. */
function markUpcoming(app, member) {
  const teamId = member.getString("team");
  const events = app.findRecordsByFilter("events", "team = {:t} && start > {:now}", "start", 0, 0, { t: teamId, now: nowPb() });
  for (const ev of events) absent(app, teamId, ev.id, member.id);
  return events.length;
}

/** Member is active again: forget their answers for upcoming events. Returns the number removed. */
function clearUpcoming(app, member) {
  const params = { m: member.id, now: nowPb() };
  const filter = "member = {:m} && event.start > {:now}";
  let n = 0;
  for (const col of ["attendance", "attendance_reasons"]) {
    for (const rec of app.findRecordsByFilter(col, filter, "", 0, 0, params)) {
      app.delete(rec);
      if (col === "attendance") n++;
    }
  }
  return n;
}

/** New event: every inactive member of the team gets "no". */
function markNewEvent(app, event) {
  if (new Date(event.getString("start").replace(" ", "T")).getTime() <= Date.now()) return;
  const teamId = event.getString("team");
  for (const m of app.findRecordsByFilter("members", "team = {:t} && roles ~ 'inactive'", "", 0, 0, { t: teamId })) {
    absent(app, teamId, event.id, m.id);
  }
}

const isInactive = (record) => record.getStringSlice("roles").indexOf("inactive") >= 0;

module.exports = { markUpcoming, clearUpcoming, markNewEvent, isInactive, REASON };
