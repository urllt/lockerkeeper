/// <reference path="../pb_data/types.d.ts" />

/**
 * GET /api/lockerkeeper/public/{key}/fund
 * For the public team view (secret team link, no login), only if the coach switched on
 * "Offene Beiträge und Strafen zeigen" (teams.public_fund):
 *   - all contributions and who has paid them (member + date)
 *   - all open fines (unpaid money fines, non-monetary fines not done yet)
 *   - the fines catalogue (name, amount, description)
 * Nothing else of the team fund: no balance, no other bookings, no names of who booked –
 * except, TEMPORARILY, with "Kassenstand und Buchungen zeigen" (teams.public_ledger):
 *   - ledger: all bookings (date, amount, category, description, member), still without who booked
 *   - settled: paid / done fines with the date
 */
routerAdd("GET", "/api/lockerkeeper/public/{key}/fund", (e) => {
  const team = require(`${__hooks}/lib/accounts.js`).teamByPublicKey($app, e.request.pathValue("key"));
  return e.json(200, require(`${__hooks}/lib/publicfund.js`).publicFund($app, team));
});
