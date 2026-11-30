/// <reference path="../pb_data/types.d.ts" />

/**
 * 1. audit_log – who changed what and when (ticks, members, settings, later fines/cash).
 *    Written only by the server (pb_hooks/audit.pb.js); staff can read their team's log,
 *    nobody can edit or delete entries via the API.
 * 2. team_roles + members.roles – team functions like captain or goalkeeper.
 * 3. duty_checks.checked_by – name of the person who ticked the box (set by the server).
 */
migrate(
  (app) => {
    const teams = app.findCollectionByNameOrId("teams");
    const users = app.findCollectionByNameOrId("users");
    const isStaffOf = `(@request.auth.id != "" && @request.auth.team = team)`;

    // 1. Audit log -----------------------------------------------------------------------
    const log = new Collection({
      type: "base",
      name: "audit_log",
      listRule: isStaffOf,
      viewRule: isStaffOf,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: "team", type: "relation", collectionId: teams.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "actor", type: "relation", collectionId: users.id, maxSelect: 1 },
        { name: "actor_name", type: "text", max: 200 },
        { name: "actor_role", type: "text", max: 50 },
        { name: "action", type: "select", values: ["create", "update", "delete"], maxSelect: 1, required: true },
        { name: "collection", type: "text", max: 50, required: true },
        { name: "record_id", type: "text", max: 50 },
        { name: "summary", type: "text", max: 500 },
        { name: "changes", type: "json", maxSize: 20000 },
        { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      ],
      indexes: [
        "CREATE INDEX idx_audit_team_created ON audit_log (team, created)",
        "CREATE INDEX idx_audit_collection ON audit_log (collection)",
      ],
    });
    app.save(log);

    // 2. Team roles --------------------------------------------------------------------------
    const read = `${isStaffOf} || (@request.headers.x_team_key != "" && team.public_key = @request.headers.x_team_key)`;
    const roles = new Collection({
      type: "base",
      name: "team_roles",
      listRule: read,
      viewRule: read,
      createRule: `@request.auth.id != "" && @request.body.team = @request.auth.team`,
      updateRule: `${isStaffOf} && (@request.body.team:isset = false || @request.body.team = @request.auth.team)`,
      deleteRule: isStaffOf,
      fields: [
        { name: "team", type: "relation", collectionId: teams.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "name", type: "text", required: true, max: 60 },
        { name: "icon", type: "text", max: 8 },
        { name: "sort", type: "number", onlyInt: true },
        { name: "created", type: "autodate", onCreate: true, onUpdate: false },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
      ],
    });
    app.save(roles);

    const members = app.findCollectionByNameOrId("members");
    members.fields.add(new RelationField({ name: "roles", collectionId: roles.id, maxSelect: 20 }));
    app.save(members);

    const defaults = [
      { name: "Kapitän:in", icon: "©️" },
      { name: "Torwart:in", icon: "🧤" },
      { name: "Trainer:in", icon: "📋" },
      { name: "Kassenwart:in", icon: "💶" },
      { name: "Betreuer:in", icon: "🩹" },
    ];
    for (const team of app.findAllRecords("teams")) {
      defaults.forEach((d, i) => app.save(new Record(roles, { ...d, sort: i + 1, team: team.id })));
    }

    // 3. Who ticked the box -----------------------------------------------------------------
    const checks = app.findCollectionByNameOrId("duty_checks");
    checks.fields.add(new TextField({ name: "checked_by", max: 200 }));
    app.save(checks);
  },
  (app) => {
    const checks = app.findCollectionByNameOrId("duty_checks");
    checks.fields.removeByName("checked_by");
    app.save(checks);

    const members = app.findCollectionByNameOrId("members");
    members.fields.removeByName("roles");
    app.save(members);

    app.delete(app.findCollectionByNameOrId("team_roles"));
    app.delete(app.findCollectionByNameOrId("audit_log"));
  },
);
