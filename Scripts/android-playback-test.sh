#!/usr/bin/env bash
set -eu
adb reverse tcp:8080 tcp:8080
adb reverse tcp:8081 tcp:18431
sed "s/8080/18431/g;s/range(12000)/range(120)/;s/4300/40/" Tests/xtream_server.py > /tmp/android-provider.py
python3 /tmp/android-provider.py > /tmp/android-provider.log 2>&1 &
provider=$!
python3 Tests/samples.py > /tmp/fixture.log 2>&1 &
server=$!
trap 'kill "$server" "$provider" || true' EXIT
timeout 480s gradle -p android connectedDebugAndroidTest || {
  adb logcat -d -s AndroidRuntime:E TestRunner:E | tail -65
  exit 1
}
