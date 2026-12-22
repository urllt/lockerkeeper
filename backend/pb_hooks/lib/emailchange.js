/**
 * Changing the own e-mail address with a code sent to the new address (see the migration
 * 1767600000_email_change.js). Used by pb_hooks/emailchange.pb.js.
 */
const VALID_MINUTES = 15;
const MAX_ATTEMPTS = 5;

const hash = (userId, code) => $security.sha256(`${userId}:${code}`);
const normalize = (email) => String(email || "").trim().toLowerCase();
const isEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 200;

function inUse(app, email, userId) {
  try {
    return app.findAuthRecordByEmail("users", email).id !== userId;
  } catch (_) {
    return false;
  }
}

/** Step 1: checks the new address and sends a code to it. */
function request(app, user, rawEmail) {
  const email = normalize(rawEmail);
  if (!isEmail(email)) throw new BadRequestError("Bitte gib eine gültige E-Mail-Adresse an.");
  if (email === normalize(user.getString("email"))) throw new BadRequestError("Das ist schon deine E-Mail-Adresse.");
  if (inUse(app, email, user.id)) throw new BadRequestError("Diese E-Mail-Adresse wird schon von einem anderen Konto verwendet.");

  const code = $security.randomStringWithAlphabet(6, "0123456789");
  const col = app.findCollectionByNameOrId("email_changes");
  const old = app.findRecordsByFilter("email_changes", "user = {:u}", "", 1, 0, { u: user.id });
  const r = old.length ? old[0] : new Record(col);
  r.set("user", user.id);
  r.set("email", email);
  r.set("code_hash", hash(user.id, code));
  r.set("expires", new Date(Date.now() + VALID_MINUTES * 60000).toISOString().replace("T", " "));
  r.set("attempts", 0);
  app.save(r);

  const sent = require(`${__hooks}/lib/notify-run.js`).sendEmailCode(app, email, user.getString("name"), code, VALID_MINUTES);
  if (!sent) throw new BadRequestError("Die E-Mail mit dem Code konnte nicht verschickt werden. Bitte versuche es später noch einmal.");
  return email;
}

/** Step 2: the code from the mail – then the new address counts everywhere. Returns the old one. */
function confirm(app, user, rawCode) {
  const code = String(rawCode || "").replace(/\D/g, "");
  const found = app.findRecordsByFilter("email_changes", "user = {:u}", "", 1, 0, { u: user.id });
  if (!found.length) throw new BadRequestError("Es wartet keine Änderung. Bitte fordere zuerst einen Code an.");
  const pending = found[0];
  if (new Date(pending.getString("expires").replace(" ", "T")).getTime() < Date.now()) {
    app.delete(pending);
    throw new BadRequestError("Der Code ist abgelaufen. Bitte fordere einen neuen an.");
  }
  if (pending.getString("code_hash") !== hash(user.id, code)) {
    const attempts = pending.getInt("attempts") + 1;
    if (attempts >= MAX_ATTEMPTS) {
      app.delete(pending);
      throw new BadRequestError("Zu viele falsche Versuche. Bitte fordere einen neuen Code an.");
    }
    pending.set("attempts", attempts);
    app.save(pending);
    throw new BadRequestError("Der Code ist falsch.");
  }
  const email = pending.getString("email");
  if (inUse(app, email, user.id)) {
    app.delete(pending);
    throw new BadRequestError("Diese E-Mail-Adresse wird inzwischen von einem anderen Konto verwendet.");
  }

  const oldEmail = user.getString("email");
  const fresh = app.findRecordById("users", user.id);
  fresh.setEmail(email);
  fresh.setVerified(true);
  app.save(fresh); // memberships follow (accounts.pb.js), all notifications use the new address
  app.delete(pending);

  // Tell the old address (in case somebody else did it) and note it in the teams' change logs.
  require(`${__hooks}/lib/notify-run.js`).sendEmailChanged(app, oldEmail, fresh.getString("name"), email);
  const acc = require(`${__hooks}/lib/accounts.js`);
  for (const m of app.findRecordsByFilter("memberships", `user = {:u} && status = "approved"`, "", 0, 0, { u: user.id })) {
    acc.logEntry(app, {
      team: m.getString("team"), actor: user.id, actor_name: acc.accountName(fresh), action: "update", collection: "users", record_id: user.id,
      summary: `E-Mail-Adresse geändert: ${acc.accountName(fresh)}`,
    });
  }
  return { record: fresh, oldEmail };
}

module.exports = { request, confirm, VALID_MINUTES };
