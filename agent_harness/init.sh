#!/usr/bin/env bash
set -euo pipefail

echo "Wrapper for init_dev.sh"
exec "$(dirname "$0")/init_dev.sh"