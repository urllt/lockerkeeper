/// <reference path="../pb_data/types.d.ts" />

/**
 * Player accounts: team invite link, self-registration, approval by the coach.
 * An account can be in several teams (memberships, see memberships.pb.js).
 * Handlers run in separate JS runtimes, so helpers are required inside each handler.
 */

// Accounts that are not approved (yet) can't log in – with any method, incl. session refresh.
onRecordAuthRequest((e) => {
  if (e.record.getString("status") !== "approved") {
    throw new ForbiddenError("Dein Konto wartet noch auf die Freigabe durch den Trainer.");
  }
  e.next();
}, "users");

// A password that works: from now on the account changes it with the current one (see set-password).
onRecordAuthWithPasswordRequest((e) => {
  e.next();
  if (e.record && !e.record.getBool("has_password")) {
    const fresh = e.app.findRecordById("users", e.record.id);
    fresh.set("has_password", true);
    e.app.save(fresh);
  }
}, "users");

/**
 * POST /api/lockerkeeper/set-password  Body: { password, passwordConfirm }
 * The first own password – without "current password" (the account only knew e-mail codes so far).
 * Ends all sessions like every password change; the app logs in again with the new password.
 */
routerAdd(
  "POST",
  "/api/lockerkeeper/set-password",
  (e) => {
    const user = e.app.findRecordById("users", e.auth.id);
    if (user.getBool("has_password")) {
      throw new BadRequestError("Du hast schon ein Passwort. Zum Ändern brauchst du dein aktuelles Passwort.");
    }
    const body = e.requestInfo().body || {};
    const password = String(body.password || "");
    if (password.length < 8 || password.length > 72) throw new BadRequestError("Das Passwort braucht 8 bis 72 Zeichen.");
    if (password !== String(body.passwordConfirm || "")) throw new BadRequestError("Die Passwörter stimmen nicht überein.");
    user.setPassword(password);
    user.set("has_password", true);
    e.app.save(user);
    return e.json(200, { ok: true });
  },
  $apis.requireAuth("users"),
);

// Accounts created by the administrator in the dashboard: approved right away, and – if they
// aren't linked to a name yet – get an entry in the member list. The first login of a team gets
// the Trainer tick (so a new team has an admin), later ones are players.
// The e-mail is visible to the coach (the list/view rules only allow the person and their coach).
onRecordCreate((e) => {
  e.record.set("emailVisibility", true);
  if (!e.record.getString("status")) e.record.set("status", "approved");
  const teamId = e.record.getString("team");
  if (e.record.getString("status") === "approved" && !e.record.getString("member") && teamId) {
    let hasCoach = false;
    for (const ms of e.app.findRecordsByFilter("memberships", "team = {:t} && member != ''", "", 0, 0, { t: teamId })) {
      try {
        if (e.app.findRecordById("members", ms.getString("member")).getStringSlice("roles").indexOf("coach") >= 0) hasCoach = true;
      } catch (_) {}
    }
    const members = e.app.findCollectionByNameOrId("members");
    const name = e.record.getString("name") || e.record.getString("email").split("@")[0];
    const m = new Record(members, { team: teamId, name, roles: [hasCoach ? "player" : "coach"] });
    e.app.save(m);
    e.record.set("member", m.id);
  }
  e.next();
}, "users");

// Every account with a team has a membership there (registration, dashboard). Name and e-mail
// are copied into its memberships; the administrator moving an account in the dashboard adds one.
onRecordAfterCreateSuccess((e) => {
  const teamId = e.record.getString("team");
  if (teamId) {
    require(`${__hooks}/lib/memberships.js`).upsert(e.app, e.record, teamId, {
      member: e.record.getString("member"),
      status: e.record.getString("status") === "approved" ? "approved" : "pending",
    });
  }
  e.next();
}, "users");

onRecordAfterUpdateSuccess((e) => {
  const ms = require(`${__hooks}/lib/memberships.js`);
  const u = e.record;
  for (const m of e.app.findRecordsByFilter("memberships", "user = {:u}", "", 0, 0, { u: u.id })) {
    if (m.getString("name") !== u.getString("name") || m.getString("email") !== u.getString("email")) ms.upsert(e.app, u, m.getString("team"), {});
  }
  const teamId = u.getString("team");
  if (teamId) {
    const m = ms.find(e.app, u.id, teamId);
    if (!m) ms.upsert(e.app, u, teamId, { member: u.getString("member"), status: u.getString("status") === "approved" ? "approved" : "pending" });
    // changed in the dashboard: the membership of the active team follows (else they're equal)
    else if (m.getString("member") !== u.getString("member")) ms.upsert(e.app, u, teamId, { member: u.getString("member") });
  }
  e.next();
}, "users");

// A coach can't remove their own Trainer tick.
onRecordUpdateRequest((e) => {
  const acc = require(`${__hooks}/lib/accounts.js`);
  const body = e.requestInfo().body || {};
  if (body.roles !== undefined && e.auth && e.auth.getString("member") === e.record.id) {
    acc.guardSelf(e, e.auth, e.record.getStringSlice("roles"));
  }
  e.next();
}, "members");

// … or delete their own member entry.
onRecordDeleteRequest((e) => {
  const acc = require(`${__hooks}/lib/accounts.js`);
  if (e.auth && e.auth.getString("member") === e.record.id) acc.guardSelf(e, e.auth, []);
  e.next();
}, "members");

