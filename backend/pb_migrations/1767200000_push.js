/// <reference path="../pb_data/types.d.ts" />

/**
 * Push notifications (iPhone home screen app, Android, desktop browsers) – the same ones as the
 * e-mails (lib/notify.js), sent through the small push service (push/server.mjs):
 *   users.no_vote_push / no_penalty_push – switched off per account (on by default)
 *   push_subscriptions – one entry per device that allowed notifications (written by the server
 *     endpoints /api/lockerkeeper/push/*, readable only by its owner)
 *   push_keys – the server's VAPID key pair (one record, server only)
 */
migrate(
  (app) => {
    const users = app.findCollectionByNameOrId("users");
    users.fields.add(new BoolField({ name: "no_vote_push" }));
    users.fields.add(new BoolField({ name: "no_penalty_push" }));
    app.save(users);

    const own = `@request.auth.id != "" && @request.auth.collectionName = "users" && user = @request.auth.id`;
    app.save(new Collection({
      type: "base",
      name: "push_subscriptions",
      fields: [
        { name: "user", type: "relation", collectionId: users.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "endpoint", type: "text", required: true, max: 1000 },
        { name: "p256dh", type: "text", required: true, max: 200 },
        { name: "auth", type: "text", required: true, max: 100 },
        { name: "device", type: "text", max: 200 },
        { name: "created", type: "autodate", onCreate: true },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
      ],
      indexes: ["CREATE UNIQUE INDEX idx_push_endpoint ON push_subscriptions (endpoint)"],
      listRule: own,
      viewRule: own,
      createRule: null,
      updateRule: null,
      deleteRule: null,
    }));

    app.save(new Collection({
      type: "base",
      name: "push_keys",
      fields: [
        { name: "public_key", type: "text", required: true, max: 200 },
        { name: "private_key", type: "json", required: true, hidden: true, maxSize: 2000 },
      ],
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
    }));
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId("push_keys"));
    app.delete(app.findCollectionByNameOrId("push_subscriptions"));
    const users = app.findCollectionByNameOrId("users");
    users.fields.removeByName("no_vote_push");
    users.fields.removeByName("no_penalty_push");
    app.save(users);
  },
);
