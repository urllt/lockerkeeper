/// <reference path="../pb_data/types.d.ts" />

/**
 * Initial schema for lockerkeeper (Kabinenwart).
 *
 * Access model
 * ------------
 * - Public visitors (players, parents) never log in. They read data by sending the
 *   team's secret key in the `X-Team-Key` header (the key is part of the share link).
 * - Staff (coach, treasurer) log in via the `users` auth collection and may only
 *   read/write records that belong to their own team (`users.team`).
 * - Staff accounts are created by the PocketBase superuser in the dashboard (/_/).
 */
migrate(
  (app) => {
    // Rule helpers ---------------------------------------------------------------
    const isStaffOf = (teamExpr) => `(@request.auth.id != "" && @request.auth.team = ${teamExpr})`;
    const hasKeyOf = (teamExpr) =>
      `(@request.headers.x_team_key != "" && ${teamExpr}.public_key = @request.headers.x_team_key)`;
    const readRule = (teamExpr) => `${isStaffOf(teamExpr)} || ${hasKeyOf(teamExpr)}`;

    // Team-scoped collections: created/updated only within the staff member's team.
    const scopedRules = (extraBodyChecks = "") => ({
      listRule: readRule("team"),
      viewRule: readRule("team"),
      createRule: `@request.auth.id != "" && @request.body.team = @request.auth.team${extraBodyChecks}`,
      updateRule: `${isStaffOf("team")} && (@request.body.team:isset = false || @request.body.team = @request.auth.team)${extraBodyChecks}`,
      deleteRule: isStaffOf("team"),
    });

    const autodates = [
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ];

    // teams -----------------------------------------------------------------------
    const teams = new Collection({
      type: "base",
      name: "teams",
      listRule: `id = @request.auth.team || (@request.headers.x_team_key != "" && public_key = @request.headers.x_team_key)`,
      viewRule: `id = @request.auth.team || (@request.headers.x_team_key != "" && public_key = @request.headers.x_team_key)`,
      createRule: null, // superuser only
      updateRule: `@request.auth.id != "" && id = @request.auth.team`,
      deleteRule: null,
      fields: [
        { name: "name", type: "text", required: true, max: 100 },
        {
          name: "public_key",
          type: "text",
          required: true,
          min: 8,
          max: 64,
          pattern: "^[a-zA-Z0-9_-]+$",
          autogeneratePattern: "[a-z0-9]{12}",
        },
        ...autodates,
      ],
      indexes: ["CREATE UNIQUE INDEX idx_teams_public_key ON teams (public_key)"],
    });
    app.save(teams);

    // users (staff accounts) ------------------------------------------------------
    const users = app.findCollectionByNameOrId("users");
    users.fields.add(
      new SelectField({ name: "role", values: ["coach", "treasurer"], maxSelect: 1, required: true }),
    );
    users.fields.add(
      new RelationField({ name: "team", collectionId: teams.id, maxSelect: 1, required: true }),
    );
    users.createRule = null; // staff accounts are created by the superuser
    users.updateRule = `id = @request.auth.id && @request.body.role:isset = false && @request.body.team:isset = false`;
    users.deleteRule = null;
    app.save(users);

    // members (players – no login) ------------------------------------------------
    const members = new Collection({
      type: "base",
      name: "members",
      ...scopedRules(),
      fields: [
        { name: "team", type: "relation", collectionId: teams.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "name", type: "text", required: true, max: 60 },
        { name: "active", type: "bool" },
        ...autodates,
      ],
      indexes: ["CREATE INDEX idx_members_team ON members (team)"],
    });
    app.save(members);

    // duty_types (e.g. "Trikots", "Leibchen") --------------------------------------
    const dutyTypes = new Collection({
      type: "base",
      name: "duty_types",
      ...scopedRules(),
      fields: [
        { name: "team", type: "relation", collectionId: teams.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "name", type: "text", required: true, max: 60 },
        { name: "icon", type: "text", max: 8 },
        { name: "sort", type: "number", onlyInt: true },
        ...autodates,
      ],
    });
    app.save(dutyTypes);

    // events (games, trainings, …) -------------------------------------------------
    const events = new Collection({
      type: "base",
      name: "events",
      ...scopedRules(),
      fields: [
        { name: "team", type: "relation", collectionId: teams.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "title", type: "text", required: true, max: 120 },
        { name: "kind", type: "select", values: ["game", "training", "other"], maxSelect: 1, required: true },
        { name: "start", type: "date", required: true },
        { name: "location", type: "text", max: 200 },
        { name: "home", type: "bool" },
        ...autodates,
      ],
      indexes: ["CREATE INDEX idx_events_team_start ON events (team, start)"],
    });
    app.save(events);

    // duties (who does which job for which event) ----------------------------------
    // `team` is stored redundantly so access rules stay simple and fast; the rules
    // make sure event, duty type and member all belong to that same team.
    const sameTeamChecks =
      ` && (@request.body.event:isset = false || @request.body.event.team = @request.auth.team)` +
      ` && (@request.body.duty_type:isset = false || @request.body.duty_type.team = @request.auth.team)` +
      ` && (@request.body.member:isset = false || @request.body.member.team = @request.auth.team)`;
    const duties = new Collection({
      type: "base",
      name: "duties",
      ...scopedRules(sameTeamChecks),
      fields: [
        { name: "team", type: "relation", collectionId: teams.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "event", type: "relation", collectionId: events.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "duty_type", type: "relation", collectionId: dutyTypes.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "member", type: "relation", collectionId: members.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "status", type: "select", values: ["planned", "done"], maxSelect: 1, required: true },
        { name: "note", type: "text", max: 200 },
        ...autodates,
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_duties_event_type ON duties (event, duty_type)",
        "CREATE INDEX idx_duties_team ON duties (team)",
      ],
    });
    app.save(duties);
  },
  (app) => {
    for (const name of ["duties", "events", "duty_types", "members"]) {
      app.delete(app.findCollectionByNameOrId(name));
    }
    const users = app.findCollectionByNameOrId("users");
    users.fields.removeByName("role");
    users.fields.removeByName("team");
    app.save(users);
    app.delete(app.findCollectionByNameOrId("teams"));
  },
);
