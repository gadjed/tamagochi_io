#!/usr/bin/env bash
# Запуск Tamagochi.io: ./start_me.sh [порт]   (типово 5173)
# Адресу можна змінити через HOST, напр.: HOST=127.0.0.1 ./start_me.sh 3000
set -euo pipefail

PORT="${1:-5173}"
HOST="${HOST:-0.0.0.0}"

if [[ "$PORT" == "-h" || "$PORT" == "--help" ]]; then
  echo "Використання: ./start_me.sh [порт]"
  echo "  порт  1-65535, типово 5173"
  echo "  HOST  адреса прослуховування, типово 0.0.0.0"
  exit 0
fi

if [[ $# -gt 1 || ! "$PORT" =~ ^[1-9][0-9]{0,4}$ ]] || (( PORT > 65535 )); then
  echo "Помилка: порт має бути одним числом від 1 до 65535" >&2
  exit 1
fi

if ! command -v npm >/dev/null; then
  echo "Помилка: npm не знайдено. Встанови Node.js: https://nodejs.org" >&2
  exit 1
fi

cd "$(dirname "$0")"
[[ -d node_modules ]] || npm install

exec npm run dev -- --host "$HOST" --port "$PORT" --strictPort --bypass-lock
