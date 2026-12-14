/**
 * PocketBase glue for the e-mail notifications: reads the data, sends, remembers what was sent.
 * The rules and texts are in ./notify.js.
 */
const notify = require("./notify.js");

const nowPb = () => new Date().toISOString().replace("T", " ");

/** Sends one mail; returns false (and logs) if the mail server refused. */
function send(app, to, mail) {
  const meta = app.settings().meta;
  try {
    app.newMailClient().send(
      new MailerMessage({
        from: { address: meta.senderAddress, name: meta.senderName },
        to: [{ address: to }],
        subject: mail.subject,
        html: mail.html,
      }),
    );
    return true;
  } catch (err) {
    console.error("sending an e-mail failed:", err);
    return false;
  }
}

const plainEvent = (r) => ({
  id: r.id, team: r.getString("team"), title: r.getString("title"), kind: r.getString("kind"),
  start: r.getString("start"), deadline: r.getString("deadline"), default_answer: r.getString("default_answer"),
});

/** Reminders for unanswered trainings and games (see notify.voteReminders). Returns the number of mails. */
function sendVoteReminders(app) {
  const now = Date.now();
  const events = app
    .findRecordsByFilter("events", `start > {:now} && default_answer = "" && (kind = "training" || kind = "game")`, "start", 0, 0, { now: nowPb() })
    .map(plainEvent)
    .filter((e) => notify.remindNow(e, now));
  if (!events.length) return 0;

  const teams = [...new Set(events.map((e) => e.team))];
  let count = 0;
  for (const team of teams) {
    const teamEvents = events.filter((e) => e.team === team);
    const p = { t: team };
    const members = app.findRecordsByFilter("members", "team = {:t}", "", 0, 0, p).map((m) => ({
      id: m.id, team, name: m.getString("name"), roles: m.getStringSlice("roles"),
    }));
    const accounts = app.findRecordsByFilter("users", `team = {:t} && status = "approved" && member != ""`, "", 0, 0, p).map((u) => ({
      id: u.id, email: u.getString("email"), member: u.getString("member"), no_vote_mails: u.getBool("no_vote_mails"),
    }));
    const answered = new Set();
    const sent = new Set();
    for (const e of teamEvents) {
      for (const a of app.findRecordsByFilter("attendance", "event = {:e}", "", 0, 0, { e: e.id })) answered.add(`${e.id}|${a.getString("member")}`);
      for (const s of app.findRecordsByFilter("sent_mails", `kind = "vote" && event = {:e}`, "", 0, 0, { e: e.id })) sent.add(`${e.id}|${s.getString("member")}`);
    }
    const col = app.findCollectionByNameOrId("sent_mails");
    const appUrl = app.settings().meta.appURL;
    for (const r of notify.voteReminders({ now, events: teamEvents, members, accounts, answered, sent })) {
      if (!send(app, r.account.email, notify.voteMail({ name: r.member.name, events: r.events, appUrl }))) continue;
      count++;
      for (const e of r.events) {
        try {
          app.save(new Record(col, { team, event: e.id, member: r.member.id, kind: "vote" }));
        } catch (_) {} // already marked (parallel run)
      }
    }
  }
  return count;
}

/** Mail to the person who got a new fine (unless switched off). */
function sendPenaltyMail(app, penalty) {
  const memberId = penalty.getString("member");
  const users = app.findRecordsByFilter("users", `member = {:m} && status = "approved"`, "", 1, 0, { m: memberId });
  if (!users.length || users[0].getBool("no_penalty_mails")) return false;
  const member = app.findRecordById("members", memberId);

  // all open money fines of the person (paid ones have a booking pointing to them)
  let openTotal = 0;
  for (const p of app.findRecordsByFilter("penalties", "member = {:m} && amount > 0", "", 0, 0, { m: memberId })) {
    if (!app.findRecordsByFilter("transactions", "penalty = {:p}", "", 1, 0, { p: p.id }).length) openTotal += p.getFloat("amount");
  }
  let description = "";
  try {
    description = app.findRecordById("penalty_types", penalty.getString("penalty_type")).getString("description");
  } catch (_) {}
  const mail = notify.penaltyMail({
    name: member.getString("name"),
    penalty: { title: penalty.getString("title"), amount: penalty.getFloat("amount"), date: penalty.getString("date"), note: penalty.getString("note") },
    description,
    openTotal: Math.round(openTotal * 100) / 100,
    appUrl: app.settings().meta.appURL,
  });
  return send(app, users[0].getString("email"), mail);
}

module.exports = { sendVoteReminders, sendPenaltyMail };
