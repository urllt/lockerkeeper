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
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
// Login attempts are rate limited (5 per 10 s per IP) – space them out.
let lastLogin = 0;
async function login(collection, identity, password) {
  const wait = lastLogin + 2100 - Date.now();
  if (wait > 0) await pause(wait);
  lastLogin = Date.now();
  return api("POST", `/api/collections/${collection}/auth-with-password`, { body: { identity, password } });
}
globalThis.__crypto = await import("node:crypto");
const inDays = (d) => new Date(Date.now() + d * 86400000).toISOString().replace("T", " ");

const admin = (await api("POST", "/api/collections/_superusers/auth-with-password", {
  body: { identity: ADMIN_EMAIL, password: ADMIN_PASSWORD },
})).json.token;

const teamA = (await api("POST", "/api/collections/teams/records", { token: admin, body: { name: "Smoke A", public_key: "smokea" + rand() } })).json;
const teamB = (await api("POST", "/api/collections/teams/records", { token: admin, body: { name: "Smoke B", public_key: "smokeb" + rand() } })).json;
const createdUsers = [];

try {
  // Rights come only from the role ticks of the linked member.
  async function staff(team, roles = ["coach"]) {
    const email = `smoke-${rand()}@example.com`;
    const password = "smoke-pass-" + rand();
    const m = await api("POST", "/api/collections/members/records", { token: admin, body: { team: team.id, name: `Staff ${rand()}`, roles } });
    const u = await api("POST", "/api/collections/users/records", {
      token: admin,
      body: { email, password, passwordConfirm: password, team: team.id, member: m.json.id, verified: true },
    });
    createdUsers.push(u.json.id);
    return (await login("users", email, password)).json;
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
  const noRoleField = await api("PATCH", `/api/collections/users/records/${coachA.record.id}`, { token: A, body: { role: "player" } });
  check(noRoleField.status === 200 && !("role" in noRoleField.json), "there is no separate permission field any more");


  // Change log -----------------------------------------------------------------------
  const logA = (await api("GET", "/api/collections/audit_log/records?sort=-created&perPage=200", { token: A })).json;
  const summaries = (logA.items || []).map((x) => x.summary);
  check(summaries.includes("Haken gesetzt: Anna – Trikots 1"), "ticks are logged");
  check(summaries.includes("Haken entfernt: Anna – Trikots 1") || summaries.includes("Haken entfernt: Ben – Trikots 1"), "removed ticks are logged");
  const exclEntry = logA.items.find((x) => x.summary === "Mitglied geändert: Carl");
  check(exclEntry?.changes?.[0]?.to === "Trikots", "member changes are logged with readable values");
  check(logA.items.every((x) => x.actor === coachA.record.id || x.actor_name.startsWith("Administrator")), "log shows who made the change");
  const firstTick = (await api("GET", `/api/collections/duty_checks/records?filter=${encodeURIComponent(`team="${teamA.id}"`)}`, { token: A })).json.items[0];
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
  // Open contributions and fines on the team link (no login) – only when switched on.
  const pubFund = (k) => api("GET", `/api/lockerkeeper/public/${k}/fund`);
  const off = (await pubFund(teamA.public_key)).json;
  check(off.enabled === false && off.contributions.length === 0 && off.penalties.length === 0, "the team fund is not public by default");
  check((await api("PATCH", `/api/collections/teams/records/${teamA.id}`, { token: A, body: { public_fund: true } })).status === 200, "the coach can show open contributions and fines on the team link");
  const fund = (await pubFund(teamA.public_key)).json;
  check(fund.enabled && fund.contributions.some((c) => c.name === "Beitrag Januar" && c.amount === 20), "the team link shows the contributions");
  check(fund.payments.length === 2 && fund.payments.every((p) => Object.keys(p).sort().join() === "contribution,date,member"), "…who has paid them – and nothing else about the payments");
  check(fund.penalties.length === 0 && !("balance" in fund), "paid fines and the balance are not shown");
  const openFine = await mk(A, "penalties", { team: teamA.id, member: ms[1].id, title: "Handy", amount: 1, date: inDays(0) });
  const fund2 = (await pubFund(teamA.public_key)).json;
  check(fund2.penalties.length === 1 && fund2.penalties[0].title === "Handy" && fund2.penalties[0].member === ms[1].id, "open fines are shown");
  await api("DELETE", `/api/collections/penalties/records/${openFine.json.id}`, { token: A });
  check((await pubFund("wrong-key")).status === 404 && (await pubFund(teamB.public_key)).json.enabled === false, "wrong key or other team: nothing");
  check((await api("GET", `/api/collections/transactions/records`, { headers: { "X-Team-Key": teamA.public_key } })).json.totalItems === 0, "the bookings themselves stay private");
  check(fund.ledger === null && fund.settled === null, "balance, bookings and paid fines are not shown by default");
  check(Array.isArray(fund.penaltyTypes), "the team link shows the fines catalogue");
  // TEMPORARY: balance and all bookings on the team link (until everybody can log in).
  check((await api("PATCH", `/api/collections/teams/records/${teamA.id}`, { token: A, body: { public_ledger: true } })).status === 200, "the coach can also show balance and bookings (temporarily)");
  const ledger = (await pubFund(teamA.public_key)).json.ledger;
  check(Array.isArray(ledger) && ledger.length >= 2 && ledger.every((t) => Object.keys(t).sort().join() === "amount,category,date,description,id,member"),
    "…all bookings, but never who booked them");
  check(Array.isArray((await pubFund(teamA.public_key)).json.settled), "…and the paid / done fines");
  await api("PATCH", `/api/collections/teams/records/${teamA.id}`, { token: A, body: { public_fund: false } });
  check((await pubFund(teamA.public_key)).json.enabled === false, "switching off the team fund on the link hides the bookings too");
  await api("PATCH", `/api/collections/teams/records/${teamA.id}`, { token: A, body: { public_ledger: false } });
  check((await mk(undefined, "transactions", { team: teamA.id, date: inDays(0), amount: 100, category: "income" })).status >= 400, "public visitors can't book anything");
  check((await mk(B, "transactions", { team: teamB.id, date: inDays(0), amount: 5, category: "penalty", member: ms[0].id })).status >= 400, "coach B can't book for team A's member");
  const storno = await api("DELETE", `/api/collections/transactions/records/${payPen.json.id}`, { token: A });
  check(storno.status === 204, "a payment can be cancelled (fine is open again)");
  const txLog = (await api("GET", `/api/collections/audit_log/records?perPage=200&filter=${encodeURIComponent('collection = "transactions"')}`, { token: A })).json;
  check(txLog.items.some((x) => x.summary === "Buchung storniert: +2,00 € Strafe: Zu spät (Anna)"), "treasury changes appear in the change log");
  check(txLog.items.some((x) => x.summary.startsWith("Buchung hinzugefügt: −35,50 € Neue Bälle")), "expenses appear in the change log");

  // Non-monetary fines -------------------------------------------------------------------
  const lateType = await mk(A, "penalty_types", { team: teamA.id, name: "Zu spät (pro 5 Min.)", amount: 5, kind: "money", per_minutes: 5 });
  check(lateType.status === 200 && lateType.json.per_minutes === 5, "a fine can be per started 5 minutes");
  const latePen = await mk(A, "penalties", { team: teamA.id, member: ms[1].id, penalty_type: lateType.json.id, title: "Zu spät (7 Min.)", amount: 10, minutes: 7, date: inDays(0) });
  check(latePen.status === 200 && latePen.json.minutes === 7 && latePen.json.amount === 10, "a fine stores the minutes late it was calculated from");
  check((await mk(A, "penalties", { team: teamA.id, member: ms[1].id, title: "x", amount: 1, minutes: 2.5, date: inDays(0) })).status === 400, "minutes late are whole minutes");
  await api("DELETE", `/api/collections/penalties/records/${latePen.json.id}`, { token: A });
  const cake = await mk(A, "penalty_types", { team: teamA.id, name: "Kuchen mitbringen", amount: 0, kind: "other", description: "Selbstgebacken, für alle" });
  check(cake.status === 200 && cake.json.kind === "other" && cake.json.description === "Selbstgebacken, für alle", "catalogue can hold non-monetary fines with a description");
  const cakePen = await mk(A, "penalties", { team: teamA.id, member: ms[1].id, penalty_type: cake.json.id, title: "Kuchen mitbringen", amount: 0, date: inDays(0) });
  check(cakePen.status === 200, "a non-monetary fine (amount 0) can be given");
  const doneCake = await api("PATCH", `/api/collections/penalties/records/${cakePen.json.id}`, { token: A, body: { done_at: inDays(0) } });
  check(doneCake.status === 200 && doneCake.json.done_at, "a non-monetary fine can be marked as done");
  const cakeLog = (await api("GET", `/api/collections/audit_log/records?filter=${encodeURIComponent('summary ~ "Kuchen mitbringen"')}`, { token: A })).json;
  check(cakeLog.items.some((x) => x.summary === "Strafe erledigt: Kuchen mitbringen – Ben"), "marking it done is logged");

  // Accounts: invite link, registration, approval ---------------------------------------------
  const inviteRes = await api("GET", "/api/lockerkeeper/invite-key", { token: A });
  const invite = inviteRes.json?.key;
  check(inviteRes.status === 200 && invite?.length >= 16, "coach gets the team invite link");
  const teamAsCoach = (await api("GET", `/api/collections/teams/records/${teamA.id}`, { token: A })).json;
  const teamPublic = (await api("GET", `/api/collections/teams/records?filter=${encodeURIComponent(`public_key="${teamA.public_key}"`)}`, { headers: { "X-Team-Key": teamA.public_key } })).json.items[0];
  check(!("invite_key" in teamAsCoach) && !("invite_key" in teamPublic), "the invite key never appears in normal API responses");
  const treasurer = await staff(teamA, ["treasurer"]);
  check((await api("GET", "/api/lockerkeeper/invite-key", { token: treasurer.token })).status === 403, "only coaches can see the invite link");
  check((await api("GET", "/api/lockerkeeper/invite-key")).status === 401, "the invite link needs a login");

  const inviteInfo = await api("GET", `/api/lockerkeeper/invite/${invite}`);
  check(inviteInfo.json?.team === "Smoke A" && inviteInfo.json.members.some((m) => m.name === "Carl"), "invite page shows team name and names to pick");

  // Own rate-limit bucket per run (the demo seed may have registered from this machine a moment ago).
  const regIp = { "CF-Connecting-IP": `10.77.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` };
  const register = (body) => api("POST", "/api/lockerkeeper/register", { body: { invite, ...body }, headers: regIp });
  const newEmail = `player-${rand()}@example.com`;
  check((await register({ email: newEmail, name: "Carl", member: ms[2].id })).status === 200, "a player registers with the team link");
  check((await register({ email: `x-${rand()}@example.com`, name: "Fake Carl", member: ms[2].id })).status === 400, "nobody else can claim an already linked name");
  const coachMember = await api("POST", "/api/collections/members/records", { token: admin, body: { team: teamA.id, name: "Trainer ohne Login", roles: ["coach"] } });
  // Own rate-limit bucket (the server trusts this header – in production only Cloudflare can reach it).
  const claim = await api("POST", "/api/lockerkeeper/register", {
    body: { invite, email: `c-${rand()}@example.com`, name: "Fake Coach", member: coachMember.json.id },
    headers: { "CF-Connecting-IP": "10.9.9.9" },
  });
  check(claim.status === 400, "a self-registration can't claim a name with the Trainer tick");
  check(!(await api("GET", `/api/lockerkeeper/invite/${invite}`)).json.members.some((m) => m.name === "Trainer ohne Login"), "…and such names aren't offered on the invite page");
  check((await register({ email: newEmail, name: "Carl again" })).status === 200, "re-registering an existing e-mail looks the same (no account enumeration)");
  check((await register({ email: "not-an-email", name: "Bad Mail" })).status === 400, "registration needs a valid e-mail address");
  check((await api("POST", "/api/lockerkeeper/register", { body: { invite: "wrongwrongwrongwrong", email: `z-${rand()}@example.com`, name: "Z" }, headers: regIp })).status === 404, "a wrong invite link is rejected");
  // 15 registration requests per minute and connection (a whole team in one WLAN), then a pause.
  const more = [];
  for (let i = 0; i < 10; i++) more.push((await register({ email: "not-an-email", name: "Viele" })).status);
  check(more.every((st) => st === 400), "15 registration requests a minute from one connection are fine (the team in one WLAN)");
  check((await register({ email: `r-${rand()}@example.com`, name: "Spam" })).status === 429, "…more are rate limited");

  // Logins of a team are memberships (an account can be in several teams).
  const memberships = (token, filter) => api("GET", `/api/collections/memberships/records?perPage=200&filter=${encodeURIComponent(filter)}`, { token });
  const pendingList = (await memberships(A, `email="${newEmail}"`)).json;
  const reg = pendingList.items?.[0];
  const pending = { id: reg?.user };
  createdUsers.push(pending.id);
  check(pendingList.totalItems === 1 && reg.status === "pending" && reg.team === teamA.id && reg.member === ms[2].id && reg.name === "Carl",
    "the new registration is pending, in the invite's team and linked to the chosen name");
  check((await memberships(B, `team != ""`)).json.items.every((x) => x.team === teamB.id), "coach B can't see team A's logins");
  const staffSeen = (await memberships(A, `user="${treasurer.record.id}"`)).json.items[0];
  check(staffSeen?.email?.includes("@"), "the coach sees the e-mail of the team's logins");
  check((await api("GET", `/api/collections/memberships/records/${reg.id}`, { token: treasurer.token })).status === 404, "the treasurer can't see or approve logins");
  check((await api("GET", `/api/collections/users/records/${treasurer.record.id}`, { token: A })).status === 404, "accounts themselves are only visible to their owner");

  // Give the pending account a known password (superuser) to test that it can't log in yet.
  const pw = "player-pass-" + rand();
  await api("PATCH", `/api/collections/users/records/${pending.id}`, { token: admin, body: { password: pw, passwordConfirm: pw } });
  const blocked = await login("users", newEmail, pw);
  check(blocked.status === 403 && /Freigabe/.test(blocked.json?.message || ""), "a pending account can't log in");

  check((await api("PATCH", `/api/collections/memberships/records/${reg.id}`, { token: B, body: { status: "approved" } })).status === 404, "coach B can't approve team A's logins");
  const approve = await api("PATCH", `/api/collections/memberships/records/${reg.id}`, { token: A, body: { status: "approved" } });
  check(approve.status === 200 && approve.json.status === "approved", "the coach approves the login");
  const player = (await login("users", newEmail, pw)).json;
  check(!!player?.token, "after approval the player can log in");
  let P = player.token;
  const [, payload] = P.split(".");
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
  check(claims.exp - Math.floor(Date.now() / 1000) > 89 * 24 * 3600, "sessions last 90 days (renewed on every visit)");

  // Own password: a code-only account sets its first password without "current password".
  check((await api("GET", `/api/collections/users/records/${player.record.id}`, { token: P })).json?.has_password === true, "a password login marks the account as having a password");
  check((await api("POST", "/api/lockerkeeper/set-password", { token: P, body: { password: "x-new-pass-1", passwordConfirm: "x-new-pass-1" } })).status === 400,
    "…then the password only changes with the current one");
  const codeOnlyEmail = `code-${rand()}@example.com`;
  const randomPw = "random-" + rand() + rand(); // like the invite registration: nobody knows it
  const codeOnly = await api("POST", "/api/collections/users/records", {
    token: admin,
    body: { email: codeOnlyEmail, password: randomPw, passwordConfirm: randomPw, team: teamA.id, verified: true },
  });
  createdUsers.push(codeOnly.json.id);
  const CO = (await api("POST", `/api/collections/users/impersonate/${codeOnly.json.id}`, { token: admin, body: { duration: 600 } })).json.token;
  check(!!CO && (await api("GET", `/api/collections/users/records/${codeOnly.json.id}`, { token: CO })).json.has_password === false, "a code-only account has no own password yet");
  check((await api("PATCH", `/api/collections/users/records/${codeOnly.json.id}`, { token: CO, body: { has_password: true } })).status >= 400, "nobody can set the password flag by hand");
  check((await api("POST", "/api/lockerkeeper/set-password", { token: CO, body: { password: "own-pass-123", passwordConfirm: "other-pass" } })).status === 400, "set-password checks the repetition");
  check((await api("POST", "/api/lockerkeeper/set-password", { token: CO, body: { password: "short", passwordConfirm: "short" } })).status === 400, "set-password needs 8+ characters");
  check((await api("POST", "/api/lockerkeeper/set-password", { body: { password: "own-pass-123", passwordConfirm: "own-pass-123" } })).status === 401, "set-password needs a login");
  check((await api("POST", "/api/lockerkeeper/set-password", { token: CO, body: { password: "own-pass-123", passwordConfirm: "own-pass-123" } })).status === 200, "a code-only account sets its first password without the old one");
  const ownLogin = await login("users", codeOnlyEmail, "own-pass-123");
  check(!!ownLogin.json?.token && ownLogin.json.record.has_password === true, "…and then logs in with it");
  check((await api("POST", "/api/lockerkeeper/set-password", { token: ownLogin.json.token, body: { password: "own-pass-456", passwordConfirm: "own-pass-456" } })).status === 400, "…but can't set it again without the current one");

  // What a player may and may not do.
  check((await api("GET", "/api/collections/transactions/records", { token: P })).json.totalItems > 0, "players see the whole team fund");
  check((await api("GET", "/api/collections/penalties/records", { token: P })).json.totalItems > 0, "players see everybody's fines");
  check((await api("GET", "/api/collections/members/records", { token: P })).json.totalItems >= 3, "players see the team list");
  const playerLog = (await api("GET", "/api/collections/audit_log/records?perPage=500", { token: P })).json;
  check(playerLog.totalItems > 0 && playerLog.items.every((x) => x.team === teamA.id), "players read their team's change log");
  check(playerLog.items.every((x) => !["users", "invite", "absences"].includes(x.collection)), "…without accounts (e-mail addresses) and absences (health data)");
  check(!JSON.stringify(playerLog.items).includes("@"), "…and without any e-mail address (also not the administrator's)");
  check((await api("GET", `/api/collections/audit_log/records?filter=${encodeURIComponent('actor.email ~ "@"')}`, { token: P })).status === 400, "…and can't search through the author's login");
  check((await mk(P, "transactions", { team: teamA.id, date: inDays(0), amount: 50, category: "income" })).status >= 400, "players can't book money");
  check((await mk(P, "duty_checks", { team: teamA.id, duty_type: type.id, member: ms[2].id, round: 2 })).status >= 400, "players can't tick duties");
  check((await api("PATCH", `/api/collections/penalties/records/${pen.json.id}`, { token: P, body: { amount: 0 } })).status === 404, "players can't change fines");
  check((await api("PATCH", `/api/collections/members/records/${ms[2].id}`, { token: P, body: { roles: ["coach"] } })).status === 404, "players can't tick roles for themselves");
  for (const [field, value] of [["status", "pending"], ["team", teamB.id], ["member", ms[0].id]]) {
    const r = await api("PATCH", `/api/collections/users/records/${pending.id}`, { token: P, body: { [field]: value } });
    check(r.status >= 400, `players can't change their own ${field}`);
  }
  const ownName = await api("PATCH", `/api/collections/users/records/${pending.id}`, { token: P, body: { name: "Carl M." } });
  check(ownName.status === 200 && ownName.json.name === "Carl M.", "players can edit their own name");
  check((await api("GET", "/api/collections/users/records", { token: P })).json.totalItems === 1, "players only see their own account");
  check((await api("GET", "/api/lockerkeeper/invite-key", { token: P })).status === 403, "players can't see the invite link");

  // Coach limits.
  check((await api("PATCH", `/api/collections/memberships/records/${reg.id}`, { token: A, body: { team: teamB.id } })).status >= 400, "a coach can't move logins to another team");
  check((await api("PATCH", `/api/collections/memberships/records/${reg.id}`, { token: A, body: { email: "evil@example.com" } })).status >= 400 &&
    (await api("PATCH", `/api/collections/users/records/${pending.id}`, { token: A, body: { email: "evil@example.com" } })).status >= 400, "a coach can't change someone's e-mail");
  // Rights follow the ticks immediately.
  const book = () => mk(P, "transactions", { team: teamA.id, date: inDays(0), amount: 1, category: "income", description: "Tick test" });
  check((await book()).status >= 400, "without the Kassenwart tick the player can't book");
  await api("PATCH", `/api/collections/members/records/${ms[2].id}`, { token: A, body: { roles: ["player", "treasurer"] } });
  check((await book()).status === 200, "ticking Kassenwart lets the linked login book right away");
  check((await mk(P, "members", { team: teamA.id, name: "Nope", roles: ["player"] })).status >= 400, "…but still not change members");
  await api("PATCH", `/api/collections/members/records/${ms[2].id}`, { token: A, body: { roles: ["player"] } });
  check((await book()).status >= 400, "removing the tick takes the right away again");

  // A coach can't lock themselves out.
  // ms[1] (Ben) has no Trainer role: linking the coach to it adds the role automatically.
  const coachAm = (await memberships(A, `user="${coachA.record.id}"`)).json.items[0];
  const selfLink = await api("PATCH", `/api/collections/memberships/records/${coachAm.id}`, { token: A, body: { member: ms[1].id } });
  const benRoles = (await api("GET", `/api/collections/members/records/${ms[1].id}`, { token: A })).json.roles;
  check(selfLink.status === 200 && benRoles.includes("coach") && benRoles.includes("player"),
    "a coach can link themselves to any name – it gets the Trainer role, other roles stay");
  const ownRow = await api("PATCH", `/api/collections/members/records/${ms[1].id}`, { token: A, body: { roles: [...benRoles, "staff"] } });
  check(ownRow.status === 200, "a coach can change other roles in their own row");
  const relink = await api("PATCH", `/api/collections/memberships/records/${coachAm.id}`, { token: A, body: { member: ms[0].id } });
  check(relink.status === 200 && (await api("GET", "/api/lockerkeeper/invite-key", { token: A })).status === 200, "a coach can move their link to another name and stays coach");
  const selfDemote = await api("PATCH", `/api/collections/members/records/${ms[0].id}`, { token: A, body: { roles: ["staff"] } });
  check(selfDemote.status === 400, "a coach can't remove their own Trainer role");
  check((await api("PATCH", `/api/collections/memberships/records/${coachAm.id}`, { token: A, body: { member: "" } })).status === 400, "a coach can't unlink themselves (would lose the coach rights)");
  check((await api("DELETE", `/api/collections/memberships/records/${coachAm.id}`, { token: A })).status === 400, "…or leave their own team");

  // One account, several teams: everything stays inside each team.
  const inviteB = (await api("GET", "/api/lockerkeeper/invite-key", { token: B })).json.key;
  check((await api("POST", "/api/lockerkeeper/join", { token: P, body: { invite: inviteB } })).status === 200, "a player asks to join a second team with the same account");
  const mB = (await memberships(B, `user="${pending.id}"`)).json.items;
  check(mB.length === 1 && mB[0].team === teamB.id && mB[0].status === "pending" && mB[0].email === newEmail, "coach B sees the request (with name and e-mail)");
  check((await memberships(A, `team="${teamB.id}"`)).json.totalItems === 0, "coach A doesn't see team B's logins");
  check((await api("POST", "/api/lockerkeeper/join", { token: P, body: { invite } })).status === 400, "joining a team one is already in is refused");
  const switchTo = (team) => api("POST", "/api/lockerkeeper/switch-team", { token: P, body: { team } });
  check((await switchTo(teamB.id)).status === 400, "…switching to it only after approval");
  const carlB = await mk(B, "members", { team: teamB.id, name: "Carl B", roles: ["player"] });
  check((await api("PATCH", `/api/collections/memberships/records/${mB[0].id}`, { token: B, body: { status: "approved", member: carlB.json.id } })).status === 200,
    "coach B approves and links the name in team B");
  check((await api("GET", "/api/collections/members/records?perPage=200", { token: P })).json.items.every((m) => m.team === teamA.id), "…the player keeps working in team A");
  const myTeams = (await api("GET", "/api/lockerkeeper/my-teams", { token: P })).json.teams;
  check(myTeams?.length === 2 && myTeams[0].active && myTeams[0].team === teamA.id && myTeams[1].name === "Smoke B", "\"my teams\": both, the active one first");
  check((await switchTo(teamB.id)).status === 200, "switching to team B");
  const seenB = (await api("GET", "/api/collections/members/records?perPage=200", { token: P })).json.items;
  check(seenB.length > 0 && seenB.every((m) => m.team === teamB.id), "…then only team B's data is visible");
  check((await api("GET", "/api/collections/penalties/records?perPage=200", { token: P })).json.items.every((x) => x.team === teamB.id), "…fines from team A stay in team A");
  check((await api("GET", `/api/collections/users/records/${pending.id}`, { token: P })).json.member === carlB.json.id, "…and the account works as \"Carl B\"");
  check((await mk(P, "transactions", { team: teamA.id, date: inDays(0), amount: 1, category: "income" })).status >= 400, "…without any rights in team A meanwhile");
  check((await switchTo(teamA.id)).status === 200 && (await api("GET", `/api/collections/users/records/${pending.id}`, { token: P })).json.member === ms[2].id,
    "switching back to team A");
  check((await api("DELETE", `/api/collections/memberships/records/${mB[0].id}`, { token: P })).status === 204 &&
    (await api("GET", "/api/lockerkeeper/my-teams", { token: P })).json.teams.length === 1, "a player can leave a team");
  const rejectEmail = `reject-${rand()}@example.com`;
  await api("POST", "/api/lockerkeeper/register", { body: { invite, email: rejectEmail, name: "Weg Damit" }, headers: { "CF-Connecting-IP": "10.9.9.8" } });
  const rejectM = (await memberships(A, `email="${rejectEmail}"`)).json.items[0];
  check((await api("DELETE", `/api/collections/memberships/records/${rejectM?.id}`, { token: A })).status === 204 &&
    (await api("GET", `/api/collections/users/records?filter=${encodeURIComponent(`email="${rejectEmail}"`)}`, { token: admin })).json.totalItems === 0,
    "rejecting a registration removes the account");

  // The treasurer can't change members or team settings – only exemptions, rounds and the team fund.
  const T = treasurer.token;
  check((await mk(T, "members", { team: teamA.id, name: "New", roles: ["player"] })).status >= 400, "the treasurer can't add members");
  check((await api("PATCH", `/api/collections/members/records/${ms[1].id}`, { token: T, body: { name: "Renamed" } })).status === 404, "the treasurer can't rename members");
  check((await api("PATCH", `/api/collections/members/records/${ms[1].id}`, { token: T, body: { roles: ["coach"] } })).status === 404, "the treasurer can't change roles");
  check((await api("DELETE", `/api/collections/members/records/${ms[1].id}`, { token: T })).status === 404, "the treasurer can't delete members");
  check((await api("PATCH", `/api/collections/members/records/${ms[1].id}`, { token: T, body: { excluded_contributions: [contrib.json.id] } })).status === 200, "the treasurer can exempt members from contributions");
  check((await api("PATCH", `/api/collections/teams/records/${teamA.id}`, { token: T, body: { name: "Hacked" } })).status === 404, "the treasurer can't change team settings");
  check((await api("PATCH", `/api/collections/duty_types/records/${type.id}`, { token: T, body: { name: "Trikots neu", icon: "🎽", sort: 2 } })).status === 200, "the treasurer can rename and sort duties");
  await api("PATCH", `/api/collections/duty_types/records/${type.id}`, { token: T, body: { name: "Trikots", icon: "👕", sort: 1 } });
  check((await api("PATCH", `/api/collections/duty_types/records/${typeB.id}`, { token: T, body: { name: "X" } })).status === 404, "the treasurer can't change other teams' duties");
  check((await api("PATCH", `/api/collections/duty_types/records/${type.id}`, { token: T, body: { team: teamB.id } })).status === 404, "the treasurer can't move duties to another team");
  check((await api("PATCH", `/api/collections/duty_types/records/${type.id}`, { token: T, body: { rounds: 3 } })).status === 200, "the treasurer can add rounds");
  const newDuty = await mk(T, "duty_types", { team: teamA.id, name: "Getränke", icon: "🧴", sort: 9, rounds: 1 });
  check(newDuty.status === 200, "the treasurer can create duties");
  check((await mk(T, "duty_types", { team: teamB.id, name: "Fremd", sort: 9 })).status >= 400, "the treasurer can't create duties for other teams");
  check((await api("DELETE", `/api/collections/duty_types/records/${newDuty.json.id}`, { token: T })).status === 204, "the treasurer can delete duties");
  const plain = await staff(teamA, ["player"]);
  check((await mk(plain.token, "duty_types", { team: teamA.id, name: "Nope", sort: 9 })).status >= 400, "players can't create duties");
  check((await api("PATCH", `/api/collections/duty_types/records/${type.id}`, { token: plain.token, body: { name: "X" } })).status === 404, "players can't rename duties");
  check((await mk(T, "transactions", { team: teamA.id, date: inDays(0), amount: 1, category: "income", description: "Kasse ok" })).status === 200, "the treasurer still manages the team fund");
  const accLog = (await api("GET", `/api/collections/audit_log/records?perPage=200&filter=${encodeURIComponent('collection = "users"')}`, { token: A })).json;
  check(accLog.items.some((x) => x.summary.startsWith("Kontoanfrage: Carl")) && accLog.items.some((x) => x.summary === "Konto freigegeben: Carl"),
    "registration and approval appear in the change log");

  // Events: answers, deadline, hidden reasons, series ------------------------------------------
  const answer = (token, body) => api("POST", "/api/lockerkeeper/attendance", { token, body });
  const open = (await mk(A, "events", { team: teamA.id, title: "Training", kind: "training", start: inDays(2), deadline: inDays(1) })).json;
  check((await answer(P, { event: open.id, status: "yes" })).status === 200, "a player answers yes (reason optional)");
  check((await answer(P, { event: open.id, status: "maybe" })).status === 400, "maybe needs a reason");
  check((await answer(P, { event: open.id, status: "no", reason: "Krank" })).status === 200, "no with a reason works");
  check((await answer(P, { event: open.id, member: ms[0].id, status: "yes" })).status === 400, "players only answer for themselves");
  const att = (await api("GET", `/api/collections/attendance/records?filter=${encodeURIComponent(`event="${open.id}" && member="${ms[2].id}"`)}`, { token: T })).json;
  check(att.totalItems === 1 && att.items[0].status === "no", "everybody in the team sees who is coming (also the treasurer)");
  const reasonsFor = async (token) => (await api("GET", `/api/collections/attendance_reasons/records?filter=${encodeURIComponent(`event="${open.id}" && member="${ms[2].id}"`)}`, { token })).json.totalItems;
  check((await reasonsFor(P)) === 1, "the player sees their own reason");
  check((await reasonsFor(A)) === 1, "the Trainer sees the reasons");
  check((await reasonsFor(T)) === 0, "others (here: Kassenwart without Trainer/Betreuer tick) don't see reasons");
  check((await api("GET", "/api/collections/attendance/records", { headers: { "X-Team-Key": teamA.public_key } })).json.totalItems === 0, "answers are not public");
  check((await mk(P, "attendance", { team: teamA.id, event: open.id, member: ms[2].id, status: "yes" })).status >= 400, "answers can only be given through the checked route");
  const late = (await mk(A, "events", { team: teamA.id, title: "Spiel", kind: "game", start: inDays(1), deadline: inDays(-1) })).json;
  check((await answer(P, { event: late.id, status: "yes" })).status === 400, "after the deadline players can't answer any more");
  check((await answer(A, { event: late.id, member: ms[2].id, status: "no", reason: "laut Trainer verletzt" })).status === 200, "…but the coach can, for anybody");
  check((await answer(B, { event: late.id, member: ms[2].id, status: "yes" })).status === 404, "coach B can't answer for team A");
  const bulk = (token, body) => api("POST", "/api/lockerkeeper/events/bulk", { token, body });
  const series = [1, 8, 15].map((d) => ({ title: "Serie", kind: "training", start: inDays(d), series: "smokeseries" }));
  check((await bulk(P, { create: series })).status === 403, "players can't create event series");
  check((await bulk(A, { create: series })).status === 200, "the coach creates a series in one go");
  const created = (await api("GET", `/api/collections/events/records?filter=${encodeURIComponent('series="smokeseries"')}`, { token: A })).json;
  check(created.totalItems === 3 && created.items.every((x) => x.team === teamA.id), "the series belongs to the coach's team");
  check((await bulk(B, { delete: created.items.map((x) => x.id) })).status === 404, "coach B can't delete team A's events");
  check((await bulk(A, { update: created.items.slice(1).map((x) => ({ id: x.id, title: "Serie neu" })) })).status === 200, "the coach changes the following events of a series");
  check((await bulk(A, { delete: created.items.map((x) => x.id) })).status === 200, "the coach deletes a series");
  const ics2 = (await api("GET", `/api/lockerkeeper/ical/${teamA.public_key}`)).text;
  check(/BEGIN:VEVENT/.test(ics2) && !/Krank/.test(ics2), "calendar feed has the events, but never reasons");

  // Tasks at events (Thekendienst …): the coach adds and assigns, players take open ones for themselves.
  const taskEv = (await mk(A, "events", { team: teamA.id, title: "Heimspiel", kind: "game", start: inDays(4) })).json;
  const task = (await mk(A, "event_tasks", { team: teamA.id, event: taskEv.id, name: "Thekendienst", member: "" })).json;
  const task2 = (await mk(A, "event_tasks", { team: teamA.id, event: taskEv.id, name: "Thekendienst", member: ms[0].id })).json;
  check(task.id && task2.member === ms[0].id, "the coach adds tasks to an event, open or already assigned");
  check((await mk(P, "event_tasks", { team: teamA.id, event: taskEv.id, name: "Nope" })).status >= 400, "players can't add tasks");
  check((await mk(T, "event_tasks", { team: teamA.id, event: taskEv.id, name: "Nope" })).status >= 400, "the treasurer can't add tasks");
  check((await mk(B, "event_tasks", { team: teamB.id, event: taskEv.id, name: "Fremd" })).status >= 400, "coach B can't add tasks to team A's events");

  // Guest players: only the Trainer adds and removes them, the team sees them.
  const guest = await mk(A, "event_guests", { team: teamA.id, event: taskEv.id, name: "Jonas (A-Jugend)" });
  check(guest.status === 200 && guest.json.name === "Jonas (A-Jugend)", "the coach adds a guest player to an event");
  check((await mk(P, "event_guests", { team: teamA.id, event: taskEv.id, name: "Kumpel" })).status >= 400, "players can't add guests");
  check((await mk(T, "event_guests", { team: teamA.id, event: taskEv.id, name: "Kumpel" })).status >= 400, "the treasurer can't add guests");
  check((await mk(B, "event_guests", { team: teamB.id, event: taskEv.id, name: "Fremd" })).status >= 400, "coach B can't add guests to team A's events");
  check((await mk(A, "event_guests", { team: teamA.id, event: taskEv.id, name: "" })).status === 400, "a guest needs a name");
  const guestsAs = async (token) => (await api("GET", `/api/collections/event_guests/records?filter=${encodeURIComponent(`event="${taskEv.id}"`)}`, { token })).json?.totalItems ?? -1;
  check((await guestsAs(P)) === 1 && (await guestsAs(T)) === 1, "the team sees the guests");
  check((await guestsAs(B)) === 0 && (await guestsAs(null)) === 0, "other teams and visitors don't");
  check((await api("GET", `/api/collections/event_guests/records`, { headers: { "X-Team-Key": teamA.public_key } })).json.totalItems === 0, "…not even with the team link");
  check((await api("DELETE", `/api/collections/event_guests/records/${guest.json.id}`, { token: P })).status >= 400, "players can't remove guests");
  const guestLog = await api("GET", `/api/collections/audit_log/records?filter=${encodeURIComponent(`collection="event_guests"`)}`, { token: A });
  check(guestLog.json.items.some((x) => x.summary.startsWith("Gast eingetragen: Jonas (A-Jugend)")), "adding a guest is in the change log");
  check((await api("DELETE", `/api/collections/event_guests/records/${guest.json.id}`, { token: A })).status === 204, "the coach removes the guest");
  const patchTask = (token, id, body) => api("PATCH", `/api/collections/event_tasks/records/${id}`, { token, body });
  check((await patchTask(P, task.id, { member: ms[0].id })).status === 404, "players can't put somebody else on a task");
  check((await patchTask(P, task.id, { member: ms[2].id, name: "Umbenannt" })).status === 404, "players can't rename a task while taking it");
  check((await patchTask(P, task.id, { member: ms[2].id })).status === 200, "a player takes an open task");
  check((await patchTask(P, task2.id, { member: ms[2].id })).status === 404, "…but not one somebody else already has");
  check((await patchTask(P, task2.id, { member: "" })).status === 404, "…and can't give back somebody else's task");
  const taskLog = (await api("GET", `/api/collections/audit_log/records?perPage=50&filter=${encodeURIComponent('collection = "event_tasks"')}`, { token: A })).json;
  check(taskLog.items.some((x) => x.summary.startsWith("Aufgabe übernommen: Thekendienst bei „Heimspiel“")), "taking a task appears in the change log");
  const icsTasks = (await api("GET", `/api/lockerkeeper/ical/${teamA.public_key}`)).text.replace(/\r\n /g, "");
  check(/Aufgaben:\\nThekendienst: /.test(icsTasks), "the calendar feed lists the tasks of an event");
  check((await patchTask(P, task.id, { member: "" })).status === 200, "the player gives their own task back");
  check((await patchTask(A, task.id, { member: ms[1].id })).status === 200, "the coach assigns anybody");
  const memberB = (await mk(B, "members", { team: teamB.id, name: "Fremd Spieler" })).json;
  check(memberB.id && (await patchTask(A, task.id, { member: memberB.id })).status >= 400, "…but nobody from another team");
  const pubTasks = (await api("GET", `/api/collections/event_tasks/records?filter=${encodeURIComponent(`event="${taskEv.id}"`)}`, { headers: { "X-Team-Key": teamA.public_key } })).json;
  check(pubTasks.totalItems === 2, "the public team link shows the tasks");
  check((await api("GET", "/api/collections/event_tasks/records", { token: B })).json.totalItems === 0, "coach B doesn't see team A's tasks");
  check((await api("DELETE", `/api/collections/event_tasks/records/${task.id}`, { token: P })).status === 404, "players can't delete tasks");
  const pastEv = (await mk(A, "events", { team: teamA.id, title: "Vorbei", kind: "game", start: inDays(-2) })).json;
  const pastTask = (await mk(A, "event_tasks", { team: teamA.id, event: pastEv.id, name: "Kasse" })).json;
  check((await patchTask(P, pastTask.id, { member: ms[2].id })).status === 404, "players can't take tasks of past events");
  check((await api("DELETE", `/api/collections/events/records/${pastEv.id}`, { token: A })).status === 204 &&
    (await api("GET", `/api/collections/event_tasks/records/${pastTask.id}`, { token: A })).status === 404, "deleting an event deletes its tasks");
  check((await api("DELETE", `/api/collections/event_tasks/records/${task2.id}`, { token: A })).status === 204, "the coach deletes tasks");

  // Fixes: coach-only events, times, coach answers without reason, inactive members, public names
  check((await mk(T, "events", { team: teamA.id, title: "Kasse", kind: "other", start: inDays(3) })).status >= 400, "the treasurer can't create events");
  check((await api("PATCH", `/api/collections/events/records/${open.id}`, { token: T, body: { title: "x" } })).status === 404, "the treasurer can't change events");
  check((await bulk(T, { create: [{ title: "x", kind: "other", start: inDays(4) }] })).status === 403, "the treasurer can't create series");
  const badEnd = await mk(A, "events", { team: teamA.id, title: "Falsch", kind: "training", start: "2027-03-01 19:00:00.000Z", end: "2027-03-01 18:00:00.000Z" });
  check(badEnd.status === 400 && /Ende/.test(badEnd.text), "the end must be after the begin");
  check((await bulk(A, { create: [{ title: "Falsch", kind: "training", start: "2027-03-01 19:00:00.000Z", end: "2027-03-01 19:00:00.000Z" }] })).status === 400, "…also for series");
  const withAddress = await mk(A, "events", { team: teamA.id, title: "Mit Adresse", kind: "game", start: inDays(5), location: "Halle Süd, Hauptstraße 1, 12345 Musterstadt" });
  check(withAddress.status === 200 && withAddress.json.location === "Halle Süd, Hauptstraße 1, 12345 Musterstadt", "events have one place / address line");
  const feed = (await api("GET", `/api/lockerkeeper/ical/${teamA.public_key}`)).text.replace(/\r\n /g, "");
  check(feed.includes("LOCATION:Halle Süd\\, Hauptstraße 1\\, 12345 Musterstadt"), "the place / address is in the calendar feed");
  check(feed.includes("URL:https://www.google.com/maps/search/?api=1&query=Halle%20S%C3%BCd%2C%20Hauptstra%C3%9Fe%201%2C%2012345%20Musterstadt"), "…with a map link");
  check((await answer(A, { event: open.id, member: ms[1].id, status: "no" })).status === 200, "the coach answers no for somebody else without a reason");
  check((await answer(A, { event: open.id, status: "no" })).status === 400, "…but for themselves the coach needs a reason too");
  // ms[3]: a fresh member who becomes inactive
  const dora = (await mk(A, "members", { team: teamA.id, name: "Dora Beispiel", roles: ["player"] })).json;
  await answer(A, { event: open.id, member: dora.id, status: "yes" });
  await api("PATCH", `/api/collections/members/records/${dora.id}`, { token: A, body: { roles: ["player", "inactive"] } });
  const doraAnswers = async () => (await api("GET", `/api/collections/attendance/records?perPage=200&filter=${encodeURIComponent(`member="${dora.id}"`)}`, { token: A })).json.items;
  const futureEvents = (await api("GET", `/api/collections/events/records?perPage=200&filter=${encodeURIComponent(`team="${teamA.id}" && start > @now`)}`, { token: A })).json.totalItems;
  let da = await doraAnswers();
  check(da.length === futureEvents && da.every((a) => a.status === "no"), `inactive: "no" for all ${futureEvents} upcoming events`);
  const doraReason = (await api("GET", `/api/collections/attendance_reasons/records?filter=${encodeURIComponent(`member="${dora.id}" && event="${open.id}"`)}`, { token: A })).json.items[0];
  check(doraReason?.reason === "Inaktiv", "…with the reason \"Inaktiv\"");
  const newEv = (await mk(A, "events", { team: teamA.id, title: "Neu", kind: "training", start: inDays(9) })).json;
  da = await doraAnswers();
  check(da.some((a) => a.event === newEv.id && a.status === "no"), "new events get \"no\" for inactive members automatically");
  await api("PATCH", `/api/collections/members/records/${dora.id}`, { token: A, body: { roles: ["player"] } });
  check((await doraAnswers()).length === 0, "active again: answers for upcoming events are reset");
  const pubMembers = (await api("GET", `/api/collections/members/records?perPage=200&filter=${encodeURIComponent(`team="${teamA.id}"`)}`, { headers: { "X-Team-Key": teamA.public_key } })).json.items;
  check(pubMembers.some((m) => m.name === "Dora B.") && !pubMembers.some((m) => m.name === "Dora Beispiel"), "the public link only shows first name + initial");
  const inApp = (await api("GET", `/api/collections/members/records/${dora.id}`, { token: P })).json;
  check(inApp.name === "Dora Beispiel", "logged-in team members see full names");
  const pubQuery = (col, q) => api("GET", `/api/collections/${col}/records?${q}`, { headers: { "X-Team-Key": teamA.public_key } });
  check((await pubQuery("members", `filter=${encodeURIComponent('name~"Beisp"')}`)).status === 400, "the public link can't search for full names…");
  check((await pubQuery("members", "sort=name")).status === 400, "…or sort by them");
  check((await pubQuery("duty_checks", `filter=${encodeURIComponent('member.name~"Beisp"')}`)).status === 400, "…not even through a relation");
  const membersId = (await api("GET", "/api/collections/members", { token: admin })).json.id;
  check((await pubQuery(membersId, `filter=${encodeURIComponent('name~"Beisp"')}`)).status === 400, "…or with the collection id instead of the name");
  const expanded = (await pubQuery("duty_checks", `expand=member&filter=${encodeURIComponent(`team="${teamA.id}"`)}`)).json.items;
  const names = expanded.map((c) => c.expand?.member?.name).filter(Boolean);
  check(names.length > 0 && names.every((n) => /^\S+( \S\.)?$/.test(n)), "expanded members are shortened too");
  check((await api("POST", "/api/realtime", { body: { clientId: "x", subscriptions: ["members"] } })).status === 403, "realtime subscriptions are off");

  // Absences / injuries: the player and the coach edit; upcoming events in the period get "no".
  const day = (d) => inDays(d).slice(0, 10) + " 00:00:00.000Z";
  const pm = plain.record.member;
  const pmAnswers = async () => (await api("GET", `/api/collections/attendance/records?perPage=200&filter=${encodeURIComponent(`member="${pm}"`)}`, { token: A })).json.items;
  const inRange = (await api("GET", `/api/collections/events/records?perPage=200&filter=${encodeURIComponent(`team="${teamA.id}" && start > @now && start < "${inDays(13).slice(0, 10)} 00:00:00.000Z"`)}`, { token: A })).json.totalItems;
  const abs = await mk(plain.token, "absences", { team: teamA.id, member: pm, kind: "injured", from: day(0), to: day(12), note: "Bänderriss" });
  check(abs.status === 200, "a player enters their own injury");
  const absLog = (tok) => api("GET", `/api/collections/audit_log/records?filter=${encodeURIComponent(`record_id = "${abs.json.id}"`)}`, { token: tok });
  check((await absLog(A)).json.items?.[0]?.summary.includes("Verletzt"), "the absence is in the change log for the Trainer");
  check((await absLog(T)).json.totalItems === 0, "…but not for the Kassenwart or other players (health data)");
  let pa = await pmAnswers();
  check(inRange > 0 && pa.length === inRange && pa.every((a) => a.status === "no"), `…all ${inRange} upcoming events in the period get "no"`);
  const absReason = (await api("GET", `/api/collections/attendance_reasons/records?perPage=200&filter=${encodeURIComponent(`member="${pm}"`)}`, { token: A })).json.items;
  check(absReason.length === inRange && absReason.every((r) => r.reason === "Verletzt: Bänderriss"), "…with the kind (and note) as reason");
  check((await mk(plain.token, "absences", { team: teamA.id, member: ms[1].id, kind: "away", from: day(1), to: day(2) })).status >= 400, "players can't enter absences for others");
  check((await mk(plain.token, "absences", { team: teamA.id, member: pm, kind: "away", from: day(5), to: day(2) })).status === 400, "\"bis\" can't be before \"von\"");
  check((await api("PATCH", `/api/collections/absences/records/${abs.json.id}`, { token: T, body: { note: "x" } })).status === 404, "others can't change somebody's absence");
  check((await api("DELETE", `/api/collections/absences/records/${abs.json.id}`, { token: T })).status === 404, "…or delete it");
  check((await api("GET", `/api/collections/absences/records/${abs.json.id}`, { token: T })).status === 200, "everybody in the team sees all absences");
  const absAs = async (token) => (await api("GET", `/api/collections/absences/records/${abs.json.id}`, { token })).json;
  const seenByOther = await absAs(T);
  check(seenByOther.kind === "" && seenByOther.note === "", "…but others only see \"abwesend\", not Verletzt or the note");
  const seenBySelf = await absAs(plain.token);
  check(seenBySelf.kind === "injured" && seenBySelf.note === "Bänderriss", "the person sees all of it");
  const betreuer = await staff(teamA, ["staff"]);
  const seenByStaff = await absAs(betreuer.token);
  check(seenByStaff.kind === "injured" && seenByStaff.note === "Bänderriss", "…and so do the Betreuer");
  const search = (token, col, f) => api("GET", `/api/collections/${col}/records?filter=${encodeURIComponent(f)}`, { token });
  check((await search(T, "absences", 'note~"Bänder"')).status === 400 && (await search(T, "absences", 'kind="injured"')).status === 400, "others can't search for the kind or the note");
  check((await search(T, "members", 'absences_via_member.note~"Bänder"')).status === 400, "…not even through a relation");
  check((await search(T, "members", 'attendance_reasons_via_member.reason~"Verletzt"')).status === 400, "…or through the reasons for a \"no\"");
  check((await search(betreuer.token, "absences", 'note~"Bänder"')).json?.totalItems === 1, "the Betreuer can search them");
  check((await api("GET", `/api/collections/absences/records?filter=${encodeURIComponent(`team="${teamA.id}"`)}`, { headers: { "X-Team-Key": teamA.public_key } })).json.totalItems === 0, "…but not via the public link");
  const overlap = await mk(A, "absences", { team: teamA.id, member: pm, kind: "away", from: day(10), to: day(15) });
  check(overlap.status === 400 && /schon abwesend/.test(overlap.text), "overlapping absences of the same person are rejected");
  check((await api("GET", `/api/collections/absences/records/${abs.json.id}`, { token: B })).status === 404, "…and from other teams");
  check((await api("GET", `/api/collections/absences/records/${abs.json.id}`, { token: A })).status === 200, "the coach sees it");
  const lateEv = (await mk(A, "events", { team: teamA.id, title: "Später", kind: "training", start: inDays(11) })).json;
  check((await pmAnswers()).some((a) => a.event === lateEv.id && a.status === "no"), "new events in the period get \"no\" automatically");
  const shorter = await api("PATCH", `/api/collections/absences/records/${abs.json.id}`, { token: A, body: { to: day(0) } });
  check(shorter.status === 200 && !(await pmAnswers()).some((a) => a.event === lateEv.id), "the coach shortens it – answers after the new end are reset");
  check((await api("DELETE", `/api/collections/absences/records/${abs.json.id}`, { token: plain.token })).status === 204, "the player deletes their absence");
  check((await pmAnswers()).length === 0, "…and all automatic answers are gone");
  const forOther = await mk(A, "absences", { team: teamA.id, member: pm, kind: "sick", from: day(3), to: day(6) });
  check(forOther.status === 200 && forOther.json.created_by, "the coach enters an absence for a player");
  check((await api("DELETE", `/api/collections/absences/records/${forOther.json.id}`, { token: A })).status === 204, "…and deletes it");

  // Inactive player enters an absence, then becomes active again: the absence still applies.
  const awayInactive = await mk(plain.token, "absences", { team: teamA.id, member: pm, kind: "away", from: day(4), to: day(6), note: "Mallorca" });
  check(awayInactive.status === 200, "an absence can be entered while inactive");
  await api("PATCH", `/api/collections/members/records/${pm}`, { token: A, body: { roles: ["player", "inactive"] } });
  await api("PATCH", `/api/collections/members/records/${pm}`, { token: A, body: { roles: ["player"] } });
  const inAbsence = (await api("GET", `/api/collections/events/records?perPage=200&filter=${encodeURIComponent(`team="${teamA.id}" && start > @now && start >= "${inDays(4).slice(0, 10)} 00:00:00.000Z" && start < "${inDays(7).slice(0, 10)} 00:00:00.000Z"`)}`, { token: A })).json.totalItems;
  pa = await pmAnswers();
  check(inAbsence > 0 && pa.length === inAbsence && pa.every((a) => a.status === "no"), `active again: the absence still applies (${inAbsence} events)`);
  const awayReasons = (await api("GET", `/api/collections/attendance_reasons/records?perPage=200&filter=${encodeURIComponent(`member="${pm}"`)}`, { token: A })).json.items;
  check(awayReasons.length === inAbsence && awayReasons.every((r) => r.reason === "Urlaub: Mallorca"), "the reason for a holiday is \"Urlaub\"");
  await api("DELETE", `/api/collections/absences/records/${awayInactive.json.id}`, { token: A });

  // An own "no" with a reason survives an absence that is entered and deleted again.
  check((await answer(plain.token, { event: lateEv.id, status: "no", reason: "Arbeit" })).status === 200, "the player says no with a reason");
  const lateAbs = await mk(plain.token, "absences", { team: teamA.id, member: pm, kind: "sick", from: day(10), to: day(12) });
  await api("DELETE", `/api/collections/absences/records/${lateAbs.json.id}`, { token: plain.token });
  const lateAnswer = (await pmAnswers()).find((a) => a.event === lateEv.id);
  const lateReason = (await api("GET", `/api/collections/attendance_reasons/records?filter=${encodeURIComponent(`member="${pm}" && event="${lateEv.id}"`)}`, { token: A })).json.items[0];
  check(lateAbs.status === 200 && lateAnswer?.status === "no" && lateReason?.reason === "Arbeit", "…an absence entered and deleted again keeps that answer and reason");

  // "Everybody is in by default" per event and as team setting for new trainings.
  const dy = await mk(A, "events", { team: teamA.id, title: "Training Standard", kind: "training", start: inDays(15), default_answer: "yes" });
  check(dy.status === 200 && dy.json.default_answer === "yes", "events can have \"everybody is in by default\"");
  check((await bulk(A, { update: [{ id: dy.json.id, default_answer: "no" }] })).status === 200 &&
    (await api("GET", `/api/collections/events/records/${dy.json.id}`, { token: A })).json.default_answer === "no", "…or \"everybody is out by default\", also for a series");
  check((await api("PATCH", `/api/collections/events/records/${dy.json.id}`, { token: A, body: { default_answer: "maybe" } })).status === 400, "…only yes / no / nothing");
  check((await api("PATCH", `/api/collections/teams/records/${teamA.id}`, { token: A, body: { default_answer_training: "no" } })).json.default_answer_training === "no", "the coach sets the default for new trainings");
  check((await api("PATCH", `/api/collections/teams/records/${teamA.id}`, { token: T, body: { default_answer_training: "yes" } })).status === 404, "…the treasurer can't");

  // Game schedule import: settings only for the coach (the import itself needs handball.net, not run here).
  check((await api("POST", "/api/lockerkeeper/import/run", { token: A })).status === 400, "import without settings: clear error");
  const badImport = await mk(A, "game_imports", { team: teamA.id, url: "https://example.com/team/1" });
  check(badImport.status === 400 && /handball\.net/.test(badImport.text), "only links to handball.net teams are accepted");
  const goodImport = await mk(A, "game_imports", { team: teamA.id, url: "https://www.handball.net/team/12345", deadline_mode: "weekday", deadline_weekday: 3, deadline_time: "20:00", home_meet_minutes: 60 });
  check(goodImport.status === 200, "the coach saves the import settings");
  check((await mk(A, "game_imports", { team: teamA.id, url: "https://www.handball.net/team/999" })).status === 400, "one import per team");
  check((await api("GET", `/api/collections/game_imports/records`, { token: T })).json.totalItems === 0, "others can't see the import settings");
  check((await mk(T, "game_imports", { team: teamA.id, url: "https://www.handball.net/team/1" })).status >= 400, "…or create them");
  check((await api("POST", "/api/lockerkeeper/import/run", { token: T })).status === 403, "…or start the import");
  check((await api("DELETE", `/api/collections/game_imports/records/${goodImport.json.id}`, { token: A })).status === 204, "the coach ends the import");

  const renewed = await api("POST", "/api/lockerkeeper/invite-key/renew", { token: A });
  check(renewed.status === 200 && renewed.json.key !== invite && (await api("GET", `/api/lockerkeeper/invite/${invite}`)).status === 404, "a new invite link invalidates the old one");

  // Team code: the coach chooses it.
  const setCode = (token, public_key) => api("PATCH", `/api/collections/teams/records/${teamA.id}`, { token, body: { public_key } });
  const lookUp = async (key) => (await api("GET", `/api/collections/teams/records?filter=${encodeURIComponent(`public_key="${key}"`)}`, { headers: { "X-Team-Key": key } })).json.totalItems;
  const oldCode = teamA.public_key;
  const newCode = `smoke-a-${rand()}`;
  const tooShort = await setCode(A, "kurz");
  check(tooShort.status === 400 && /8 bis 40/.test(tooShort.text), "team code: too short is rejected with a clear message");
  const badFormat = await setCode(A, "Waldsee_Herren1");
  check(badFormat.status === 400 && /Kleinbuchstaben/.test(badFormat.text), "…so are capitals and other characters");
  const taken = await setCode(A, teamB.public_key);
  check(taken.status === 400 && /vergeben/.test(taken.text), "…and a code another team already has");
  check((await setCode(T, newCode)).status >= 400, "the treasurer can't change the team code");
  check((await setCode(A, newCode)).status === 200, "the coach sets their own team code");
  check((await lookUp(newCode)) === 1 && (await lookUp(oldCode)) === 0, "the team link works with the new code, the old one doesn't");
  teamA.public_key = newCode;

  // E-mail code login (only against a throw-away dev instance: it changes the mail settings).
  if (process.env.SMOKE_OTP === "1") {
    const { codes, mails, close } = await startSmtpSink(2525);
    await api("PATCH", "/api/settings", { token: admin, body: {
      meta: { senderName: "Kabinenwart", senderAddress: "noreply@example.com" },
      smtp: { enabled: true, host: "127.0.0.1", port: 2525, username: "", password: "", tls: false },
    } });
    const req = await api("POST", "/api/collections/users/request-otp", { body: { email: newEmail } });
    await pause(1500);
    const code = codes.find((c) => c.to.includes(newEmail))?.code;
    check(req.status === 200 && /^\d{6}$/.test(code || ""), "a 6-digit login code is sent by e-mail");
    await pause(2100);
    const otpLogin = await api("POST", "/api/collections/users/auth-with-otp", { body: { otpId: req.json.otpId, password: code } });
    check(otpLogin.status === 200 && otpLogin.json.record?.email === newEmail, "logging in with the e-mail code works");
    // Confirming the e-mail address renews the account's session key – continue with the new session.
    if (otpLogin.json?.token) P = otpLogin.json.token;
    await pause(2100);
    const wrong = await api("POST", "/api/collections/users/auth-with-otp", { body: { otpId: req.json.otpId, password: "000000" } });
    check(wrong.status === 400, "a wrong or used code is rejected");

    // E-mail notifications (lib/notify.js) – the new player (P) is linked to ms[2].
    const usersCol = (await api("GET", "/api/collections/users", { token: admin })).json;
    check(usersCol.authAlert?.enabled === false, "no \"login from a new location\" e-mails");
    const mailsTo = (addr, text) => mails.filter((m) => m.to.includes(addr) && m.text.includes(text));
    const fine = (title) => mk(A, "penalties", { team: teamA.id, member: ms[2].id, title, amount: 3, date: inDays(0) });
    check((await fine("Smoke-Strafe eins")).status === 200, "the coach gives the player a fine");
    await pause(1500);
    check(mailsTo(newEmail, "Smoke-Strafe eins").length === 1, "…and the player gets an e-mail about it");
    check((await api("PATCH", `/api/collections/users/records/${pending.id}`, { token: P, body: { no_penalty_mails: true } })).status === 200,
      "a player switches fine e-mails off in the profile");
    await fine("Smoke-Strafe zwei");
    await pause(1500);
    check(mailsTo(newEmail, "Smoke-Strafe zwei").length === 0, "…and gets none for the next fine");
    check((await api("POST", "/api/lockerkeeper/reminders/run", { token: A })).status >= 400, "only the administrator can start the reminders by hand");
    const voteEv = (await mk(A, "events", { team: teamA.id, title: "Smoke-Erinnerung", kind: "training", start: inDays(0.8), default_answer: "" })).json;
    const run1 = await api("POST", "/api/lockerkeeper/reminders/run", { token: admin });
    await pause(1500);
    check(run1.status === 200 && mailsTo(newEmail, "Smoke-Erinnerung").length === 1, "a player who hasn't answered a training soon gets a reminder");
    await api("POST", "/api/lockerkeeper/reminders/run", { token: admin });
    await pause(1000);
    check(mailsTo(newEmail, "Smoke-Erinnerung").length === 1, "…only once per event");
    await api("PATCH", `/api/collections/users/records/${pending.id}`, { token: P, body: { no_vote_mails: true } });
    await mk(A, "events", { team: teamA.id, title: "Smoke-Ohne-Mail", kind: "game", start: inDays(0.5), default_answer: "" });
    await api("POST", "/api/lockerkeeper/reminders/run", { token: admin });
    await pause(1500);
    check(mailsTo(newEmail, "Smoke-Ohne-Mail").length === 0, "…and none after switching reminders off");
    check((await mk(P, "sent_mails", { team: teamA.id, event: voteEv.id, member: ms[2].id, kind: "vote" })).status >= 400, "nobody can write the reminder list");

    // New login request → mail to the team's Trainer (not to other teams' coaches).
    const askIp = { "CF-Connecting-IP": `10.66.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` };
    const ask = (name) => api("POST", "/api/lockerkeeper/register", { body: { invite: renewed.json.key, email: `ask-${rand()}@example.com`, name }, headers: askIp });
    check((await ask("Anfrage Eins")).status === 200, "somebody asks for a login");
    await pause(1500);
    check(mailsTo(coachA.record.email, "Anfrage Eins").length === 1 && mailsTo(coachA.record.email, "Neue Kontoanfrage").length >= 1,
      "…and the Trainer gets an e-mail right away");
    check(mailsTo(coachB.record.email, "Anfrage Eins").length === 0 && mailsTo(newEmail, "Anfrage Eins").length === 0, "…nobody else");
    check((await api("PATCH", `/api/collections/users/records/${coachA.record.id}`, { token: A, body: { no_request_mails: true } })).status === 200,
      "a Trainer switches request e-mails off");
    await ask("Anfrage Zwei");
    await pause(1500);
    check(mailsTo(coachA.record.email, "Anfrage Zwei").length === 0, "…and gets none for the next request");
    await api("PATCH", `/api/collections/users/records/${coachA.record.id}`, { token: A, body: { no_request_mails: false } });

    // Change the own e-mail address: code to the new address, then everything uses it.
    const mailIp = { "CF-Connecting-IP": `10.67.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` };
    const changeReq = (token, email) => api("POST", "/api/lockerkeeper/email-change/request", { token, body: { email }, headers: mailIp });
    const changeOk = (token, code) => api("POST", "/api/lockerkeeper/email-change/confirm", { token, body: { code }, headers: mailIp });
    check((await changeReq(null, "x@example.com")).status === 401, "changing the e-mail needs a login");
    check((await changeReq(P, "kaputt")).status === 400, "the new e-mail address must be valid");
    check((await changeReq(P, newEmail.toUpperCase())).status === 400, "…and not the current one");
    const takenMail = await changeReq(P, coachA.record.email);
    check(takenMail.status === 400 && /anderen Konto/.test(takenMail.text), "…and not one another account uses");
    const changed = `changed-${rand()}@example.com`;
    check((await changeReq(P, changed)).status === 200, "a player asks to change their e-mail address");
    await pause(1500);
    const changeCode = mails.filter((m) => m.to.includes(changed)).map((m) => m.text.match(/\b(\d{6})\b/)?.[1]).find(Boolean);
    check(/^\d{6}$/.test(changeCode || "") && mails.filter((m) => m.to.includes(newEmail) && m.text.includes(changeCode)).length === 0,
      "…the code goes to the NEW address only");
    check((await api("GET", "/api/collections/email_changes/records", { token: P })).status >= 400, "nobody can read the pending changes");
    const wrongCode = await changeOk(P, changeCode === "000000" ? "111111" : "000000");
    check(wrongCode.status === 400 && /falsch/.test(wrongCode.text), "a wrong code is rejected");
    check((await api("GET", `/api/collections/users/records/${pending.id}`, { token: P })).json.email === newEmail, "…and the address stays");
    const confirmed = await changeOk(P, changeCode);
    check(confirmed.status === 200 && confirmed.json.record?.email === changed && !!confirmed.json.token, "with the right code the new address counts (fresh session)");
    if (confirmed.json?.token) P = confirmed.json.token;
    await pause(1500);
    check(mails.some((m) => m.to.includes(newEmail) && /geändert/.test(m.text) && m.text.includes(changed)), "the old address is told about the change");
    check((await memberships(A, `user="${pending.id}"`)).json.items.every((x) => x.email === changed), "the coach sees the new address");
    check((await changeOk(P, changeCode)).status === 400, "a code works only once");
    await api("PATCH", `/api/collections/users/records/${pending.id}`, { token: P, body: { no_penalty_mails: false } });
    await fine("Smoke-Neue-Adresse");
    await pause(1500);
    check(mailsTo(changed, "Smoke-Neue-Adresse").length === 1 && mailsTo(newEmail, "Smoke-Neue-Adresse").length === 0, "notifications go to the new address");
    const otpNew = await api("POST", "/api/collections/users/request-otp", { body: { email: changed } });
    await pause(1500);
    check(otpNew.status === 200 && codes.some((c) => c.to.includes(changed)), "login codes go to the new address");
    check((await changeReq(P, `again-${rand()}@example.com`)).status === 429, "at most 5 code requests in 10 minutes");
    mailIp["CF-Connecting-IP"] = `10.68.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
    check((await changeReq(P, `again-${rand()}@example.com`)).status === 200, "…(per connection)");
    let lastTry;
    for (let i = 0; i < 5; i++) lastTry = await changeOk(P, "99999" + i);
    check(lastTry.status === 400 && /Zu viele/.test(lastTry.text) && (await changeOk(P, "000000")).status === 400, "after 5 wrong codes the change is dropped");
    await api("PATCH", `/api/collections/users/records/${pending.id}`, { token: P, body: { no_penalty_mails: true } });

    // Push notifications through the push service (runs separately: node push/server.mjs).
    const pushUp = await fetch("http://127.0.0.1:8095/health").then((r) => r.ok).catch(() => false);
    if (!pushUp) console.log("(push service not running – push checks skipped)");
    else {
      const { createECDH, randomBytes } = await import("node:crypto");
      const device = createECDH("prime256v1");
      device.generateKeys();
      const authSecret = randomBytes(16);
      const keys = { p256dh: device.getPublicKey().toString("base64url"), auth: authSecret.toString("base64url") };
      const { received, close: closePush } = await startFakePushService(8096);
      const pushed = () => received.map((r) => JSON.parse(decryptPush(r.body, device, authSecret)));
      const key = await api("GET", "/api/lockerkeeper/push/key", { token: P });
      check(key.status === 200 && key.json.publicKey?.length === 87, "the app gets the server key for push");
      check((await api("GET", "/api/lockerkeeper/push/key")).status === 401, "…only when logged in");
      const subscribe = (endpoint) => api("POST", "/api/lockerkeeper/push/subscribe", { token: P, body: { endpoint, keys, device: "Testhandy" } });
      check((await subscribe("http://127.0.0.1:8096/push/handy")).status === 200, "a player switches push on for a device");
      check((await subscribe("http://evil.example.com/push")).status === 400, "…only with an https push address");
      check((await api("GET", "/api/collections/push_subscriptions/records", { token: P })).json.totalItems === 1 &&
        (await api("GET", "/api/collections/push_subscriptions/records", { token: A })).json.totalItems === 0, "only the owner sees their devices");
      await fine("Smoke-Push-Strafe");
      await pause(1500);
      check(pushed().some((m) => m.title === "Neue Strafe: Smoke-Push-Strafe" && m.url === `/fund?team=${teamA.id}`),
        "a new fine arrives as push message, encrypted for the device (also with e-mails switched off)");
      check(received.length > 0 && received.every((r) => r.headers.authorization.endsWith(`k=${key.json.publicKey}`) && r.headers["content-encoding"] === "aes128gcm"),
        "…signed with the server key");
      await mk(A, "events", { team: teamA.id, title: "Smoke-Push-Termin", kind: "game", start: inDays(0.6), default_answer: "" });
      await api("POST", "/api/lockerkeeper/reminders/run", { token: admin });
      await pause(1500);
      check(pushed().some((m) => (m.title + m.body).includes("Smoke-Push-Termin") && m.url === `/events?team=${teamA.id}`), "the vote reminder comes as push message");
      // New login request → push to the Trainer's device.
      check((await api("POST", "/api/lockerkeeper/push/subscribe", { token: A, body: { endpoint: "http://127.0.0.1:8096/push/trainer", keys, device: "Trainerhandy" } })).status === 200,
        "the Trainer switches push on");
      await api("POST", "/api/lockerkeeper/register", { body: { invite: renewed.json.key, email: `ask-${rand()}@example.com`, name: "Anfrage Push" }, headers: { "CF-Connecting-IP": "10.66.1.1" } });
      await pause(1500);
      check(pushed().some((m) => m.title === "Neue Kontoanfrage: Anfrage Push" && m.url === `/members?team=${teamA.id}`), "a new login request comes as push message to the Trainer");
      await api("POST", "/api/lockerkeeper/push/unsubscribe", { token: A, body: { endpoint: "http://127.0.0.1:8096/push/trainer" } });

      await api("PATCH", `/api/collections/users/records/${pending.id}`, { token: P, body: { no_penalty_push: true } });
      const before = received.length;
      await fine("Smoke-Push-Aus");
      await pause(1500);
      check(received.length === before, "no push for fines after switching it off");
      check((await api("POST", "/api/lockerkeeper/push/test", { token: P })).json?.reached === 1, "the test message reaches the device");
      await subscribe("http://127.0.0.1:8096/push/gone");
      await api("POST", "/api/lockerkeeper/push/test", { token: P });
      check((await api("GET", "/api/collections/push_subscriptions/records", { token: P })).json.items.every((x) => !x.endpoint.includes("gone")),
        "devices the push service doesn't know any more are removed");
      await api("POST", "/api/lockerkeeper/push/unsubscribe", { token: P, body: { endpoint: "http://127.0.0.1:8096/push/handy" } });
      check((await api("POST", "/api/lockerkeeper/push/test", { token: P })).json?.reached === 0, "after switching push off on the device nothing arrives");
      closePush();
    }
    close();
  }

  const selfDelete = await api("DELETE", `/api/collections/users/records/${pending.id}`, { token: P });
  check(selfDelete.status === 204, "players can delete their own account");
  const selfDeleteLog = (await api("GET", `/api/collections/audit_log/records?filter=${encodeURIComponent(`record_id = "${pending.id}" && action = "delete"`)}`, { token: A })).json;
  check(selfDeleteLog.items?.length === 1 && selfDeleteLog.items[0].summary.startsWith("Konto gelöscht") && selfDeleteLog.items[0].actor_name,
    "deleting the own account is in the change log");

  // Calendar feed ---------------------------------------------------------------
  const ics = await api("GET", `/api/lockerkeeper/ical/${teamA.public_key}`);
  check(ics.status === 200 && ics.headers.get("content-type").startsWith("text/calendar"), "calendar feed is served");
  check((ics.text.match(/BEGIN:VEVENT/g) || []).length >= 3, "calendar contains the team's events");
  check((await api("GET", "/api/lockerkeeper/ical/doesnotexist")).status === 404, "unknown key gives 404");
  check((await api("POST", "/api/lockerkeeper/rotation", { token: A, body: {} })).status === 404, "old rotation endpoint is gone");
} finally {
  for (const id of createdUsers) await api("DELETE", `/api/collections/users/records/${id}`, { token: admin });
  for (const t of [teamA, teamB]) if (t?.id) await api("DELETE", `/api/collections/teams/records/${t.id}`, { token: admin });
}

console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");

/** Stand-in for the push services of Apple/Google: remembers what arrives; ".../gone" answers 410. */
function startFakePushService(port) {
  return import("node:http").then(({ createServer }) => new Promise((resolve) => {
    const received = [];
    const server = createServer((req, res) => {
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        if (req.url.includes("gone")) {
          res.writeHead(410);
          return res.end();
        }
        received.push({ path: req.url, headers: req.headers, body: Buffer.concat(chunks) });
        res.writeHead(201);
        res.end();
      });
    });
    server.listen(port, "127.0.0.1", () => resolve({ received, close: () => server.close() }));
  }));
}

/** What the phone does with a push message (RFC 8291, aes128gcm). */
function decryptPush(body, device, authSecret) {
  const { createHmac, createDecipheriv } = globalThis.__crypto;
  const hmac = (k, d) => createHmac("sha256", k).update(d).digest();
  const salt = body.subarray(0, 16), idlen = body.readUInt8(20), serverKey = body.subarray(21, 21 + idlen);
  const ikm = hmac(hmac(authSecret, device.computeSecret(serverKey)), Buffer.concat([Buffer.from("WebPush: info\0"), device.getPublicKey(), serverKey, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const decipher = createDecipheriv("aes-128-gcm", hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01")).subarray(0, 16), hmac(prk, Buffer.from("Content-Encoding: nonce\0\x01")).subarray(0, 12));
  const data = body.subarray(21 + idlen);
  decipher.setAuthTag(data.subarray(data.length - 16));
  const plain = Buffer.concat([decipher.update(data.subarray(0, data.length - 16)), decipher.final()]);
  return plain.subarray(0, plain.length - 1).toString("utf8");
}

/** Raw mail → readable text: decodes base64 / quoted-printable parts and encoded subjects. */
function decodeMail(raw) {
  let text = raw.replace(/=\?utf-8\?([bq])\?([^?]*)\?=/gi, (_, enc, v) =>
    enc.toLowerCase() === "b" ? Buffer.from(v, "base64").toString("utf8") : Buffer.from(v.replace(/_/g, " ").replace(/=([0-9A-F]{2})/gi, (__, h) => String.fromCharCode(parseInt(h, 16))), "latin1").toString("utf8"));
  for (const block of raw.split(/\n\n/)) {
    const compact = block.replace(/\s+/g, "");
    if (compact.length > 40 && /^[A-Za-z0-9+/=]+$/.test(compact)) text += "\n" + Buffer.from(compact, "base64").toString("utf8");
  }
  if (/quoted-printable/i.test(raw)) text += "\n" + Buffer.from(raw.replace(/=\n/g, "").replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))), "latin1").toString("utf8");
  return text;
}

/** Minimal SMTP server: remembers the login codes and all received e-mails (decoded text). */
function startSmtpSink(port) {
  return import("node:net").then(({ createServer }) => new Promise((resolve) => {
    const codes = [];
    const mails = [];
    const server = createServer((socket) => {
      let data = "", inData = false, to = "";
      socket.write("220 sink\r\n");
      socket.on("data", (chunk) => {
        for (const line of chunk.toString().split("\r\n")) {
          if (inData) {
            if (line === ".") {
              inData = false;
              const m = data.match(/Anmeldecode: (\d{6})/);
              if (m) codes.push({ to, code: m[1] });
              mails.push({ to, text: decodeMail(data) });
              to = "";
              socket.write("250 ok\r\n");
            } else data += line + "\n";
            continue;
          }
          const cmd = line.slice(0, 4).toUpperCase();
          if (cmd === "EHLO" || cmd === "HELO") socket.write("250 sink\r\n");
          else if (cmd === "MAIL") socket.write("250 ok\r\n");
          else if (cmd === "RCPT") { to += line; socket.write("250 ok\r\n"); }
          else if (cmd === "DATA") { inData = true; data = ""; socket.write("354 go\r\n"); }
          else if (cmd === "QUIT") { socket.write("221 bye\r\n"); socket.end(); }
          else if (line) socket.write("250 ok\r\n");
        }
      });
    });
    server.listen(port, "127.0.0.1", () => resolve({ codes, mails, close: () => server.close() }));
  }));
}
process.exit(failures ? 1 : 0);
