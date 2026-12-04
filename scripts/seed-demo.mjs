#!/usr/bin/env node
// Fills a local development database with demo data and a staff login.
// Uses the first team (created by the migrations). Only for local testing!
//
//   PB_ADMIN_EMAIL=... PB_ADMIN_PASSWORD=... node scripts/seed-demo.mjs
//
// Creates the login  coach@example.com / coach-demo-123  (change via env).

const BASE = process.env.PB_URL || "http://127.0.0.1:8090";
// The demo login's password is public (README) – never create it on a real server.
const host = new URL(BASE).hostname;
if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(host) && process.env.SEED_ANYWHERE !== "1") {
  console.error(`Refusing to seed ${BASE}: demo data and the demo login are only for a local test instance.`);
  process.exit(1);
}
const { PB_ADMIN_EMAIL, PB_ADMIN_PASSWORD } = process.env;
const COACH_EMAIL = process.env.COACH_EMAIL || "coach@example.com";
const COACH_PASSWORD = process.env.COACH_PASSWORD || "coach-demo-123";
if (!PB_ADMIN_EMAIL || !PB_ADMIN_PASSWORD) {
  console.error("Set PB_ADMIN_EMAIL and PB_ADMIN_PASSWORD (a PocketBase superuser).");
  process.exit(2);
}

