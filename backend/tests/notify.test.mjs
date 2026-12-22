import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { remindNow, voteReminders, voteMail, penaltyMail, votePush, penaltyPush, requestMail, requestPush, emailCodeMail, emailChangedMail } = require("../pb_hooks/lib/notify.js");

const now = Date.parse("2026-12-14T12:00:00Z");
const at = (h) => new Date(now + h * 3600e3).toISOString().replace("T", " ");
const ev = (id, kind, startH, extra = {}) => ({ id, team: "t1", title: `${kind} ${id}`, kind, start: at(startH), deadline: "", default_answer: "", ...extra });

test("reminders: training and game, less than 24 h before the deadline, no default answer", () => {
  assert.equal(remindNow(ev("a", "training", 20), now), true);
  assert.equal(remindNow(ev("b", "game", 30), now), false); // too early
  assert.equal(remindNow(ev("c", "game", 30, { deadline: at(10) }), now), true); // deadline counts
  assert.equal(remindNow(ev("d", "game", 30, { deadline: at(-1) }), now), false); // deadline passed
  assert.equal(remindNow(ev("e", "other", 5), now), false); // only training and game
  assert.equal(remindNow(ev("f", "training", 5, { default_answer: "yes" }), now), false);
  assert.equal(remindNow(ev("g", "training", -1), now), false); // already started
});

test("reminders: only open answers, once, not for inactive members or switched off", () => {
  const events = [ev("a", "training", 20), ev("b", "game", 10), ev("c", "game", 60)];
  const members = [
    { id: "m1", team: "t1", name: "Max", roles: ["player"] },
    { id: "m2", team: "t1", name: "Ina", roles: ["player", "inactive"] },
    { id: "m3", team: "t1", name: "Tom", roles: ["coach"] },
    { id: "m4", team: "t2", name: "Fremd", roles: ["player"] },
  ];
  const accounts = [
    { id: "u1", member: "m1", mail: true, push: false },
    { id: "u2", member: "m2", mail: true, push: true },
    { id: "u3", member: "m3", mail: false, push: false }, // both switched off
    { id: "u4", member: "m4", mail: true, push: false },
  ];
  const r = voteReminders({ now, events, members, accounts, answered: new Set(), sent: new Set() });
  assert.deepEqual(r.map((x) => [x.account.id, x.events.map((e) => e.id)]), [["u1", ["b", "a"]]]);
  // push only is enough
  const pushOnly = voteReminders({ now, events, members, accounts: [{ id: "u3", member: "m3", mail: false, push: true }], answered: new Set(), sent: new Set() });
  assert.equal(pushOnly.length, 1);
  const again = voteReminders({ now, events, members, accounts, answered: new Set(["a|m1"]), sent: new Set(["b|m1"]) });
  assert.equal(again.length, 0);
});

test("mails: German text, links into the app, names escaped", () => {
  const m = voteMail({ name: "Max", events: [ev("a", "training", 20)], appUrl: "https://kabinenwart.de/" });
  assert.match(m.subject, /^Noch nicht abgestimmt: Training /);
  assert.match(m.html, /https:\/\/kabinenwart\.de\/events/);
  const p = penaltyMail({ name: "<b>Max</b>", penalty: { title: "Zu spät", amount: 5, date: at(0), note: "" }, description: "", openTotal: 12, appUrl: "https://kabinenwart.de" });
  assert.equal(p.subject, "Neue Strafe: Zu spät (5,00 €)");
  assert.match(p.html, /Insgesamt noch offen: <b>12,00 €<\/b>/);
  assert.ok(!p.html.includes("<b>Max</b>") && p.html.includes("&lt;b&gt;Max"));
  assert.match(penaltyMail({ name: "Max", penalty: { title: "Kuchen", amount: 0, date: at(0) }, description: "Für alle", openTotal: 0 }).html, /Sachstrafe/);
});

test("push texts: short title and one line, link into the app", () => {
  const v = votePush([ev("a", "training", 20)]);
  assert.equal(v.title, "Noch nicht abgestimmt: training a");
  assert.match(v.body, /antworten bis/);
  assert.equal(v.url, "/events");
  assert.equal(votePush([ev("a", "training", 20), ev("b", "game", 10)]).title, "Noch nicht abgestimmt: 2 Termine");
  const p = penaltyPush({ penalty: { title: "Zu spät", amount: 5 }, openTotal: 12 });
  assert.deepEqual([p.title, p.body, p.url], ["Neue Strafe: Zu spät", "5,00 € · insgesamt offen 12,00 €", "/fund"]);
});

test("links open the right team (the app switches to it)", () => {
  assert.equal(votePush([ev("a", "training", 20)], "t2").url, "/events?team=t2");
  assert.equal(penaltyPush({ penalty: { title: "X", amount: 1 }, openTotal: 0, team: "t2" }).url, "/fund?team=t2");
  assert.match(voteMail({ name: "Max", events: [ev("a", "training", 20)], appUrl: "https://k.de", team: "t2" }).html, /https:\/\/k\.de\/events\?team=t2/);
});

test("login request: mail and push to the Trainer, with the picked name and a link to the requests", () => {
  const request = { name: "Henry", email: "henry@example.com", memberName: "Henry M." };
  const m = requestMail({ coachName: "Tom", request, teamName: "Herren 1", appUrl: "https://k.de/", team: "t2" });
  assert.equal(m.subject, "Neue Kontoanfrage: Henry");
  assert.match(m.html, /Hallo Tom,/);
  assert.match(m.html, /<b>Henry<\/b> \(henry@example\.com\) möchte <b>Herren 1<\/b> beitreten als <b>Henry M\.<\/b>/);
  assert.match(m.html, /https:\/\/k\.de\/members\?team=t2/);
  const noName = requestMail({ coachName: "Tom", request: { ...request, memberName: "" }, teamName: "H1", appUrl: "", team: "t2" });
  assert.match(noName.html, /Name fehlt noch in der Mitgliederliste/);
  assert.match(requestMail({ coachName: "", request: { name: "<b>x</b>", email: "x@y.de", memberName: "" }, teamName: "H1", appUrl: "", team: "t" }).html, /&lt;b&gt;x&lt;\/b&gt;/);
  const p = requestPush({ request, team: "t2" });
  assert.deepEqual([p.title, p.body, p.url, p.tag], ["Neue Kontoanfrage: Henry", "möchte als Henry M. beitreten – jetzt freigeben", "/members?team=t2", "request"]);
});

test("e-mail change: code to the new address, note to the old one", () => {
  const c = emailCodeMail({ name: "Henry", code: "123456", minutes: 15 });
  assert.equal(c.subject, "Dein Code: 123456 – neue E-Mail-Adresse bestätigen");
  assert.match(c.html, /123456/);
  assert.match(c.html, /15 Minuten/);
  assert.doesNotMatch(c.html, /abschalten/); // not a notification you could switch off
  const d = emailChangedMail({ name: "Henry", newEmail: "neu@<b>x</b>.de" });
  assert.match(d.html, /neu@&lt;b&gt;x&lt;\/b&gt;\.de/);
  assert.match(d.html, /Trainer Bescheid/);
});
