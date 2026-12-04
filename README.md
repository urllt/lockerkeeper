# 🤾 lockerkeeper – Kabinenwart

*lockerkeeper* is the technical name; the German app shows **Kabinenwart**.

Who has washed the jerseys? A small duty checklist for a handball team, designed to grow
into more team features later (attendance, fines, team cash …).

- **Duty checklist** like the team's spreadsheet: rows = members, columns = duty × round
  (*Leibchen 1, Leibchen 2, Trikots 1 …*). Coach or treasurer tick who has washed (any number of
  boxes in a row), all rounds are always shown. Players can be excluded from single duties (empty
  cell). Above the table: who is still open in the current round. No automatic suggestions.
  Coach and treasurer add, rename, sort and delete duty columns at the bottom of the *Dienste* tab.
- **Member roles** (any combination per person): player, inactive (name shown faded, doesn't
  count), coach, support staff, treasurer. Lists are sorted players → inactive → coaches/staff/
  treasurer, each alphabetically.
- **Players & parents** open a secret team link, no login needed: checklist (read-only) with
  "I am …" highlighting, upcoming events, calendar subscription, WhatsApp sharing.
- **Coach & treasurer** log in (button top right, profile menu with their details) to tick boxes,
  start new rounds; the coach also manages events, members, roles and settings.
- **Fines by minutes late** (Kasse → Strafenkatalog): a fine can be "5 € per started 5 minutes";
  when giving it, enter the minutes and the amount is calculated. The amount per block is fixed by
  the catalogue entry (e.g. a separate entry for match days with a higher rate).
- **Open contributions and fines on the team link** (setting *Offene Beiträge und Strafen zeigen*):
  the team link (no login) gets a tab *Kasse* with what everybody still has to pay, the contribution
  list and the open fines. Balance, bookings and who booked them stay private.
- **Team fund** ("Kasse", only for coach and treasurer logins): balance, income, expenses and
  open amounts at the top; sub-tabs *Buchungen* (every payment in/out, CSV export), *Strafen*
  (fines from the catalogue, mark as paid / done), *Strafenkatalog* (every fine with its amount,
  plus non-monetary fines like "Kuchen mitbringen") and *Beiträge* (contribution list like the
  duty list – tick = paid). Paying a fine or contribution books it automatically.
- **Accounts**: everybody can register via the team invite link; a coach approves new accounts
  and sets permissions (player / treasurer / coach). Login with a 6-digit code by e-mail (or a
  password); sessions last 90 days and renew on every visit, so regular users stay logged in.
  Players see duties, events and the whole team fund (read-only) plus "Meine Übersicht".
- **Events** (Termine): meeting time, begin, optional end, notes, response deadline with countdown,
  weekly / bi-weekly series ("only this one" or "this and all following" when editing/deleting),
  list or month calendar. Everybody answers 👍 / ❓ / 👎 – a reason is required for ❓ and 👎 and
  only visible to the person, Trainer and Betreuer (not when the coach answers for somebody else).
  After the deadline only the coach can change answers (enforced by the server,
  `POST /api/lockerkeeper/attendance`). Only the coach creates, changes and deletes events; the end
  must be after the begin. Every event has one place / address line (shown as a map link; in the
  calendar export as location plus a clickable map link). Answers are shown as a table with a coloured heading row per answer.
- **Default answer** per event: *everybody in* (opt-out) or *everybody out* (opt-in) – members
  without an own answer count as 👍 or 👎 (marked "automatisch") until they answer otherwise. In
  *Einstellungen* the coach sets the preset for new trainings; for an existing series use "this and
  all following".
- **Wrong input** (meeting after begin, end before begin, absence "to" before "from", overlaps …)
  is shown the same way in every form – a red note under the fields with the same wording the
  server uses.