/**
 * GET /api/lockerkeeper/invite/{key} – team name + names to pick from when registering.
 * `mine`: "approved" / "pending" when the logged-in account is already in (or asked for) this team.
 */
routerAdd("GET", "/api/lockerkeeper/invite/{key}", (e) => {
  const acc = require(`${__hooks}/lib/accounts.js`);
  const team = acc.teamByInvite(e.app, e.request.pathValue("key"));
  const linked = {};
  for (const m of e.app.findRecordsByFilter("memberships", "team = {:t} && member != ''", "", 0, 0, { t: team.id })) {
    linked[m.getString("member")] = true;
  }
  const members = e.app
    .findRecordsByFilter("members", "team = {:t}", "name", 0, 0, { t: team.id })
    // Names with rights (Trainer, Kassenwart, Betreuer) are linked by a coach, never by self-registration.
    .filter((m) => !linked[m.id] && !acc.isPrivileged(m))
    .map((m) => ({ id: m.id, name: m.getString("name") }));
  // Logged in (joining with an existing account): is the account already in this team?
  let mine = "";
  if (e.auth && e.auth.collection().name === "users") {
    const own = require(`${__hooks}/lib/memberships.js`).find(e.app, e.auth.id, team.id);
    if (own) mine = own.getString("status");
  }
  return e.json(200, { team: team.getString("name"), members, mine });
});

/**
 * POST /api/lockerkeeper/register
 * Body: { invite, email, name, member? }
 * Creates a PENDING player account in the invite's team. The person can't log in until a
 * coach approves it. The response is the same whether the e-mail is new or already known
 * (no account enumeration).
 */
routerAdd("POST", "/api/lockerkeeper/register", (e) => {
  const acc = require(`${__hooks}/lib/accounts.js`);
  const body = e.requestInfo().body || {};
  const team = acc.teamByInvite(e.app, String(body.invite || ""));

  const email = String(body.email || "").trim().toLowerCase();
  const name = String(body.name || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) throw new BadRequestError("Bitte gib eine gültige E-Mail-Adresse an.");
  if (name.length < 2 || name.length > 60) throw new BadRequestError("Bitte gib deinen Namen an (2–60 Zeichen).");

  let memberId = String(body.member || "");
  if (memberId) {
    let m;
    try {
      m = e.app.findRecordById("members", memberId);
    } catch (_) {
      throw new BadRequestError("Unbekannter Name.");
    }
    if (m.getString("team") !== team.id || acc.isPrivileged(m)) throw new BadRequestError("Unbekannter Name.");
    if (require(`${__hooks}/lib/memberships.js`).memberTaken(e.app, memberId)) {
      throw new BadRequestError("Dieser Name ist schon mit einem Konto verbunden. Wende dich an deinen Trainer.");
    }
  }

  let existing = null;
  try {
    existing = e.app.findAuthRecordByEmail("users", email);
  } catch (_) {}
  const exists = !!existing;
  if (existing && existing.getString("status") === "approved") {
    // Already has an account (e.g. in the other team): tell them by e-mail how to join with it –
    // the response stays the same, so nobody can find out which addresses have an account.
    // (A request that still waits for approval gets no mail: that account can't log in yet.)
    require(`${__hooks}/lib/notify-run.js`).sendJoinHint(e.app, existing, team, String(body.invite || ""));
  }

  if (!exists) {
    const users = e.app.findCollectionByNameOrId("users");
    const user = new Record(users);
    user.set("email", email);
    user.set("name", name);
    // Players log in with e-mail codes; this random password is never shown to anyone.
    user.setPassword($security.randomString(40));
    user.set("status", "pending");
    user.set("team", team.id);
    if (memberId) user.set("member", memberId);
    e.app.save(user);

    acc.logEntry(e.app, {
      team: team.id,
      actor_name: `${name} (Selbstregistrierung)`,
      action: "create",
      collection: "users",
      record_id: user.id,
      summary: `Kontoanfrage: ${name} (${email})`,
    });
    require(`${__hooks}/lib/notify-run.js`).requestNoticeSafe(e.app, team, { name, email, member: memberId });
  }
  return e.json(200, { ok: true });
});

/** GET /api/lockerkeeper/invite-key – the team's invite key (coach only). */
routerAdd(
  "GET",
  "/api/lockerkeeper/invite-key",
  (e) => {
    const acc = require(`${__hooks}/lib/accounts.js`);
    const team = acc.requireCoachTeam(e);
    return e.json(200, { key: team.getString("invite_key") });
  },
  $apis.requireAuth("users"),
);

/** POST /api/lockerkeeper/invite-key/renew – new invite link; the old one stops working (coach only). */
routerAdd(
  "POST",
  "/api/lockerkeeper/invite-key/renew",
  (e) => {
    const acc = require(`${__hooks}/lib/accounts.js`);
    const team = acc.requireCoachTeam(e);
    team.set("invite_key", $security.randomStringWithAlphabet(24, "abcdefghijkmnpqrstuvwxyz23456789"));
    e.app.save(team);
    acc.logEntry(e.app, {
      team: team.id,
      actor: e.auth.id,
      actor_name: acc.accountName(e.auth),
      action: "update",
      collection: "invite", // shown under "Mitglieder" in the change log
      record_id: team.id,
      summary: "Neuer Einladungslink erzeugt (alter Link ungültig)",
    });
    return e.json(200, { key: team.getString("invite_key") });
  },
  $apis.requireAuth("users"),
);
