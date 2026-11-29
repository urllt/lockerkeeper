# 👕 team-duty

Who washes the jerseys next? A small duty planner for a handball team, designed to grow
into more team features later (attendance, fines, team cash …).

- **Players & parents** open a secret team link, no login needed. They see the next duties,
  can pick "I am …" to highlight their own, subscribe to a calendar feed and share to WhatsApp.
- **Coach & treasurer** log in to manage members, games/trainings and duties, and can let
  the app **assign duties fairly** (whoever did it longest ago is next).

The UI is in German (it's for a German team); code and docs are in English.

## Tech stack

| Part | Tech | Why |
|------|------|-----|
| Backend | [PocketBase](https://pocketbase.io) 0.40 (single binary, SQLite) | Database, login, admin UI and API in one ~30 MB process – perfect for a NAS |
| Server logic | `backend/pb_hooks` (JavaScript) | Fair rotation + iCal feed |
| Schema & access rules | `backend/pb_migrations` | Versioned, applied automatically on start |
| Frontend | SvelteKit (static SPA) | Built into `pb_public`, served by PocketBase |
| Deployment | Docker / Docker Compose (+ optional Cloudflare Tunnel) | Runs on Synology Container Manager |

```
backend/
  pb_migrations/   database schema + access rules
  pb_hooks/        custom API endpoints (main.pb.js) and pure logic (lib/)
  tests/           unit tests for rotation + calendar
web/               SvelteKit frontend
scripts/           dev backend, demo data, end-to-end checks
Dockerfile, docker-compose.yml
```

## Access model

| Who | How | Can do |
|-----|-----|--------|
| Visitor | Link `https://…/t/<team-key>` | Read duties, members (names only), events of that team |
| Staff (`users`, role `coach`/`treasurer`) | E-mail + password at `/admin` | Manage everything of **their own team** |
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

Optional – demo data and a staff login `coach@example.com` / `coach-demo-123`:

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
npm test          # unit tests: rotation + calendar feed
npm run check     # TypeScript/Svelte check
PB_ADMIN_EMAIL=… PB_ADMIN_PASSWORD=… npm run test:e2e   # access rules against a running backend
```

`test:e2e` creates two temporary teams, checks that public visitors and other teams can't see or
change anything they shouldn't, and deletes them again. CI runs all of this on every push.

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

## Roadmap ideas (SpielerPlus-like features)

The data model is built around **teams → events → per-event entries**, so these fit in naturally:

- [ ] Attendance (`attendance`: event, member, yes/no/maybe) – players confirm via the link
- [ ] Swap requests between players, confirmed by the coach
- [ ] Fines catalogue + team cash for the treasurer (`fines`, `transactions`, role `treasurer`)
- [ ] Push/e-mail reminders the day before a duty (PocketBase `cronAdd` + SMTP)
- [ ] PWA manifest, so it can be installed on the home screen
- [ ] Multiple teams (already supported in the data model; needs a team switcher in the UI)
