/**
 * E-mail notifications – pure logic (unit tested in backend/tests/notify.test.mjs); sending and
 * the PocketBase glue are in notify.pb.js.
 *
 * - Vote reminder: once per event and person, when the answer deadline (or, without one, the
 *   start) of a training or game is less than REMIND_HOURS away and the person hasn't answered.
 *   Not for events with a default answer (everybody already counts as in or out) and not for
 *   inactive members (they get "no" automatically).
 * - New fine: right when the Trainer or Kassenwart gives it.
 * Two ways, each switched off per account in the profile: e-mail (users.no_vote_mails /
 * no_penalty_mails) and push to the devices that allowed it (users.no_vote_push / no_penalty_push).
 */

const REMIND_HOURS = 24;
const VOTE_KINDS = ["training", "game"];
const KIND_LABEL = { training: "Training", game: "Spiel" };
const WEEKDAY = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

/** PocketBase date ("2026-12-16 18:30:00.000Z") → milliseconds. */
const ms = (value) => new Date(String(value).replace(" ", "T")).getTime();

/** "Di., 16.12., 19:30 Uhr" in the server's time zone (Europe/Berlin in Docker). */
function when(value) {
  const d = new Date(ms(value));
  const two = (n) => String(n).padStart(2, "0");
  return `${WEEKDAY[d.getDay()]}., ${two(d.getDate())}.${two(d.getMonth() + 1)}., ${two(d.getHours())}:${two(d.getMinutes())} Uhr`;
}

/** "Di., 16.12.2026" */
function day(value) {
  const d = new Date(ms(value));
  const two = (n) => String(n).padStart(2, "0");
  return `${WEEKDAY[d.getDay()]}., ${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}`;
}

const euro = (n) => (Number(n) || 0).toFixed(2).replace(".", ",") + " €";

const escapeHtml = (s) =>
  String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Until when one can answer: the deadline, else the start. */
const answerBy = (event) => event.deadline || event.start;

/** Does this event need reminders now? */
function remindNow(event, now) {
  if (VOTE_KINDS.indexOf(event.kind) < 0 || event.default_answer) return false;
  if (ms(event.start) <= now) return false;
  const left = ms(answerBy(event)) - now;
  return left > 0 && left <= REMIND_HOURS * 3600 * 1000;
}

/**
 * Who gets a vote reminder now, and for which events.
 * events: [{ id, team, title, kind, start, deadline, default_answer }]
 * members: [{ id, team, name, roles }]
 * accounts: [{ id, member, mail, push }] – approved logins linked to a member; mail / push: the
 *   ways this account wants the reminder (push only if a device is registered)
 * answered: Set of `${event}|${member}` (any answer, also the automatic ones)
 * sent: Set of `${event}|${member}` (reminder already sent)
 * → [{ account, member, events: [event…] }]
 */
function voteReminders({ now, events, members, accounts, answered, sent }) {
  const due = events.filter((e) => remindNow(e, now)).sort((a, b) => ms(a.start) - ms(b.start));
  const byMember = new Map(members.map((m) => [m.id, m]));
  const out = [];
  for (const account of accounts) {
    if (!account.mail && !account.push) continue;
    const member = byMember.get(account.member);
    if (!member || (member.roles || []).indexOf("inactive") >= 0) continue;
    const open = due.filter((e) => e.team === member.team && !answered.has(`${e.id}|${member.id}`) && !sent.has(`${e.id}|${member.id}`));
    if (open.length) out.push({ account, member, events: open });
  }
  return out;
}

function layout(title, inner, link, linkText, switchable = true) {
  return (
    `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1d1d1f">` +
    `<p style="font-size:18px;font-weight:bold;margin:0 0 12px">${escapeHtml(title)}</p>${inner}` +
    (link ? `<p style="margin:20px 0"><a href="${escapeHtml(link)}" style="background:#c8102e;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">${escapeHtml(linkText)}</a></p>` : "") +
    (switchable ? `<p style="color:#777;font-size:12px;margin-top:24px">Diese E-Mail kannst du in Kabinenwart unter „Profil bearbeiten“ → „Benachrichtigungen“ abschalten.</p>` : "") +
    `</div>`
  );
}

/** Link into the app, in the given team (the app switches to it if the account works in another). */
const inTeam = (path, team) => (team ? `${path}?team=${encodeURIComponent(team)}` : path);

/** Reminder mail for one person: all events they haven't answered yet. */
function voteMail({ name, events, appUrl, team }) {
  const subject = events.length === 1
    ? `Noch nicht abgestimmt: ${KIND_LABEL[events[0].kind] || ""} ${day(events[0].start)}`.replace("  ", " ")
    : `Noch nicht abgestimmt: ${events.length} Termine`;
  const rows = events
    .map((e) => `<li style="margin-bottom:6px"><b>${escapeHtml(e.title)}</b> – ${when(e.start)}<br><span style="color:#777">Antworten bis ${when(answerBy(e))}</span></li>`)
    .join("");
  const html = layout(
    `Hallo ${name}, bist du dabei?`,
    `<p>Du hast für ${events.length === 1 ? "diesen Termin" : "diese Termine"} noch nicht zu- oder abgesagt:</p><ul style="padding-left:18px">${rows}</ul>`,
    appUrl ? `${appUrl.replace(/\/$/, "")}${inTeam("/events", team)}` : "",
    "Jetzt antworten",
  );
  return { subject, html };
}

