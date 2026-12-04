/**
 * The team fund as shown on the public team link (see public.pb.js) – only what the coach
 * switched on, never who booked something.
 */

const DISABLED = { enabled: false, contributions: [], payments: [], penalties: [], penaltyTypes: [] };

function publicFund(app, team) {
  if (!team.getBool("public_fund")) return DISABLED;

  const byTeam = { team: team.id };
  const contributions = app
    .findRecordsByFilter("contributions", "team = {:team}", "due,created", 0, 0, byTeam)
    .map((c) => ({ id: c.id, name: c.getString("name"), amount: c.getFloat("amount"), due: c.getString("due") }));

  const payments = app
    .findRecordsByFilter("transactions", "team = {:team} && category = 'contribution' && contribution != ''", "", 0, 0, byTeam)
    .map((t) => ({ contribution: t.getString("contribution"), member: t.getString("member"), date: t.getString("date") }));

  const paidFines = {};
  for (const t of app.findRecordsByFilter("transactions", "team = {:team} && penalty != ''", "", 0, 0, byTeam)) {
    paidFines[t.getString("penalty")] = t.getString("date") || true;
  }
  const descriptions = {};
  const penaltyTypes = [];
  for (const t of app.findRecordsByFilter("penalty_types", "team = {:team}", "name", 0, 0, byTeam)) {
    descriptions[t.id] = t.getString("description");
    penaltyTypes.push({
      id: t.id,
      name: t.getString("name"),
      kind: t.getString("kind") || "money",
      amount: t.getFloat("amount"),
      per_minutes: t.getInt("per_minutes"),
      description: t.getString("description"),
    });
  }
  const showLedger = team.getBool("public_ledger");
  const penalties = [];
  const settled = [];
  for (const p of app.findRecordsByFilter("penalties", "team = {:team}", "-date,-created", 0, 0, byTeam)) {
    const amount = p.getFloat("amount");
    const settledAt = amount > 0 ? paidFines[p.id] : p.getString("done_at");
    if (settledAt) {
      // TEMPORARY (with the bookings): paid / done fines too.
      if (showLedger) settled.push({ member: p.getString("member"), title: p.getString("title"), amount, date: p.getString("date"), settled_at: settledAt });
      continue;
    }
    penalties.push({
      member: p.getString("member"),
      title: p.getString("title"),
      amount,
      date: p.getString("date"),
      // Non-monetary fines: what has to be done (from the catalogue).
      description: amount > 0 ? "" : descriptions[p.getString("penalty_type")] || "",
    });
  }
  // TEMPORARY (until everybody can log in): balance and bookings, see migration 1766900000.
  const ledger = showLedger
    ? app.findRecordsByFilter("transactions", "team = {:team}", "-date,-created", 0, 0, byTeam).map((t) => ({
        id: t.id,
        date: t.getString("date"),
        amount: t.getFloat("amount"),
        category: t.getString("category"),
        description: t.getString("description"),
        member: t.getString("member"),
      }))
    : null;
  return { enabled: true, contributions, payments, penalties, penaltyTypes, ledger, settled: showLedger ? settled : null };
}

module.exports = { publicFund };
