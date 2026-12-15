#!/bin/bash
# Update on the Synology NAS. Called by the DSM task "lockerkeeper install" right after git has
# fetched the new version (so this file is already the new one when it runs):
#
#   cd /volume1/docker/lockerkeeper || exit 1
#   git -c safe.directory='*' fetch origin || exit 1
#   git -c safe.directory='*' reset --hard origin/main || exit 1
#   bash scripts/nas-update.sh
#
# Downloads the ready image (built by GitHub Actions – the NAS builds nothing), restarts the
# containers and checks that the app is healthy. Until the switch the old version keeps running.
set -u
cd "$(dirname "$0")/.." || exit 1
export PATH="/usr/local/bin:/usr/bin:/bin:$PATH"

log() { echo "$(date '+%Y-%m-%d %H:%M:%S')  $*"; }
stop() { log "ABBRUCH: $*"; log "Die bisherige Version läuft unverändert weiter."; exit 1; }

log "Kabinenwart-Update auf: $(git -c safe.directory='*' log -1 --format='%h %s' 2>/dev/null)"

# 1. Is the NAS healthy? Processes stuck on disk access (state D) mean something hangs – an
#    update would only get stuck as well (see the USB disk on 14.12.2026).
stuck=$(ps -eo state= | grep -c '^D')
[ "$stuck" -gt 5 ] && stop "$stuck Prozesse hängen an Festplattenzugriffen. Erst die NAS prüfen (Ressourcen-Monitor → I/O Warten)."
free_gb=$(df -P . | awk 'NR==2 {print int($4/1024/1024)}')
[ "$free_gb" -lt 5 ] && stop "Nur noch ${free_gb} GB frei auf dem Volume."

PROFILE=""
grep -q '^CLOUDFLARE_TUNNEL_TOKEN=.' .env 2>/dev/null && PROFILE="--profile tunnel"

# 2. Download first – the running containers are not touched yet.
log "Lade die neue Version herunter …"
docker compose $PROFILE pull || stop "Download fehlgeschlagen. Ist das GitHub-Paket öffentlich, hat die NAS Internet?"

# 3. Switch to the new version (the app is away for a few seconds).
log "Starte die Container mit der neuen Version …"
docker compose $PROFILE up -d || { log "FEHLER beim Starten – Protokoll:"; docker logs --tail 40 lockerkeeper 2>&1; exit 1; }

# 4. Wait until the app reports "healthy" (database migrations run on the first start).
status=""
for _ in $(seq 1 24); do
  status=$(docker inspect -f '{{.State.Health.Status}}' lockerkeeper 2>/dev/null)
  [ "$status" = "healthy" ] && break
  sleep 5
done
if [ "$status" = "healthy" ]; then
  log "App läuft (healthy)."
else
  log "WARNUNG: App meldet '${status:-unbekannt}'. Letzte Zeilen des Protokolls:"
  docker logs --tail 40 lockerkeeper 2>&1
fi
docker compose $PROFILE ps --format "table {{.Name}}\t{{.Status}}"

# 5. Tidy up: previous versions (untagged after the download), the image the NAS built itself
#    before the switch to GitHub (only if no container uses it) and the leftovers of those builds.
docker image prune -f >/dev/null 2>&1
docker image rm lockerkeeper:latest >/dev/null 2>&1 && log "Altes, auf der NAS gebautes Image entfernt."
docker builder prune -af >/dev/null 2>&1
log "Alte Images und Build-Reste aufgeräumt."
log "Fertig."
