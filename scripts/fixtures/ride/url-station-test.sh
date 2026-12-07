#!/usr/bin/env bash
# url-station-test.sh — ride-build.py with a station whose expert page is a URL on freethemath.org.
#
#   bash scripts/fixtures/ride/url-station-test.sh      # exit 0 if every case holds, 1 otherwise
#
# Each case copies the whole of docs/ to a temp dir, edits only the copy's ride/stations.json, and builds the copy
# with --root. Nothing in the repository is written.
#   case 1: station 4's expert -> https://freethemath.org/ashkin-teller/. The build succeeds; the ride page links the
#           URL in a new tab; the station's old local page is left byte-identical (never opened or injected into);
#           station-data.js marks row 4 "external": true.
#   case 2: station 4's expert is that URL and its also is a local page (written into the copy). The build succeeds;
#           the local also page receives its hatch for station 4; the ride page links it on the site.
set -u
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
URL="https://freethemath.org/ashkin-teller/"
fail=0
say() { printf '%s %s\n' "$1" "$2"; [ "$1" = PASS ] || fail=1; }

copy() {
  local t; t="$(mktemp -d)"
  cp -a "$HERE/docs/." "$t/"
  echo "$t"
}

# set station SID's expert (and optionally its also list, as a JSON array) in the copy's stations.json
set_station() {
  python3 - "$1/ride/stations.json" "$2" "$3" "${4:-}" <<'PY'
import json, sys
f, sid, expert, also = sys.argv[1:5]
st = json.load(open(f, encoding="utf-8"))
for s in st["stations"]:
    if s["id"] == sid:
        s["expert"] = expert
        if also:
            s["also"] = json.loads(also)
json.dump(st, open(f, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
PY
}

# ---- case 1
T="$(copy)"
set_station "$T" 4 "$URL"
if python3 "$HERE/scripts/ride-build.py" --root "$T" >/dev/null; then say PASS "case 1: the copy builds"; else say FAIL "case 1: the copy builds"; fi
if grep -q "href=\"$URL\" target=\"_blank\" rel=\"noopener\"" "$T/ride/index.html"; then
  say PASS "case 1: the ride page links the URL in a new tab"
else
  say FAIL "case 1: the ride page links the URL in a new tab"
fi
if cmp -s "$HERE/docs/ashkin-teller/index.html" "$T/ashkin-teller/index.html"; then
  say PASS "case 1: the old local page is byte-identical"
else
  say FAIL "case 1: the old local page is byte-identical"
fi
if python3 - "$T/js/station-data.js" <<'PY'
import json, re, sys
rows = json.loads(re.search(r"=\s*(\[.*\])\s*;", open(sys.argv[1], encoding="utf-8").read(), re.S).group(1))
r4 = [r for r in rows if r["id"] == "4"][0]
others = [r for r in rows if r["id"] != "4" and r.get("external")]
sys.exit(0 if r4.get("external") is True and not others else 1)
PY
then say PASS "case 1: station-data.js marks row 4 external, and only row 4"; else say FAIL "case 1: station-data.js marks row 4 external, and only row 4"; fi
if python3 "$HERE/scripts/ride-build.py" --root "$T" --check >/dev/null; then
  say PASS "case 1: the built copy is not stale"
else
  say FAIL "case 1: the built copy is not stale"
fi
rm -rf "$T"

# ---- case 2
T="$(copy)"
mkdir -p "$T/fixture-also"
printf '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>Fixture also page</title></head>\n<body>\n<h1>Fixture also page</h1>\n</body></html>\n' > "$T/fixture-also/index.html"
set_station "$T" 4 "$URL" '["fixture-also/index.html"]'
if python3 "$HERE/scripts/ride-build.py" --root "$T" >/dev/null; then say PASS "case 2: the copy builds"; else say FAIL "case 2: the copy builds"; fi
if grep -q '<a class="hatch" data-station="4" href="../ride/#station-4">back to the easy version</a>' "$T/fixture-also/index.html"; then
  say PASS "case 2: the local also page receives its hatch"
else
  say FAIL "case 2: the local also page receives its hatch"
fi
if grep -q 'href="../fixture-also/">Go deeper: also at station 4, Fixture also page</a>' "$T/ride/index.html"; then
  say PASS "case 2: the ride page links the also page on the site, titled from its <title>"
else
  say FAIL "case 2: the ride page links the also page on the site, titled from its <title>"
fi
rm -rf "$T"

[ "$fail" = 0 ] && echo "ALL PASS" || echo "FAILED"
exit "$fail"
