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
  }
);
