/// <reference path="../pb_data/types.d.ts" />

/**
 * Change log ("Protokoll"): every create/update/delete made through the API is written
 * to `audit_log` together with who did it. To log another collection later (fines,
 * transactions …), add its name to the three hook registrations below.
 *
 * Handlers run in separate JS runtimes, so everything they need is required inside.
 */

onRecordCreateRequest(
  (e) => {
    const audit = require(`${__hooks}/lib/audit-hook.js`);
    if (e.record.collection().name === "duty_checks") {
      e.record.set("checked_by", audit.actorInfo(e).name);
    }
    e.next();
    audit.write(e, "create", null, audit.snapshot(e.record));
  },
  "duty_checks", "members", "duty_types", "events", "teams", "team_roles",
);

onRecordUpdateRequest(
  (e) => {
    const audit = require(`${__hooks}/lib/audit-hook.js`);
    const before = audit.snapshot(e.record.original());
    e.next();
    audit.write(e, "update", before, audit.snapshot(e.record));
  },
  "duty_checks", "members", "duty_types", "events", "teams", "team_roles",
);

onRecordDeleteRequest(
  (e) => {
    const audit = require(`${__hooks}/lib/audit-hook.js`);
    const before = audit.snapshot(e.record);
    // Resolve names now – the record (and maybe its relations) are gone afterwards.
    const prepared = audit.prepare(e, "delete", before, null);
    e.next();
    audit.save(e, prepared);
  },
  "duty_checks", "members", "duty_types", "events", "teams", "team_roles",
);

// New teams (created in the dashboard) get the default duties and roles.
onRecordAfterCreateSuccess((e) => {
  const team = e.record;
  const defaults = {
    duty_types: [
      { name: "Leibchen", icon: "🎽", sort: 1, rounds: 1 },
      { name: "Trikots", icon: "👕", sort: 2, rounds: 1 },
    ],
    team_roles: [
      { name: "Kapitän:in", icon: "©️", sort: 1 },
      { name: "Torwart:in", icon: "🧤", sort: 2 },
      { name: "Trainer:in", icon: "📋", sort: 3 },
      { name: "Kassenwart:in", icon: "💶", sort: 4 },
      { name: "Betreuer:in", icon: "🩹", sort: 5 },
    ],
  };
  for (const name of Object.keys(defaults)) {
    try {
      // Skip while migrations are still creating the schema, or if the team already has entries.
      const col = e.app.findCollectionByNameOrId(name);
      if (e.app.findRecordsByFilter(name, "team = {:t}", "", 1, 0, { t: team.id }).length > 0) continue;
      for (const d of defaults[name]) e.app.save(new Record(col, { ...d, team: team.id }));
    } catch (_) {
      // collection doesn't exist yet
    }
  }
  e.next();
}, "teams");
