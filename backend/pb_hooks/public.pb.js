/// <reference path="../pb_data/types.d.ts" />

/**
 * GET /api/lockerkeeper/public/{key}/fund
 * For the public team view (secret team link, no login), only if the coach switched on
 * "Offene Beiträge und Strafen zeigen" (teams.public_fund):
 *   - all contributions and who has paid them (member + date)
 *   - all open fines (unpaid money fines, non-monetary fines not done yet)
 * Nothing else of the team fund: no balance, no other bookings, no names of who booked.
 */
routerAdd("GET", "/api/lockerkeeper/public/{key}/fund", (e) => {
  const key = e.request.pathValue("key");
  if (!key) throw new NotFoundError("Unbekanntes Team.");
  let team;
  try {
    team = $app.findFirstRecordByData("teams", "public_key", key);
  } catch (_) {
    throw new NotFoundError("Unbekanntes Team.");
  }
  if (!team.getBool("public_fund")) return e.json(200, { enabled: false, contributions: [], payments: [], penalties: [] });

  const byTeam = { team: team.id };
  const contributions = $app
    .findRecordsByFilter("contributions", "team = {:team}", "due,created", 0, 0, byTeam)
    .map((c) => ({ id: c.id, name: c.getString("name"), amount: c.getFloat("amount"), due: c.getString("due") }));

  const payments = $app
    .findRecordsByFilter("transactions", "team = {:team} && category = 'contribution' && contribution != ''", "", 0, 0, byTeam)
    .map((t) => ({ contribution: t.getString("contribution"), member: t.getString("member"), date: t.getString("date") }));

  const paidFines = {};
  for (const t of $app.findRecordsByFilter("transactions", "team = {:team} && penalty != ''", "", 0, 0, byTeam)) {
    paidFines[t.getString("penalty")] = true;
  }
  const descriptions = {};
  for (const t of $app.findRecordsByFilter("penalty_types", "team = {:team}", "", 0, 0, byTeam)) {
    descriptions[t.id] = t.getString("description");
  }
  const penalties = [];
  for (const p of $app.findRecordsByFilter("penalties", "team = {:team}", "-date,-created", 0, 0, byTeam)) {
    const amount = p.getFloat("amount");
    const open = amount > 0 ? !paidFines[p.id] : !p.getString("done_at");
    if (!open) continue;
    penalties.push({
      member: p.getString("member"),
      title: p.getString("title"),
      amount,
      date: p.getString("date"),
      // Non-monetary fines: what has to be done (from the catalogue).
      description: amount > 0 ? "" : descriptions[p.getString("penalty_type")] || "",
    });
  }
  return e.json(200, { enabled: true, contributions, payments, penalties });
});
