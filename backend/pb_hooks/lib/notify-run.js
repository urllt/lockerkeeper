/**
 * PocketBase glue for the notifications (e-mail and push): reads the data, sends, remembers what
 * was sent. The rules and texts are in ./notify.js; push messages go through the push service
 * (push/server.mjs, address in LOCKERKEEPER_PUSH_URL).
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

// ---- Push ---------------------------------------------------------------------------------------

const pushUrl = () => $os.getenv("LOCKERKEEPER_PUSH_URL") || "http://push:8095";

function callPush(path, body) {
  const res = $http.send({ url: pushUrl() + path, method: "POST", body: JSON.stringify(body || {}), headers: { "content-type": "application/json" }, timeout: 15 });
  if (res.statusCode !== 200) throw new Error(`push service ${path}: ${res.statusCode} ${JSON.stringify(res.json)}`);
  return res.json;
}

/** The server's VAPID keys – created by the push service the first time they're needed. */
function vapidKeys(app) {
  const found = app.findRecordsByFilter("push_keys", "id != ''", "", 1, 0);
  if (found.length) return { publicKey: found[0].getString("public_key"), privateKey: JSON.parse(found[0].getString("private_key")) };
  const keys = callPush("/keys");
  app.save(new Record(app.findCollectionByNameOrId("push_keys"), { public_key: keys.publicKey, private_key: keys.privateKey }));
  return keys;
}

