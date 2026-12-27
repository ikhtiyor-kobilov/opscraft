#!/bin/sh
set -e

log() { echo "[opscraft:entrypoint] $1"; }

log "applying database migrations"
node scripts/migrate.mjs

# Four garbage collector threads cost more CPU than the pages themselves on a virtual machine where waking another CPU is slow.
export NODE_OPTIONS="--v8-pool-size=1 --max-semi-space-size=64 $NODE_OPTIONS"

if [ -n "$OTEL_EXPORTER_OTLP_ENDPOINT" ]; then
  log "sending telemetry to $OTEL_EXPORTER_OTLP_ENDPOINT"
  export NODE_OPTIONS="$NODE_OPTIONS --require @opentelemetry/auto-instrumentations-node/register"
fi

log "starting OpsCraft on ${HOSTNAME:-0.0.0.0}:${PORT:-3000}"
exec node server.js