/** Mail about a new fine (openTotal: all open money fines of the person, this one included). */
function penaltyMail({ name, penalty, description, openTotal, appUrl, team }) {
  const money = Number(penalty.amount) > 0;
  const subject = `Neue Strafe: ${penalty.title}${money ? ` (${euro(penalty.amount)})` : ""}`;
  const lines = [
    `<p>Für dich wurde eine Strafe eingetragen:</p>`,
    `<p style="font-size:16px"><b>${escapeHtml(penalty.title)}</b> – ${money ? euro(penalty.amount) : "Sachstrafe"}<br><span style="color:#777">${day(penalty.date)}</span></p>`,
    description ? `<p>${escapeHtml(description).replace(/\n/g, "<br>")}</p>` : "",
    penalty.note ? `<p>Notiz: ${escapeHtml(penalty.note)}</p>` : "",
    openTotal > 0 ? `<p>Insgesamt noch offen: <b>${euro(openTotal)}</b></p>` : "",
  ];
  const html = layout(`Hallo ${name},`, lines.join(""), appUrl ? `${appUrl.replace(/\/$/, "")}${inTeam("/fund", team)}` : "", "Meine Übersicht");
  return { subject, html };
}

/** Push message (short: title + one line) for the reminder. */
function votePush(events, team) {
  const first = events[0];
  return {
    title: events.length === 1 ? `Noch nicht abgestimmt: ${first.title}` : `Noch nicht abgestimmt: ${events.length} Termine`,
    body: events.length === 1
      ? `${when(first.start)} – antworten bis ${when(answerBy(first))}`
      : events.map((e) => `${e.title} (${day(e.start)})`).join(", "),
    url: inTeam("/events", team),
    tag: "vote",
  };
}

/** Push message for a new fine. */
function penaltyPush({ penalty, openTotal, team }) {
  const money = Number(penalty.amount) > 0;
  return {
    title: `Neue Strafe: ${penalty.title}`,
    body: (money ? euro(penalty.amount) : "Sachstrafe") + (openTotal > 0 ? ` · insgesamt offen ${euro(openTotal)}` : ""),
    url: inTeam("/fund", team),
    tag: "penalty",
  };
}

/**
 * A Trainer: somebody asks for a login in the team (new account or an account of another team).
 * request: { name, email, memberName } – memberName: the name they picked in the list ('' if none)
 */
function requestMail({ coachName, request, teamName, appUrl, team }) {
  const who = escapeHtml(request.name || request.email);
  const picked = request.memberName ? ` als <b>${escapeHtml(request.memberName)}</b>` : " (Name fehlt noch in der Mitgliederliste)";
  return {
    subject: `Neue Kontoanfrage: ${request.name || request.email}`,
    html: layout(
      `Hallo ${coachName || ""},`.replace(" ,", ","),
      `<p><b>${who}</b> (${escapeHtml(request.email)}) möchte <b>${escapeHtml(teamName)}</b> beitreten${picked}.</p>` +
        `<p>Unter „Mitglieder → Anfragen“ kannst du das Konto freigeben oder ablehnen.</p>`,
      appUrl ? `${appUrl.replace(/\/$/, "")}${inTeam("/members", team)}` : "",
      "Anfrage ansehen",
    ),
  };
}

/** Push message for a new login request (Trainer). */
function requestPush({ request, team }) {
  return {
    title: `Neue Kontoanfrage: ${request.name || request.email}`,
    body: request.memberName ? `möchte als ${request.memberName} beitreten – jetzt freigeben` : "möchte beitreten – jetzt freigeben",
    url: inTeam("/members", team),
    tag: "request",
  };
}

/** Code for changing the own e-mail address – goes to the NEW address. */
function emailCodeMail({ name, code, minutes }) {
  return {
    subject: `Dein Code: ${code} – neue E-Mail-Adresse bestätigen`,
    html: layout(
      `Hallo ${name || ""},`.replace(" ,", ","),
      `<p>Du möchtest diese Adresse für dein Kabinenwart-Konto verwenden. Gib dazu im Profil diesen Code ein:</p>` +
        `<p style="font-size:28px;font-weight:700;letter-spacing:6px">${escapeHtml(code)}</p>` +
        `<p style="color:#777">Der Code gilt ${minutes} Minuten. Warst du das nicht, kannst du diese E-Mail einfach ignorieren.</p>`,
      "",
      "",
      false,
    ),
  };
}

/** To the OLD address after the change – in case somebody else did it. */
function emailChangedMail({ name, newEmail }) {
  return {
    subject: "Deine E-Mail-Adresse bei Kabinenwart wurde geändert",
    html: layout(
      `Hallo ${name || ""},`.replace(" ,", ","),
      `<p>Dein Kabinenwart-Konto verwendet ab jetzt die Adresse <b>${escapeHtml(newEmail)}</b>. Anmelde-Codes und alle Benachrichtigungen gehen dorthin.</p>` +
        `<p>Warst du das nicht? Dann sag bitte sofort deinem Trainer Bescheid.</p>`,
      "",
      "",
      false,
    ),
  };
}

/** Registration with an address that already has an account (e.g. in the other team). */
function joinHintMail({ name, teamName, link }) {
  return {
    subject: `Beitritt zu ${teamName}`,
    html: layout(
      `Hallo ${name || ""},`.replace(" ,", ","),
      `<p>Für deine E-Mail-Adresse gibt es schon ein Kabinenwart-Konto. Du brauchst kein zweites: Melde dich über den Button an – danach trittst du <b>${escapeHtml(teamName)}</b> mit deinem bestehenden Konto bei und kannst zwischen deinen Teams wechseln.</p>`,
      link,
      "Anmelden und beitreten",
      false,
    ),
  };
}

module.exports = { REMIND_HOURS, remindNow, voteReminders, voteMail, penaltyMail, votePush, penaltyPush, requestMail, requestPush, emailCodeMail, emailChangedMail, joinHintMail, when, day, escapeHtml };
