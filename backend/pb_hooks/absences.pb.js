/// <reference path="../pb_data/types.d.ts" />

/** Absences: check the period, keep the automatic "no" answers in sync, log changes. */

onRecordCreate((e) => {
  require(`${__hooks}/lib/fixes.js`).checkAbsence(e.app, e.record);
  e.next();
}, "absences");

// Who entered it (the auth info is only available in the request hook).
onRecordCreateRequest((e) => {
  if (e.auth) e.record.set("created_by", require(`${__hooks}/lib/accounts.js`).accountName(e.auth));
  e.next();
}, "absences");

onRecordUpdate((e) => {
  require(`${__hooks}/lib/fixes.js`).checkAbsence(e.app, e.record);
  e.next();
}, "absences");

onRecordAfterCreateSuccess((e) => {
  require(`${__hooks}/lib/absences.js`).refreshMember(e.app, e.record.getString("team"), e.record.getString("member"));
  e.next();
}, "absences");

onRecordAfterUpdateSuccess((e) => {
  const abs = require(`${__hooks}/lib/absences.js`);
  abs.refreshMember(e.app, e.record.getString("team"), e.record.getString("member"));
  const before = e.record.original().getString("member");
  if (before && before !== e.record.getString("member")) abs.refreshMember(e.app, e.record.getString("team"), before);
  e.next();
}, "absences");

onRecordAfterDeleteSuccess((e) => {
  require(`${__hooks}/lib/absences.js`).refreshMember(e.app, e.record.getString("team"), e.record.getString("member"));
  e.next();
}, "absences");

// New events: absent members get "no" automatically.
onRecordAfterCreateSuccess((e) => {
  require(`${__hooks}/lib/absences.js`).markNewEvent(e.app, e.record);
  e.next();
}, "events");

// Change log (without the note). The kind is health data: these entries are only readable for
// Trainer and Betreuer (audit_log rule, collection "absences").
onRecordAfterCreateSuccess((e) => {
  const acc = require(`${__hooks}/lib/accounts.js`);
  const { KIND_LABEL } = require(`${__hooks}/lib/absences.js`);
  let name = "";
  try {
    name = e.app.findRecordById("members", e.record.getString("member")).getString("name");
  } catch (_) {}
  acc.logEntry(e.app, {
    team: e.record.getString("team"),
    actor_name: e.record.getString("created_by") || "System",
    action: "create",
    collection: "absences",
    record_id: e.record.id,
    summary: `Abwesenheit eingetragen: ${name} – ${KIND_LABEL[e.record.getString("kind")] || "Abwesend"} ` +
      `(${e.record.getString("from").slice(0, 10)} bis ${e.record.getString("to").slice(0, 10)})`,
  });
  e.next();
}, "absences");