/** Who the push service may contact about problems (VAPID "sub"): the app's address or the sender. */
function vapidSubject(app) {
  const meta = app.settings().meta;
  if (/^https:\/\//.test(meta.appURL || "")) return meta.appURL;
  return `mailto:${meta.senderAddress || "noreply@example.com"}`;
}

/**
 * Sends a push message to all devices of an account. Devices the push service doesn't know any
 * more (app deleted, permission withdrawn) are removed. Returns the number of devices reached.
 */
function pushTo(app, userId, payload) {
  const subs = app.findRecordsByFilter("push_subscriptions", "user = {:u}", "", 0, 0, { u: userId });
  if (!subs.length) return 0;
  let reached = 0;
  try {
    const vapid = Object.assign(vapidKeys(app), { subject: vapidSubject(app) });
    for (const sub of subs) {
      try {
        const r = callPush("/send", {
          subscription: { endpoint: sub.getString("endpoint"), keys: { p256dh: sub.getString("p256dh"), auth: sub.getString("auth") } },
          payload,
          vapid,
        });
        if (r.gone) app.delete(sub);
        else if (r.status >= 200 && r.status < 300) reached++;
        else console.error("push message refused:", r.status);
      } catch (err) {
        console.error("push message failed:", err);
      }
    }
  } catch (err) {
    console.error("push service not reachable:", err);
  }
  return reached;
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
    // everybody approved in this team – also if they're working in another team right now
    const accounts = [];
    for (const m of app.findRecordsByFilter("memberships", `team = {:t} && status = "approved" && member != ""`, "", 0, 0, p)) {
      let u;
      try {
        u = app.findRecordById("users", m.getString("user"));
      } catch (_) {
        continue;
      }
      const hasDevice = app.findRecordsByFilter("push_subscriptions", "user = {:u}", "", 1, 0, { u: u.id }).length > 0;
      accounts.push({
        id: u.id,
        email: u.getString("email"),
        member: m.getString("member"),
        mail: !u.getBool("no_vote_mails") && !!u.getString("email"),
        push: !u.getBool("no_vote_push") && hasDevice,
      });
    }
    const answered = new Set();
    const sent = new Set();
    for (const e of teamEvents) {
      for (const a of app.findRecordsByFilter("attendance", "event = {:e}", "", 0, 0, { e: e.id })) answered.add(`${e.id}|${a.getString("member")}`);
      for (const s of app.findRecordsByFilter("sent_mails", `kind = "vote" && event = {:e}`, "", 0, 0, { e: e.id })) sent.add(`${e.id}|${s.getString("member")}`);
    }
    const col = app.findCollectionByNameOrId("sent_mails");
    const appUrl = app.settings().meta.appURL;
    for (const r of notify.voteReminders({ now, events: teamEvents, members, accounts, answered, sent })) {
      const mailed = r.account.mail && send(app, r.account.email, notify.voteMail({ name: r.member.name, events: r.events, appUrl, team }));
      const pushed = r.account.push && pushTo(app, r.account.id, notify.votePush(r.events, team)) > 0;
      if (!mailed && !pushed) continue;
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

/** E-mail and push to the person who got a new fine (each unless switched off). */
function sendPenaltyNotice(app, penalty) {
  const memberId = penalty.getString("member");
  const team = penalty.getString("team");
  const links = app.findRecordsByFilter("memberships", `member = {:m} && status = "approved"`, "", 1, 0, { m: memberId });
  if (!links.length) return false;
  let user;
  try {
    user = app.findRecordById("users", links[0].getString("user"));
  } catch (_) {
    return false;
  }
  const wantsMail = !user.getBool("no_penalty_mails");
  const wantsPush = !user.getBool("no_penalty_push");
  if (!wantsMail && !wantsPush) return false;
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
  const fine = { title: penalty.getString("title"), amount: penalty.getFloat("amount"), date: penalty.getString("date"), note: penalty.getString("note") };
  const open = Math.round(openTotal * 100) / 100;
  let done = false;
  if (wantsMail) {
    const mail = notify.penaltyMail({ name: member.getString("name"), penalty: fine, description, openTotal: open, appUrl: app.settings().meta.appURL, team });
    done = send(app, user.getString("email"), mail) || done;
  }
  if (wantsPush) done = pushTo(app, user.id, notify.penaltyPush({ penalty: fine, openTotal: open, team })) > 0 || done;
  return done;
}

/**
 * Somebody asks for a login in a team: mail and push to the team's Trainer (each unless switched
 * off in their profile). request: { name, email, memberName }. Returns the number of Trainer reached.
 */
function sendRequestNotice(app, team, request) {
  const appUrl = app.settings().meta.appURL;
  let reached = 0;
  for (const ms of app.findRecordsByFilter("memberships", `team = {:t} && status = "approved" && member != ""`, "", 0, 0, { t: team.id })) {
    let member, coach;
    try {
      member = app.findRecordById("members", ms.getString("member"));
      if (member.getStringSlice("roles").indexOf("coach") < 0) continue;
      coach = app.findRecordById("users", ms.getString("user"));
    } catch (_) {
      continue;
    }
    let done = false;
    if (!coach.getBool("no_request_mails") && coach.getString("email")) {
      const mail = notify.requestMail({ coachName: member.getString("name"), request, teamName: team.getString("name"), appUrl, team: team.id });
      done = send(app, coach.getString("email"), mail) || done;
    }
    if (!coach.getBool("no_request_push")) done = pushTo(app, coach.id, notify.requestPush({ request, team: team.id })) > 0 || done;
    if (done) reached++;
  }
  return reached;
}

/** For the request routes: never let a mail or push problem break the request itself. */
function requestNoticeSafe(app, team, { name, email, member }) {
  try {
    let memberName = "";
    if (member) {
      try {
        memberName = app.findRecordById("members", member).getString("name");
      } catch (_) {}
    }
    return sendRequestNotice(app, team, { name, email, memberName });
  } catch (err) {
    console.error("request notice failed:", err);
    return 0;
  }
}

/** E-mail change: the code to the new address (true if the mail server took it). */
function sendEmailCode(app, to, name, code, minutes) {
  return send(app, to, notify.emailCodeMail({ name, code, minutes }));
}

/** E-mail change done: a note to the old address. */
function sendEmailChanged(app, oldEmail, name, newEmail) {
  if (!oldEmail) return false;
  return send(app, oldEmail, notify.emailChangedMail({ name, newEmail }));
}

/** Somebody registers with an address that already has an account: how to join with it. */
function sendJoinHint(app, user, team, invite) {
  const base = String(app.settings().meta.appURL || "").replace(/\/$/, "");
  return send(app, user.getString("email"), notify.joinHintMail({ name: user.getString("name"), teamName: team.getString("name"), link: base ? `${base}/login?next=${encodeURIComponent(`/join/${invite}`)}` : "" }));
}

module.exports = { sendVoteReminders, sendPenaltyNotice, sendRequestNotice, requestNoticeSafe, sendEmailCode, sendEmailChanged, sendJoinHint, pushTo, vapidKeys };
