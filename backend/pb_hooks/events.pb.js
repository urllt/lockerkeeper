/// <reference path="../pb_data/types.d.ts" />

/**
 * Events: answering (attendance) and creating / changing / deleting series in one request.
 * Handlers run in separate JS runtimes, so helpers are required inside each handler.
 */

/**
 * POST /api/team-duty/attendance
 * Body: { event, member?, status: "yes"|"maybe"|"no", reason? }
 * member defaults to the own linked member. Coaches may answer for anybody, also after the deadline.
 */
routerAdd(
  "POST",
  "/api/team-duty/attendance",
  (e) => {
    const { checkAnswer, STATUS_LABEL } = require(`${__hooks}/lib/attendance.js`);
    const acc = require(`${__hooks}/lib/accounts.js`);
    const auth = e.auth;
    if (!auth || auth.collection().name !== "users" || auth.getString("status") !== "approved") {
      throw new ForbiddenError("Bitte melde dich an.");
    }
    const body = e.requestInfo().body || {};
    const teamId = auth.getString("team");

    let event;
    try {
      event = e.app.findRecordById("events", String(body.event || ""));
    } catch (_) {
      throw new NotFoundError("Termin nicht gefunden.");
    }
    if (event.getString("team") !== teamId) throw new NotFoundError("Termin nicht gefunden.");

    const ownMember = auth.getString("member");
    const memberId = String(body.member || ownMember || "");
    if (!memberId) throw new BadRequestError("Dein Login ist noch mit keinem Namen in der Mitgliederliste verknüpft.");
    let member;
    try {
      member = e.app.findRecordById("members", memberId);
    } catch (_) {
      throw new NotFoundError("Mitglied nicht gefunden.");
    }
    if (member.getString("team") !== teamId) throw new NotFoundError("Mitglied nicht gefunden.");

    const isCoach = acc.rolesOfAccount(e.app, auth).indexOf("coach") >= 0;
    const status = String(body.status || "");
    const reason = String(body.reason || "").trim();
    const error = checkAnswer({
      status,
      reason,
      isCoach,
      isSelf: memberId === ownMember,
      now: Date.now(),
      deadline: event.getString("deadline"),
      start: event.getString("start"),
    });
    if (error) throw new BadRequestError(error);

    const actorName = auth.getString("name") || auth.getString("email");
    e.app.runInTransaction((tx) => {
      const filter = "event = {:e} && member = {:m}";
      const params = { e: event.id, m: memberId };
      const found = tx.findRecordsByFilter("attendance", filter, "", 1, 0, params);
      const rec = found.length ? found[0] : new Record(tx.findCollectionByNameOrId("attendance"));
      rec.set("team", teamId);
      rec.set("event", event.id);
      rec.set("member", memberId);
      rec.set("status", status);
      rec.set("answered_by", actorName);
      tx.save(rec);

      const foundReason = tx.findRecordsByFilter("attendance_reasons", filter, "", 1, 0, params);
      if (reason) {
        const r = foundReason.length ? foundReason[0] : new Record(tx.findCollectionByNameOrId("attendance_reasons"));
        r.set("team", teamId);
        r.set("event", event.id);
        r.set("member", memberId);
        r.set("reason", reason);
        tx.save(r);
      } else if (foundReason.length) {
        tx.delete(foundReason[0]);
      }
    });

    // Change log (without the reason – that one is only for Trainer and Betreuer).
    const start = new Date(event.getString("start").replace(" ", "T"));
    const day = `${String(start.getDate()).padStart(2, "0")}.${String(start.getMonth() + 1).padStart(2, "0")}.`;
    acc.logEntry(e.app, {
      team: teamId,
      actor: auth.id,
      actor_name: actorName,
      action: "update",
      collection: "attendance",
      record_id: event.id,
      summary: `${STATUS_LABEL[status]}: ${member.getString("name")} – ${event.getString("title")} (${day})` +
        (memberId !== ownMember ? " · vom Trainer eingetragen" : ""),
    });
    return e.json(200, { ok: true });
  },
  $apis.requireAuth("users"),
);

/**
 * POST /api/team-duty/events/bulk
 * Body: { create?: Event[], update?: {id, ...fields}[], delete?: string[], label?: string }
 * Creates / changes / deletes several events at once (series) – coach or treasurer only.
 */
routerAdd(
  "POST",
  "/api/team-duty/events/bulk",
  (e) => {
    const acc = require(`${__hooks}/lib/accounts.js`);
    const auth = e.auth;
    const roles = auth ? acc.rolesOfAccount(e.app, auth) : [];
    if (!auth || auth.getString("status") !== "approved" || (roles.indexOf("coach") < 0 && roles.indexOf("treasurer") < 0)) {
      throw new ForbiddenError("Nur Trainer und Kassenwart können Termine bearbeiten.");
    }
    const teamId = auth.getString("team");
    const body = e.requestInfo().body || {};
    const create = Array.isArray(body.create) ? body.create : [];
    const update = Array.isArray(body.update) ? body.update : [];
    const remove = Array.isArray(body.delete) ? body.delete : [];
    if (create.length + update.length + remove.length > 400) throw new BadRequestError("Zu viele Termine auf einmal.");

    const FIELDS = ["title", "kind", "start", "meet", "end", "deadline", "location", "home", "notes", "series"];
    const apply = (rec, data) => {
      for (const f of FIELDS) if (data[f] !== undefined) rec.set(f, data[f]);
    };
    const own = (tx, id) => {
      const rec = tx.findRecordById("events", String(id));
      if (rec.getString("team") !== teamId) throw new NotFoundError("Termin nicht gefunden.");
      return rec;
    };

    e.app.runInTransaction((tx) => {
      const col = tx.findCollectionByNameOrId("events");
      for (const data of create) {
        const rec = new Record(col);
        apply(rec, data);
        rec.set("team", teamId);
        tx.save(rec);
      }
      for (const data of update) {
        const rec = own(tx, data.id);
        apply(rec, data);
        tx.save(rec);
      }
      for (const id of remove) tx.delete(own(tx, id));
    });

    const parts = [];
    if (create.length) parts.push(`${create.length} angelegt`);
    if (update.length) parts.push(`${update.length} geändert`);
    if (remove.length) parts.push(`${remove.length} gelöscht`);
    acc.logEntry(e.app, {
      team: teamId,
      actor: auth.id,
      actor_name: auth.getString("name") || auth.getString("email"),
      action: remove.length && !create.length && !update.length ? "delete" : create.length && !update.length ? "create" : "update",
      collection: "events",
      summary: `${String(body.label || "Termine")}: ${parts.join(", ")}`,
    });
    return e.json(200, { created: create.length, updated: update.length, deleted: remove.length });
  },
  $apis.requireAuth("users"),
);
