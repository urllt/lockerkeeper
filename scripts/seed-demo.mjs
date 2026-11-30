#!/usr/bin/env node
// Fills a local development database with demo data and a staff login.
// Uses the first team (created by the migrations). Only for local testing!
//
//   PB_ADMIN_EMAIL=... PB_ADMIN_PASSWORD=... node scripts/seed-demo.mjs
//
// Creates the login  coach@example.com / coach-demo-123  (change via env).

const BASE = process.env.PB_URL || "http://127.0.0.1:8090";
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
    name: "Coach Demo",
    role: "coach",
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

const existingMembers = await api("GET", `/api/collections/members/records?perPage=1&filter=${filter(`team="${team.id}"`)}`, admin);
if (existingMembers.totalItems > 0) {
  console.log(`Team "${team.name}" already has members – nothing seeded.`);
  console.log(`Public link: ${BASE}/t/${team.public_key}`);
  console.log(`Staff login: ${COACH_EMAIL} / ${COACH_PASSWORD}`);
  process.exit(0);
}

// Duty types (created by the migrations): two rounds each.
const types = (await api("GET", `/api/collections/duty_types/records?filter=${filter(`team="${team.id}"`)}`, admin)).items;
const typeId = (name) => types.find((t) => t.name === name)?.id;
for (const t of types) await api("PATCH", `/api/collections/duty_types/records/${t.id}`, coach, { rounds: 2 });
const roles = (await api("GET", `/api/collections/team_roles/records?filter=${filter(`team="${team.id}"`)}`, admin)).items;
const roleId = (name) => roles.find((r) => r.name === name)?.id;
const roleOf = { Alex: "Kapitän:in", Obi: "Torwart:in", Henry: "Torwart:in" };
const L = typeId("Leibchen");
const T = typeId("Trikots");

// Same list as the team's spreadsheet. x = excluded from Trikots.
//            name        excluded   Leibchen 1/2   Trikots 1/2
const sheet = [
  ["Aaron",    true,  [1],   []],
  ["Benni",    true,  [],    []],
  ["Marc",     true,  [1],   []],
  ["Samu",     false, [],    [1]],
  ["Alex",     false, [1],   [1, 2]],
  ["Felix",    false, [1],   [1, 2]],
  ["Henry",    false, [],    [1, 2]],
  ["Jonathan", false, [1],   [1, 2]],
  ["Julius",   false, [],    [1]],
  ["Linus",    false, [],    [1, 2]],
  ["Luis",     false, [],    [1]],
  ["Obi",      false, [],    [1, 2]],
];
let checks = 0;
for (const [i, [name, excluded, leibchen, trikots]] of sheet.entries()) {
  const m = await create("members", {
    name,
    active: true,
    sort: i + 1,
    excluded_duty_types: excluded && T ? [T] : [],
    roles: roleOf[name] && roleId(roleOf[name]) ? [roleId(roleOf[name])] : [],
  });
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
    location: home ? "Sporthalle am Park" : "",
    home,
  });
}

console.log(`Seeded team "${team.name}" with ${sheet.length} members, ${checks} ticks and 8 games.`);
console.log(`Public link: ${BASE}/t/${team.public_key}`);
console.log(`Staff login: ${COACH_EMAIL} / ${COACH_PASSWORD}`);
