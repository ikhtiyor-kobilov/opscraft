#!/bin/sh
set -e

log() { echo "[opscraft:entrypoint] $1"; }

log "applying database migrations"
node scripts/migrate.mjs

if [ -n "$OTEL_EXPORTER_OTLP_ENDPOINT" ]; then
  log "sending telemetry to $OTEL_EXPORTER_OTLP_ENDPOINT"
  export NODE_OPTIONS="--require @opentelemetry/auto-instrumentations-node/register"
fi

log "starting OpsCraft on ${HOSTNAME:-0.0.0.0}:${PORT:-3000}"
exec node server.js
