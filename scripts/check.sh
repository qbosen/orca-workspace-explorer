#!/bin/sh
# Type check and node tests: the one command to run before a reload or a commit.
# Silent on success except the test summary; prints everything on failure.
cd "$(dirname "$0")/.." || exit 1

"${TSC:-tsc}" -p . || exit 1

cli=${ORCA_CLI_COMMAND:-}
if [ -z "$cli" ]; then
  case "$(uname -s)" in
    Linux) cli=orca-ide ;;
    *) cli=orca ;;
  esac
fi
out=$("$cli" plugin test . 2>&1) || {
  echo "$out"
  exit 1
}
echo "$out" | tail -3