- **Game schedule import from handball.net** (*Einstellungen*, coach only): paste the team link
  (`https://www.handball.net/team/<id>`). The server reads the official calendar feed of the team
  (`https://www.handball.net/kalender/team/<id>.ics`) every 6 hours (and on "Jetzt aktualisieren")
  and creates / updates the upcoming games as events: "Heimspiel gegen …" / "Auswärts bei …", hall
  with address, league and game number with a link to the game. Rules for all imported games:
  response deadline (fixed weekday + time before the game, e.g. Wednesday 20:00, or hours before),
  meeting time for home games (minutes before the throw-off) and the default answer. Moved games
  and changed halls are updated; fields the coach changed by hand are left alone; games that
  disappear from the schedule are kept and marked. Past games are never touched.
- **Inactive players** automatically answer 👎 with the reason "Inaktiv" for every upcoming event
  (also new ones). When the coach removes the *Inaktiv* tick, all their upcoming answers are reset;
  past events stay as they are.
- **Tasks at events** (e.g. *Thekendienst*, *Kasse*): the coach adds them to an event (several at
  once, earlier names are suggested) and assigns anybody; players take an open task themselves or give
  their own back until the event starts. Shown on the public team link and in the calendar feed.
- **Absences & injuries** (Termine tab → *Abwesenheiten*): away / injured / sick / other, from–to
  (whole days) and an optional note. Each member enters their own, the coach for anybody; only the
  person and the coach can change or delete them; everybody in the team (logged in) sees them.
  Overlapping absences of the same person are rejected. An absence entered while inactive applies
  again as soon as the person is active. Upcoming events in the
  period get 👎 automatically with the kind as reason (e.g. "Verletzt: Bänderriss"); changing or
  deleting an absence updates those answers, past events stay untouched.
- **Public link** shows first name + initial only ("Max M."); logged-in team members see full names.
- **Calendar subscription** (iCal): every event incl. meeting time, end and deadline in the phone /
  computer calendar – needs the app to be reachable from the internet (see Cloudflare Tunnel).
- **Light / dark mode** switch in the top bar (stored in the browser, default follows the device).
- **Change log** ("Protokoll"): every tick and every change, with who did it and when – written by
  the server, nobody can edit it. Ready for fines and team cash later.

