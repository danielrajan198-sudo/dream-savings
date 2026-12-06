#!/bin/sh
# Full regression: unit tests, service-worker stamp check, and all browser tests.
# Usage (from the project folder):  sh tests/run-all.sh
set -e
cd "$(dirname "$0")/.."
for t in money weeks backup sw; do node tests/$t.test.js | tail -1; done
node tools/stamp.js --check
python3 tests/e2e/part1_e2e.py | tail -1
python3 tests/e2e/stageA_e2e.py | grep -E "ALL E2E|Traceback|Assertion"
python3 tests/e2e/pwa_e2e.py | grep -E "ALL PWA|Traceback|Assertion"
echo "ALL TESTS DONE"
