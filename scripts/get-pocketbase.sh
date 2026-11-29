#!/usr/bin/env bash
# Downloads the PocketBase binary into .pocketbase/ (once).
set -euo pipefail
cd "$(dirname "$0")/.."

PB_VERSION="${PB_VERSION:-0.40.6}"
BIN_DIR=".pocketbase"
BIN="$BIN_DIR/pocketbase"

if [[ ! -x "$BIN" ]]; then
  case "$(uname -s)" in
    Linux) os=linux ;;
    Darwin) os=darwin ;;
    *) echo "Please download PocketBase manually into $BIN_DIR (Windows: use WSL)"; exit 1 ;;
  esac
  case "$(uname -m)" in
    x86_64|amd64) arch=amd64 ;;
    arm64|aarch64) arch=arm64 ;;
    *) echo "Unsupported CPU: $(uname -m)"; exit 1 ;;
  esac
  mkdir -p "$BIN_DIR"
  echo "Downloading PocketBase $PB_VERSION ($os/$arch) …"
  curl -fsSL -o "$BIN_DIR/pb.zip" \
    "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_${os}_${arch}.zip"
  unzip -o -q "$BIN_DIR/pb.zip" pocketbase -d "$BIN_DIR"
  rm "$BIN_DIR/pb.zip"
fi
