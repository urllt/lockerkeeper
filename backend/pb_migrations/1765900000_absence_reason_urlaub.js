/// <reference path="../pb_data/types.d.ts" />

/**
 * Absence kind "away" is now called "Urlaub": rename the automatic reasons of upcoming events
 * that came from such an absence ("Abwesend" → "Urlaub", "Abwesend: Mallorca" → "Urlaub: Mallorca").
 */
migrate(
  (app) => {
    const now = new Date().toISOString().replace("T", " ");
    const dayOf = (value) => {
      const d = new Date(String(value).replace(" ", "T"));
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    };
    for (const abs of app.findRecordsByFilter("absences", "kind = 'away'", "", 0, 0)) {
      const memberId = abs.getString("member");
      const from = abs.getString("from").slice(0, 10);
      const to = abs.getString("to").slice(0, 10);
      const answers = app.findRecordsByFilter(
        "attendance",
        "member = {:m} && answered_by = 'automatisch (Abwesenheit)' && event.start > {:now}",
        "", 0, 0, { m: memberId, now },
      );
      for (const a of answers) {
        const ev = app.findRecordById("events", a.getString("event"));
        const day = dayOf(ev.getString("start"));
        if (day < from || day > to) continue;
        for (const r of app.findRecordsByFilter("attendance_reasons", "member = {:m} && event = {:e}", "", 1, 0, { m: memberId, e: ev.id })) {
          const reason = r.getString("reason");
          if (reason === "Abwesend" || reason.indexOf("Abwesend: ") === 0) {
            r.set("reason", "Urlaub" + reason.slice("Abwesend".length));
            app.save(r);
          }
        }
      }
    }
  },
  () => {},
);
