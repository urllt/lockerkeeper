/// <reference path="../pb_data/types.d.ts" />

/**
 * Events with meeting time, optional end, response deadline and series; attendance voting.
 *
 * events:  start = begin, meet = meeting time (optional), end (optional),
 *          deadline (optional: after it only the coach can change responses),
 *          series (id shared by repeated events), notes
 * attendance:          yes | maybe | no per member and event – visible to the whole team
 * attendance_reasons:  the reason text – visible only to the person, Trainer and Betreuer
 *
 * Both attendance collections are written only by the server route
 * POST /api/lockerkeeper/attendance (checks deadline, permissions and the mandatory reason).
 */
migrate(
  (app) => {
    const events = app.findCollectionByNameOrId("events");
    events.fields.add(new DateField({ name: "meet" }));
    events.fields.add(new DateField({ name: "end" }));
    events.fields.add(new DateField({ name: "deadline" }));
    events.fields.add(new TextField({ name: "series", max: 40 }));
    events.fields.add(new TextField({ name: "notes", max: 1000 }));
    events.indexes = [...events.indexes, "CREATE INDEX idx_events_series ON events (series)"];
    app.save(events);

    const teams = app.findCollectionByNameOrId("teams");
    const members = app.findCollectionByNameOrId("members");
    const OK = `@request.auth.id != "" && @request.auth.collectionName = "users" && @request.auth.status = "approved"`;
    const teamMember = `(${OK} && @request.auth.team = team)`;

    const attendance = new Collection({
      type: "base",
      name: "attendance",
      listRule: teamMember,
      viewRule: teamMember,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: "team", type: "relation", collectionId: teams.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "event", type: "relation", collectionId: events.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "member", type: "relation", collectionId: members.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "status", type: "select", values: ["yes", "maybe", "no"], maxSelect: 1, required: true },
        { name: "answered_by", type: "text", max: 200 },
        { name: "created", type: "autodate", onCreate: true, onUpdate: false },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_attendance_event_member ON attendance (event, member)",
        "CREATE INDEX idx_attendance_team ON attendance (team)",
      ],
    });
    app.save(attendance);

    const reasons = new Collection({
      type: "base",
      name: "attendance_reasons",
      // the person themselves, Trainer and Betreuer ("~" = contains, see 1765200000)
      listRule: `${teamMember} && (member = @request.auth.member || @request.auth.member.roles ~ "coach" || @request.auth.member.roles ~ "staff")`,
      viewRule: `${teamMember} && (member = @request.auth.member || @request.auth.member.roles ~ "coach" || @request.auth.member.roles ~ "staff")`,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: "team", type: "relation", collectionId: teams.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "event", type: "relation", collectionId: events.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "member", type: "relation", collectionId: members.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "reason", type: "text", max: 500 },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
      ],
      indexes: ["CREATE UNIQUE INDEX idx_attendance_reasons_event_member ON attendance_reasons (event, member)"],
    });
    app.save(reasons);
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId("attendance_reasons"));
    app.delete(app.findCollectionByNameOrId("attendance"));
    const events = app.findCollectionByNameOrId("events");
    for (const f of ["meet", "end", "deadline", "series", "notes"]) events.fields.removeByName(f);
    events.indexes = events.indexes.filter((i) => !i.includes("idx_events_series"));
    app.save(events);
  },
);
