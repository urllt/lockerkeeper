# 🤾 lockerkeeper – Kabinenwart

Team app for a handball team: duties (who washes the jerseys?), events with answers, team fund
and change log. Self-hosted with PocketBase + SvelteKit, runs on a Synology NAS. The UI is German
(*Kabinenwart*); code and docs are English.

## Features

- **Dienste** – duty checklist (members × duty rounds); *Merkliste* duties only show who is on
  the list (e.g. *Bier offen*).
- **Termine** – events with meeting time, deadline, series, default answer, 👍/❓/👎 with reasons,
  tasks (*Thekendienst*), guest players (added by the Trainer, e.g. from the youth team),
  absences/injuries, list or calendar, iCal subscription, game import from handball.net.
- **Kasse** – bookings, fines (catalogue, also per minutes late or non-monetary), contributions,
  *Meine Übersicht*.
- **Mitglieder & Konten** – roles per member (player, inactive, Trainer, Betreuer, Kassenwart),
  registration via invite link, approval by the coach, login with an e-mail code or an own
  password (set under *Profil bearbeiten*). The own e-mail address can be changed in the profile
  (confirmed with a code sent to the new address; the old one gets a note).
- **Several teams, one account** – e.g. 1st and 2nd men's team: open the other team's invite link
  while logged in, that team's coach approves, then switch with the *Team* buttons (top of the
  page, profile panel, *Meine Teams* in the profile). Duties, fines and everything else stay in
  their team; rights come from the name the account has in each team (`memberships`).
- **Team link** (no login) – duties, events and, if switched on, the team fund, with short
  names ("Max M.").
- **Statistik** – participation per player (trainings / games, period, automatic answers
  included; events nobody answered are left out) and the fines overview (per person, most
  frequent fines, open amounts).
- **Protokoll** – every change with who and when, written by the server.
- **Notifications** by e-mail and push – reminder ~24 h before the answer deadline of a training
  or game somebody hasn't answered yet (once per event), a message for every new fine, and for
  Trainer one for every new login request (so nobody waits for the approval). Each
  account chooses e-mail / push under *Profil bearbeiten*. Push works on Android and desktop
  browsers and on iPhone/iPad only in the app added to the home screen (iOS 16.4+).

## Access

| Who | Can do |
|-----|--------|
| Team link `/team/<team-code>` | Read duties and events (+ team fund if switched on in *Einstellungen*) |
| Player login | Read everything of the own team (change log without accounts and absences), answer events, take tasks, own absences |
| *Kassenwart* tick | + duties and team fund |
| *Trainer* tick | Everything of the own team (members, events, settings) |

**Addresses** – one per view, in English: `/events` (`/calendar`, `/absences`), `/duties`,
`/members`, `/fund` (`/transactions`, `/penalties`, `/catalog`, `/contributions`),
`/stats` (`/penalties`), `/log`,
`/settings`, `/profile`, `/login`, `/join/<invite>`; team link `/team/<code>/events`,
`…/events/calendar`, `…/duties`, `…/fund/…` (`?preview` for staff). Old addresses (`/admin/…`,
`/t/<code>#…`) redirect.

Rights come only from the role ticks of the member a login is linked to – in the team the account
is working in right now (`users.team`, only changed by the server when switching). The rules are enforced
by PocketBase – the current ones are in [`backend/RULES.md`](backend/RULES.md) (generated,
checked in CI); field-level privacy (short names, health data) is in
`backend/pb_hooks/privacy.pb.js`.

## Project layout

```
backend/pb_migrations/   schema + access rules (applied on start, forward only)
backend/pb_hooks/        server logic (endpoints, change log, privacy); pure logic in lib/
backend/tests/           unit tests for the pure logic
push/server.mjs          push service: encrypts and sends Web Push (PocketBase can't)
web/                     SvelteKit SPA, built into pb_public and served by PocketBase
scripts/                 dev backend, demo data, end-to-end checks, rules snapshot
```

## Local development

Requires Node.js 22+.

```bash
npm --prefix web install
./scripts/dev-backend.sh   # PocketBase on :8090 (downloaded on first run)
.pocketbase/pocketbase superuser upsert admin@example.com 'choose-a-password' --dir=backend/pb_data --migrationsDir=backend/pb_migrations
PB_ADMIN_EMAIL=admin@example.com PB_ADMIN_PASSWORD='choose-a-password' npm run seed   # demo data, localhost only
npm run dev                # frontend on http://localhost:5173
```