The UI is in German (it's for a German team); code and docs are in English.

## Tech stack

| Part | Tech | Why |
|------|------|-----|
| Backend | [PocketBase](https://pocketbase.io) 0.40 (single binary, SQLite) | Database, login, admin UI and API in one ~30 MB process – perfect for a NAS |
| Server logic | `backend/pb_hooks` (JavaScript) | Change log + iCal feed of events |
| Schema & access rules | `backend/pb_migrations` | Versioned, applied automatically on start |
| Frontend | SvelteKit (static SPA) | Built into `pb_public`, served by PocketBase |
| Deployment | Docker / Docker Compose (+ optional Cloudflare Tunnel) | Runs on Synology Container Manager |

```
backend/
  pb_migrations/   database schema + access rules
  pb_hooks/        calendar endpoint (main.pb.js), change log (audit.pb.js), pure logic (lib/)
  tests/           unit tests for change log texts + calendar
web/src/lib/       checklist logic (+ tests), API client, components
web/               SvelteKit frontend
scripts/           dev backend, demo data, end-to-end checks
Dockerfile, docker-compose.yml
```

## Access model

| Who | How | Can do |
|-----|-----|--------|
| Visitor | Link `https://…/t/<team-key>` | Read checklist (no ticking), member names as "Max M.", events of that team (+ open contributions and fines, if switched on) |
| Player account | Registered via invite link, approved by a coach | Read duties, events, members with roles and the **whole team fund**; own profile; delete own account |
| Treasurer (member role *Kassenwart*) | Same login | + tick duties, rounds, duty columns, exemptions, team fund, change log – **not** events, members or team settings |
| Coach (member role *Trainer*) | Same login | Everything of the own team: members, roles, accounts, invite link, settings – like an admin, while being part of the team list |

**Permissions come only from the role ticks** of the member a login is linked to – every
access rule on the server reads them directly (`@request.auth.member.roles`), there is no
separate permission field. *Trainer* tick → admin, *Kassenwart* tick → duties (incl. duty columns), team
fund and change log, otherwise view only. A login without a linked name can only view. A coach can't
remove their own Trainer tick (no lock-out) and can link their own login to a name in
*Mitglieder* (that name gets the Trainer tick). The **first login** the administrator creates for
a team automatically gets an entry in the member list with the Trainer tick.

The key is sent as the `X-Team-Key` header and checked by PocketBase **access rules in the
database**, so the frontend can't accidentally leak data. Without the key, the API returns nothing.
If a link leaks, the coach can generate a new one in *Einstellungen*.

The current rules of every collection are listed in [`backend/RULES.md`](backend/RULES.md)
(generated by `npm run rules`; CI fails if it doesn't match the migrations). What access rules
can't express – single fields – is done in `backend/pb_hooks/privacy.pb.js`:

- The team link only gets "Max M." – also inside expanded relations – and can't search or sort
  by full names (that would reveal them letter by letter).
- Absences: the whole team sees who is away when; the kind (*Verletzt*, *Krank*) and the note are
  health data and only reach the person, the Trainer and the Betreuer. Others can't search for them.
- Realtime subscriptions are off (the app doesn't use them; their filters would bypass the above).

## Local development

Requirements: Node.js 22+, macOS or Linux (Windows: WSL).

```bash
cd web && npm install && cd ..
```

Terminal 1 – backend (downloads PocketBase on first run, serves on :8090):

```bash
./scripts/dev-backend.sh
```

Create a superuser once (or use the link that's printed in terminal 1):

```bash
.pocketbase/pocketbase superuser upsert admin@example.com 'choose-a-password' --dir=backend/pb_data --migrationsDir=backend/pb_migrations
```

Optional – demo data (the team's spreadsheet: 12 players, 2 rounds each, plus one inactive
player, a coach, a support staff member and a team fund with fines and contributions) and a
staff login
`coach@example.com` / `coach-demo-123`:

```bash
PB_ADMIN_EMAIL=admin@example.com PB_ADMIN_PASSWORD='choose-a-password' npm run seed
```

Terminal 2 – frontend with hot reload on http://localhost:5173 (proxies `/api` to PocketBase):

```bash
npm run dev
```

- Public page: the link printed by the seed script, or *Einstellungen → Link für das Team*
- Admin: http://localhost:5173/admin
- PocketBase dashboard: http://127.0.0.1:8090/_/

### Tests

```bash
npm test          # unit tests: checklist logic, change log texts, calendar feed
npm run check     # TypeScript/Svelte check
PB_ADMIN_EMAIL=… PB_ADMIN_PASSWORD=… npm run test:e2e   # access rules against a running backend
PB_ADMIN_EMAIL=… PB_ADMIN_PASSWORD=… npm run rules      # rewrite backend/RULES.md (fresh database)
```

`test:e2e` creates two temporary teams, checks that public visitors and other teams can't see or
change anything they shouldn't (including the change log), and deletes them again. CI runs all
of this on every push.

### Start over with fresh demo data

The seed script only fills an empty team, and only on `localhost` – it creates a login whose
password is printed in this README, so **never run it against the NAS**. To reset a local Docker
installation:

```bash
docker compose down && rm -rf pb_data && docker compose up -d --build
```

Then create the superuser again and run the seed script.

### Changing the database schema

Change collections in the dashboard (`/_/`) while running `dev-backend.sh`. PocketBase then
writes a new migration file to `backend/pb_migrations` automatically. Commit it. Or write
migrations by hand like `1764460000_init_schema.js`.

Migrations only go forward (no down functions): to undo a change, write a new migration; to go
back to an earlier state, restore a backup of `pb_data`. After changing access rules, run
`npm run rules` against a fresh database and commit `backend/RULES.md`.

## Deployment on a Synology NAS

1. **Container Manager** (Package Center) must be installed. Works on Intel/AMD and ARM64 models.
2. Copy the repository to the NAS, e.g. `/volume1/docker/lockerkeeper`
   (git clone via SSH, or download the ZIP from GitHub and upload it with File Station).
   The empty folder `pb_data/` (database) comes with the repository – Synology doesn't create
   bind-mount folders itself ("Bind mount failed: … pb_data does not exist").
3. Container Manager → **Project** → *Create* → path `/volume1/docker/lockerkeeper` →
   use the existing `docker-compose.yml` → build & start.
   (Or via SSH: `cd /volume1/docker/lockerkeeper && sudo docker compose up -d --build`.)
   The app only listens on the NAS itself (see [Home network access](#home-network-access)):
   for steps 5–6 either set up the tunnel first, or open it in the home network temporarily.
4. Create the superuser – with a long random password, it can change everything:
   ```bash
   sudo docker exec -it -u pocketbase lockerkeeper /pb/pocketbase superuser upsert you@example.com 'strong-password' --dir=/pb/pb_data
   ```
   (`-u pocketbase`: the app runs as this user, not as root.)
5. Open `http://<nas-ip>:8090/_/` → collection **users** → *New record*: e-mail, password, name,
   `team` = your team, *verified* on. This first login automatically appears in the member list
   with the **Trainer** tick (= admin). Everybody else registers via the invite link.
6. Log in at `http://<nas-ip>:8090/admin`, rename the team, add members and games, and share
   the team link.

### Reaching it from the internet: Cloudflare Tunnel

No open router ports, works with changing IPs and DS-Lite/CGNAT, free HTTPS.

1. Put your domain on Cloudflare (free plan).
2. Cloudflare dashboard → *Zero Trust* → *Networks* → *Tunnels* → create a tunnel (cloudflared).
   Copy the token.
3. *Public hostname*: e.g. `dienste.your-domain.de` → service `http://lockerkeeper:8090`.
4. On the NAS: `cp .env.example .env`, paste the token, then start with the tunnel profile:
   ```bash
   sudo docker compose --profile tunnel up -d --build
   ```
5. **Protect the database dashboard**: *Zero Trust → Access → Applications* → self-hosted, your
   hostname with the path `_/*`, policy: e-mail one-time PIN for your own address only. Whoever
   gets into `/_/` can read and change everything. Don't protect `/admin` this way – that's where
   the players log in.

### Home network access

By default the app is **only reachable through the tunnel** (port 8090 is bound to the NAS
itself). Reason: behind the tunnel the app takes the visitor's IP from the `CF-Connecting-IP`
header for its login limits. Cloudflare always sets that header, but anybody who could reach
port 8090 directly – e.g. a guest in your Wi-Fi – could fake it with every request and so guess
passwords and login codes without limit.

If you want `http://<nas-ip>:8090` anyway (e.g. for the first setup), add to `.env`:

```bash
BIND_ADDRESS=0.0.0.0
```

and restart (`docker compose up -d`). Remove it again afterwards. Without Cloudflare at all,
also remove the header in the dashboard (*Settings → Application → Trusted proxy*).

### Container hardening

The container runs PocketBase as the unprivileged user `pocketbase` (a start script hands
`pb_data` to it – older installations ran as root), with a read-only file system except
`pb_data`, no extra privileges and almost no capabilities. The PocketBase download is checked
against its SHA-256 checksum, and the cloudflared version is pinned. The container doesn't get
the Docker socket or any other host folder.

### Updates & backups

- Update: `git pull` (or upload the new files), then *Project → Build* again /
  `docker compose up -d --build`. Migrations run automatically. Commands inside the container
  with `docker exec -u pocketbase …` (as root, new database files would belong to root).
- Backup: the folder `pb_data/` contains everything. Include it in **Hyper Backup**, or use
  *Settings → Backups* in the PocketBase dashboard.

## Privacy (GDPR)

- The team link only shows first name + initial ("Max M."); full names only for logged-in members.
- Injuries and illnesses (kind and note of an absence, reasons for a "no") only reach the person,
  the Trainer and the Betreuer (Art. 9 GDPR: health data).
- Content-Security-Policy: the pages only load scripts and data from the app itself.
- `noindex` and `robots.txt` keep search engines away. The link is unguessable (16 random characters).
- Get the team's OK (for minors: their parents') before publishing.
- If the site is publicly reachable in Germany, add an Impressum/Datenschutz page.

## Accounts & e-mail

### How it works

1. Coach: *Mitglieder* → copy the **Einladungslink** and post it in the team chat.
2. Players open it, pick their name and enter their e-mail.
   The account is **pending** – it can't log in yet.
3. Coach: *Mitglieder* → **Anfragen** → check the name link → *Freigeben*.
4. Players log in at `/admin` with a 6-digit code sent by e-mail. The session lasts 90 days and
   is renewed on every visit.

Security measures (all enforced on the server, see `backend/RULES.md`
and `backend/pb_hooks/accounts.pb.js`; `npm run test:e2e` checks them):

- Only **approved** accounts get any data; pending accounts can't log in at all.
- Permissions come only from the role ticks, which only a coach can set; nobody can raise their own
  rights. A coach can't remove their own Trainer role, change other people's e-mail or
  password, or move accounts to another team. The treasurer can't change members or settings.
- Registration doesn't reveal whether an e-mail is already registered.
- Rate limits on login, code requests and registration. Behind Cloudflare the real visitor IP
  (`CF-Connecting-IP`) is used – that's why port 8090 isn't opened to the network by default
  (see [Home network access](#home-network-access)).
- A self-registration can't pick a name with the Trainer, Kassenwart or Betreuer tick; those
  names aren't offered on the invite page. The coach links them.
- The invite key is a hidden field – only the coach can read it via `/api/lockerkeeper/invite-key`.

### Sending e-mails for free

The login codes need an e-mail account the app can send from (SMTP). Two free options:

**A) Gmail (easiest)** – create a new Gmail account for the team (e.g. `myteam.app@gmail.com`):

1. Google account → *Security* → turn on **2-Step Verification**.
2. Google account → search for **App passwords** → create one named "Team-App" → copy the
   16-character password.
3. PocketBase dashboard `/_/` → *Settings* → *Mail settings*:
   - Sender name: `Kabinenwart`, sender address: the Gmail address
   - *Use SMTP mail server*: on · Host `smtp.gmail.com` · Port `587` · TLS: off (STARTTLS is used)
   - Username: the Gmail address · Password: the app password
4. *Send test email* to yourself.

Gmail allows a few hundred e-mails per day – plenty for a team.

**B) Brevo (free plan, 300 e-mails/day)** – good once you have your own domain:
create an account at brevo.com, verify your sender address, then use Host `smtp-relay.brevo.com`,
Port `587`, and the SMTP login + SMTP key from *Brevo → SMTP & API*.

Also set *Settings → Application → Application URL* to your public address
(e.g. `https://dienste.your-domain.de`).

Without e-mail settings, people can still log in with a password that the administrator sets
in the dashboard (`users` collection).

## Change log ("Protokoll")

`backend/pb_hooks/audit.pb.js` writes an entry to `audit_log` for every create/update/delete
made through the API (ticks, members and their roles, events, duties, team settings): who, when, a
readable summary and the changed fields (before → after). Staff can read their team's log
under *Protokoll* and filter by area, person or text. Nobody can edit or delete entries via the
API. To log a new collection (e.g. `fines`, `transactions`), add its name to the three hook
registrations in `audit.pb.js` and a label in `pb_hooks/lib/audit.js`.

## Roadmap ideas (SpielerPlus-like features)

The data model is built around **teams → members / events**, so these fit in naturally:

- [ ] Link a tick to an event ("washed after the game vs. TV X")
- [ ] Reminders (PocketBase `cronAdd` + SMTP)
- [ ] PWA manifest, so it can be installed on the home screen
- [ ] Multiple teams (already supported in the data model; needs a team switcher in the UI)
