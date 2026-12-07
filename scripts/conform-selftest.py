#!/usr/bin/env python3
"""
conform-selftest.py — conform.py against its fixtures. Every fixture says which clause it must
pass or fail; a probe that cannot fail on its fixture is not a probe.

  python3 scripts/conform-selftest.py        # exit 1 on any unmet expectation

Fixtures (scripts/fixtures/conform/site/):
  good/index.html        expert, every clause met                      -> tier current
  ok/index.html          expert, no DOI                                -> misses E4 only, tier ok
  primitive/index.html   expert, no meta, no hatch, no nav             -> tier primitive
  r2/index.html          expert, no a.hatch                            -> must fail H1
  r3/index.html          expert, hatch names a different station       -> must fail H2 (H1 met)
  r4/index.html          expert, hatch after the first <h1>            -> must fail H3 (H1, H2 met)
  good/start/index.html  beginner, the only expert link is the switch  -> passes S1 and S4 (r1)
  ok/start/index.html    beginner, a plain link to the expert page     -> must fail S1
  anim/index.html        expert, animated with no play/pause control   -> must fail E7
  hww/index.html         how-we-work, light standard met               -> tier current
  nosticky.css           a station-nav.css without position: sticky    -> good/index.html must fail H4
  detour/index.html      spur page whose spur has a beginner page, hatch -> easy/  -> meets H2
  detour/ridehatch/index.html  the same spur, hatch -> ride/index.html#station-3   -> must fail H2
  detour/easy/index.html the spur's beginner page (a surface), a bare link to the spur page -> must fail S1
  ride-build.py spur_block over the fixture spurs  -> the easy link's text comes from the row's beginner_title
  a throwaway pattern file and terms file (written to a temp dir)      -> X1 and X2 must be able to fail
  a temp copy of the site with two stations whose expert is a URL on freethemath.org (ftm-url):
    ext/start/index.html   its one switch is that URL               -> meets S2 and S4
    ext2/start/index.html  its one switch is another freethemath URL -> must fail S2 and S4
  the same copy with a site config whose redirects list primitive/index.html -> that page is not scored;
    with a config that lists nothing, it is scored
"""
import importlib.util, json, os, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
FIX = os.path.join(HERE, "fixtures", "conform")
SITE = os.path.join(FIX, "site")
CONFORM = os.path.join(HERE, "conform.py")


def run(*extra):
    with tempfile.TemporaryDirectory() as td:
        out = os.path.join(td, "out.json")
        cmd = [sys.executable, CONFORM, "--root", SITE, "--tracks", os.path.join(FIX, "tracks.json"),
               "--json", out, "--no-manifest", *extra]
        p = subprocess.run(cmd, capture_output=True, text=True)
        if not os.path.exists(out):
            print(p.stdout[-2000:], p.stderr[-2000:])
            return {}
        return {r["path"]: r for r in json.load(open(out))}


fails = []


def expect(name, cond):
    print(("PASS " if cond else "FAIL ") + name)
    if not cond:
        fails.append(name)


def missed(r, path):
    return set(r.get(path, {}).get("clauses_missed", ["(no record)"]))


def met(r, path):
    return set(r.get(path, {}).get("clauses_met", []))


r = run()
expect("good/index.html tier current, nothing missed",
       r.get("good/index.html", {}).get("tier") == "current" and missed(r, "good/index.html") == set())
expect("ok/index.html misses E4 only, tier ok",
       missed(r, "ok/index.html") == {"E4"} and r["ok/index.html"].get("tier") == "ok")
expect("primitive/index.html tier primitive", r.get("primitive/index.html", {}).get("tier") == "primitive")
expect("r2: no hatch fails H1", "H1" in missed(r, "r2/index.html"))
expect("r3: wrong-station hatch fails H2, meets H1",
       "H2" in missed(r, "r3/index.html") and "H1" in met(r, "r3/index.html"))
expect("r4: hatch after <h1> fails H3, meets H1 and H2",
       "H3" in missed(r, "r4/index.html") and {"H1", "H2"} <= met(r, "r4/index.html"))
expect("r1: the switch-only beginner page meets S1 and S4",
       {"S1", "S4"} <= met(r, "good/start/index.html") and not ({"S1", "S4"} & missed(r, "good/start/index.html")))
expect("a beginner page linking the expert page outside the switch fails S1", "S1" in missed(r, "ok/start/index.html"))
expect("anim: an animation with no play/pause fails E7", "E7" in missed(r, "anim/index.html"))
expect("good/index.html (no animation) meets E7", "E7" in met(r, "good/index.html"))
expect("how-we-work fixture tier current", r.get("hww/index.html", {}).get("tier") == "current")
expect("good/index.html meets H4 with the sticky css", "H4" in met(r, "good/index.html"))

