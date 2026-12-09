#!/bin/sh
set -eu
# O volume é montado como root. Somente este diretório é preparado;
# o servidor e os processadores executam como usuário node.
if [ "${MEDIA_STORAGE_PATH:-}" = "/data/media" ]; then
  mkdir -p /data/media
  chown node:node /data/media
  chmod 750 /data/media
fi
exec gosu node "$@"
