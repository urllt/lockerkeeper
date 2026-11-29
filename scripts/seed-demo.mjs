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
    name: "Coach",
    role: "coach",
    team: team.id,
    verified: true,
  });
}

const create = (col, body) => api("POST", `/api/collections/${col}/records`, admin, { team: team.id, ...body });

const names = ["Anna", "Ben", "Carla", "David", "Emil", "Finja", "Greta", "Hannes", "Ida", "Jonas"];
for (const name of names) await create("members", { name, active: name !== "Jonas" });

const opponents = ["TV Musterstadt", "HSG Beispieltal", "SG Nordufer", "TSV Bergheim", "HC Rotwald", "SV Lindenhof"];
const nextSaturday = new Date();
nextSaturday.setDate(nextSaturday.getDate() + ((6 - nextSaturday.getDay() + 7) % 7 || 7));
nextSaturday.setHours(18, 0, 0, 0);
for (let i = -3; i < 9; i++) {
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

// Log in as the coach and let the rotation fill everything (past + future).
const coach = (await api("POST", "/api/collections/users/auth-with-password", null, {
  identity: COACH_EMAIL,
  password: COACH_PASSWORD,
})).token;
const from = new Date(nextSaturday.getTime() - 30 * 86400000).toISOString();
const rot = await api("POST", "/api/team-duty/rotation", coach, { from, to: new Date(nextSaturday.getTime() + 70 * 86400000).toISOString() });

// Mark past duties as done.
const past = await api("GET", `/api/collections/duties/records?perPage=200&filter=${encodeURIComponent(`event.start < "${new Date().toISOString().replace("T", " ")}"`)}`, admin);
for (const d of past.items) await api("PATCH", `/api/collections/duties/records/${d.id}`, admin, { status: "done" });

console.log(`Seeded team "${team.name}" with ${names.length} members, 12 games and ${rot.created} duties.`);
console.log(`Public link: ${BASE}/t/${team.public_key}`);
console.log(`Staff login: ${COACH_EMAIL} / ${COACH_PASSWORD}`);
