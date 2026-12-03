#!/bin/sh
set -eu

# Railway attaches the volume as root. Give the application user access
# before dropping privileges, and leave existing Chroma files in place.
if [ "$(id -u)" = 0 ]; then
    state_dir="${RAILWAY_VOLUME_MOUNT_PATH:-/state}"
    chown app:app "$state_dir"
    for path in "${HF_HOME:-/state/models}" "${CHROMA_PERSIST_DIR:-/state/chroma}" \
        "${RAG_CORPUS_DIR:-/app/data/rag/corpus}" "${REPORTS_DIR:-/app/reports/output}"; do
        install -d -o app -g app "$path"
    done
    exec gosu app "$0" "$@"
fi

exec uvicorn backend.main:app --host 0.0.0.0 --port "${PORT:-8000}" \
    --proxy-headers --forwarded-allow-ips '*'
