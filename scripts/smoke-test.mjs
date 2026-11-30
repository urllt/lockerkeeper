#!/usr/bin/env node
// End-to-end check of the access rules and custom endpoints against a running
// PocketBase. It creates two throw-away teams and deletes them again at the end.
//
//   PB_URL=http://127.0.0.1:8090 PB_ADMIN_EMAIL=... PB_ADMIN_PASSWORD=... node scripts/smoke-test.mjs

const BASE = process.env.PB_URL || "http://127.0.0.1:8090";
const ADMIN_EMAIL = process.env.PB_ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.PB_ADMIN_PASSWORD;
if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error("Set PB_ADMIN_EMAIL and PB_ADMIN_PASSWORD (a PocketBase superuser).");
  process.exit(2);
}

let failures = 0;
const check = (cond, msg) => {
  console.log(`${cond ? "✔" : "✘"} ${msg}`);
  if (!cond) failures++;
};

async function api(method, path, { token, body, headers = {} } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: token } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: res.status, json, text, headers: res.headers };
}

const rand = () => Math.random().toString(36).slice(2, 10);
const inDays = (d) => new Date(Date.now() + d * 86400000).toISOString().replace("T", " ");

const admin = (await api("POST", "/api/collections/_superusers/auth-with-password", {
  body: { identity: ADMIN_EMAIL, password: ADMIN_PASSWORD },
})).json.token;

const teamA = (await api("POST", "/api/collections/teams/records", { token: admin, body: { name: "Smoke A", public_key: "smokea" + rand() } })).json;
const teamB = (await api("POST", "/api/collections/teams/records", { token: admin, body: { name: "Smoke B", public_key: "smokeb" + rand() } })).json;
const createdUsers = [];

