/// <reference path="../pb_data/types.d.ts" />

/**
 * Game schedule import from handball.net (see pb_hooks/import.pb.js):
 * - game_imports: one per team – the handball.net team link and the rules for all imported games
 *   (response deadline, meeting time for home games, default answer). Only the Trainer.
 * - events.import_uid / import_data / import_gone: which game an event belongs to, the values of
 *   the last import (fields changed by hand are left alone) and "no longer in the schedule".
 */
migrate(
  (app) => {
    const teams = app.findCollectionByNameOrId("teams");
    const OK = `@request.auth.id != "" && @request.auth.collectionName = "users" && @request.auth.status = "approved"`;
    const coach = `(${OK} && @request.auth.team = team && @request.auth.member.roles ~ "coach")`;

    const imports = new Collection({
      type: "base",
      name: "game_imports",
      listRule: coach,
      viewRule: coach,
      createRule: `${OK} && @request.auth.member.roles ~ "coach" && @request.body.team = @request.auth.team`,
      updateRule: `${coach} && (@request.body.team:isset = false || @request.body.team = @request.auth.team)`,
      deleteRule: coach,
      fields: [
        { name: "team", type: "relation", collectionId: teams.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "url", type: "text", max: 500, required: true },
        // "" = no deadline, "weekday" = last given weekday + time before the game, "hours" = hours before the begin
        { name: "deadline_mode", type: "select", values: ["weekday", "hours"], maxSelect: 1 },
        { name: "deadline_weekday", type: "number", min: 1, max: 7, onlyInt: true }, // 1 = Monday … 7 = Sunday
        { name: "deadline_time", type: "text", max: 5, pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$" },
        { name: "deadline_hours", type: "number", min: 0, max: 336 },
        { name: "home_meet_minutes", type: "number", min: 0, max: 600, onlyInt: true },
        { name: "default_answer", type: "select", values: ["yes", "no"], maxSelect: 1 },
        { name: "team_name", type: "text", max: 200 },
        { name: "last_run", type: "date" },
        { name: "last_result", type: "text", max: 500 },
        { name: "last_error", type: "text", max: 500 },
        { name: "created", type: "autodate", onCreate: true, onUpdate: false },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
      ],
      indexes: ["CREATE UNIQUE INDEX idx_game_imports_team ON game_imports (team)"],
    });
    app.save(imports);

    const events = app.findCollectionByNameOrId("events");
    events.fields.add(new TextField({ name: "import_uid", max: 200 }));
    events.fields.add(new TextField({ name: "import_data", max: 5000, hidden: true }));
    events.fields.add(new BoolField({ name: "import_gone" }));
    events.addIndex("idx_events_import_uid", false, "team, import_uid", "");
    app.save(events);
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId("game_imports"));
    const events = app.findCollectionByNameOrId("events");
    events.removeIndex("idx_events_import_uid");
    for (const f of ["import_uid", "import_data", "import_gone"]) events.fields.removeByName(f);
    app.save(events);
  },
);
