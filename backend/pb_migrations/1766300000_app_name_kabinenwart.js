/// <reference path="../pb_data/types.d.ts" />

/**
 * App renamed: "lockerkeeper", in German "Kabinenwart" (was "team-duty" / "Team-Dienste").
 *   - name in e-mails (app name and sender name), unless it was changed by hand
 *   - spam protection of the registration moves to the new address
 */
migrate(
  (app) => {
    const settings = app.settings();
    if (!settings.meta.appName || settings.meta.appName === "Team-Dienste") settings.meta.appName = "Kabinenwart";
    if (settings.meta.senderName === "Team-Dienste") settings.meta.senderName = "Kabinenwart";
    for (const rule of settings.rateLimits.rules) {
      if (rule.label === "POST /api/team-duty/register") rule.label = "POST /api/lockerkeeper/register";
    }
    app.save(settings);
  },
  (app) => {
    const settings = app.settings();
    if (settings.meta.appName === "Kabinenwart") settings.meta.appName = "Team-Dienste";
    if (settings.meta.senderName === "Kabinenwart") settings.meta.senderName = "Team-Dienste";
    for (const rule of settings.rateLimits.rules) {
      if (rule.label === "POST /api/lockerkeeper/register") rule.label = "POST /api/team-duty/register";
    }
    app.save(settings);
  },
);