try {
  async function staff(team) {
    const email = `smoke-${rand()}@example.com`;
    const password = "smoke-pass-" + rand();
    const u = await api("POST", "/api/collections/users/records", {
      token: admin,
      body: { email, password, passwordConfirm: password, role: "coach", team: team.id, verified: true },
    });
    createdUsers.push(u.json.id);
    return (await api("POST", "/api/collections/users/auth-with-password", { body: { identity: email, password } })).json;
  }
  const coachA = await staff(teamA);
  const coachB = await staff(teamB);
  check(coachA?.token && coachB?.token, "staff accounts can log in");
  const A = coachA.token;
  const B = coachB.token;
  const prof = await api("PATCH", `/api/collections/users/records/${coachA.record.id}?expand=team`, { token: A, body: { name: "Coach Anna" } });
  check(prof.status === 200 && prof.json.name === "Coach Anna" && prof.json.expand?.team?.name === "Smoke A", "staff can edit their own profile name");

  // Staff writes within their own team -----------------------------------------
  const mk = (token, col, body) => api("POST", `/api/collections/${col}/records`, { token, body });
  const type = (await mk(A, "duty_types", { team: teamA.id, name: "Trikots", icon: "👕", sort: 1, rounds: 2 })).json;
  const ms = [];
  for (const name of ["Anna", "Ben", "Carl"]) ms.push((await mk(A, "members", { team: teamA.id, name, roles: ["player"] })).json);
  const evs = [];
  for (const d of [3, 10, 17]) evs.push((await mk(A, "events", { team: teamA.id, title: `Spiel +${d}`, kind: "game", start: inDays(d) })).json);
  check(type.id && ms.every((m) => m.id) && evs.every((e) => e.id), "coach creates duty type, members, events");

  const tick = (token, body) => mk(token, "duty_checks", { team: teamA.id, duty_type: type.id, done_at: inDays(0), ...body });
  check((await tick(A, { member: ms[0].id, round: 1 })).status === 200, "coach ticks a box");
  check((await tick(A, { member: ms[1].id, round: 1 })).status === 200, "coach ticks another box");
  check((await tick(A, { member: ms[0].id, round: 1 })).status >= 400, "the same box can't be ticked twice");
  check((await tick(A, { member: ms[2].id, round: 0 })).status >= 400, "round must be 1 or higher");
  const excl = await api("PATCH", `/api/collections/members/records/${ms[2].id}`, { token: A, body: { excluded_duty_types: [type.id] } });
  check(excl.status === 200 && excl.json.excluded_duty_types[0] === type.id, "coach excludes a player from a duty");

  // Public read with the secret key ------------------------------------------------
  const pub = (key) => api("GET", `/api/collections/duty_checks/records?filter=${encodeURIComponent(`team="${teamA.id}"`)}`, { headers: key ? { "X-Team-Key": key } : {} });
  check((await pub(teamA.public_key)).json.totalItems === 2, "public visitors with the key see the checklist");
  check((await pub()).json.totalItems === 0, "without key nothing is visible");
  check((await pub("wrong-key")).json.totalItems === 0, "a wrong key shows nothing");
  check((await pub(teamB.public_key)).json.totalItems === 0, "another team's key doesn't unlock this team");
  const teamView = await api("GET", `/api/collections/teams/records?filter=${encodeURIComponent(`public_key="${teamA.public_key}"`)}`, { headers: { "X-Team-Key": teamA.public_key } });
  check(teamView.json.items?.[0]?.name === "Smoke A", "team can be looked up by its key");
  check((await mk(undefined, "members", { team: teamA.id, name: "Hacker", roles: ["player"] })).status >= 400, "public visitors cannot add members");
  check((await mk(undefined, "duty_checks", { team: teamA.id, duty_type: type.id, member: ms[2].id, round: 1 })).status >= 400, "public visitors cannot tick boxes");

  // Team isolation --------------------------------------------------------------
  check((await api("GET", "/api/collections/events/records", { token: B })).json.totalItems === 0, "coach B can't see team A's events");
  check((await api("GET", "/api/collections/duty_checks/records", { token: B })).json.totalItems === 0, "coach B can't see team A's checklist");
  check((await mk(B, "members", { team: teamA.id, name: "X", roles: ["player"] })).status >= 400, "coach B can't add members to team A");
  const upd = await api("PATCH", `/api/collections/events/records/${evs[0].id}`, { token: B, body: { title: "hacked" } });
  check(upd.status === 404, "coach B can't edit team A's events");
  const typeB = (await mk(B, "duty_types", { team: teamB.id, name: "B", sort: 1 })).json;
  const sneaky = await mk(B, "duty_checks", { team: teamB.id, duty_type: typeB.id, member: ms[0].id, round: 1 });
  check(sneaky.status >= 400, "coach B can't tick a box for team A's member");
  const someCheck = (await pub(teamA.public_key)).json.items[0];
  const del = await api("DELETE", `/api/collections/duty_checks/records/${someCheck.id}`, { token: B });
  check(del.status === 404, "coach B can't remove team A's ticks");
  const evB = (await mk(B, "events", { team: teamB.id, title: "B", kind: "game", start: inDays(5) })).json;
  const move = await api("PATCH", `/api/collections/events/records/${evB.id}`, { token: B, body: { team: teamA.id } });
  check(move.status >= 400, "coach B can't move records into team A");
  const untick = await api("DELETE", `/api/collections/duty_checks/records/${someCheck.id}`, { token: A });
  check(untick.status === 204, "coach A can remove a tick");

  // Staff can't change their own role/team -----------------------------------------
  const self = await api("PATCH", `/api/collections/users/records/${coachA.record.id}`, { token: A, body: { team: teamB.id } });
  check(self.status >= 400, "staff can't change their own team");
  const role = await api("PATCH", `/api/collections/users/records/${coachA.record.id}`, { token: A, body: { role: "treasurer" } });
  check(role.status >= 400, "staff can't change their own role");


  // Change log -----------------------------------------------------------------------
  const logA = (await api("GET", "/api/collections/audit_log/records?sort=-created&perPage=200", { token: A })).json;
  const summaries = (logA.items || []).map((x) => x.summary);
  check(summaries.includes("Haken gesetzt: Anna – Trikots 1"), "ticks are logged");
  check(summaries.includes("Haken entfernt: Anna – Trikots 1") || summaries.includes("Haken entfernt: Ben – Trikots 1"), "removed ticks are logged");
  const exclEntry = logA.items.find((x) => x.summary === "Mitglied geändert: Carl");
  check(exclEntry?.changes?.[0]?.to === "Trikots", "member changes are logged with readable values");
  check(logA.items.every((x) => x.actor === coachA.record.id || x.actor_name.startsWith("Administrator")), "log shows who made the change");
  const firstTick = (await pub(teamA.public_key)).json.items[0];
  check(firstTick?.checked_by === "Coach Anna" || firstTick?.checked_by?.includes("@"), "tick remembers who set it");
  check((await api("GET", "/api/collections/audit_log/records", { token: B })).json.items.every((x) => x.team === teamB.id), "coach B only sees team B's log");
  check((await api("GET", "/api/collections/audit_log/records", { headers: { "X-Team-Key": teamA.public_key } })).json.totalItems === 0, "public visitors can't read the log");
  check((await mk(A, "audit_log", { team: teamA.id, action: "create", collection: "x", summary: "fake" })).status >= 400, "nobody can write fake log entries");
  check((await api("DELETE", `/api/collections/audit_log/records/${logA.items[0].id}`, { token: A })).status >= 400, "nobody can delete log entries");

  // Member roles ----------------------------------------------------------------------
  check((await api("GET", "/api/collections/team_roles/records", { token: A })).status === 404, "old custom roles are gone");
  const multi = await api("PATCH", `/api/collections/members/records/${ms[1].id}`, { token: A, body: { roles: ["player", "treasurer", "inactive"] } });
  check(multi.status === 200 && multi.json.roles.length === 3, "a member can have several roles");
  const coachRole = await api("PATCH", `/api/collections/members/records/${ms[0].id}`, { token: A, body: { roles: ["coach", "staff"] } });
  check(coachRole.status === 200 && coachRole.json.roles.join() === "coach,staff", "coach and support staff are separate roles");
  const bad = await api("PATCH", `/api/collections/members/records/${ms[1].id}`, { token: A, body: { roles: ["captain"] } });
  check(bad.status === 400, "only player / inactive / coach / staff / treasurer are valid");
  const roleLog = (await api("GET", `/api/collections/audit_log/records?filter=${encodeURIComponent('summary = "Mitglied geändert: Ben"')}`, { token: A })).json;
  check(roleLog.items.some((x) => x.changes?.some((c) => c.label === "Rollen" && c.to === "Spieler, Kassenwart, Inaktiv")), "role changes are logged");

  // Team fund ("Kasse") -----------------------------------------------------------------
  const pType = await mk(A, "penalty_types", { team: teamA.id, name: "Zu spät", amount: 2, kind: "money" });
  check(pType.status === 200, "coach creates a fine in the catalogue");
  const pen = await mk(A, "penalties", { team: teamA.id, member: ms[0].id, penalty_type: pType.json.id, title: "Zu spät", amount: 2, date: inDays(0) });
  check(pen.status === 200, "coach gives a fine to a member");
  const contrib = await mk(A, "contributions", { team: teamA.id, name: "Beitrag Januar", amount: 20 });
  check(contrib.status === 200, "coach creates a contribution");
  const pay = (body) => mk(A, "transactions", { team: teamA.id, date: inDays(0), ...body });
  const payContrib = await pay({ amount: 20, category: "contribution", member: ms[0].id, contribution: contrib.json.id, description: "Beitrag Januar" });
  check(payContrib.status === 200 && payContrib.json.booked_by === "Coach Anna", "paying a contribution creates a transaction (with who booked it)");
  check((await pay({ amount: 20, category: "contribution", member: ms[0].id, contribution: contrib.json.id })).status >= 400, "a contribution can't be paid twice by the same member");
  check((await pay({ amount: 20, category: "contribution", member: ms[1].id, contribution: contrib.json.id })).status === 200, "another member can pay the same contribution");
  const payPen = await pay({ amount: 2, category: "penalty", member: ms[0].id, penalty: pen.json.id, description: "Strafe: Zu spät" });
  check(payPen.status === 200, "paying a fine creates a transaction");
  check((await pay({ amount: 2, category: "penalty", member: ms[0].id, penalty: pen.json.id })).status >= 400, "a fine can't be paid twice");
  check((await pay({ amount: -35.5, category: "expense", description: "Neue Bälle" })).status === 200, "coach books an expense");
  check((await pay({ amount: 0, category: "income", description: "nix" })).status >= 400, "amount 0 is rejected");
  const txA = (await api("GET", "/api/collections/transactions/records?perPage=100", { token: A })).json;
  const balance = txA.items.reduce((sum, t) => sum + t.amount, 0);
  check(txA.totalItems === 4 && Math.abs(balance - 6.5) < 1e-9, `balance is the sum of all transactions (${balance})`);
  for (const col of ["transactions", "penalties", "penalty_types", "contributions"]) {
    const pubTx = await api("GET", `/api/collections/${col}/records`, { headers: { "X-Team-Key": teamA.public_key } });
    const otherTeam = await api("GET", `/api/collections/${col}/records`, { token: B });
    check(pubTx.json.totalItems === 0 && otherTeam.json.items.every((x) => x.team === teamB.id), `${col}: not visible to the public or other teams`);
  }
  check((await mk(undefined, "transactions", { team: teamA.id, date: inDays(0), amount: 100, category: "income" })).status >= 400, "public visitors can't book anything");
  check((await mk(B, "transactions", { team: teamB.id, date: inDays(0), amount: 5, category: "penalty", member: ms[0].id })).status >= 400, "coach B can't book for team A's member");
  const storno = await api("DELETE", `/api/collections/transactions/records/${payPen.json.id}`, { token: A });
  check(storno.status === 204, "a payment can be cancelled (fine is open again)");
  const txLog = (await api("GET", `/api/collections/audit_log/records?perPage=200&filter=${encodeURIComponent('collection = "transactions"')}`, { token: A })).json;
  check(txLog.items.some((x) => x.summary === "Buchung storniert: +2,00 € Strafe: Zu spät (Anna)"), "treasury changes appear in the change log");
  check(txLog.items.some((x) => x.summary.startsWith("Buchung hinzugefügt: −35,50 € Neue Bälle")), "expenses appear in the change log");

  // Non-monetary fines -------------------------------------------------------------------
  const cake = await mk(A, "penalty_types", { team: teamA.id, name: "Kuchen mitbringen", amount: 0, kind: "other" });
  check(cake.status === 200 && cake.json.kind === "other", "catalogue can hold non-monetary fines");
  const cakePen = await mk(A, "penalties", { team: teamA.id, member: ms[1].id, penalty_type: cake.json.id, title: "Kuchen mitbringen", amount: 0, date: inDays(0) });
  check(cakePen.status === 200, "a non-monetary fine (amount 0) can be given");
  const doneCake = await api("PATCH", `/api/collections/penalties/records/${cakePen.json.id}`, { token: A, body: { done_at: inDays(0) } });
  check(doneCake.status === 200 && doneCake.json.done_at, "a non-monetary fine can be marked as done");
  const cakeLog = (await api("GET", `/api/collections/audit_log/records?filter=${encodeURIComponent('summary ~ "Kuchen mitbringen"')}`, { token: A })).json;
  check(cakeLog.items.some((x) => x.summary === "Strafe erledigt: Kuchen mitbringen – Ben"), "marking it done is logged");

  // Calendar feed ---------------------------------------------------------------
  const ics = await api("GET", `/api/team-duty/ical/${teamA.public_key}`);
  check(ics.status === 200 && ics.headers.get("content-type").startsWith("text/calendar"), "calendar feed is served");
  check((ics.text.match(/BEGIN:VEVENT/g) || []).length === 3, "calendar contains the team's 3 events");
  check((await api("GET", "/api/team-duty/ical/doesnotexist")).status === 404, "unknown key gives 404");
  check((await api("POST", "/api/team-duty/rotation", { token: A, body: {} })).status === 404, "old rotation endpoint is gone");
} finally {
  for (const id of createdUsers) await api("DELETE", `/api/collections/users/records/${id}`, { token: admin });
  for (const t of [teamA, teamB]) if (t?.id) await api("DELETE", `/api/collections/teams/records/${t.id}`, { token: admin });
}

console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
