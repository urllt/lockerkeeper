/// <reference path="../pb_data/types.d.ts" />

/**
 * One account, several teams (helpers in lib/memberships.js):
 * - the account follows its memberships (approval, name link, leaving a team)
 * - GET  /api/lockerkeeper/my-teams       the teams of the logged-in account
 * - POST /api/lockerkeeper/switch-team    { team } work in another (approved) team
 * - POST /api/lockerkeeper/join           { invite, member? } join a further team with this account
 * Trainers approve, link and remove logins of their team by changing memberships (API rules).
 */

onRecordAfterCreateSuccess((e) => {
  require(`${__hooks}/lib/memberships.js`).syncUser(e.app, e.record);
  e.next();
}, "memberships");

onRecordAfterUpdateSuccess((e) => {
  require(`${__hooks}/lib/memberships.js`).syncUser(e.app, e.record);
  e.next();
}, "memberships");

onRecordAfterDeleteSuccess((e) => {
  require(`${__hooks}/lib/memberships.js`).afterLeave(e.app, e.record);
  e.next();
}, "memberships");

// Trainer approves / links a login – and the change log.
onRecordUpdateRequest((e) => {
  const acc = require(`${__hooks}/lib/accounts.js`);
  const body = e.requestInfo().body || {};
  const original = e.record.original();
  const self = e.auth && e.auth.id === e.record.getString("user");
  if (self && body.member !== undefined && acc.rolesOfAccount(e.app, e.auth).indexOf("coach") >= 0) {
    const memberId = e.record.getString("member");
    if (memberId) {
      // A Trainer linking themselves to a name: that name gets the Trainer tick (stays admin).
      const m = e.app.findRecordById("members", memberId);
      const roles = m.getStringSlice("roles");
      if (roles.indexOf("coach") < 0) {
        m.set("roles", [...roles, "coach"]);
        e.app.save(m);
      }
    } else {
      acc.guardSelf(e, e.auth, []);
    }
  }
  e.next();

  const who = e.record.getString("name") || e.record.getString("email");
  let summary = "";
  if (original.getString("status") !== "approved" && e.record.getString("status") === "approved") summary = `Konto freigegeben: ${who}`;
  else if (original.getString("member") !== e.record.getString("member")) {
    summary = e.record.getString("member")
      ? `Konto verknüpft: ${who} – ${require(`${__hooks}/lib/memberships.js`).memberName(e.app, e.record.getString("member"))}`
      : `Konto nicht mehr verknüpft: ${who}`;
  }
  if (summary) {
    const actor = require(`${__hooks}/lib/audit-hook.js`).actorInfo(e);
    acc.logEntry(e.app, {
      team: e.record.getString("team"), actor: actor.id, actor_name: actor.name, actor_role: actor.role,
      action: "update", collection: "users", record_id: e.record.getString("user"), summary,
    });
  }
}, "memberships");

// Leaving a team / removing a login – a Trainer can't leave their own team (nobody could manage it).
onRecordDeleteRequest((e) => {
  const acc = require(`${__hooks}/lib/accounts.js`);
  const self = e.auth && e.auth.id === e.record.getString("user");
  const memberId = e.record.getString("member");
  if (self && memberId) {
    let isCoach = false;
    try {
      isCoach = e.app.findRecordById("members", memberId).getStringSlice("roles").indexOf("coach") >= 0;
    } catch (_) {}
    if (isCoach) {
      throw new BadRequestError("Als Trainer kannst du dieses Team nicht verlassen. Ein anderer Trainer muss dir zuerst das Trainer-Häkchen nehmen.");
    }
  }
  const pending = e.record.getString("status") !== "approved";
  const who = e.record.getString("name") || e.record.getString("email");
  e.next();
  const actor = require(`${__hooks}/lib/audit-hook.js`).actorInfo(e);
  acc.logEntry(e.app, {
    team: e.record.getString("team"), actor: self ? "" : actor.id, actor_name: actor.name, actor_role: actor.role,
    action: "delete", collection: "users", record_id: e.record.getString("user"),
    summary: self
      ? (pending ? `Kontoanfrage zurückgezogen: ${who}` : `Team verlassen: ${who}`)
      : (pending ? `Kontoanfrage abgelehnt: ${who}` : `Zugang entfernt: ${who}`),
  });
}, "memberships");

routerAdd(
  "GET",
  "/api/lockerkeeper/my-teams",
  (e) => e.json(200, { teams: require(`${__hooks}/lib/memberships.js`).teamsOf(e.app, e.auth) }),
  $apis.requireAuth("users"),
);

routerAdd(
  "POST",
  "/api/lockerkeeper/switch-team",
  (e) => {
    const team = String((e.requestInfo().body || {}).team || "");
    const m = require(`${__hooks}/lib/memberships.js`).find(e.app, e.auth.id, team);
    if (!m || m.getString("status") !== "approved") throw new BadRequestError("In diesem Team bist du (noch) nicht freigegeben.");
    const user = e.app.findRecordById("users", e.auth.id);
    user.set("team", team);
    user.set("member", m.getString("member"));
    e.app.save(user);
    return e.json(200, { ok: true });
  },
  $apis.requireAuth("users"),
);

routerAdd(
  "POST",
  "/api/lockerkeeper/join",
  (e) => {
    const acc = require(`${__hooks}/lib/accounts.js`);
    const ms = require(`${__hooks}/lib/memberships.js`);
    const body = e.requestInfo().body || {};
    const team = acc.teamByInvite(e.app, String(body.invite || ""));
    const existing = ms.find(e.app, e.auth.id, team.id);
    if (existing && existing.getString("status") === "approved") throw new BadRequestError("Du bist schon in diesem Team.");
    const memberId = String(body.member || "");
    if (memberId) {
      let m;
      try {
        m = e.app.findRecordById("members", memberId);
      } catch (_) {
        throw new BadRequestError("Unbekannter Name.");
      }
      if (m.getString("team") !== team.id || acc.isPrivileged(m)) throw new BadRequestError("Unbekannter Name.");
      if (ms.memberTaken(e.app, memberId) && (!existing || existing.getString("member") !== memberId)) {
        throw new BadRequestError("Dieser Name ist schon mit einem Konto verbunden. Wende dich an den Trainer.");
      }
    }
    const user = e.app.findRecordById("users", e.auth.id);
    ms.upsert(e.app, user, team.id, { member: memberId, status: "pending" });
    if (!existing) {
      acc.logEntry(e.app, {
        team: team.id, actor: e.auth.id, actor_name: acc.accountName(e.auth), action: "create", collection: "users", record_id: e.auth.id,
        summary: `Kontoanfrage: ${acc.accountName(e.auth)} (${e.auth.getString("email")}) – schon in einem anderen Team`,
      });
      require(`${__hooks}/lib/notify-run.js`).requestNoticeSafe(e.app, team, { name: user.getString("name"), email: user.getString("email"), member: memberId });
    }
    return e.json(200, { ok: true, team: team.getString("name") });
  },
  $apis.requireAuth("users"),
);
