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

  // Staff writes within their own team -----------------------------------------
  const mk = (token, col, body) => api("POST", `/api/collections/${col}/records`, { token, body });
  const type = (await mk(A, "duty_types", { team: teamA.id, name: "Trikots", icon: "👕", sort: 1 })).json;
  const ms = [];
  for (const name of ["Anna", "Ben", "Carl"]) ms.push((await mk(A, "members", { team: teamA.id, name, active: true })).json);
  const evs = [];
  for (const d of [3, 10, 17]) evs.push((await mk(A, "events", { team: teamA.id, title: `Spiel +${d}`, kind: "game", start: inDays(d) })).json);
  check(type.id && ms.every((m) => m.id) && evs.every((e) => e.id), "coach creates duty type, members, events");

  const manual = await mk(A, "duties", { team: teamA.id, event: evs[0].id, duty_type: type.id, member: ms[2].id, status: "planned" });
  check(manual.status === 200, "coach assigns a duty manually");

  // Rotation --------------------------------------------------------------------
  const rot = await api("POST", "/api/team-duty/rotation", { token: A, body: {} });
  check(rot.status === 200 && rot.json.created === 2, `rotation fills the 2 open duties (got ${rot.json?.created})`);
  const evTraining = (await mk(A, "events", { team: teamA.id, title: "Training", kind: "training", start: inDays(4) })).json;
  const onlyGames = await api("POST", "/api/team-duty/rotation", { token: A, body: { kinds: ["game"], dry_run: true } });
  const anyKind = await api("POST", "/api/team-duty/rotation", { token: A, body: { dry_run: true } });
  check(onlyGames.json.planned.length === 0 && anyKind.json.planned.length === 1, "rotation with kinds=[game] skips trainings");
  await api("DELETE", `/api/collections/events/records/${evTraining.id}`, { token: A });
  const anon = await api("POST", "/api/team-duty/rotation", { body: {} });
  check(anon.status === 401, "rotation requires login");

  // Public read with the secret key ------------------------------------------------
  const pub = (key) => api("GET", `/api/collections/duties/records?filter=${encodeURIComponent(`team="${teamA.id}"`)}`, { headers: key ? { "X-Team-Key": key } : {} });
  check((await pub(teamA.public_key)).json.totalItems === 3, "public visitors with the key see the duties");
  check((await pub()).json.totalItems === 0, "without key nothing is visible");
  check((await pub("wrong-key")).json.totalItems === 0, "a wrong key shows nothing");
  check((await pub(teamB.public_key)).json.totalItems === 0, "another team's key doesn't unlock this team");
  const teamView = await api("GET", `/api/collections/teams/records?filter=${encodeURIComponent(`public_key="${teamA.public_key}"`)}`, { headers: { "X-Team-Key": teamA.public_key } });
  check(teamView.json.items?.[0]?.name === "Smoke A", "team can be looked up by its key");
  const pubWrite = await mk(undefined, "members", { team: teamA.id, name: "Hacker", active: true });
  check(pubWrite.status >= 400, "public visitors cannot write");

  // Team isolation --------------------------------------------------------------
  check((await api("GET", "/api/collections/events/records", { token: B })).json.totalItems === 0, "coach B can't see team A's events");
  check((await mk(B, "members", { team: teamA.id, name: "X", active: true })).status >= 400, "coach B can't add members to team A");
  const upd = await api("PATCH", `/api/collections/events/records/${evs[0].id}`, { token: B, body: { title: "hacked" } });
  check(upd.status === 404, "coach B can't edit team A's events");
  const typeB = (await mk(B, "duty_types", { team: teamB.id, name: "B", sort: 1 })).json;
  const evB = (await mk(B, "events", { team: teamB.id, title: "B", kind: "game", start: inDays(5) })).json;
  const sneaky = await mk(B, "duties", { team: teamB.id, event: evB.id, duty_type: typeB.id, member: ms[0].id, status: "planned" });
  check(sneaky.status >= 400, "coach B can't assign team A's member in a team B duty");
  const move = await api("PATCH", `/api/collections/events/records/${evB.id}`, { token: B, body: { team: teamA.id } });
  check(move.status >= 400, "coach B can't move records into team A");

  // Staff can't change their own role/team -----------------------------------------
  const self = await api("PATCH", `/api/collections/users/records/${coachA.record.id}`, { token: A, body: { team: teamB.id } });
  check(self.status >= 400, "staff can't change their own team");

  // Calendar feed ---------------------------------------------------------------
  const ics = await api("GET", `/api/team-duty/ical/${teamA.public_key}`);
  check(ics.status === 200 && ics.headers.get("content-type").startsWith("text/calendar"), "calendar feed is served");
  check((ics.text.match(/BEGIN:VEVENT/g) || []).length === 3, "calendar contains the 3 events with duties");
  const mine = await api("GET", `/api/team-duty/ical/${teamA.public_key}?member=${ms[2].id}`);
  check((mine.text.match(/BEGIN:VEVENT/g) || []).length === 1, "personal calendar only has own duties");
  check((await api("GET", "/api/team-duty/ical/doesnotexist")).status === 404, "unknown key gives 404");
} finally {
  for (const id of createdUsers) await api("DELETE", `/api/collections/users/records/${id}`, { token: admin });
  for (const t of [teamA, teamB]) if (t?.id) await api("DELETE", `/api/collections/teams/records/${t.id}`, { token: admin });
}

console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
