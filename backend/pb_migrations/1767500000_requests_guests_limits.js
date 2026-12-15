/// <reference path="../pb_data/types.d.ts" />

/**
 * - users.no_request_mails / no_request_push: Trainer get a mail and a push message when somebody
 *   asks for a login in their team (on by default, switched off in the profile).
 * - event_guests: guest players at a training or game (e.g. from the youth team). Only the
 *   Trainer adds or removes them; the team sees them in "Wer kommt?". Not on the public link.
 * - Higher login limits: a whole team registering at once in the same WLAN (one public IP)
 *   shouldn't run into "Zu viele Versuche".
 */
const OK = `@request.auth.id != "" && @request.auth.collectionName = "users" && @request.auth.status = "approved"`;
const COACH = `@request.auth.member.roles ~ '"coach"'`;
const IN_TEAM = `(${OK} && @request.auth.team = team)`;

const LIMITS = {
  "POST /api/lockerkeeper/register": [60, 5, 15],
  "POST /api/collections/users/request-otp": [60, 3, 10],
  "*:auth": [10, 5, 10],
};

function setLimits(app, index) {
  const settings = app.settings();
  for (const rule of settings.rateLimits.rules) {
    const l = LIMITS[rule.label];
    if (l) rule.maxRequests = l[index];
  }
  app.save(settings);
}

migrate(
  (app) => {
    const users = app.findCollectionByNameOrId("users");
    users.fields.add(new BoolField({ name: "no_request_mails" }));
    users.fields.add(new BoolField({ name: "no_request_push" }));
    app.save(users);

    app.save(
      new Collection({
        type: "base",
        name: "event_guests",
        listRule: IN_TEAM,
        viewRule: IN_TEAM,
        createRule: `${OK} && ${COACH} && @request.body.team = @request.auth.team && @request.body.event.team = @request.auth.team`,
        updateRule: `${IN_TEAM} && ${COACH} && @request.body.team:isset = false && @request.body.event:isset = false`,
        deleteRule: `${IN_TEAM} && ${COACH}`,
        fields: [
          { name: "team", type: "relation", collectionId: app.findCollectionByNameOrId("teams").id, maxSelect: 1, required: true, cascadeDelete: true },
          { name: "event", type: "relation", collectionId: app.findCollectionByNameOrId("events").id, maxSelect: 1, required: true, cascadeDelete: true },
          { name: "name", type: "text", required: true, min: 1, max: 60 },
          { name: "note", type: "text", max: 200 },
          { name: "created", type: "autodate", onCreate: true, onUpdate: false },
          { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
        ],
        indexes: ["CREATE INDEX idx_event_guests_event ON event_guests (event)"],
      }),
    );

    setLimits(app, 2);
  },
  (app) => {
    setLimits(app, 1);
    app.delete(app.findCollectionByNameOrId("event_guests"));
    const users = app.findCollectionByNameOrId("users");
    users.fields.removeByName("no_request_mails");
    users.fields.removeByName("no_request_push");
    app.save(users);
  },
);