For push notifications also run `node push/server.mjs` (port 8095).

Demo login: `coach@example.com` / `coach-demo-123`. Schema changes: edit in the dashboard
(`/_/`) or write a migration in `backend/pb_migrations`; after changing access rules run
`npm run rules` against a fresh database and commit `backend/RULES.md`.

```bash
npm test           # unit tests
npm run check      # TypeScript / Svelte
PB_ADMIN_EMAIL=… PB_ADMIN_PASSWORD=… npm run test:e2e   # access rules against a running backend
```

## Deployment (Synology NAS)

1. Install **Container Manager**, copy the repository to `/volume1/docker/lockerkeeper`.
2. Container Manager → *Project* → *Create* with the existing `docker-compose.yml`
   (or `sudo docker compose up -d`). The NAS doesn't build anything: GitHub Actions builds the
   image after every change on `main` (only when all checks pass) and publishes it as
   `ghcr.io/urllt/lockerkeeper` for Intel/AMD and ARM models – the NAS only downloads it.
3. Create the superuser with a long random password:
   ```bash
   sudo docker exec -it -u pocketbase lockerkeeper /pb/pocketbase superuser upsert you@example.com 'long-random-password' --dir=/pb/pb_data
   ```
4. Dashboard `/_/` → *users* → new record with your team and *verified* on. The first login of a
   team automatically gets the Trainer tick; everybody else registers via the invite link.

**Updates:** wait until the GitHub Actions run of the merge is green (*publish*, a few minutes),
then run the DSM task (*Aufgabenplaner*, user root) – it only fetches the new version and calls
[`scripts/nas-update.sh`](scripts/nas-update.sh), which downloads the image, restarts the
containers, waits until the app is healthy and stops early (old version keeps running) if the NAS
has hanging disk accesses or the download fails:
```bash
cd /volume1/docker/lockerkeeper || exit 1
git -c safe.directory='*' fetch origin || exit 1
git -c safe.directory='*' reset --hard origin/main || exit 1
bash scripts/nas-update.sh
```
Migrations run automatically. The second container `lockerkeeper-push` sends the push
notifications (official Node image, no port to the outside); its key is created on first use and
kept in the database. Building on the NAS instead (slow, needs 1–2 GB of memory):
`docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build`.
Commands inside the container always with `docker exec -u pocketbase …`.
**Backups:** everything is in `pb_data/` – include it in Hyper Backup.

### Internet access: Cloudflare Tunnel

1. Domain on Cloudflare (free plan) → *Zero Trust → Networks → Tunnels* → create a tunnel,
   public hostname → `http://lockerkeeper:8090`.
2. `cp .env.example .env`, paste the token, start with `docker compose --profile tunnel up -d --build`.
3. *Zero Trust → Access*: protect the path `_/*` (database dashboard) with an e-mail PIN for
   yourself only. Don't protect anything else – players log in on the normal pages.

Port 8090 is bound to the NAS itself on purpose: the app trusts the `CF-Connecting-IP` header for
its login limits, which anybody on the network could fake. For the first setup in the home network
set `BIND_ADDRESS=0.0.0.0` in `.env` and remove it again afterwards.

The container runs as an unprivileged user with a read-only file system (except `pb_data`), no
extra privileges and checksum-verified PocketBase.

### E-mail (login codes)

Create a Gmail account for the team, turn on 2-Step Verification and create an **app password**.
Dashboard → *Settings → Mail settings*: SMTP `smtp.gmail.com`, port `587`, username = the Gmail
address, password = the app password. Also set *Settings → Application → Application URL* to the
public address (the links in the e-mails point there). Without e-mail, the administrator can set
passwords in the dashboard. Test the reminders by hand: `POST /api/lockerkeeper/reminders/run`
with a superuser token.

## Privacy

Team link with short names only, health data (kind of absence, reasons for "no") only for the
person, Trainer and Betreuer, `noindex`, strict Content-Security-Policy, unguessable team code.
Get the team's OK (for minors: the parents') before publishing; a public site in Germany needs an
Impressum/Datenschutz page.
