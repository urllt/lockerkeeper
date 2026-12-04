/// <reference path="../pb_data/types.d.ts" />

/**
 * Confidential bookings removed again (the coach is often the treasurer, too): drops the
 * "private" field of transactions and audit_log and the rule parts added in
 * 1766100000_private_transactions.js. Bookings that were marked confidential become normal
 * bookings that everybody in the team sees.
 */
const TREASURER = `@request.auth.member.roles ~ "treasurer"`;
const VISIBLE = ` && (private = false || ${TREASURER})`;
const ONLY_TREASURER_SETS = ` && (@request.body.private:isset = false || @request.body.private = false || ${TREASURER})`;

/** Removes the added parts and the outer brackets put around the original rule. */
function strip(rule, ...parts) {
  if (rule === null || rule === undefined) return rule;
  let r = rule;
  let changed = false;
  for (const p of parts) {
    if (r.indexOf(p) >= 0) {
      r = r.split(p).join("");
      changed = true;
    }
  }
  if (changed && r.startsWith("(") && r.endsWith(")")) r = r.slice(1, -1);
  return r;
}

migrate(
  (app) => {
    const tx = app.findCollectionByNameOrId("transactions");
    tx.listRule = strip(tx.listRule, VISIBLE);
    tx.viewRule = strip(tx.viewRule, VISIBLE);
    tx.createRule = strip(tx.createRule, ONLY_TREASURER_SETS);
    tx.updateRule = strip(tx.updateRule, VISIBLE, ONLY_TREASURER_SETS);
    tx.deleteRule = strip(tx.deleteRule, VISIBLE);
    if (tx.fields.getByName("private")) tx.fields.removeByName("private");
    app.save(tx);

    const log = app.findCollectionByNameOrId("audit_log");
    log.listRule = strip(log.listRule, VISIBLE);
    log.viewRule = strip(log.viewRule, VISIBLE);
    if (log.fields.getByName("private")) log.fields.removeByName("private");
    app.save(log);
  },
  () => {
    // Not restored – the feature is gone.
  },
);
