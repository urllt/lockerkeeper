/// <reference path="../pb_data/types.d.ts" />

/**
 * - events: the end must be after the begin, the meeting time not after the begin
 * - inactive members: automatic "no" for upcoming events (see lib/inactive.js)
 * - public team link: only first name + initial of the last name
 */

// ---- Event times -----------------------------------------------------------------------------
onRecordCreate((e) => {
  require(`${__hooks}/lib/fixes.js`).checkTimes(e.record);
  e.next();
}, "events");
onRecordUpdate((e) => {
  require(`${__hooks}/lib/fixes.js`).checkTimes(e.record);
  e.next();
}, "events");

// ---- Inactive members --------------------------------------------------------------------------
onRecordAfterCreateSuccess((e) => {
  const inactive = require(`${__hooks}/lib/inactive.js`);
  inactive.markNewEvent(e.app, e.record);
  e.next();
}, "events");

onRecordAfterCreateSuccess((e) => {
  const inactive = require(`${__hooks}/lib/inactive.js`);
  if (inactive.isInactive(e.record)) inactive.markUpcoming(e.app, e.record);
  e.next();
}, "members");

onRecordUpdateRequest((e) => {
  const inactive = require(`${__hooks}/lib/inactive.js`);
  const acc = require(`${__hooks}/lib/accounts.js`);
  const wasInactive = inactive.isInactive(e.record.original());
  e.next();
  const isInactive = inactive.isInactive(e.record);
  if (wasInactive === isInactive) return;
  const n = isInactive ? inactive.markUpcoming(e.app, e.record) : inactive.clearUpcoming(e.app, e.record);
  // Active again: absences entered meanwhile apply again.
  if (!isInactive) require(`${__hooks}/lib/absences.js`).refreshMember(e.app, e.record.getString("team"), e.record.id);
  if (n > 0) {
    acc.logEntry(e.app, {
      team: e.record.getString("team"),
      actor: e.auth && e.auth.collection().name === "users" ? e.auth.id : "",
      actor_name: e.auth ? e.auth.getString("name") || e.auth.getString("email") : "System",
      action: "update",
      collection: "attendance",
      record_id: e.record.id,
      summary: isInactive
        ? `Automatisch abgesagt (inaktiv): ${e.record.getString("name")} – ${n} kommende Termine`
        : `Wieder aktiv: Antworten von ${e.record.getString("name")} für ${n} kommende Termine zurückgesetzt`,
    });
  }
}, "members");

// ---- Public team link: short names --------------------------------------------------------------
onRecordsListRequest((e) => {
  require(`${__hooks}/lib/fixes.js`).shorten(e, e.records);
  e.next();
}, "members", "duty_checks");
onRecordViewRequest((e) => {
  require(`${__hooks}/lib/fixes.js`).shorten(e, [e.record]);
  e.next();
}, "members", "duty_checks");
