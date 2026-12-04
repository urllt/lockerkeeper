/// <reference path="../pb_data/types.d.ts" />

/**
 * Confidential bookings ("vertraulich"): an income or expense can be marked as visible only
 * to accounts with the Kassenwart tick – e.g. Christmas presents for the coaches.
 *
 *   transactions.private – hidden from everybody without the treasurer tick (also from
 *                          coaches): list, view, change, cancel. Only treasurers can set it.
 *   audit_log.private    – log entries of such bookings are hidden the same way.
 */
const TREASURER = `@request.auth.member.roles ~ "treasurer"`;
const VISIBLE = ` && (private = false || ${TREASURER})`;
const ONLY_TREASURER_SETS = ` && (@request.body.private:isset = false || @request.body.private = false || ${TREASURER})`;

migrate(
  (app) => {
    const tx = app.findCollectionByNameOrId("transactions");
    tx.fields.add(new BoolField({ name: "private" }));
    tx.listRule = `(${tx.listRule})${VISIBLE}`;
    tx.viewRule = `(${tx.viewRule})${VISIBLE}`;
    tx.createRule = `(${tx.createRule})${ONLY_TREASURER_SETS}`;
    tx.updateRule = `(${tx.updateRule})${VISIBLE}${ONLY_TREASURER_SETS}`;
    tx.deleteRule = `(${tx.deleteRule})${VISIBLE}`;
    app.save(tx);

    const log = app.findCollectionByNameOrId("audit_log");
    log.fields.add(new BoolField({ name: "private" }));
    log.listRule = `(${log.listRule})${VISIBLE}`;
    log.viewRule = `(${log.viewRule})${VISIBLE}`;
    app.save(log);
  },
  (app) => {
    const strip = (rule, ...parts) => {
      let r = rule;
      for (const p of parts) r = r.replace(p, "");
      return r.replace(/^\(/, "").replace(/\)$/, "");
    };
    const tx = app.findCollectionByNameOrId("transactions");
    tx.fields.removeByName("private");
    tx.listRule = strip(tx.listRule, VISIBLE);
    tx.viewRule = strip(tx.viewRule, VISIBLE);
    tx.createRule = strip(tx.createRule, ONLY_TREASURER_SETS);
    tx.updateRule = strip(tx.updateRule, ONLY_TREASURER_SETS, VISIBLE);
    tx.deleteRule = strip(tx.deleteRule, VISIBLE);
    app.save(tx);
    const log = app.findCollectionByNameOrId("audit_log");
    log.fields.removeByName("private");
    log.listRule = strip(log.listRule, VISIBLE);
    log.viewRule = strip(log.viewRule, VISIBLE);
    app.save(log);
  },
);
