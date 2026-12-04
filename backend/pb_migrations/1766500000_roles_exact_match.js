/// <reference path="../pb_data/types.d.ts" />

/**
 * Role checks in the access rules: `roles ~ "coach"` (the role list contains the text coach) →
 * `roles ~ '"coach"'` (it contains the entry "coach", with its quotes). The old form only worked
 * because no role name is part of another one.
 *
 * Why not `roles ?= "coach"`: for @request.auth.member.roles PocketBase compares the stored list
 * as one JSON text (["coach","player"]), so ?= and = never match – every coach would be locked
 * out. Matching the quoted entry in that text is exact.
 *
 * The current rules of all collections are listed in backend/RULES.md.
 */
migrate((app) => {
  const KINDS = ["listRule", "viewRule", "createRule", "updateRule", "deleteRule", "manageRule"];
  for (const c of app.findAllCollections()) {
    let changed = false;
    for (const k of KINDS) {
      // Rules are nullable (null = superusers only); a set rule comes back as an object here.
      const rule = c[k] === null || c[k] === undefined ? "" : String(c[k]);
      const exact = rule.replace(/\.roles ~ "(\w+)"/g, `.roles ~ '"$1"'`);
      if (exact === rule) continue;
      c[k] = exact;
      changed = true;
    }
    if (changed) app.save(c);
  }
});
