#!/bin/bash
# Builds every image and checks the running containers together. Needs Docker, nothing else.
# Leaves the public site on http://127.0.0.1:8080 when KEEP=1, for tools/test_ui.py --part live.
#
# Usage: tools/test_containers.sh [folder of sample records written by tools/test_updates.py]
set -euo pipefail
cd "$(dirname "$0")/.."
live=${1:-}
names="gr-site gr-voice gr-alerts gr-research"
clean() { docker rm -f $names >/dev/null 2>&1 || true; docker network rm gr-test >/dev/null 2>&1 || true; }
finish() {
    code=$?
    if [ $code -ne 0 ]; then
        for name in $names; do echo "--- $name"; docker logs --tail 40 "$name" 2>&1 || true; done
    fi
    [ $code -eq 0 ] && [ "${KEEP:-}" = 1 ] || clean
    exit $code
}
fail() { echo "FAILED: $*" >&2; exit 1; }
# The status code of a page on the public site.
code() { curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:8080$1"; }
expect() { got=$(code "$1"); [ "$got" = "$2" ] || fail "$1 returned $got, not $2"; }
wait_for() {
    for _ in $(seq 40); do
        [ "$(docker inspect -f '{{.State.Running}}' "$1")" = true ] || fail "$1 stopped"
        docker exec "$1" wget -q -O /dev/null "$2" 2>/dev/null && return
        sleep 0.5
    done
    fail "$1 did not answer at $2"
}

clean
trap finish EXIT
docker build -q -t georgia-record:test .
for name in voice alerts research; do docker build -q -t "georgia-record-$name:test" "$name"; done
docker network create gr-test >/dev/null

# 1. The public site alone, with none of the optional settings.
docker run -d --name gr-site --network gr-test -p 127.0.0.1:8080:80 -e UPDATES=off georgia-record:test >/dev/null
wait_for gr-site http://127.0.0.1/
docker exec gr-site nginx -t
expect / 200
for asset in $(curl -s http://127.0.0.1:8080/ | grep -oE 'assets/[^"?]+' | sort -u); do expect "/$asset" 200; done
for file in votes records bills status ballot; do expect "/live/$file.json" 200; done
[ "$(curl -s http://127.0.0.1:8080/findings.json)" = "[]" ] || fail "findings.json is not empty"
expect /voice/status 204
expect /alerts/status 204
expect /ballot/desk 503
expect /assets/missing.js 404
# Link previews: one official in each language, one added after the build, and a missing picture.
expect /s/O000174 200
expect /s/es/O000174 200
expect /s/new-official 200
expect /s/es/new-official 200
expect /s/img/es/O000174.jpg 200
expect /s/img/en/nobody.jpg 404
curl -s -H "Host: example.org" http://127.0.0.1:8080/s/O000174 | grep -q 'https://example.org/s/img/en/O000174.jpg' || fail "the link preview has no full picture address"
docker rm -f gr-site >/dev/null

# 2. Everything on. The services start with placeholder settings and contact nobody.
docker run -d --name gr-voice --network gr-test -e VOICE_SECRET=placeholder-placeholder-placeholder \
    -e VOICE_ADMIN_PASSWORD=placeholder-only georgia-record-voice:test >/dev/null
docker run -d --name gr-research --network gr-test -e OLLAMA_API_KEY=placeholder \
    -e RESEARCH_PASSWORD=placeholder-only georgia-record-research:test >/dev/null
docker run -d --name gr-alerts --network gr-test -e ALERTS_SECRET=placeholder-placeholder-placeholder \
    -e ALERTS_SITE=https://example.org -e ALERTS_RECORDS_URL=http://gr-site -e ALERTS_FROM=alerts@example.org \
    -e ALERTS_POSTAL_ADDRESS="1 Example Street, Atlanta, GA 30303" -e SMTP_HOST=smtp.invalid \
    -e SMTP_USER=placeholder -e SMTP_PASSWORD=placeholder georgia-record-alerts:test >/dev/null
wait_for gr-voice http://127.0.0.1:8091/health
wait_for gr-research http://127.0.0.1:8090/health
wait_for gr-alerts http://127.0.0.1:8092/health
docker run -d --name gr-site --network gr-test -p 127.0.0.1:8080:80 -e UPDATES=off \
    -e VOICE_URL=http://gr-voice:8091 -e ALERTS_URL=http://gr-alerts:8092 -e RESEARCH_URL=http://gr-research:8090 \
    -e BALLOT_PASSWORD=placeholder-only georgia-record:test >/dev/null
wait_for gr-site http://127.0.0.1/
wait_for gr-site http://127.0.0.1/live/ballot.json
expect /voice/status 200
expect /voice/results 200
expect /alerts/status 200
[ "$(curl -s http://127.0.0.1:8080/findings.json | tr -d ' \n')" = "[]" ] || fail "findings.json is not the service's empty list"
for _ in $(seq 20); do [ "$(code /ballot/desk)" = 503 ] || break; sleep 0.5; done
expect /ballot/desk 401

# The updater must at least load in the image. It fetches nothing here.
docker exec gr-site python3 -c "import sys; sys.path.insert(0, '/updates'); import update, industries; from zoneinfo import ZoneInfo; ZoneInfo('America/New_York')"

# 3. The optional services stop. The site must stay up.
docker stop -t 1 gr-voice gr-alerts gr-research >/dev/null
expect / 200
expect /findings.json 200
if [ -n "$live" ]; then
    docker rm -f gr-site >/dev/null
    docker run -d --name gr-site -p 127.0.0.1:8080:80 -e UPDATES=off georgia-record:test >/dev/null
    wait_for gr-site http://127.0.0.1/
    for file in "$live"/*.json; do docker exec -i gr-site sh -c "cat > /usr/share/nginx/html/live/$(basename "$file")" <"$file"; done
fi
echo "Container checks passed"
