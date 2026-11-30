/// <reference path="../pb_data/types.d.ts" />

/**
 * Permissions come ONLY from the role ticks in the member list.
 *
 * Every access rule reads the roles of the member linked to the login
 * (@request.auth.member.roles):
 *   Trainer ("coach")         → may change everything of the own team (admin)
 *   Kassenwart ("treasurer")  → duties, events, team fund, change log
 *   everything else           → view only
 * A login without a linked member can only view.
 *
 * The separate users.role field is removed. Logins that had coach/treasurer rights but no
 * member get a member entry with the matching tick, so nobody loses access.
 */
migrate(
  (app) => {
    // ---- Existing accounts: make sure their rights are represented by ticks ---------------
    const membersCol = app.findCollectionByNameOrId("members");
    for (const u of app.findAllRecords("users")) {
      const role = u.getString("role");
      const memberId = u.getString("member");
      if (memberId) {
        // Linked: keep the rights the account had by adding the tick if it is missing.
        if (role === "coach" || role === "treasurer") {
          try {
            const m = app.findRecordById("members", memberId);
            const roles = m.getStringSlice("roles");
            if (roles.indexOf(role) < 0) {
              m.set("roles", [...roles, role]);
              app.save(m);
            }
          } catch (_) {}
        }
        continue;
      }
      if (role !== "coach" && role !== "treasurer") continue;
      const name = u.getString("name") || u.getString("email").split("@")[0];
      const m = new Record(membersCol, { team: u.getString("team"), name, roles: [role] });
      app.save(m);
      u.set("member", m.id);
      app.save(u);
    }

    // ---- Rules ------------------------------------------------------------------------------
    // "~" = contains: the roles are stored as a list; no role name is part of another one.
    const OK = `@request.auth.id != "" && @request.auth.collectionName = "users" && @request.auth.status = "approved"`;
    const IS_COACH = `@request.auth.member.roles ~ "coach"`;
    const IS_STAFF = `(@request.auth.member.roles ~ "coach" || @request.auth.member.roles ~ "treasurer")`;
    const IS_TREASURER = `@request.auth.member.roles ~ "treasurer"`;
    const member = (team) => `(${OK} && @request.auth.team = ${team})`;
    const staff = (team) => `(${member(team)} && ${IS_STAFF})`;
    const coach = (team) => `(${member(team)} && ${IS_COACH})`;
    const treasurer = (team) => `(${member(team)} && ${IS_TREASURER})`;
    const key = (team) => `(@request.headers.x_team_key != "" && ${team}.public_key = @request.headers.x_team_key)`;
    const teamLock = ` && (@request.body.team:isset = false || @request.body.team = @request.auth.team)`;
    const sameTeam = (fields) =>
      fields
        .map((f) => ` && (@request.body.${f}:isset = false || @request.body.${f} = "" || @request.body.${f}.team = @request.auth.team)`)
        .join("");
    const create = (who, fields = []) => `${OK} && ${who} && @request.body.team = @request.auth.team${sameTeam(fields)}`;
    const set = (name, rules) => {
      const c = app.findCollectionByNameOrId(name);
      Object.assign(c, rules);
      app.save(c);
    };

    set("teams", {
      listRule: `(${OK} && id = @request.auth.team) || (@request.headers.x_team_key != "" && public_key = @request.headers.x_team_key)`,
      viewRule: `(${OK} && id = @request.auth.team) || (@request.headers.x_team_key != "" && public_key = @request.headers.x_team_key)`,
      updateRule: `${OK} && id = @request.auth.team && ${IS_COACH} && @request.body.invite_key:isset = false`,
    });

    // Members: coach; the treasurer may only change exemptions (duties / contributions).
    set("members", {
      listRule: `${member("team")} || ${key("team")}`,
      viewRule: `${member("team")} || ${key("team")}`,
      createRule: create(IS_COACH),
      updateRule:
        `(${coach("team")}${teamLock}) || ` +
        `(${treasurer("team")} && @request.body.name:isset = false && @request.body.roles:isset = false && @request.body.team:isset = false)`,
      deleteRule: coach("team"),
    });

    // Duties: coach; the treasurer may add/remove rounds.
    set("duty_types", {
      listRule: `${member("team")} || ${key("team")}`,
      viewRule: `${member("team")} || ${key("team")}`,
      createRule: create(IS_COACH),
      updateRule:
        `(${coach("team")}${teamLock}) || ` +
        `(${treasurer("team")} && @request.body.name:isset = false && @request.body.icon:isset = false && ` +
        `@request.body.sort:isset = false && @request.body.team:isset = false)`,
      deleteRule: coach("team"),
    });

    for (const [name, fields] of [
      ["events", []],
      ["duty_checks", ["duty_type", "member"]],
    ]) {
      set(name, {
        listRule: `${member("team")} || ${key("team")}`,
        viewRule: `${member("team")} || ${key("team")}`,
        createRule: create(IS_STAFF, fields),
        updateRule: `${staff("team")}${teamLock}${sameTeam(fields)}`,
        deleteRule: staff("team"),
      });
    }

    for (const [name, fields] of [
      ["penalty_types", []],
      ["penalties", ["member", "penalty_type"]],
      ["contributions", []],
      ["transactions", ["member", "penalty", "contribution"]],
    ]) {
      set(name, {
        listRule: member("team"),
        viewRule: member("team"),
        createRule: create(IS_STAFF, fields),
        updateRule: `${staff("team")}${teamLock}${sameTeam(fields)}`,
        deleteRule: staff("team"),
      });
    }

    set("audit_log", { listRule: staff("team"), viewRule: staff("team") });

    // Accounts: own profile; the coach approves and links logins of the own team.
    set("users", {
      listRule: `id = @request.auth.id || ${coach("team")}`,
      viewRule: `id = @request.auth.id || ${coach("team")}`,
      updateRule:
        `(id = @request.auth.id && @request.body.status:isset = false && @request.body.team:isset = false && ` +
        `(@request.body.member:isset = false || (${IS_COACH} && (@request.body.member = "" || @request.body.member.team = @request.auth.team)))) || ` +
        `(${coach("team")} && id != @request.auth.id && @request.body.team:isset = false && ` +
        `@request.body.email:isset = false && @request.body.password:isset = false && @request.body.verified:isset = false && ` +
        `(@request.body.member:isset = false || @request.body.member = "" || @request.body.member.team = @request.auth.team))`,
      deleteRule: `id = @request.auth.id || (${coach("team")} && id != @request.auth.id)`,
    });

    // ---- The separate permission field is gone ----------------------------------------------
    const users = app.findCollectionByNameOrId("users");
    users.fields.removeByName("role");
    app.save(users);
  },
  (app) => {
    const users = app.findCollectionByNameOrId("users");
    users.fields.add(new SelectField({ name: "role", values: ["player", "treasurer", "coach"], maxSelect: 1 }));
    app.save(users);
    // Rules are not restored.
  },
);
