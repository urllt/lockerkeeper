/// <reference path="../pb_data/types.d.ts" />

/**
 * Player accounts: team invite link, self-registration, approval by the coach.
 * Handlers run in separate JS runtimes, so helpers are required inside each handler.
 */

// Accounts that are not approved (yet) can't log in – with any method, incl. session refresh.
onRecordAuthRequest((e) => {
  if (e.record.getString("status") !== "approved") {
    throw new ForbiddenError("Dein Konto wartet noch auf die Freigabe durch den Trainer.");
  }
  e.next();
}, "users");

// Accounts created by the administrator in the dashboard are approved right away.
// The e-mail is visible to the coach (the list/view rules only allow the person and their coach).
onRecordCreate((e) => {
  if (!e.record.getString("status")) e.record.set("status", "approved");
  if (!e.record.getString("role")) e.record.set("role", "player");
  e.record.set("emailVisibility", true);
  e.next();
}, "users");

// Account permission follows the linked member's roles (set on approval or when the link changes).
onRecordUpdateRequest((e) => {
  const acc = require(`${__hooks}/lib/accounts.js`);
  const body = e.requestInfo().body || {};
  const superuserSetsRole = e.hasSuperuserAuth() && body.role !== undefined;
  if (!superuserSetsRole && (body.member !== undefined || body.status !== undefined)) {
    const memberId = e.record.getString("member");
    if (memberId || body.member !== undefined) {
      let permission = acc.permissionForMember(e.app, memberId);
      const original = e.record.original();
      // A coach linking themselves to a name: that person gets the Trainer role, so the
      // coach stays admin and is part of the team list at the same time.
      if (memberId && e.auth && e.auth.id === e.record.id && original.getString("role") === "coach" && permission !== "coach") {
        const m = e.app.findRecordById("members", memberId);
        m.set("roles", [...m.getStringSlice("roles"), "coach"]);
        e.app.save(m);
        permission = "coach";
      }
      acc.guardSelf(e, original, permission);
      e.record.set("role", permission);
    }
  }
  e.next();
}, "users");

// Changing a member's roles updates the linked account's permission.
onRecordUpdateRequest((e) => {
  const acc = require(`${__hooks}/lib/accounts.js`);
  const body = e.requestInfo().body || {};
  if (body.roles === undefined) return e.next();
  const permission = acc.permissionFromRoles(e.record.getStringSlice("roles"));
  const linked = e.app.findRecordsByFilter("users", "member = {:m}", "", 0, 0, { m: e.record.id });
  for (const u of linked) acc.guardSelf(e, u, permission);
  e.next();
  for (const u of linked) {
    if (u.getString("role") !== permission) {
      u.set("role", permission);
      e.app.save(u);
    }
  }
}, "members");

// Deleting a member: a linked account loses its rights (becomes a player without a name).
onRecordDeleteRequest((e) => {
  const acc = require(`${__hooks}/lib/accounts.js`);
  const linked = e.app.findRecordsByFilter("users", "member = {:m}", "", 0, 0, { m: e.record.id });
  for (const u of linked) acc.guardSelf(e, u, "player");
  e.next();
  for (const u of linked) {
    try {
      const fresh = e.app.findRecordById("users", u.id);
      fresh.set("role", "player");
      fresh.set("member", "");
      e.app.save(fresh);
    } catch (_) {}
  }
}, "members");

/** GET /api/team-duty/invite/{key} – team name + names to pick from when registering. */
routerAdd("GET", "/api/team-duty/invite/{key}", (e) => {
  const acc = require(`${__hooks}/lib/accounts.js`);
  const team = acc.teamByInvite(e.app, e.request.pathValue("key"));
  const linked = {};
  for (const u of e.app.findRecordsByFilter("users", "team = {:t} && member != ''", "", 0, 0, { t: team.id })) {
    linked[u.getString("member")] = true;
  }
  const members = e.app
    .findRecordsByFilter("members", "team = {:t}", "name", 0, 0, { t: team.id })
    .filter((m) => !linked[m.id])
    .map((m) => ({ id: m.id, name: m.getString("name") }));
  return e.json(200, { team: team.getString("name"), members });
});

/**
 * POST /api/team-duty/register
 * Body: { invite, email, name, member? }
 * Creates a PENDING player account in the invite's team. The person can't log in until a
 * coach approves it. The response is the same whether the e-mail is new or already known
 * (no account enumeration).
 */
routerAdd("POST", "/api/team-duty/register", (e) => {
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
    if (m.getString("team") !== team.id) throw new BadRequestError("Unbekannter Name.");
    if (e.app.findRecordsByFilter("users", "member = {:m}", "", 1, 0, { m: memberId }).length > 0) {
      throw new BadRequestError("Dieser Name ist schon mit einem Konto verbunden. Wende dich an deinen Trainer.");
    }
  }

  let exists = false;
  try {
    e.app.findAuthRecordByEmail("users", email);
    exists = true;
  } catch (_) {}

  if (!exists) {
    const users = e.app.findCollectionByNameOrId("users");
    const user = new Record(users);
    user.set("email", email);
    user.set("name", name);
    // Players log in with e-mail codes; this random password is never shown to anyone.
    user.setPassword($security.randomString(40));
    user.set("role", "player");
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
  }
  return e.json(200, { ok: true });
});

/** GET /api/team-duty/invite-key – the team's invite key (coach only). */
routerAdd(
  "GET",
  "/api/team-duty/invite-key",
  (e) => {
    const acc = require(`${__hooks}/lib/accounts.js`);
    const team = acc.requireCoachTeam(e);
    return e.json(200, { key: team.getString("invite_key") });
  },
  $apis.requireAuth("users"),
);

/** POST /api/team-duty/invite-key/renew – new invite link; the old one stops working (coach only). */
routerAdd(
  "POST",
  "/api/team-duty/invite-key/renew",
  (e) => {
    const acc = require(`${__hooks}/lib/accounts.js`);
    const team = acc.requireCoachTeam(e);
    team.set("invite_key", $security.randomStringWithAlphabet(24, "abcdefghijkmnpqrstuvwxyz23456789"));
    e.app.save(team);
    acc.logEntry(e.app, {
      team: team.id,
      actor: e.auth.id,
      actor_name: e.auth.getString("name") || e.auth.getString("email"),
      actor_role: e.auth.getString("role"),
      action: "update",
      collection: "invite", // shown under "Mitglieder" in the change log
      record_id: team.id,
      summary: "Neuer Einladungslink erzeugt (alter Link ungültig)",
    });
    return e.json(200, { key: team.getString("invite_key") });
  },
  $apis.requireAuth("users"),
);
