/// <reference path="../pb_data/types.d.ts" />

/**
 * Player accounts with self-registration.
 *
 * users (login accounts)
 *   role    permission: player | treasurer | coach   (only a coach changes it, never the person)
 *   status  pending | approved                         (new registrations wait for a coach)
 *   member  link to the member in the team list
 * teams.invite_key  secret for the team invite link (hidden: only the server reads it)
 *
 * Login: e-mail code (OTP) or password; sessions last 90 days and are renewed on every
 * visit, so regular users stay logged in.
 *
 * All access rules are rewritten so that only APPROVED accounts get access:
 *   - every approved account of the team can read team data incl. the whole team fund
 *   - coach + treasurer can change it; only the coach manages accounts
 *   - the public team link keeps read access to the duty list (not to the team fund)
 */
migrate(
  (app) => {
    // ---- Rule building blocks ------------------------------------------------------------
    const OK = `@request.auth.id != "" && @request.auth.collectionName = "users" && @request.auth.status = "approved"`;
    const STAFF_ROLE = `(@request.auth.role = "coach" || @request.auth.role = "treasurer")`;
    const member = (team) => `(${OK} && @request.auth.team = ${team})`;
    const staff = (team) => `(${member(team)} && ${STAFF_ROLE})`;
    const coach = (team) => `(${member(team)} && @request.auth.role = "coach")`;
    const key = (team) => `(@request.headers.x_team_key != "" && ${team}.public_key = @request.headers.x_team_key)`;
    const teamLock = ` && (@request.body.team:isset = false || @request.body.team = @request.auth.team)`;
    const sameTeam = (fields) =>
      fields
        .map((f) => ` && (@request.body.${f}:isset = false || @request.body.${f} = "" || @request.body.${f}.team = @request.auth.team)`)
        .join("");
    const staffCreate = (fields = []) => `${OK} && ${STAFF_ROLE} && @request.body.team = @request.auth.team${sameTeam(fields)}`;

    const setRules = (name, rules) => {
      const c = app.findCollectionByNameOrId(name);
      Object.assign(c, rules);
      app.save(c);
    };

    // ---- Teams: invite key -------------------------------------------------------------------
    const teams = app.findCollectionByNameOrId("teams");
    teams.fields.add(
      new TextField({
        name: "invite_key",
        hidden: true,
        min: 16,
        max: 64,
        pattern: "^[a-z0-9]+$",
        autogeneratePattern: "[a-z0-9]{24}",
      }),
    );
    app.save(teams);
    for (const t of app.findAllRecords("teams")) {
      t.set("invite_key", $security.randomStringWithAlphabet(24, "abcdefghijkmnpqrstuvwxyz23456789"));
      app.save(t);
    }
    setRules("teams", {
      listRule: `(${OK} && id = @request.auth.team) || (@request.headers.x_team_key != "" && public_key = @request.headers.x_team_key)`,
      viewRule: `(${OK} && id = @request.auth.team) || (@request.headers.x_team_key != "" && public_key = @request.headers.x_team_key)`,
      createRule: null,
      updateRule: `${OK} && id = @request.auth.team && ${STAFF_ROLE} && @request.body.invite_key:isset = false`,
      deleteRule: null,
    });

    // ---- Users: permission, status, member link, login settings -------------------------------
    const users = app.findCollectionByNameOrId("users");
    const role = users.fields.getByName("role");
    role.values = ["player", "treasurer", "coach"];
    users.fields.add(new SelectField({ name: "status", values: ["pending", "approved"], maxSelect: 1 }));
    users.fields.add(new RelationField({ name: "member", collectionId: app.findCollectionByNameOrId("members").id, maxSelect: 1 }));
    users.indexes = [...users.indexes, "CREATE UNIQUE INDEX idx_users_member ON users (member) WHERE member != ''"];

    users.otp.enabled = true;
    users.otp.duration = 600; // code valid for 10 minutes
    users.otp.length = 6;
    users.otp.emailTemplate.subject = "Dein Anmeldecode: {OTP}";
    users.otp.emailTemplate.body =
      "<p>Hallo,</p>" +
      "<p>dein Anmeldecode für {APP_NAME} lautet:</p>" +
      '<p style="font-size:24px;font-weight:bold;letter-spacing:4px">{OTP}</p>' +
      "<p>Der Code ist 10 Minuten gültig. Wenn du dich nicht anmelden wolltest, kannst du diese E-Mail ignorieren.</p>";
    users.authToken.duration = 90 * 24 * 3600; // stay logged in; renewed on every visit

    users.listRule = `id = @request.auth.id || ${coach("team")}`;
    users.viewRule = `id = @request.auth.id || ${coach("team")}`;
    users.createRule = null; // accounts are created by the registration endpoint or the superuser
    users.updateRule =
      // own profile: name, avatar, password – never permission, status, team or member
      `(id = @request.auth.id && @request.body.role:isset = false && @request.body.status:isset = false && ` +
      `@request.body.team:isset = false && @request.body.member:isset = false) || ` +
      // coach: approve, set permission, link member – only within the team, never their own account
      `(${coach("team")} && id != @request.auth.id && @request.body.team:isset = false && ` +
      `@request.body.email:isset = false && @request.body.password:isset = false && @request.body.verified:isset = false && ` +
      `(@request.body.member:isset = false || @request.body.member = "" || @request.body.member.team = @request.auth.team))`;
    users.deleteRule = `id = @request.auth.id || (${coach("team")} && id != @request.auth.id)`;
    users.manageRule = null;
    app.save(users);

    // Existing accounts were created by the administrator: approved, e-mail visible to the coach.
    for (const u of app.findAllRecords("users")) {
      u.set("status", "approved");
      u.set("emailVisibility", true);
      app.save(u);
    }

    // ---- Team data: readable by approved accounts and the public link --------------------------
    for (const [name, fields] of [
      ["members", []],
      ["duty_types", []],
      ["events", []],
      ["duty_checks", ["duty_type", "member"]],
    ]) {
      setRules(name, {
        listRule: `${member("team")} || ${key("team")}`,
        viewRule: `${member("team")} || ${key("team")}`,
        createRule: staffCreate(fields),
        updateRule: `${staff("team")}${teamLock}${sameTeam(fields)}`,
        deleteRule: staff("team"),
      });
    }

    // ---- Team fund: every approved account reads everything (transparency) ----------------------
    for (const [name, fields] of [
      ["penalty_types", []],
      ["penalties", ["member", "penalty_type"]],
      ["contributions", []],
      ["transactions", ["member", "penalty", "contribution"]],
    ]) {
      setRules(name, {
        listRule: member("team"),
        viewRule: member("team"),
        createRule: staffCreate(fields),
        updateRule: `${staff("team")}${teamLock}${sameTeam(fields)}`,
        deleteRule: staff("team"),
      });
    }

    // ---- Change log: coach + treasurer ----------------------------------------------------------
    setRules("audit_log", { listRule: staff("team"), viewRule: staff("team") });

    // ---- Protection against password guessing / spam -------------------------------------------
    const settings = app.settings();
    settings.meta.appName = "Kabinenwart";
    settings.rateLimits.enabled = true;
    settings.rateLimits.rules = [
      { label: "*:auth", audience: "", duration: 10, maxRequests: 5 },
      { label: "POST /api/collections/users/request-otp", audience: "", duration: 60, maxRequests: 3 },
      { label: "POST /api/lockerkeeper/register", audience: "", duration: 60, maxRequests: 5 },
      { label: "*:create", audience: "", duration: 5, maxRequests: 30 },
      { label: "/api/", audience: "", duration: 10, maxRequests: 300 },
    ];
    // Behind Cloudflare Tunnel all requests come from the tunnel container – use the visitor's IP.
    settings.trustedProxy.headers = ["CF-Connecting-IP"];
    app.save(settings);
  },
  (app) => {
    const users = app.findCollectionByNameOrId("users");
    users.fields.removeByName("status");
    users.fields.removeByName("member");
    users.indexes = users.indexes.filter((i) => !i.includes("idx_users_member"));
    users.otp.enabled = false;
    app.save(users);
    const teams = app.findCollectionByNameOrId("teams");
    teams.fields.removeByName("invite_key");
    app.save(teams);
    // Access rules are not restored (run the earlier migrations' rules manually if needed).
  },
);
