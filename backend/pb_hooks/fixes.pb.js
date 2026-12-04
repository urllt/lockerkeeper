/// <reference path="../pb_data/types.d.ts" />

/**
 * - events: the end must be after the begin, the meeting time not after the begin
 * - team code: format and uniqueness with readable messages
 * - inactive members: automatic "no" for upcoming events (see lib/inactive.js)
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

// ---- Team code (chosen by the coach) -----------------------------------------------------------------
onRecordUpdateRequest((e) => {
  const body = e.requestInfo().body || {};
  if (body.public_key !== undefined && body.public_key !== e.record.original().getString("public_key")) {
    const msg = require(`${__hooks}/lib/messages.js`);
    const problem = require(`${__hooks}/lib/teamcode.js`).teamCodeProblem(body.public_key);
    if (problem) throw new BadRequestError(problem);
    const taken = e.app.findRecordsByFilter("teams", "public_key = {:k} && id != {:id}", "", 1, 0, { k: body.public_key, id: e.record.id });
    if (taken.length) throw new BadRequestError(msg.TEAM_CODE_TAKEN);
  }
  e.next();
}, "teams");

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
