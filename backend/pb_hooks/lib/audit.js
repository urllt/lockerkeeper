/**
 * Turns a record change into a readable log entry (German UI texts) – pure logic,
 * no PocketBase APIs, so it can be unit tested with Node (see backend/tests).
 *
 * To log a new collection later (e.g. fines, transactions), add it to LOGGED in
 * pb_hooks/audit.pb.js and give it a label here.
 */

const NOUN = {
  duty_checks: "Haken",
  members: "Mitglied",
  duty_types: "Dienst",
  events: "Termin",
  teams: "Team",
};

const VERB = {
  create: "hinzugefügt",
  update: "geändert",
  delete: "gelöscht",
};

const FIELD_LABEL = {
  name: "Name",
  excluded_duty_types: "Ausgeschlossen von",
  roles: "Rollen",
  icon: "Symbol",
  rounds: "Runden",
  title: "Titel",
  kind: "Art",
  start: "Beginn",
  location: "Ort",
  home: "Heimspiel",
  public_key: "Team-Link",
  note: "Notiz",
  round: "Runde",
  member: "Mitglied",
  duty_type: "Dienst",
  done_at: "Erledigt am",
};

/** Relation fields → collection they point to (to show names instead of ids). */
const RELATION = {
  excluded_duty_types: "duty_types",
  member: "members",
  duty_type: "duty_types",
};

const IGNORED = { id: 1, created: 1, updated: 1, team: 1, checked_by: 1, sort: 1, collectionId: 1, collectionName: 1 };
const KIND = { game: "Spiel", training: "Training", other: "Sonstiges" };
const ROLE = { player: "Spieler:in", inactive: "Inaktiv", coach: "Trainer:in", staff: "Betreuer:in", treasurer: "Kassenwart:in" };

/**
 * @param {{
 *   collection: string,
 *   action: "create" | "update" | "delete",
 *   before?: Record<string, any> | null,   // field values before (update/delete)
 *   after?: Record<string, any> | null,    // field values after (create/update)
 *   nameOf: (collection: string, id: string) => string,
 * }} input
 * @returns {{ summary: string, changes: { field: string, label: string, from: string, to: string }[] } | null}
 *          null when nothing relevant changed
 */
function describe(input) {
  const { collection, action, nameOf } = input;
  const before = input.before || {};
  const after = input.after || {};
  const current = action === "delete" ? before : after;

  const display = (field, value) => {
    if (RELATION[field]) {
      const ids = Array.isArray(value) ? value : value ? [value] : [];
      return ids.map((id) => nameOf(RELATION[field], id)).join(", ");
    }
    if (field === "kind") return KIND[value] || String(value || "");
    if (field === "roles") return (Array.isArray(value) ? value : value ? [value] : []).map((r) => ROLE[r] || r).join(", ");
    if (typeof value === "boolean") return value ? "ja" : "nein";
    if (value === null || value === undefined) return "";
    if (Array.isArray(value)) return value.join(", ");
    return String(value);
  };

  // Changed fields (for updates), or all filled fields (create/delete).
  const fields = Object.keys(Object.assign({}, before, after)).filter((f) => !IGNORED[f]);
  const changes = [];
  for (const field of fields) {
    let from = action === "create" ? "" : display(field, before[field]);
    let to = action === "delete" ? "" : display(field, after[field]);
    if (field === "public_key") {
      // Never write the secret key itself into the log.
      if (action !== "update" || before[field] === after[field]) continue;
      from = "alter Link";
      to = "neuer Link";
    }
    if (from === to) continue;
    if (action !== "update" && from === "" && to === "") continue;
    changes.push({ field, label: FIELD_LABEL[field] || field, from, to });
  }
  if (action === "update" && changes.length === 0) return null;

  let summary;
  if (collection === "duty_checks") {
    const what = `${nameOf("members", current.member)} – ${nameOf("duty_types", current.duty_type)} ${current.round}`;
    summary = { create: "Haken gesetzt", update: "Haken geändert", delete: "Haken entfernt" }[action] + ": " + what;
  } else {
    const noun = NOUN[collection] || collection;
    let label = current.name || current.title || "";
    if (collection === "events" && current.start) label += ` (${String(current.start).slice(0, 10)})`;
    summary = `${noun} ${VERB[action]}${label ? ": " + label : ""}`;
    if (action === "update" && collection === "teams" && changes.length === 1 && changes[0].field === "public_key") {
      summary = "Neuer Team-Link erzeugt (alter Link ungültig)";
    }
  }
  return { summary, changes };
}

module.exports = { describe, FIELD_LABEL };
