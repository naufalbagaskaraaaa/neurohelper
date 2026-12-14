#!/usr/bin/env bash
# NeuroHelper — run the authenticated two-user isolation suite.
#
# Why this wrapper exists: the passwords must never appear in a chat log, a
# shell history entry, or a file. `read -s` keeps them out of both, and the
# values are exported only into this process tree.
#
# Usage:  bash tests/run_auth_isolation.sh
#
# Requirements:
#   * two existing, email-confirmed staging users
#   * their passwords
# Nothing is installed, nothing is written to disk, no key is requested.

set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

echo "NeuroHelper — authenticated isolation suite (staging only)"
echo "Input is hidden; nothing is echoed, logged or saved."
echo

read -r -p "Email user A: " NH_TEST_EMAIL_A
read -r -s -p "Password user A: " NH_TEST_PASSWORD_A; echo
read -r -p "Email user B: " NH_TEST_EMAIL_B
read -r -s -p "Password user B: " NH_TEST_PASSWORD_B; echo
echo

export NH_TEST_EMAIL_A NH_TEST_PASSWORD_A NH_TEST_EMAIL_B NH_TEST_PASSWORD_B

if [ -z "$NH_TEST_EMAIL_A" ] || [ -z "$NH_TEST_PASSWORD_A" ] || [ -z "$NH_TEST_EMAIL_B" ] || [ -z "$NH_TEST_PASSWORD_B" ]; then
  echo "ABORT: one or more inputs were empty. No request was sent." >&2
  exit 3
fi

node tests/staging_security_test.mjs auth
status=$?

unset NH_TEST_EMAIL_A NH_TEST_PASSWORD_A NH_TEST_EMAIL_B NH_TEST_PASSWORD_B
exit "$status"
