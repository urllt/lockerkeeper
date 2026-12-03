/** Helpers for fixes.pb.js (handlers can't use top-level functions – each runs in its own runtime). */

/** The end must be after the begin, the meeting time not after the begin. */
function checkTimes(record) {
  const t = (f) => {
    const v = record.getString(f);
    return v ? new Date(v.replace(" ", "T")).getTime() : NaN;
  };
  const start = t("start");
  if (!isNaN(t("end")) && !(t("end") > start)) throw new BadRequestError("Das Ende muss nach dem Beginn liegen.");
  if (!isNaN(t("meet")) && t("meet") > start) throw new BadRequestError("Der Treffpunkt darf nicht nach dem Beginn liegen.");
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

module.exports = { checkTimes, shorten };
