/// <reference path="../pb_data/types.d.ts" />

/**
 * Duties become a checklist (like the team's spreadsheet) instead of per-event assignments:
 *
 *   Name    | Leibchen 1 | Leibchen 2 | Trikots 1 | Trikots 2
 *   Aaron   |     ✓      |     ☐      |           |            ← excluded from "Trikots"
 *   Samu    |     ☐      |     ☐      |     ✓     |     ☐
 *
 * - duty_types.rounds        number of columns ("rounds") per duty
 * - members.excluded_duty_types  duties a player does not take part in (empty cells)
 * - duty_checks              one record per ticked box (member + duty + round)
 *
 * The old per-event `duties` collection and the automatic rotation are removed.
 */
migrate(
  (app) => {
    const teams = app.findCollectionByNameOrId("teams");

    // Old model --------------------------------------------------------------------
    try {
      app.delete(app.findCollectionByNameOrId("duties"));
    } catch (_) {
      // already gone
    }

    // Rounds per duty type -----------------------------------------------------------
    const dutyTypes = app.findCollectionByNameOrId("duty_types");
    dutyTypes.fields.add(new NumberField({ name: "rounds", onlyInt: true, min: 0, max: 100 }));
    app.save(dutyTypes);

    for (const t of app.findAllRecords("duty_types")) {
      // Shorter default names, so the columns read "Leibchen 1", "Trikots 2", …
      if (t.getString("name") === "Trikots waschen") t.set("name", "Trikots");
      if (t.getString("name") === "Leibchen waschen") t.set("name", "Leibchen");
      if (t.getString("name") === "Leibchen") t.set("sort", 1);
      if (t.getString("name") === "Trikots") t.set("sort", 2);
      t.set("rounds", 1);
      app.save(t);
    }

    // Exclusions per member --------------------------------------------------------------
    const members = app.findCollectionByNameOrId("members");
    members.fields.add(
      new RelationField({ name: "excluded_duty_types", collectionId: dutyTypes.id, maxSelect: 50 }),
    );
    // Members can be moved within the list by the coach (sheet order).
    members.fields.add(new NumberField({ name: "sort", onlyInt: true }));
    app.save(members);

    // Ticked boxes ---------------------------------------------------------------------
    const isStaffOf = `(@request.auth.id != "" && @request.auth.team = team)`;
    const sameTeam =
      ` && (@request.body.duty_type:isset = false || @request.body.duty_type.team = @request.auth.team)` +
      ` && (@request.body.member:isset = false || @request.body.member.team = @request.auth.team)`;
    const read = `${isStaffOf} || (@request.headers.x_team_key != "" && team.public_key = @request.headers.x_team_key)`;

    const checks = new Collection({
      type: "base",
      name: "duty_checks",
      listRule: read,
      viewRule: read,
      createRule: `@request.auth.id != "" && @request.body.team = @request.auth.team${sameTeam}`,
      updateRule: `${isStaffOf} && (@request.body.team:isset = false || @request.body.team = @request.auth.team)${sameTeam}`,
      deleteRule: isStaffOf,
      fields: [
        { name: "team", type: "relation", collectionId: teams.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "duty_type", type: "relation", collectionId: dutyTypes.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "member", type: "relation", collectionId: members.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "round", type: "number", onlyInt: true, min: 1, required: true },
        { name: "done_at", type: "date" },
        { name: "note", type: "text", max: 200 },
        { name: "created", type: "autodate", onCreate: true, onUpdate: false },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_duty_checks_cell ON duty_checks (member, duty_type, round)",
        "CREATE INDEX idx_duty_checks_team ON duty_checks (team)",
      ],
    });
    app.save(checks);
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId("duty_checks"));

    const members = app.findCollectionByNameOrId("members");
    members.fields.removeByName("excluded_duty_types");
    members.fields.removeByName("sort");
    app.save(members);

    const dutyTypes = app.findCollectionByNameOrId("duty_types");
    dutyTypes.fields.removeByName("rounds");
    app.save(dutyTypes);
    // The old `duties` collection is not restored (its data is gone).
  },
);
