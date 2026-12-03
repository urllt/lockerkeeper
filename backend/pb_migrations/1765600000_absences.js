/// <reference path="../pb_data/types.d.ts" />

/**
 * Absences / injuries: a member (or the coach for them) enters a period; all upcoming events
 * in that period get an automatic "no" (see pb_hooks/absences.pb.js).
 * Visible to the person, Trainer and Betreuer; editable by the person and the Trainer.
 */
migrate(
  (app) => {
    const teams = app.findCollectionByNameOrId("teams");
    const members = app.findCollectionByNameOrId("members");
    const OK = `@request.auth.id != "" && @request.auth.collectionName = "users" && @request.auth.status = "approved"`;
    const COACH = `@request.auth.member.roles ~ "coach"`;
    const inTeam = `(${OK} && @request.auth.team = team)`;
    const ownOrCoach = `(member = @request.auth.member || ${COACH})`;

    const absences = new Collection({
      type: "base",
      name: "absences",
      listRule: `${inTeam} && (member = @request.auth.member || ${COACH} || @request.auth.member.roles ~ "staff")`,
      viewRule: `${inTeam} && (member = @request.auth.member || ${COACH} || @request.auth.member.roles ~ "staff")`,
      createRule:
        `${OK} && @request.body.team = @request.auth.team && @request.body.member.team = @request.auth.team && ` +
        `(@request.body.member = @request.auth.member || ${COACH})`,
      updateRule:
        `${inTeam} && ${ownOrCoach} && (@request.body.team:isset = false || @request.body.team = @request.auth.team) && ` +
        `(@request.body.member:isset = false || @request.body.member = member || ${COACH})`,
      deleteRule: `${inTeam} && ${ownOrCoach}`,
      fields: [
        { name: "team", type: "relation", collectionId: teams.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "member", type: "relation", collectionId: members.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "kind", type: "select", values: ["away", "injured", "sick", "other"], maxSelect: 1, required: true },
        // whole days: "YYYY-MM-DD 00:00:00.000Z" (the date counts, not the time)
        { name: "from", type: "date", required: true },
        { name: "to", type: "date", required: true },
        { name: "note", type: "text", max: 300 },
        { name: "created_by", type: "text", max: 200 },
        { name: "created", type: "autodate", onCreate: true, onUpdate: false },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
      ],
      indexes: ["CREATE INDEX idx_absences_member ON absences (member)"],
    });
    app.save(absences);
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId("absences"));
  },
);
