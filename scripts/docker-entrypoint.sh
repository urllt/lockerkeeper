#!/bin/sh
# Container start: the data folder may still belong to root (older versions ran as root, and
# Synology creates bind-mount folders as root). Hand it to the "pocketbase" user, then start
# PocketBase as that user. Only this short step runs as root.
set -e
DATA=/pb/pb_data
if [ "$(id -u)" = "0" ]; then
  mkdir -p "$DATA"
  if [ -n "$(find "$DATA" ! -user pocketbase -print -quit)" ]; then
    chown -R pocketbase:pocketbase "$DATA"
  fi
  exec su-exec pocketbase "$@"
fi
exec "$@"
