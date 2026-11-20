#!/bin/bash
# Double-click launcher for macOS Terminal.
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd -P)" || exit 1
cd "$SCRIPT_DIR" || exit 1
bash "$SCRIPT_DIR/image_file_statistics.sh" "$@"
result=$?
echo
read -r -p 'Press Enter to close this window... ' unused
exit "$result"
