/// <reference path="../pb_data/types.d.ts" />

/**
 * E-mail notifications (texts and rules in lib/notify.js):
 * - every 15 minutes: reminders for trainings and games somebody hasn't answered yet
 * - POST /api/lockerkeeper/reminders/run (superuser): the same right now, e.g. for testing
 * - a new fine: a mail to the person right away
 * Each account switches them off in the profile (users.no_vote_mails / no_penalty_mails).
 */

cronAdd("lockerkeeper-vote-reminders", "*/15 * * * *", () => {
  try {
    require(`${__hooks}/lib/notify-run.js`).sendVoteReminders($app);
  } catch (err) {
    console.error("vote reminders failed:", err);
  }
});

routerAdd(
  "POST",
  "/api/lockerkeeper/reminders/run",
  (e) => e.json(200, { sent: require(`${__hooks}/lib/notify-run.js`).sendVoteReminders(e.app) }),
  $apis.requireSuperuserAuth(),
);

onRecordAfterCreateSuccess((e) => {
  try {
    require(`${__hooks}/lib/notify-run.js`).sendPenaltyMail(e.app, e.record);
  } catch (err) {
    console.error("fine e-mail failed:", err);
  }
  e.next();
}, "penalties");
