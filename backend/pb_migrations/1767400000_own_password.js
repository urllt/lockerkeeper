/// <reference path="../pb_data/types.d.ts" />

/**
 * Own password: accounts from the invite link log in with e-mail codes (their password is a
 * random one nobody knows). users.has_password says whether the person chose a password
 * themselves – until then they set one without "current password" (POST
 * /api/lockerkeeper/set-password). A successful password login also sets it (existing accounts).
 * Only the server changes the flag.
 */
const OLD_RULE =
  "id = @request.auth.id && @request.body.status:isset = false && @request.body.team:isset = false && @request.body.member:isset = false";

migrate(
  (app) => {
    const users = app.findCollectionByNameOrId("users");
    users.fields.add(new BoolField({ name: "has_password" }));
    users.updateRule = `${OLD_RULE} && @request.body.has_password:isset = false`;
    app.save(users);
  },
  (app) => {
    const users = app.findCollectionByNameOrId("users");
    users.fields.removeByName("has_password");
    users.updateRule = OLD_RULE;
    app.save(users);
  },
);
