# 🤾 team-duty

Who has washed the jerseys? A small duty checklist for a handball team, designed to grow
into more team features later (attendance, fines, team cash …).

- **Duty checklist** like the team's spreadsheet: rows = members, columns = duty × round
  (*Leibchen 1, Leibchen 2, Trikots 1 …*). Coach or treasurer tick who has washed (any number of
  boxes in a row), all rounds are always shown. Players can be excluded from single duties (empty
  cell). Above the table: who is still open in the current round. No automatic suggestions.
- **Member roles** (any combination per person): player, inactive (name shown faded, doesn't
  count), coach, support staff, treasurer. Lists are sorted players → inactive → coaches/staff/
  treasurer, each alphabetically.
- **Players & parents** open a secret team link, no login needed: checklist (read-only) with
  "I am …" highlighting, upcoming events, calendar subscription, WhatsApp sharing.
- **Coach & treasurer** log in (button top right, profile menu with their details) to tick boxes,
  start new rounds, manage events, members, roles and settings.
- **Team fund** ("Kasse", only for coach and treasurer logins): balance, income, expenses and
  open amounts at the top; sub-tabs *Buchungen* (every payment in/out, CSV export), *Strafen*
  (fines from the catalogue, mark as paid / done), *Strafenkatalog* (every fine with its amount,
  plus non-monetary fines like "Kuchen mitbringen") and *Beiträge* (contribution list like the
  duty list – tick = paid). Paying a fine or contribution books it automatically.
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
| Visitor | Link `https://…/t/<team-key>` | Read checklist (no ticking), member names, events of that team |
| Staff (`users`, role `coach`/`treasurer`) | E-mail + password at `/admin` | Manage everything of **their own team** incl. the team fund, read its change log, edit own profile |
| Superuser | PocketBase dashboard `/_/` | Create teams & staff accounts, backups |

The key is sent as the `X-Team-Key` header and checked by PocketBase **access rules in the
database**, so the frontend can't accidentally leak data. Without the key, the API returns nothing.
If a link leaks, the coach can generate a new one in *Einstellungen*.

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
```

`test:e2e` creates two temporary teams, checks that public visitors and other teams can't see or
change anything they shouldn't (including the change log), and deletes them again. CI runs all
of this on every push.

### Start over with fresh demo data

The seed script only fills an empty team. To reset a local Docker installation:

```bash
docker compose down && rm -rf pb_data && docker compose up -d --build
```

Then create the superuser again and run the seed script.

### Changing the database schema

Change collections in the dashboard (`/_/`) while running `dev-backend.sh`. PocketBase then
writes a new migration file to `backend/pb_migrations` automatically. Commit it. Or write
migrations by hand like `1764460000_init_schema.js`.

## Deployment on a Synology NAS

1. **Container Manager** (Package Center) must be installed. Works on Intel/AMD and ARM64 models.
2. Copy the repository to the NAS, e.g. `/volume1/docker/team-duty`
   (git clone via SSH, or download the ZIP from GitHub and upload it with File Station).
3. Container Manager → **Project** → *Create* → path `/volume1/docker/team-duty` →
   use the existing `docker-compose.yml` → build & start.
   (Or via SSH: `cd /volume1/docker/team-duty && sudo docker compose up -d --build`.)
4. Create the superuser:
   ```bash
   sudo docker exec -it team-duty /pb/pocketbase superuser upsert you@example.com 'strong-password' --dir=/pb/pb_data
   ```
5. Open `http://<nas-ip>:8090/_/` → collection **users** → *New record*: e-mail, password,
   `role` = coach or treasurer, `team` = your team, *verified* on. Repeat for the treasurer.
6. Log in at `http://<nas-ip>:8090/admin`, rename the team, add members and games, and share
   the team link.

### Reaching it from the internet: Cloudflare Tunnel

No open router ports, works with changing IPs and DS-Lite/CGNAT, free HTTPS.

1. Put your domain on Cloudflare (free plan).
2. Cloudflare dashboard → *Zero Trust* → *Networks* → *Tunnels* → create a tunnel (cloudflared).
   Copy the token.
3. *Public hostname*: e.g. `dienste.your-domain.de` → service `http://team-duty:8090`.
4. On the NAS: `cp .env.example .env`, paste the token, then start with the tunnel profile:
   ```bash
   sudo docker compose --profile tunnel up -d --build
   ```
5. Recommended: protect the dashboard and admin login with *Zero Trust → Access →
   Applications*, with an e-mail one-time PIN for the paths `/_/*` (and optionally `/admin*`).

### Updates & backups

- Update: `git pull` (or upload the new files), then *Project → Build* again /
  `docker compose up -d --build`. Migrations run automatically.
- Backup: the folder `pb_data/` contains everything. Include it in **Hyper Backup**, or use
  *Settings → Backups* in the PocketBase dashboard.

## Privacy (GDPR)

- Only first names or nicknames for members; the names are visible to everyone with the link.
- `noindex` and `robots.txt` keep search engines away. The link is unguessable (16 random characters).
- Get the team's OK (for minors: their parents') before publishing.
- If the site is publicly reachable in Germany, add an Impressum/Datenschutz page.

## Change log ("Protokoll")

`backend/pb_hooks/audit.pb.js` writes an entry to `audit_log` for every create/update/delete
made through the API (ticks, members and their roles, events, duties, team settings): who, when, a
readable summary and the changed fields (before → after). Staff can read their team's log
under *Protokoll* and filter by area, person or text. Nobody can edit or delete entries via the
API. To log a new collection (e.g. `fines`, `transactions`), add its name to the three hook
registrations in `audit.pb.js` and a label in `pb_hooks/lib/audit.js`.

## Roadmap ideas (SpielerPlus-like features)

The data model is built around **teams → members / events**, so these fit in naturally:

- [ ] Show players their own open fines/contributions (needs personal player links)
- [ ] Attendance (`attendance`: event, member, yes/no/maybe) – players confirm via the link
- [ ] Link a tick to an event ("washed after the game vs. TV X")
- [ ] Reminders (PocketBase `cronAdd` + SMTP)
- [ ] PWA manifest, so it can be installed on the home screen
- [ ] Multiple teams (already supported in the data model; needs a team switcher in the UI)
