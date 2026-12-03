/** Helpers for fixes.pb.js (handlers can't use top-level functions – each runs in its own runtime). */

/** The end must be after the begin, the meeting time not after the begin. */
function checkTimes(record) {
  const t = (f) => {
    const v = record.getString(f);
    return v ? new Date(v.replace(" ", "T")).getTime() : NaN;
  };
  const msg = require(`${__hooks}/lib/messages.js`);
  const start = t("start");
  if (!isNaN(t("meet")) && t("meet") > start) throw new BadRequestError(msg.MEET_AFTER_START);
  if (!isNaN(t("end")) && !(t("end") > start)) throw new BadRequestError(msg.END_BEFORE_START);
}

/** Absences: "to" not before "from", no overlapping absences of the same member. */
function checkAbsence(app, record) {
  const msg = require(`${__hooks}/lib/messages.js`);
  const from = record.getString("from").slice(0, 10);
  const to = record.getString("to").slice(0, 10);
  if (to < from) throw new BadRequestError(msg.ABSENCE_TO_BEFORE_FROM);
  const others = app.findRecordsByFilter(
    "absences",
    "member = {:m} && id != {:id} && from <= {:to} && to >= {:from}",
    "", 1, 0,
    { m: record.getString("member"), id: record.id || "-", from: from + " 00:00:00.000Z", to: to + " 00:00:00.000Z" },
  );
  if (others.length) {
    let name = "";
    try {
      name = app.findRecordById("members", record.getString("member")).getString("name");
    } catch (_) {}
    throw new BadRequestError(msg.absenceOverlap(name));
  }
}

/** Public team link (not logged in): only first name + initial of the last name. */
function shorten(e, records) {
  if (e.auth) return;
  const { shortName } = require(`${__hooks}/lib/names.js`);
  for (const r of records) {
    if (r.collection().name === "members") r.set("name", shortName(r.getString("name")));
    if (r.collection().name === "duty_checks" && r.getString("checked_by")) r.set("checked_by", shortName(r.getString("checked_by")));
  }
}

module.exports = { checkTimes, checkAbsence, shorten };
