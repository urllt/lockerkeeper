/// <reference path="../pb_data/types.d.ts" />

/**
 * GET /api/lockerkeeper/public/{key}/contributions
 * For the public team view (secret team link, no login): the contributions marked
 * "public" and who has paid them (member + date). No other team fund data, no amounts
 * of other bookings, no names of who booked them.
 */
routerAdd("GET", "/api/lockerkeeper/public/{key}/contributions", (e) => {
  const key = e.request.pathValue("key");
  if (!key) throw new NotFoundError("Unbekanntes Team.");
  let team;
  try {
    team = $app.findFirstRecordByData("teams", "public_key", key);
  } catch (_) {
    throw new NotFoundError("Unbekanntes Team.");
  }

  const contributions = $app
    .findRecordsByFilter("contributions", "team = {:team} && public = true", "due,created", 0, 0, { team: team.id })
    .map((c) => ({ id: c.id, name: c.getString("name"), amount: c.getFloat("amount"), due: c.getString("due") }));

  const payments = [];
  for (const c of contributions) {
    const paid = $app.findRecordsByFilter(
      "transactions",
      "team = {:team} && category = 'contribution' && contribution = {:c}",
      "",
      0,
      0,
      { team: team.id, c: c.id },
    );
    for (const t of paid) payments.push({ contribution: c.id, member: t.getString("member"), date: t.getString("date") });
  }
  return e.json(200, { contributions, payments });
});
