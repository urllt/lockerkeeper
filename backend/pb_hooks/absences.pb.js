/// <reference path="../pb_data/types.d.ts" />

/** Absences: check the period, keep the automatic "no" answers in sync, log changes. */

onRecordCreate((e) => {
  if (e.record.getString("to").slice(0, 10) < e.record.getString("from").slice(0, 10)) {
    throw new BadRequestError("„Bis“ darf nicht vor „von“ liegen.");
  }
  e.next();
}, "absences");

// Who entered it (the auth info is only available in the request hook).
onRecordCreateRequest((e) => {
  if (e.auth) e.record.set("created_by", e.auth.getString("name") || e.auth.getString("email"));
  e.next();
}, "absences");

onRecordUpdate((e) => {
  if (e.record.getString("to").slice(0, 10) < e.record.getString("from").slice(0, 10)) {
    throw new BadRequestError("„Bis“ darf nicht vor „von“ liegen.");
  }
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

// Change log (without the note – that is only for the person, Trainer and Betreuer).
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
    collection: "attendance",
    record_id: e.record.id,
    summary: `Abwesenheit eingetragen: ${name} – ${KIND_LABEL[e.record.getString("kind")] || "Abwesend"} ` +
      `(${e.record.getString("from").slice(0, 10)} bis ${e.record.getString("to").slice(0, 10)})`,
  });
  e.next();
}, "absences");
