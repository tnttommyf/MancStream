#!/usr/bin/env bash
set -eu
adb reverse tcp:8080 tcp:8080
python3 Tests/samples.py > /tmp/fixture.log 2>&1 &
server=$!
trap 'kill "$server" || true' EXIT
timeout 240s gradle -p android connectedDebugAndroidTest || {
  adb logcat -d -s AndroidRuntime:E TestRunner:E | tail -65
  exit 1
}
