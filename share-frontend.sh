#!/usr/bin/env bash
set -euo pipefail

share_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
exec bash "$share_root/scripts/share-to-host.sh" frontend "$@"
