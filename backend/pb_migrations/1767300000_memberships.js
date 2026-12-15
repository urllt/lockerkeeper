/// <reference path="../pb_data/types.d.ts" />

/**
 * One account, several teams (e.g. 1. and 2. Herren):
 *
 *   memberships – the link of an account to a team: the name in that team's list (member) and
 *     whether the team's Trainer approved it (status). Name and e-mail of the account are copied
 *     in, so the Trainer sees who asks without access to the account itself.
 *   users.team / users.member – the team the account is working in right now ("active team").
 *     All access rules keep using them, so everything a team has (duties, fines, events …)
 *     stays inside that team. Only the server changes them: "Team wechseln", approval, leaving.
 *
 * Existing accounts get one membership for their team – nothing else changes for them.
 * Trainers approve, link and remove logins through memberships now, not through the accounts.
 */
const ME = `@request.auth.id != "" && @request.auth.collectionName = "users" && @request.auth.status = "approved"`;
const COACH_OF_TEAM = `(${ME} && @request.auth.team = team && @request.auth.member.roles ~ '"coach"')`;

migrate(
  (app) => {
    const users = app.findCollectionByNameOrId("users");
    const col = new Collection({
      type: "base",
      name: "memberships",
      fields: [
        { name: "user", type: "relation", collectionId: users.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "team", type: "relation", collectionId: app.findCollectionByNameOrId("teams").id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "member", type: "relation", collectionId: app.findCollectionByNameOrId("members").id, maxSelect: 1 },
        { name: "status", type: "select", values: ["pending", "approved"], maxSelect: 1, required: true },
        { name: "name", type: "text", max: 100 },
        { name: "email", type: "text", max: 200 },
        { name: "created", type: "autodate", onCreate: true },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_memberships_user_team ON memberships (user, team)",
        "CREATE UNIQUE INDEX idx_memberships_member ON memberships (member) WHERE member != ''",
      ],
      listRule: `user = @request.auth.id || ${COACH_OF_TEAM}`,
      viewRule: `user = @request.auth.id || ${COACH_OF_TEAM}`,
      createRule: null, // POST /api/lockerkeeper/join, registration, accounts made in the dashboard
      // Trainer: approve and link to a name of the own team – never move a login to another team.
      updateRule:
        `${COACH_OF_TEAM} && @request.body.user:isset = false && @request.body.team:isset = false && ` +
        `@request.body.name:isset = false && @request.body.email:isset = false && ` +
        `(@request.body.member:isset = false || @request.body.member = "" || @request.body.member.team = team) && ` +
        `(user != @request.auth.id || @request.body.status:isset = false)`,
      // leave a team yourself, or the Trainer removes a login (never their own)
      deleteRule: `user = @request.auth.id || (${COACH_OF_TEAM} && user != @request.auth.id)`,
    });
    app.save(col);

    for (const u of app.findAllRecords("users")) {
      if (!u.getString("team")) continue;
      app.save(new Record(col, {
        user: u.id,
        team: u.getString("team"),
        member: u.getString("member"),
        status: u.getString("status") === "pending" ? "pending" : "approved",
        name: u.getString("name"),
        email: u.getString("email"),
      }));
    }

    // Accounts: only the person themselves (Trainers see the logins of their team through
    // memberships). Team and name link change only through the server.
    users.listRule = "id = @request.auth.id";
    users.viewRule = "id = @request.auth.id";
    users.updateRule =
      "id = @request.auth.id && @request.body.status:isset = false && @request.body.team:isset = false && @request.body.member:isset = false";
    users.deleteRule = "id = @request.auth.id";
    app.save(users);
  },
  (app) => {
    const coach = `((${ME} && @request.auth.team = team) && @request.auth.member.roles ~ '"coach"')`;
    const users = app.findCollectionByNameOrId("users");
    users.listRule = `id = @request.auth.id || ${coach}`;
    users.viewRule = `id = @request.auth.id || ${coach}`;
    users.updateRule =
      `(id = @request.auth.id && @request.body.status:isset = false && @request.body.team:isset = false && ` +
      `(@request.body.member:isset = false || (@request.auth.member.roles ~ '"coach"' && (@request.body.member = "" || @request.body.member.team = @request.auth.team)))) || ` +
      `(${coach} && id != @request.auth.id && @request.body.team:isset = false && @request.body.email:isset = false && ` +
      `@request.body.password:isset = false && @request.body.verified:isset = false && ` +
      `(@request.body.member:isset = false || @request.body.member = "" || @request.body.member.team = @request.auth.team))`;
    users.deleteRule = `id = @request.auth.id || (${coach} && id != @request.auth.id)`;
    app.save(users);
    app.delete(app.findCollectionByNameOrId("memberships"));
  },
);
