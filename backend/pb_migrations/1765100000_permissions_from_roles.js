/// <reference path="../pb_data/types.d.ts" />

/**
 * Login permissions follow the roles in the member list:
 *   member role "coach"     → account permission coach
 *   member role "treasurer" → account permission treasurer
 *   otherwise               → player
 * The server sets users.role (pb_hooks/accounts.pb.js); nobody sets it via the API.
 *
 * Treasurer: may no longer change members (except exemptions from duties/contributions)
 * or team settings. Only the coach manages members, roles, accounts and settings.
 */
migrate(
  (app) => {
    const OK = `@request.auth.id != "" && @request.auth.collectionName = "users" && @request.auth.status = "approved"`;
    const member = (team) => `(${OK} && @request.auth.team = ${team})`;
    const coach = (team) => `(${member(team)} && @request.auth.role = "coach")`;
    const treasurer = (team) => `(${member(team)} && @request.auth.role = "treasurer")`;
    const teamLock = ` && (@request.body.team:isset = false || @request.body.team = @request.auth.team)`;
    const coachCreate = `${OK} && @request.auth.role = "coach" && @request.body.team = @request.auth.team`;

    const set = (name, rules) => {
      const c = app.findCollectionByNameOrId(name);
      Object.assign(c, rules);
      app.save(c);
    };

    // Members: coach only – the treasurer may only change exemptions (duties / contributions).
    set("members", {
      createRule: coachCreate,
      updateRule:
        `(${coach("team")}${teamLock}) || ` +
        `(${treasurer("team")} && @request.body.name:isset = false && @request.body.roles:isset = false && @request.body.team:isset = false)`,
      deleteRule: coach("team"),
    });

    // Team settings: coach only.
    set("teams", {
      updateRule: `${OK} && id = @request.auth.team && @request.auth.role = "coach" && @request.body.invite_key:isset = false`,
    });

    // Duties (settings): coach; the treasurer may only add/remove rounds in the duty list.
    set("duty_types", {
      createRule: coachCreate,
      updateRule:
        `(${coach("team")}${teamLock}) || ` +
        `(${treasurer("team")} && @request.body.name:isset = false && @request.body.icon:isset = false && ` +
        `@request.body.sort:isset = false && @request.body.team:isset = false)`,
      deleteRule: coach("team"),
    });

    // Accounts: the permission (role) is never set via the API – it follows the member roles.
    set("users", {
      updateRule:
        // own profile; a coach may also link themselves to a name
        `(id = @request.auth.id && @request.body.role:isset = false && @request.body.status:isset = false && ` +
        `@request.body.team:isset = false && (@request.body.member:isset = false || ` +
        `(@request.auth.role = "coach" && (@request.body.member = "" || @request.body.member.team = @request.auth.team)))) || ` +
        // coach: approve and link accounts of the own team
        `(${coach("team")} && id != @request.auth.id && @request.body.role:isset = false && @request.body.team:isset = false && ` +
        `@request.body.email:isset = false && @request.body.password:isset = false && @request.body.verified:isset = false && ` +
        `(@request.body.member:isset = false || @request.body.member = "" || @request.body.member.team = @request.auth.team))`,
    });

    // Bring existing linked accounts in line with the member roles.
    for (const u of app.findAllRecords("users")) {
      const memberId = u.getString("member");
      if (!memberId) continue;
      try {
        const roles = app.findRecordById("members", memberId).getStringSlice("roles");
        u.set("role", roles.indexOf("coach") >= 0 ? "coach" : roles.indexOf("treasurer") >= 0 ? "treasurer" : "player");
        app.save(u);
      } catch (_) {}
    }
  },
  () => {
    // Rules are not restored; run the previous migration's rules manually if needed.
  },
);
