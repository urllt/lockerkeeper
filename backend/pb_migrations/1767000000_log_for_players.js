/// <reference path="../pb_data/types.d.ts" />

/**
 * Change log ("Protokoll") for everybody in the team – so far only Trainer and Kassenwart.
 * Two kinds of entries stay with the people who could already see them:
 *   - accounts ("users": e-mail addresses, "invite": invite link) – Trainer and Kassenwart
 *   - absences ("Abwesenheit eingetragen: … – Verletzt"): health data – Trainer and Betreuer
 *     (the same people that see the kind of an absence, see lib/privacy.js)
 * Absences were logged as "attendance" so far; they get their own collection name here.
 * Changes in the dashboard were logged as "Administrator (e-mail)" – now just "Administrator";
 * accounts without a name were written with their e-mail address – now the part before the "@".
 */
const ME = `@request.auth.id != "" && @request.auth.collectionName = "users" && @request.auth.status = "approved"`;
const has = (role) => `@request.auth.member.roles ~ '"${role}"'`;

migrate(
  (app) => {
    const rule =
      `((${ME} && @request.auth.team = team) && ` +
      `(${has("coach")} || ${has("treasurer")} || (collection != "users" && collection != "invite")) && ` +
      `(${has("coach")} || ${has("staff")} || collection != "absences"))`;
    const log = app.findCollectionByNameOrId("audit_log");
    log.listRule = rule;
    log.viewRule = rule;
    app.save(log);

    for (const r of app.findRecordsByFilter("audit_log", `collection = "attendance" && summary ~ "Abwesenheit eingetragen"`, "", 0, 0)) {
      r.set("collection", "absences");
      app.save(r);
    }
    for (const r of app.findRecordsByFilter("audit_log", `actor_name ~ "Administrator ("`, "", 0, 0)) {
      r.set("actor_name", "Administrator");
      app.save(r);
    }
    // Plain SQL: no record hooks (e.g. absences recompute answers when saved).
    for (const [table, field] of [["audit_log", "actor_name"], ["duty_checks", "checked_by"], ["transactions", "booked_by"], ["attendance", "answered_by"], ["absences", "created_by"]]) {
      app.db()
        .newQuery(`UPDATE ${table} SET ${field} = substr(${field}, 1, instr(${field}, '@') - 1) WHERE instr(${field}, '@') > 0`)
        .execute();
    }
  },
  (app) => {
    const rule = `((${ME} && @request.auth.team = team) && (${has("coach")} || ${has("treasurer")}))`;
    const log = app.findCollectionByNameOrId("audit_log");
    log.listRule = rule;
    log.viewRule = rule;
    app.save(log);
  },
);