expect("a spur's beginner page is a surface", r.get("detour/easy/index.html", {}).get("role") == "surface")
expect("a spur's beginner page with a bare link to the spur page fails S1", "S1" in missed(r, "detour/easy/index.html"))
expect("a spur page whose hatch leads to its spur's beginner page meets H2", "H2" in met(r, "detour/index.html"))
expect("a spur page whose hatch leads to the ride map, though its spur has a beginner page, fails H2",
       "H2" in missed(r, "detour/ridehatch/index.html"))

_spec = importlib.util.spec_from_file_location("ride_build", os.path.join(HERE, "ride-build.py"))
ride_build = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ride_build)
_spurs = json.load(open(os.path.join(SITE, "ride", "stations.json"), encoding="utf-8"))["spurs"]
_block = ride_build.spur_block(_spurs)
expect("spur_block lists a spur's easy version first, its text from the row's beginner_title",
       '<a href="../detour/easy/">The easy version: Detour Lite</a><br><a class="switch"' in _block)

r2 = run("--nav-css", os.path.join(FIX, "nosticky.css"))
expect("H4: a station-nav.css without position: sticky fails H4", "H4" in missed(r2, "good/index.html"))

with tempfile.TemporaryDirectory() as td:
    pat = os.path.join(td, "pat.txt")
    terms = os.path.join(td, "terms.txt")
    open(pat, "w").write("fixture beginner\n")
    open(terms, "w").write("plus two\n")
    r3 = run("--opsec-patterns", pat, "--book-terms", terms)
expect("X1 fires on a page matching a pattern", "X1" in missed(r3, "good/start/index.html"))
expect("X1 met on a page that does not match", "X1" in met(r3, "good/index.html"))
expect("X2 fires on a page matching a book term", "X2" in missed(r3, "good/start/index.html"))
expect("safety clauses do not change the tier", r3.get("good/index.html", {}).get("tier") == "current")

AT_URL = "https://freethemath.org/ashkin-teller/"
with tempfile.TemporaryDirectory() as td:
    import shutil
    site = os.path.join(td, "site")
    shutil.copytree(SITE, site)
    sp = os.path.join(site, "ride", "stations.json")
    st = json.load(open(sp, encoding="utf-8"))
    st["stations"] += [{"id": "8", "expert": AT_URL, "also": [], "start": "ext/start/index.html", "state": "live"},
                       {"id": "9", "expert": AT_URL.replace("ashkin", "potts"), "also": [], "start": "ext2/start/index.html",
                        "state": "live"}]
    json.dump(st, open(sp, "w", encoding="utf-8"), indent=1)
    good_start = open(os.path.join(SITE, "good", "start", "index.html"), encoding="utf-8").read()
    for d, sid, href in (("ext", "8", AT_URL), ("ext2", "9", "https://freethemath.org/elsewhere/")):
        os.makedirs(os.path.join(site, d, "start"))
        open(os.path.join(site, d, "start", "index.html"), "w", encoding="utf-8").write(
            good_start.replace('data-station="1"', f'data-station="{sid}"').replace("#station-1", f"#station-{sid}")
            .replace('href="../">Go deeper: the physics version of fixture station 1',
                     f'href="{href}" target="_blank" rel="noopener">Go deeper: the physics version '
                     f'(on freethemath.org; opens in a new tab)'))
    with_redirect = os.path.join(td, "with.json")
    json.dump({"redirects": [{"from": "primitive/index.html", "to": "good/"}]}, open(with_redirect, "w"))
    without = os.path.join(td, "without.json")
    json.dump({"redirects": []}, open(without, "w"))
    r5 = run("--root", site, "--site-config", with_redirect)
    r6 = run("--root", site, "--site-config", without)
expect("ftm-url: a start page whose one switch is its station's URL meets S2 and S4",
       {"S2", "S4"} <= met(r5, "ext/start/index.html"))
expect("ftm-url: a start page whose switch is a freethemath URL that is no station's page fails S2 and S4",
       {"S2", "S4"} <= missed(r5, "ext2/start/index.html"))
expect("a page listed in the site config's redirects is not scored", "primitive/index.html" not in r5)
expect("the same page is scored when no redirect lists it", r6.get("primitive/index.html", {}).get("tier") == "primitive")

print("ALL PASS" if not fails else f"{len(fails)} FAILED")
sys.exit(1 if fails else 0)