async function api(method, path, token, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${JSON.stringify(json)}`);
  return json;
}

const admin = (await api("POST", "/api/collections/_superusers/auth-with-password", null, {
  identity: PB_ADMIN_EMAIL,
  password: PB_ADMIN_PASSWORD,
})).token;

const team = (await api("GET", "/api/collections/teams/records?sort=created&perPage=1", admin)).items[0];
if (!team) throw new Error("No team found – did the migrations run?");

const existing = await api("GET", `/api/collections/users/records?filter=${encodeURIComponent(`email="${COACH_EMAIL}"`)}`, admin);
if (!existing.items.length) {
  await api("POST", "/api/collections/users/records", admin, {
    email: COACH_EMAIL,
    password: COACH_PASSWORD,
    passwordConfirm: COACH_PASSWORD,
    // The first login of a team automatically gets an entry "Tom" with the Trainer tick.
    name: "Tom",
    team: team.id,
    verified: true,
  });
}

// Everything below is done as the coach, so the change log ("Protokoll") shows real entries.
const coach = (await api("POST", "/api/collections/users/auth-with-password", null, {
  identity: COACH_EMAIL,
  password: COACH_PASSWORD,
})).token;
const create = (col, body) => api("POST", `/api/collections/${col}/records`, coach, { team: team.id, ...body });
const filter = (f) => encodeURIComponent(f);

const existingChecks = await api("GET", `/api/collections/duty_checks/records?perPage=1&filter=${filter(`team="${team.id}"`)}`, admin);
if (existingChecks.totalItems > 0) {
  console.log(`Team "${team.name}" already has data – nothing seeded.`);
  console.log(`Public link: ${BASE}/t/${team.public_key}`);
  console.log(`Coach login: ${COACH_EMAIL} / ${COACH_PASSWORD}`);
  process.exit(0);
}
const already = new Set((await api("GET", `/api/collections/members/records?perPage=200&filter=${filter(`team="${team.id}"`)}`, admin)).items.map((m) => m.name));

// Duty types (created by the migrations): two rounds each.
const types = (await api("GET", `/api/collections/duty_types/records?filter=${filter(`team="${team.id}"`)}`, admin)).items;
const typeId = (name) => types.find((t) => t.name === name)?.id;
for (const t of types) await api("PATCH", `/api/collections/duty_types/records/${t.id}`, coach, { rounds: 2 });
const L = typeId("Leibchen");
const T = typeId("Trikots");

// Same list as the team's spreadsheet (+ an inactive player and two staff members).
//  name        excluded from Trikots   Leibchen rounds   Trikots rounds   role
const sheet = [
  ["Aaron", true, [1], [], ["player"]],
  ["Benni", true, [], [], ["player"]],
  ["Marc", true, [1], [], ["player"]],
  ["Samu", false, [], [1], ["player"]],
  ["Alex", false, [1], [1, 2], ["player"]],
  ["Felix", false, [1], [1, 2], ["player", "treasurer"]],
  ["Henry", false, [], [1, 2], ["player"]],
  ["Jonathan", false, [1], [1, 2], ["player"]],
  ["Julius", false, [], [1], ["player"]],
  ["Linus", false, [], [1, 2], ["player"]],
  ["Luis", false, [], [1], ["player"]],
  ["Obi", false, [], [1, 2], ["player"]],
  ["Jonas", false, [], [1], ["inactive"]],
  ["Tom", true, [], [], ["coach"]],
  ["Sabine", true, [], [], ["staff", "treasurer"]],
];
let checks = 0;
const memberIds = {};
for (const [i, [name, excluded, leibchen, trikots, roles]] of sheet.entries()) {
  // Coaches/staff don't wash in the demo; excluded players skip the jerseys.
  const isTeamStaff = !roles.includes("player") && !roles.includes("inactive");
  const excludedTypes = isTeamStaff ? [L, T] : excluded ? [T] : [];
  let m;
  if (already.has(name)) {
    // "Tom" was created together with the coach login – just complete it.
    const found = (await api("GET", `/api/collections/members/records?filter=${filter(`team="${team.id}" && name="${name}"`)}`, admin)).items[0];
    m = await api("PATCH", `/api/collections/members/records/${found.id}`, coach, { excluded_duty_types: excludedTypes.filter(Boolean) });
  } else {
    m = await create("members", { name, roles, excluded_duty_types: excludedTypes.filter(Boolean) });
  }
  memberIds[name] = m.id;
  for (const [type, rounds] of [[L, leibchen], [T, trikots]]) {
    for (const round of rounds) {
      if (!type) continue;
      const done = new Date(Date.now() - (30 - round * 10 - i) * 86400000).toISOString().replace("T", " ");
      await create("duty_checks", { member: m.id, duty_type: type, round, done_at: done });
      checks++;
    }
  }
}

// A few games.
const opponents = ["TV Musterstadt", "HSG Beispieltal", "SG Nordufer", "TSV Bergheim", "HC Rotwald", "SV Lindenhof"];
const nextSaturday = new Date();
nextSaturday.setDate(nextSaturday.getDate() + ((6 - nextSaturday.getDay() + 7) % 7 || 7));
nextSaturday.setHours(18, 0, 0, 0);
for (let i = -2; i < 6; i++) {
  const d = new Date(nextSaturday);
  d.setDate(d.getDate() + i * 7);
  const home = i % 2 === 0;
  await create("events", {
    title: `${home ? "Heimspiel gegen" : "Auswärts bei"} ${opponents[(i + 6) % opponents.length]}`,
    kind: "game",
    start: d.toISOString().replace("T", " "),
    location: home ? "Sporthalle am Park, Parkstraße 5, 67059 Ludwigshafen" : "",
  });
}

// Weekly training series (Thursday 20:00, meeting 19:45, deadline 24 h before) + a few answers.
const thursday = new Date();
thursday.setDate(thursday.getDate() + ((4 - thursday.getDay() + 7) % 7 || 7));
const trainings = [];
for (let i = 0; i < 10; i++) {
  const start = new Date(thursday);
  start.setDate(start.getDate() + i * 7);
  start.setHours(20, 0, 0, 0);
  const iso = (d) => d.toISOString().replace("T", " ");
  trainings.push({
    title: "Training",
    kind: "training",
    location: "Sporthalle am Park, Parkstraße 5, 67059 Ludwigshafen",
    default_answer: "yes",
    start: iso(start),
    meet: iso(new Date(start.getTime() - 15 * 60000)),
    end: iso(new Date(start.getTime() + 90 * 60000)),
    deadline: iso(new Date(start.getTime() - 24 * 3600000)),
    notes: "Hallenschuhe und Trinkflasche mitbringen.",
    series: "demoseries01",
  });
}
await api("POST", "/api/lockerkeeper/events/bulk", coach, { create: trainings, label: "Terminserie „Training“ angelegt" });
const firstTraining = (await api("GET", `/api/collections/events/records?sort=start&perPage=1&filter=${filter(`series="demoseries01"`)}`, coach)).items[0];
const answers = [
  ["Alex", "yes", ""], ["Felix", "yes", ""], ["Henry", "yes", ""], ["Jonathan", "yes", "komme 10 Min. später"],
  ["Linus", "maybe", "Weiß noch nicht, ob ich rechtzeitig von der Arbeit wegkomme"], ["Luis", "no", "Krank (Grippe)"],
  ["Obi", "no", "Urlaub"], ["Marc", "yes", ""],
];
for (const [name, status, reason] of answers) {
  await api("POST", "/api/lockerkeeper/attendance", coach, { event: firstTraining.id, member: memberIds[name], status, reason });
}

// An injury entered by the coach: upcoming trainings in the period are answered "no" automatically.
const absDay = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10) + " 00:00:00.000Z";
await api("POST", "/api/collections/absences/records", coach, {
  team: team.id, member: memberIds["Henry"], kind: "injured", from: absDay(-3), to: absDay(18), note: "Bänderriss, ca. 3 Wochen Pause",
});

// Team fund ("Kasse").
const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10) + " 12:00:00.000Z";
const book = (body) => create("transactions", body);
const catalogue = {};
// "Zu spät": 5 € per started 5 minutes – the amount is calculated from the minutes.
for (const [name, amount, per_minutes] of [["Zu spät", 5, 5], ["Training verpasst ohne Abmeldung", 5, 0], ["Handy beim Training", 1, 0], ["Trikot vergessen", 3, 0]]) {
  catalogue[name] = (await create("penalty_types", { name, amount, kind: "money", per_minutes })).id;
}
// Non-monetary fines.
for (const [name, description] of [
  ["Kuchen fürs Team mitbringen", "Selbstgebacken, zum nächsten Training – muss für die ganze Mannschaft reichen."],
  ["Kiste Getränke nach dem Spiel", "Eine Kiste (Wasser, Apfelschorle oder Bier) direkt nach dem nächsten Heimspiel in die Kabine."],
]) {
  catalogue[name] = (await create("penalty_types", { name, amount: 0, kind: "other", description })).id;
}
const fines = [
  ["Samu", "Zu spät", -20, true, 7], // 2 started 5 minutes → 10 €
  ["Julius", "Handy beim Training", -15, false],
  ["Luis", "Training verpasst ohne Abmeldung", -10, false],
  ["Samu", "Trikot vergessen", -6, false],
  ["Alex", "Zu spät", -3, true, 3], // 1 started 5 minutes → 5 €
];
for (const [who, what, offset, isPaid, minutes = 0] of fines) {
  const amount = minutes ? Math.ceil(minutes / 5) * 5 : { "Training verpasst ohne Abmeldung": 5, "Handy beim Training": 1, "Trikot vergessen": 3 }[what];
  const title = minutes ? `${what} (${minutes} Min.)` : what;
  const p = await create("penalties", { member: memberIds[who], penalty_type: catalogue[what], title, amount, minutes, date: day(offset) });
  if (isPaid) await book({ date: day(offset + 2), amount, category: "penalty", description: `Strafe: ${title}`, member: memberIds[who], penalty: p.id });
}
await create("penalties", { member: memberIds["Henry"], penalty_type: catalogue["Kuchen fürs Team mitbringen"], title: "Kuchen fürs Team mitbringen", amount: 0, date: day(-4) });
await create("penalties", { member: memberIds["Obi"], penalty_type: catalogue["Kiste Getränke nach dem Spiel"], title: "Kiste Getränke nach dem Spiel", amount: 0, date: day(-18), done_at: day(-13) });
const season = await create("contributions", { name: "Saisonbeitrag 2026/27", amount: 30, due: day(14) });
const december = await create("contributions", { name: "Weihnachtsfeier", amount: 10, due: day(10) });
// Staff don't pay in the demo.
for (const name of ["Tom", "Sabine"]) {
  await api("PATCH", `/api/collections/members/records/${memberIds[name]}`, coach, { excluded_contributions: [season.id, december.id] });
}
for (const name of ["Aaron", "Alex", "Felix", "Henry", "Jonathan", "Linus", "Marc", "Obi"]) {
  await book({ date: day(-5), amount: 30, category: "contribution", description: "Saisonbeitrag 2026/27", member: memberIds[name], contribution: season.id });
}
for (const name of ["Alex", "Felix", "Obi"]) {
  await book({ date: day(-1), amount: 10, category: "contribution", description: "Weihnachtsfeier", member: memberIds[name], contribution: december.id });
}
await book({ date: day(-25), amount: 150, category: "income", description: "Spende Autohaus Beispiel" });
await book({ date: day(-12), amount: -64.9, category: "expense", description: "Neue Bälle (2 Stück)" });

// Accounts: an approved player (Samu) and an open request (Julius).
const PLAYER_EMAIL = "spieler@example.com";
const PLAYER_PASSWORD = "spieler-demo-123";
await api("POST", "/api/collections/users/records", admin, {
  email: PLAYER_EMAIL,
  emailVisibility: true,
  password: PLAYER_PASSWORD,
  passwordConfirm: PLAYER_PASSWORD,
  name: "Samu",
  status: "approved",
  team: team.id,
  member: memberIds["Samu"],
  verified: true,
});
const inviteKey = (await api("GET", `/api/collections/teams/records/${team.id}`, admin)).invite_key;
await api("PATCH", `/api/collections/teams/records/${team.id}`, admin, { default_answer_training: "yes" });
await api("POST", "/api/lockerkeeper/register", null, { invite: inviteKey, email: "julius@example.com", name: "Julius", member: memberIds["Julius"] });

console.log(`Seeded team "${team.name}" with ${sheet.length} members, ${checks} ticks, 8 games, a team fund and accounts.`);
console.log(`Public link: ${BASE}/t/${team.public_key}`);
console.log(`Coach login: ${COACH_EMAIL} / ${COACH_PASSWORD}`);
console.log(`Player login: spieler@example.com / spieler-demo-123 (password login)`);
console.log(`Invite link: ${BASE}/join/${inviteKey}`);
