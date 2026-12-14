/**
 * Privacy rules that PocketBase's access rules can't express, because they're about single
 * fields (pure helpers, unit-tested; the glue is in privacy.pb.js):
 *
 * - Public team link (not logged in): only "Max M." instead of the full name – also in expanded
 *   records, and the full name can't be searched for or sorted by (that would reveal it letter
 *   by letter).
 * - Absences: the kind (Verletzt / Krank) and the note are health data. Only the person, the
 *   Trainer and the Betreuer see them; everybody else in the team sees "abwesend" + the period.
 */

/** Roles that see health details – the same people that see the reasons for a "no". */
const HEALTH_ROLES = ["coach", "staff"];
const HEALTH_KINDS = ["injured", "sick"];

const BLOCKED = "Diese Suche ist nicht erlaubt.";

/**
 * Is a list/view query allowed? Returns "" or an error message.
 * filter/sort: the query parameters; isPublic: not logged in; mayReadHealth: see HEALTH_ROLES;
 * mayReadAccounts: Trainer (sees the logins and their e-mail addresses).
 */
function queryProblem({ collection, filter, sort, isPublic, mayReadHealth, mayReadAccounts }) {
  const q = `${filter || ""} ${sort || ""}`;
  // Joins into other collections – the app never needs them.
  if (/@collection\b/.test(q)) return BLOCKED;
  // Change log: who made a change is a login (with e-mail) – only for those who see accounts.
  if (collection === "audit_log" && !mayReadAccounts && /\bactor\s*\./.test(q)) return BLOCKED;
  if (isPublic) {
    // Following relations backwards or into the member list could reach full names.
    if (/_via_/.test(q)) return BLOCKED;
    if (/\.\s*(name|checked_by|note)\b/.test(q)) return BLOCKED;
    if (collection === "members" && /\bname\b/.test(q)) return BLOCKED;
    if (collection === "duty_checks" && /\bchecked_by\b/.test(q)) return BLOCKED;
  }
  if (!mayReadHealth) {
    if (/\b(absences|attendance_reasons)_via_/.test(q)) return BLOCKED;
    if (collection === "absences" && /\b(kind|note)\b/.test(q)) return BLOCKED;
  }
  return "";
}

/** What another team member sees of an absence (kind "" = shown as "abwesend"). */
function redactAbsence(kind) {
  return { kind: HEALTH_KINDS.indexOf(kind) >= 0 ? "" : kind, note: "" };
}

module.exports = { queryProblem, redactAbsence, HEALTH_ROLES };
