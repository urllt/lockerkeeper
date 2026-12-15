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
  transactions: "Buchung",
  penalties: "Strafe",
  penalty_types: "Strafenkatalog",
  contributions: "Beitrag",
  users: "Konto",
  event_tasks: "Aufgabe",
  event_guests: "Gast",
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
  public_key: "Team-Code",
  public_fund: "Team-Link: offene Beiträge und Strafen",
  public_ledger: "Team-Link: Kassenstand und Buchungen",
  note: "Notiz",
  round: "Runde",
  member: "Mitglied",
  duty_type: "Dienst",
  done_at: "Erledigt am",
  per_minutes: "Pro angefangene Minuten",
  minutes: "Minuten zu spät",
  amount: "Betrag",
  date: "Datum",
  category: "Art",
  description: "Beschreibung",
  penalty: "Strafe",
  penalty_type: "Strafenkatalog",
  contribution: "Beitrag",
  due: "Fällig am",
  excluded_contributions: "Befreit von Beitrag",
  meet: "Treffen",
  end: "Ende",
  deadline: "Antwortfrist",
  notes: "Hinweise",
  status: "Status",
  role: "Berechtigung",
  email: "E-Mail",
  event: "Termin",
};

/** Relation fields → collection they point to (to show names instead of ids). */
const RELATION = {
  excluded_duty_types: "duty_types",
  member: "members",
  duty_type: "duty_types",
  penalty: "penalties",
  penalty_type: "penalty_types",
  contribution: "contributions",
  excluded_contributions: "contributions",
  event: "events",
};

const IGNORED = {
  id: 1, created: 1, updated: 1, team: 1, checked_by: 1, booked_by: 1, sort: 1, collectionId: 1, collectionName: 1,
  verified: 1, emailVisibility: 1, avatar: 1, password: 1, tokenKey: 1, series: 1,
};
const STATUS = { pending: "wartet auf Freigabe", approved: "freigegeben" };
const PERMISSION = { player: "Spieler", treasurer: "Kassenwart", coach: "Trainer" };
const KIND = { game: "Spiel", training: "Training", other: "Sonstiges" };
const PENALTY_KIND = { money: "Geldstrafe", other: "Sachstrafe" };
const CATEGORY = { contribution: "Beitrag", penalty: "Strafe", income: "Einnahme", expense: "Ausgabe" };

/** 12.5 → "12,50 €", with sign if requested. */
function euro(value, signed) {
  const n = Number(value) || 0;
  const text = Math.abs(n).toFixed(2).replace(".", ",") + " €";
  if (!signed) return (n < 0 ? "-" : "") + text;
  return (n < 0 ? "−" : "+") + text;
}

const ROLE = { player: "Spieler", inactive: "Inaktiv", coach: "Trainer", staff: "Betreuer", treasurer: "Kassenwart" };

/**
 * @param {{
 *   collection: string,
 *   action: "create" | "update" | "delete",
 *   before?: Record<string, any> | null,   // field values before (update/delete)
 *   after?: Record<string, any> | null,    // field values after (create/update)
 *   nameOf: (collection: string, id: string) => string,
 *   kindOf?: (dutyTypeId: string) => string,   // "list" for a Merkliste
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
    if (field === "kind") return (collection === "penalty_types" ? PENALTY_KIND : KIND)[value] || String(value || "");
    if (field === "category") return CATEGORY[value] || String(value || "");
    if (field === "status") return STATUS[value] || String(value || "");
    if (field === "role") return PERMISSION[value] || String(value || "");
    if (field === "amount") return value === "" || value === null || value === undefined ? "" : euro(value, collection === "transactions");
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
      from = "alter Code";
      to = "neuer Code";
    }
    if (from === to) continue;
    if (action !== "update" && from === "" && to === "") continue;
    changes.push({ field, label: FIELD_LABEL[field] || field, from, to });
  }
  if (action === "update" && changes.length === 0) return null;

  let summary;
  if (collection === "duty_checks") {
    const isList = input.kindOf && input.kindOf(current.duty_type) === "list";
    if (isList) {
      const list = `„${nameOf("duty_types", current.duty_type)}“`;
      const who = nameOf("members", current.member);
      summary = { create: `Auf die Liste ${list}: ${who}`, update: `Liste ${list} geändert: ${who}`, delete: `Von der Liste ${list} gestrichen: ${who}` }[action];
    } else {
      const what = `${nameOf("members", current.member)} – ${nameOf("duty_types", current.duty_type)} ${current.round}`;
      summary = { create: "Haken gesetzt", update: "Haken geändert", delete: "Haken entfernt" }[action] + ": " + what;
    }
  } else if (collection === "event_tasks") {
    const what = `${current.name} bei „${nameOf("events", current.event)}“`;
    const was = before.member ? nameOf("members", before.member) : "";
    const now = after.member ? nameOf("members", after.member) : "";
    if (action === "create") summary = `Aufgabe hinzugefügt: ${what}${now ? " – " + now : ""}`;
    else if (action === "delete") summary = `Aufgabe entfernt: ${what}${was ? " – " + was : ""}`;
    else if (before.member !== after.member && !before.member) summary = `Aufgabe übernommen: ${what} – ${now}`;
    else if (before.member !== after.member && !after.member) summary = `Aufgabe wieder offen: ${what} (war ${was})`;
    else if (before.member !== after.member) summary = `Aufgabe neu vergeben: ${what} – ${now} (war ${was})`;
    else summary = `Aufgabe geändert: ${what}`;
  } else if (collection === "event_guests") {
    const what = `${current.name} bei „${nameOf("events", current.event)}“`;
    summary = { create: `Gast eingetragen: ${what}`, update: `Gast geändert: ${what}`, delete: `Gast entfernt: ${what}` }[action];
  } else if (collection === "transactions") {
    const parts = [euro(current.amount, true), current.description || CATEGORY[current.category] || ""];
    if (current.member) parts.push(`(${nameOf("members", current.member)})`);
    summary = `Buchung ${{ create: "hinzugefügt", update: "geändert", delete: "storniert" }[action]}: ${parts.filter(Boolean).join(" ")}`;
  } else if (collection === "users") {
    const who = current.name || current.email || "";
    const statusChange = changes.find((c) => c.field === "status");
    if (action === "update" && statusChange && after.status === "approved") summary = `Konto freigegeben: ${who}`;
    else if (action === "delete") summary = `Konto gelöscht: ${who}`;
    else summary = `Konto ${VERB[action]}: ${who}`;
  } else if (collection === "penalties") {
    const what = Number(current.amount) > 0 ? ` (${euro(current.amount)})` : " (Sachstrafe)";
    summary = `Strafe ${VERB[action]}: ${current.title} – ${nameOf("members", current.member)}${what}`;
    if (action === "update" && changes.length === 1 && changes[0].field === "done_at") {
      summary = `Strafe ${changes[0].to ? "erledigt" : "wieder offen"}: ${current.title} – ${nameOf("members", current.member)}`;
    }
  } else {
    const noun = NOUN[collection] || collection;
    let label = current.name || current.title || "";
    if (collection === "events" && current.start) label += ` (${String(current.start).slice(0, 10)})`;
    summary = `${noun} ${VERB[action]}${label ? ": " + label : ""}`;
    if (action === "update" && collection === "teams" && changes.length === 1 && changes[0].field === "public_key") {
      summary = "Team-Code geändert (alter Link ungültig)";
    }
  }
  return { summary, changes };
}

module.exports = { describe, FIELD_LABEL, euro };
