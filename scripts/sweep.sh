#!/bin/bash
# Full sweep with per-leg exit-code capture: a suite passes only if its
# command exits 0, prints no FAIL lines AND ran at least one PASS check. No output is piped through
# tail/grep in a way that could mask a nonzero exit. The wrapper itself exits
# nonzero when any leg fails (fail-closed): SWEEP-DONE fail=N and the process
# exit code always agree.
set -o pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." || exit 1
FAIL=0
export NX_DAEMON=false NX_ISOLATE_PLUGINS=false
# Preflight: two suites sharing a PG port poison each other whenever one dies
# mid-run and leaves its postmaster behind. Fail loudly instead.
dups=$(grep -h '^const PG_PORT = [0-9]' scripts/*-test.mjs scripts/e2e-visual.mjs | grep -o '[0-9]\{5\}' | sort | uniq -d)
if [ -n "$dups" ]; then echo "SUITE-FAIL preflight (duplicate PG ports: $(echo $dups | tr '\n' ' '))"; FAIL=1; fi
mkdir -p /tmp/sweep-legs
python3 scripts/reaped-runner-test.py > /tmp/sweep-legs/reaped-runner.log 2>&1; rc=$?; [ "$rc" = "0" ] && echo "ok reaped-runner" || { echo "SUITE-FAIL reaped-runner (rc=$rc)"; FAIL=1; }
# The CLI subprocess suite uses node:test TAP, not the PASS/FAIL markers below.
# Run it separately so fast CLI contracts are checked even if PostgreSQL cannot start.
if npm run --silent test:cli-contract > /tmp/sweep-legs/cli-contract.log 2>&1; then
  echo "ok cli-contract"
else
  rc=$?
  echo "SUITE-FAIL cli-contract (rc=$rc)"
  FAIL=1
fi
for s in integration authz statuses comments activity imports screenshots tasks tm glossary qa formats webhooks tags apitokens docs cli sdk snapshots permissions review migration branches merge-concurrency ota reports incontext incontext-edit mt automations 2fa oidc saml oidc-browser oidc-link-browser saml-link-browser saml-browser groups plural sync-preview sync-browser visual-stage-config docker compose-smoke-harness; do
  npm run --silent "test:$s" > "/tmp/sweep-legs/$s.log" 2>&1; rc=$?
  fails=$(grep -cE "^FAIL" "/tmp/sweep-legs/$s.log")
  passes=$(grep -cE "^PASS" "/tmp/sweep-legs/$s.log")
  # Zero executed checks is a failure even when rc=0: a runner can exit
  # silently mid-await (empty event loop) and must never count as green.
  if [ "$rc" != "0" ] || [ "$fails" != "0" ] || [ "$passes" = "0" ]; then echo "SUITE-FAIL $s (rc=$rc fail-lines=$fails pass-lines=$passes)"; FAIL=1; else echo "ok $s"; fi
done
python3 scripts/run-reaped.py node node_modules/nx/dist/bin/nx.js test api --skip-nx-cache > /tmp/sweep-legs/unit-api.log 2>&1; rc=$?; [ "$rc" = "0" ] && echo "ok unit-api" || { echo "SUITE-FAIL unit-api (rc=$rc)"; FAIL=1; }
python3 scripts/run-reaped.py node node_modules/nx/dist/bin/nx.js test web --skip-nx-cache > /tmp/sweep-legs/unit-web.log 2>&1; rc=$?; [ "$rc" = "0" ] && echo "ok unit-web" || { echo "SUITE-FAIL unit-web (rc=$rc)"; FAIL=1; }
if python3 scripts/run-reaped.py node node_modules/nx/dist/bin/nx.js build api --skip-nx-cache > /tmp/sweep-legs/build-api.log 2>&1; then
  echo "ok build-api"
  if node scripts/production-startup-test.mjs > /tmp/sweep-legs/production-startup.log 2>&1; then
    echo "ok production-startup"
  else
    rc=$?
    echo "SUITE-FAIL production-startup (rc=$rc)"
    FAIL=1
  fi
else
  rc=$?
  echo "SUITE-FAIL build-api (rc=$rc); production-startup skipped"
  FAIL=1
fi
python3 scripts/run-reaped.py node node_modules/nx/dist/bin/nx.js build web --skip-nx-cache > /tmp/sweep-legs/build-web.log 2>&1; rc=$?; [ "$rc" = "0" ] && echo "ok build-web" || { echo "SUITE-FAIL build-web (rc=$rc)"; FAIL=1; }
echo "SWEEP-DONE fail=$FAIL"
exit "$FAIL"
