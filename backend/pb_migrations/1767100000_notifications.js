/// <reference path="../pb_data/types.d.ts" />

/**
 * E-mail notifications (see lib/notify.js):
 *   users.no_vote_mails / no_penalty_mails – each account switches them off in the profile
 *     (stored as "off", so they are on for every account, also new ones)
 *   sent_mails – which reminder went to whom (each reminder only once); server only
 * And no more "login from a new location" e-mails from PocketBase (users.authAlert).
 */
migrate(
  (app) => {
    const users = app.findCollectionByNameOrId("users");
    users.fields.add(new BoolField({ name: "no_vote_mails" }));
    users.fields.add(new BoolField({ name: "no_penalty_mails" }));
    users.authAlert.enabled = false;
    app.save(users);

    const sent = new Collection({
      type: "base",
      name: "sent_mails",
      fields: [
        { name: "team", type: "relation", collectionId: app.findCollectionByNameOrId("teams").id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "event", type: "relation", collectionId: app.findCollectionByNameOrId("events").id, maxSelect: 1, cascadeDelete: true },
        { name: "member", type: "relation", collectionId: app.findCollectionByNameOrId("members").id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "kind", type: "text", required: true, max: 30 },
        { name: "created", type: "autodate", onCreate: true },
      ],
      indexes: ["CREATE UNIQUE INDEX idx_sent_mails ON sent_mails (kind, event, member)"],
      // no API access: only the server writes and reads it
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
    });
    app.save(sent);
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId("sent_mails"));
    const users = app.findCollectionByNameOrId("users");
    users.fields.removeByName("no_vote_mails");
    users.fields.removeByName("no_penalty_mails");
    users.authAlert.enabled = true;
    app.save(users);
  },
);
