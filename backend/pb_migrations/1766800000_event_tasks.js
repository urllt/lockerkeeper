/// <reference path="../pb_data/types.d.ts" />

/**
 * Tasks per event (e.g. "Thekendienst" at a home game): the Trainer adds them and can assign
 * anybody; a player can take an open task for themselves or give their own back (before the
 * event starts). Visible like the event itself – the team and the public team link.
 */
migrate((app) => {
  const OK = `@request.auth.id != "" && @request.auth.collectionName = "users" && @request.auth.status = "approved"`;
  const COACH = `@request.auth.member.roles ~ '"coach"'`;
  const inTeam = `(${OK} && @request.auth.team = team)`;
  const memberOk = `(@request.body.member:isset = false || @request.body.member = "" || @request.body.member.team = @request.auth.team)`;
  // Players: only the member field, only themselves, only open tasks (or their own back), only before the event.
  const selfService =
    `(@request.auth.member != "" && event.start > @now && @request.body.name:isset = false && @request.body.sort:isset = false && ` +
    `@request.body.member:isset = true && ((member = "" && @request.body.member = @request.auth.member) || ` +
    `(member = @request.auth.member && @request.body.member = "")))`;

  const tasks = new Collection({
    type: "base",
    name: "event_tasks",
    listRule: `${inTeam} || (@request.headers.x_team_key != "" && team.public_key = @request.headers.x_team_key)`,
    viewRule: `${inTeam} || (@request.headers.x_team_key != "" && team.public_key = @request.headers.x_team_key)`,
    createRule: `${OK} && ${COACH} && @request.body.team = @request.auth.team && @request.body.event.team = @request.auth.team && ${memberOk}`,
    updateRule:
      `${inTeam} && @request.body.team:isset = false && @request.body.event:isset = false && ${memberOk} && ` +
      `(${COACH} || ${selfService})`,
    deleteRule: `${inTeam} && ${COACH}`,
    fields: [
      { name: "team", type: "relation", collectionId: app.findCollectionByNameOrId("teams").id, maxSelect: 1, required: true, cascadeDelete: true },
      { name: "event", type: "relation", collectionId: app.findCollectionByNameOrId("events").id, maxSelect: 1, required: true, cascadeDelete: true },
      { name: "name", type: "text", required: true, max: 60 },
      // '' = still open
      { name: "member", type: "relation", collectionId: app.findCollectionByNameOrId("members").id, maxSelect: 1, cascadeDelete: false },
      { name: "sort", type: "number" },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
    indexes: ["CREATE INDEX idx_event_tasks_event ON event_tasks (event)"],
  });
  app.save(tasks);
});
