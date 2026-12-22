/// <reference path="../pb_data/types.d.ts" />

/**
 * Change the own e-mail address (profile): a 6-digit code goes to the NEW address, the change
 * counts only with that code (POST /api/lockerkeeper/email-change/request and …/confirm, see
 * pb_hooks/emailchange.pb.js). PocketBase's own "confirm email change" needs the password, which
 * accounts that log in with e-mail codes don't have.
 * email_changes: the pending change per account – server only (no API rules).
 */
const LIMITS = [
  { label: "POST /api/lockerkeeper/email-change/request", audience: "", duration: 600, maxRequests: 5 },
  { label: "POST /api/lockerkeeper/email-change/confirm", audience: "", duration: 60, maxRequests: 10 },
];

migrate(
  (app) => {
    app.save(
      new Collection({
        type: "base",
        name: "email_changes",
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: "user", type: "relation", collectionId: app.findCollectionByNameOrId("users").id, maxSelect: 1, required: true, cascadeDelete: true },
          { name: "email", type: "email", required: true },
          { name: "code_hash", type: "text", required: true, hidden: true },
          { name: "expires", type: "date", required: true },
          { name: "attempts", type: "number" },
          { name: "created", type: "autodate", onCreate: true, onUpdate: false },
        ],
        indexes: ["CREATE UNIQUE INDEX idx_email_changes_user ON email_changes (user)"],
      }),
    );
    const settings = app.settings();
    // before the general "/api/" rule, so these more specific ones apply
    settings.rateLimits.rules = LIMITS.concat(settings.rateLimits.rules.filter((r) => !LIMITS.some((l) => l.label === r.label)));
    app.save(settings);
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId("email_changes"));
    const settings = app.settings();
    settings.rateLimits.rules = settings.rateLimits.rules.filter((r) => !LIMITS.some((l) => l.label === r.label));
    app.save(settings);
  },
);
