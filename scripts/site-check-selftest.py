#!/usr/bin/env python3
"""
site-check-selftest.py — site-check.py against small trees built in a temp dir. Every check is shown to pass on
a clean tree and to fail on a tree that breaks it; a check that cannot fail is not a check.

  python3 scripts/site-check-selftest.py        # exit 1 on any unmet expectation
  python3 scripts/site-check-selftest.py -v     # also print each check's own line

Two clean trees are built for every case: an annex (docs/ plus scripts/ with its config and lock file) and a
freethemath tree (its own root). Each case copies them, applies one change, runs one check and expects PASS or
FAIL. Red cases cover every check, every lettered clause of `layers`, every clause of `unlisted` (exists, robots
value, not linked from the landing, not reachable, `indexed`), of `removed` (absent; not named) and of
`compass-status` (missing link; "shown to work"), and every `ftm-content` term of the real FTM config. Green cases
include the clean trees, a `removed` path named only by the `removed` key that declares it, and a dangling
fragment covered by `fragment_exempt`.
"""
import json, os, re, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
CHECK = os.path.join(HERE, "site-check.py")
REAL_FTM = json.load(open(os.path.join(HERE, "site-ftm.json"), encoding="utf-8"))

ABASE = "https://peer.example/side-site/"   # the annex fixture; the FTM fixture's peer

STUB = ('<!DOCTYPE html>\n<html><head><meta charset="utf-8"><title>{title}</title>\n'
        '<link rel="canonical" href="{url}">\n<meta http-equiv="refresh" content="0; url={url}">\n</head>\n'
        '<body>\n<p>This page has moved: <a href="{url}">{target}</a>.</p>\n</body></html>\n')


def page(title, body, head=""):
    return (f'<!DOCTYPE html>\n<html><head><meta charset="utf-8"><title>{title}</title>{head}</head>\n'
            f'<body>\n{body}\n</body></html>\n')


def hatch(href, sid="1"):
    return f'<a class="hatch" data-station="{sid}" href="{href}">back to the easy version</a>\n'


ANNEX = {
    "index.html": page("Annex", """<h1>Annex</h1>
<p id="site-purpose">This site holds research and the tutorials written alongside it.</p>
<p id="site-author">Made by Ann Author. <a href="https://orcid.org/0000-0000-0000-0001">ORCID</a></p>
<a href="ride/">Board here</a>
<!-- BEGIN STOPS: test -->
<p class="stops"><a href="ride/#station-1">1</a></p>
<!-- END STOPS -->
<h2>Research</h2>
<a data-switch="expert" href="compass/">Go deeper: the compass page</a>
<a data-switch="expert" href="kicked-recovery/">Go deeper: the kicked page</a>
<a href="https://doi.org/10.1/x">a note</a>
<a href="dn/">dn</a> <a href="acs-v2/">acs</a> <a href="frag/">frag</a>
<p class="hww" data-level="nav"><a href="dn/a.html">a hidden-level link</a></p>
<script>var MANIFEST = [{level:0, path:'ride/', title:'ride'}];</script>"""),
    "ride/index.html": page("Ride", """<p><a class="switch" data-switch="expert" href="../expert/">Go deeper: expert</a></p>
<p><a class="switch" data-switch="expert" href="https://freethemath.org/at/" target="_blank" rel="noopener">Go deeper: AT (on freethemath.org; opens in a new tab)</a></p>
<p><a class="switch" data-switch="expert" href="../compass/">Go deeper: compass</a>
<a class="switch" data-switch="expert" href="../kicked-recovery/">Go deeper: kicked</a></p>
<p><a href="../easy/">The easy version</a> <a class="switch" data-switch="expert" href="../spur/">Go deeper: spur</a></p>
<p><span data-term="Criticality Compass">Criticality Compass</span></p>"""),
    "ride/glossary.json": json.dumps({"terms": {"Criticality Compass": {
        "l1": "Criticality Compass: a planned instrument; its design note is deposited (doi:10.5281/zenodo.23965603); it is in early development, and what has and has not been shown is in its status table",
        "l2": "x", "l3": "x"}}}, indent=1),
    "ride/stations.json": json.dumps({"stations": [
        {"id": "1", "expert": "expert/index.html", "also": ["compass/index.html", "kicked-recovery/index.html"],
         "start": None, "state": "live", "phase": "a planned instrument"},
        {"id": "4", "expert": "https://freethemath.org/at/", "also": [], "start": None, "state": "live", "phase": "x"}],
        "spurs": [{"line": "detection", "from": "1", "expert": "spur/index.html", "beginner": "easy/index.html"}]}, indent=1),
    "js/station-data.js": 'window.RIDE_STATIONS = [{"id": "1", "expert": "expert/index.html", "state": "live"}, '
                          '{"id": "4", "expert": "https://freethemath.org/at/", "state": "live", "external": true}];\n',
    "expert/index.html": page("Expert", hatch("../ride/#station-1") + "<h1>Expert</h1>"),
    "compass/index.html": page("Compass page", hatch("../ride/#station-1") +
                               '<h1>Compass</h1><p>See the <a data-status-source href="../kicked-recovery/#status">status table</a>.</p>',
                               f'<meta property="og:image" content="{ABASE}img/og.png">'),
    "kicked-recovery/index.html": page("Kicked", hatch("../ride/#station-1") + '<h2 id="status">2. Evidence so far</h2>'),
    "spur/index.html": page("Spur", hatch("../easy/") + "<h1>Spur</h1>"),
    "easy/index.html": page("Easy", '<a data-switch="expert" href="../spur/">Go deeper: spur</a>'),
    "acs-v2/index.html": page("ACS v2", "<h1>ACS</h1>"),
    "old/index.html": STUB.format(title="Old ACS", url=ABASE + "acs-v2/", target="ACS v2"),
    "dn/index.html": page("DN", '<a href="a.html">a</a>'),
    "dn/a.html": page("DN a", "a"),
    "hidden/index.html": page("Hidden", "h", '<meta name="robots" content="noindex">'),
    "frag/index.html": page("Frag", '<a href="#x">x</a> <p id="x">x</p> <a href="#gone">gone</a>'),
    "img/og.png": "png",
}
ANNEX_CFG = {
    "site": "annex", "base_url": ABASE, "root": "../docs", "landing": "index.html", "peer_url": "https://freethemath.org/",
    "game_prefixes": ["game/"],
    "redirects": [{"from": "old/index.html", "to": "acs-v2/"}],
    "unlisted": [{"page": "hidden/index.html", "why": "test", "robots": "noindex"}],
    "removed": ["gone/index.html"], "indexed": ["kicked-recovery/index.html"],
    "author": {"name": "Ann Author", "orcid": "0000-0000-0000-0001"},
    "research_links": ["compass/", "kicked-recovery/", "https://doi.org/10.1/x"],
    "status_pages": ["compass/index.html"],
    "doi_lock": {"dir": "dn/", "list": "doi-lock.txt"},
    "forbidden_terms": [],
    "fragment_exempt": [{"page": "frag/index.html", "fragment": "gone", "why": "test"}],
}
FBASE = "https://freethemath.org/"
FTM = {
    "index.html": page("Free the Math", """<h1>Free the Math</h1>
<a class="tut-card" data-switch="expert" href="at/">Go deeper: AT</a>
<p><a href="https://arxiv.org/abs/2601.22389">arXiv</a></p>
<ol><li id="n1">One. <a href="https://doi.org/10.1/a">doi</a></li><li id="n2" data-no-doi="none issued">Two.</li></ol>""",
                       f'<link rel="canonical" href="{FBASE}"><link rel="icon" href="/favicon.svg">'),
    "at/index.html": page("AT", '<a class="way-down" href="../">Free the Math: start here</a>\n<h1>AT</h1>\n'
                                '<a class="way-down" href="../">Free the Math: start here</a>',
                          f'<link rel="canonical" href="{FBASE}at/"><link rel="icon" href="../favicon.svg">'
                          f'<meta property="og:image" content="{FBASE}og.png">'),
    "compass/index.html": STUB.format(title="Old compass", url=ABASE + "compass/", target="Compass page"),
    "404.html": page("Not found", '<p>There is no page at this address. <a href="/">Free the Math: start here</a></p>',
                     '<link rel="icon" href="/favicon.svg">'),
    "favicon.svg": "<svg xmlns='http://www.w3.org/2000/svg'/>",
    "og.png": "png",
    "sitemap.xml": f"<urlset><url><loc>{FBASE}</loc></url><url><loc>{FBASE}at/</loc></url></urlset>\n",
    "robots.txt": f"User-agent: *\nSitemap: {FBASE}sitemap.xml\n",
}
FTM_CFG = {
    "site": "ftm", "base_url": FBASE, "root": None, "landing": "index.html", "peer_url": ABASE,
    "peer_root": "../docs", "game_prefixes": [],
    "redirects": [{"from": "compass/index.html", "to": ABASE + "compass/"}],
    "unlisted": [], "removed": [], "indexed": [], "research_links": ["https://arxiv.org/abs/2601.22389"],
    "status_pages": [], "forbidden_terms": REAL_FTM["forbidden_terms"], "fragment_exempt": [],
}


class Tree:
    def __init__(self, td):
        self.td = td
        self.docs, self.scripts, self.ftm = (os.path.join(td, x) for x in ("docs", "scripts", "ftm"))
        self.acfg, self.fcfg = json.loads(json.dumps(ANNEX_CFG)), json.loads(json.dumps(FTM_CFG))
        for root, files in ((self.docs, ANNEX), (self.ftm, FTM)):
            for p, t in files.items():
                self.write(root, p, t)
        self.write(self.scripts, "doi-lock.txt", "dn/a.html\ndn/index.html\n")

    @staticmethod
    def write(root, p, t):
        f = os.path.join(root, p)
        os.makedirs(os.path.dirname(f), exist_ok=True)
        open(f, "w", encoding="utf-8").write(t)

    def a(self, p, t=None):
        if t is None:
            return open(os.path.join(self.docs, p), encoding="utf-8").read()
        self.write(self.docs, p, t)

    def f(self, p, t=None):
        if t is None:
            return open(os.path.join(self.ftm, p), encoding="utf-8").read()
        self.write(self.ftm, p, t)

    def sub_a(self, p, old, new):
        s = self.a(p)
        assert old in s, (p, old)
        self.a(p, s.replace(old, new, 1))

    def sub_f(self, p, old, new):
        s = self.f(p)
        assert old in s, (p, old)
        self.f(p, s.replace(old, new, 1))

    def run(self, site, check, ftm_root=False):
        json.dump(self.acfg, open(os.path.join(self.scripts, "site-annex.json"), "w"))
        json.dump(self.fcfg, open(os.path.join(self.scripts, "site-ftm.json"), "w"))
        cmd = [sys.executable, CHECK, "--only", check]
        if site == "annex":
            cmd += ["--config", os.path.join(self.scripts, "site-annex.json")]
            if ftm_root:
                cmd += ["--ftm-root", self.ftm]
        else:
            cmd += ["--config", os.path.join(self.scripts, "site-ftm.json"), "--root", self.ftm]
        p = subprocess.run(cmd, capture_output=True, text=True)
        return p.returncode, (p.stdout + p.stderr).strip()


fails = []
VERBOSE = "-v" in sys.argv[1:]


def case(label, site, check, want, change=None, ftm_root=False):
    with tempfile.TemporaryDirectory() as td:
        t = Tree(td)
        if change:
            change(t)
        rc, out = t.run(site, check, ftm_root)
    line = next((l for l in out.splitlines() if l.split(" ")[1:2] == [check] or l.startswith(f"{want} {check}")), out)
    got = "PASS" if rc == 0 and line.startswith("PASS") else "FAIL" if rc == 1 and line.startswith("FAIL") else "ERROR"
    ok = got == want
    print(("ok   " if ok else "BAD  ") + f"{site} {check} {want}: {label}" + ("" if ok else f"\n     got {got}: {out[:400]}"))
    if VERBOSE and ok:
        print("     " + line[:300])
    if not ok:
        fails.append(f"{site} {check}: {label}")


def main():
    annex_checks = ["stub-shape", "orphans", "unlisted", "removed", "layers", "ride-direction", "landing-identity",
                    "landing-research", "landing-delist", "doi-lock", "og-images", "compass-status", "fragments"]
    ftm_checks = ["one-way", "stub-shape", "stub-unlinked", "orphans", "unlisted", "layers", "ride-direction",
                  "og-images", "ftm-content", "fragments", "ftm-basics"]
    for c in annex_checks:
        case("clean tree", "annex", c, "PASS")
    for c in ftm_checks:
        case("clean tree", "ftm", c, "PASS")
    case("clean tree, with the FTM root", "annex", "ride-direction", "PASS", ftm_root=True)

    A = "annex"
    # stub-shape
    case("a second link in the stub", A, "stub-shape", "FAIL",
         lambda t: t.sub_a("old/index.html", "</body>", '<a href="../dn/">dn</a></body>'))
    case("no meta refresh", A, "stub-shape", "FAIL",
         lambda t: t.a("old/index.html", re.sub(r'<meta http-equiv="refresh"[^>]*>', "", t.a("old/index.html"))))
    case("declared target differs", A, "stub-shape", "FAIL",
         lambda t: t.acfg["redirects"].__setitem__(0, {"from": "old/index.html", "to": "dn/"}))
    case("link text is not the target's title", A, "stub-shape", "FAIL",
         lambda t: t.sub_a("old/index.html", ">ACS v2</a>", ">Some other words</a>"))
    case("a script in the stub", A, "stub-shape", "FAIL",
         lambda t: t.sub_a("old/index.html", "</body>", "<script>1</script></body>"))
    # orphans
    case("a public page nothing links", A, "orphans", "FAIL", lambda t: t.a("lonely/index.html", page("Lonely", "x")))
    case("a page linked only inside a data-level element", A, "orphans", "FAIL",
         lambda t: t.sub_a("dn/index.html", '<a href="a.html">a</a>', ""))
    # unlisted: every clause
    case("(exists) a declared page is missing", A, "unlisted", "FAIL",
         lambda t: t.acfg["unlisted"].append({"page": "nowhere/index.html", "why": "t", "robots": None}))
    case("(robots) the declared robots value is absent", A, "unlisted", "FAIL",
         lambda t: t.sub_a("hidden/index.html", '<meta name="robots" content="noindex">', ""))
    case("(linked from the landing) at a hidden level", A, "unlisted", "FAIL",
         lambda t: t.sub_a("index.html", "</p>\n<script>", '<a data-level="4" href="hidden/">h</a></p>\n<script>'))
    case("(reachable) linked from a reachable page", A, "unlisted", "FAIL",
         lambda t: t.sub_a("dn/a.html", "\na\n", '\n<a href="../hidden/">h</a>\n'))
    case("(indexed) the indexed page carries noindex", A, "unlisted", "FAIL",
         lambda t: t.sub_a("kicked-recovery/index.html", "<title>", '<meta name="robots" content="noindex"><title>'))
    # removed: every clause, and the declaring key
    case("(absent) the removed page is still there", A, "removed", "FAIL", lambda t: t.a("gone/index.html", page("Gone", "g")))
    case("(not named) the landing links it", A, "removed", "FAIL",
         lambda t: t.sub_a("index.html", '<a href="dn/">', '<a href="gone/">g</a> <a href="dn/">'))
    case("(not named) another JSON beside the config names it", A, "removed", "FAIL",
         lambda t: t.write(t.scripts, "tracks.json", '{"t": ["gone/index.html"]}'))
    case("only the declaring `removed` key names it", A, "removed", "PASS")
    # layers: every lettered clause
    case("(a) the ride page's switches are hidden", A, "layers", "FAIL",
         lambda t: t.a("ride/index.html", t.a("ride/index.html").replace("<p>", '<p hidden>')))
    case("(a) the landing has no level-0 ride link and no switch", A, "layers", "FAIL",
         lambda t: t.a("index.html", t.a("index.html").replace('<a href="ride/">', '<a data-level="2" href="ride/">')
                       .replace('<p class="stops">', '<p class="stops" data-level="2">')
                       .replace('data-switch="expert" ', "")))
    case("(a) a start page with two switches", A, "layers", "FAIL",
         lambda t: t.a("expert/start/index.html", page("Start", '<a data-switch="expert" href="../">Go deeper: e</a>'
                                                       '<a data-switch="expert" href="../">Go deeper: e</a>')))
    case("(b) an expert page that does not open with the hatch", A, "layers", "FAIL",
         lambda t: t.sub_a("expert/index.html", '<a class="hatch"', '<p>x</p><a class="hatch"'))
    case("(c) a hatch that leads to an expert page", A, "layers", "FAIL",
         lambda t: t.sub_a("spur/index.html", 'href="../easy/"', 'href="../expert/"'))

    def start_set(t, good):
        st = json.loads(t.a("ride/stations.json"))
        st["stations"][0]["start"] = "expert/start/index.html"
        t.a("ride/stations.json", json.dumps(st))
        t.a("expert/start/index.html", page("Start", '<a data-switch="expert" href="%s">Go deeper: e</a>'
                                            % ("../" if good else "../../compass/")))
        if good:
            t.sub_a("expert/index.html", 'href="../ride/#station-1"', 'href="start/"')
    case("(d) a start page whose switch leads elsewhere", A, "layers", "FAIL", lambda t: start_set(t, False))
    case("(d) a start page and its expert page round-trip", A, "layers", "PASS", lambda t: start_set(t, True))
    case("(e) an FTM link without a new tab", A, "layers", "FAIL",
         lambda t: t.sub_a("ride/index.html", ' target="_blank" rel="noopener"', ""))
    case("(e) a URL row without external", A, "layers", "FAIL",
         lambda t: t.sub_a("js/station-data.js", ', "external": true', ""))
    # ride-direction
    case("a URL station off freethemath.org", A, "ride-direction", "FAIL",
         lambda t: t.a("ride/stations.json", t.a("ride/stations.json").replace("https://freethemath.org/at/",
                                                                                 "https://example.org/at/")))
    case("a URL station with no file under the FTM root", A, "ride-direction", "FAIL",
         lambda t: shutil.rmtree(os.path.join(t.ftm, "at")), ftm_root=True)
    # landing-identity
    case("no site-purpose", A, "landing-identity", "FAIL",
         lambda t: t.sub_a("index.html", 'id="site-purpose"', 'id="purpose"'))
    case("site-author without the ORCID link", A, "landing-identity", "FAIL",
         lambda t: t.sub_a("index.html", 'https://orcid.org/0000-0000-0000-0001', "https://example.org/"))
    case("the identity is below the station list", A, "landing-identity", "FAIL",
         lambda t: t.a("index.html", t.a("index.html").replace("<!-- BEGIN STOPS: test -->", "")
                       .replace("<h1>Annex</h1>", "<!-- BEGIN STOPS: test --><h1>Annex</h1>")))
    case("the identity is at a hidden level", A, "landing-identity", "FAIL",
         lambda t: t.sub_a("index.html", '<p id="site-author">', '<p id="site-author" data-level="1">'))
    # landing-research
    case("a research link is missing", A, "landing-research", "FAIL",
         lambda t: t.sub_a("index.html", '<a href="https://doi.org/10.1/x">a note</a>', ""))
    case("a research link only at a hidden level", A, "landing-research", "FAIL",
         lambda t: t.sub_a("index.html", '<a href="https://doi.org/10.1/x">', '<a data-level="1" href="https://doi.org/10.1/x">'))
    case('an element at data-level="hub"', A, "landing-research", "FAIL",
         lambda t: t.sub_a("index.html", "<h2>Research</h2>", '<h2 data-level="hub">Research</h2>'))
    # landing-delist
    case("a MANIFEST row for an unlisted page", A, "landing-delist", "FAIL",
         lambda t: t.sub_a("index.html", "title:'ride'}", "title:'ride'}, {level:4, path:'hidden/', title:'h'}"))
    case("a landing link to an unlisted page", A, "landing-delist", "FAIL",
         lambda t: t.sub_a("index.html", '<a href="dn/">', '<a href="hidden/">h</a> <a href="dn/">'))
    # doi-lock
    case("a file added under the locked directory", A, "doi-lock", "FAIL", lambda t: t.a("dn/b.html", page("b", "b")))
    case("a file gone from the locked directory", A, "doi-lock", "FAIL", lambda t: os.remove(os.path.join(t.docs, "dn/a.html")))
    # og-images
    case("an og:image that is not a file", A, "og-images", "FAIL", lambda t: os.remove(os.path.join(t.docs, "img/og.png")))
    # compass-status: every clause
    case("(link) no data-status-source link", A, "compass-status", "FAIL",
         lambda t: t.sub_a("compass/index.html", " data-status-source", ""))
    case("(link) the status link leads elsewhere", A, "compass-status", "FAIL",
         lambda t: t.sub_a("compass/index.html", 'href="../kicked-recovery/#status"', 'href="../dn/"'))
    case("(wording) the line-159 sentence", A, "compass-status", "FAIL",
         lambda t: t.sub_a("compass/index.html", "<h1>Compass</h1>",
                           '<h1>Compass</h1><p>Nothing in the design has yet been shown to work; see '
                           '<a href="#status">Section&nbsp;6</a>.</p>'))
    case("(wording) the ride's station data", A, "compass-status", "FAIL",
         lambda t: t.sub_a("ride/stations.json", "a planned instrument", "a planned instrument; nothing is yet shown to work"))
    OLD_L1_TAIL = " and nothing is yet shown to work"
    NEW_L1_TAIL = "; it is in early development, and what has and has not been shown is in its status table"
    case("(glossary) old wording", A, "compass-status", "FAIL",
         lambda t: t.sub_a("ride/glossary.json", NEW_L1_TAIL, OLD_L1_TAIL))
    case("(data-term page) old wording", A, "compass-status", "FAIL",
         lambda t: t.sub_a("ride/index.html", ">Criticality Compass</span>",
                           ">Criticality Compass<span class=\"tt\">its design note is deposited" + OLD_L1_TAIL + "</span></span>"))
    case("(data-term page) none found", A, "compass-status", "FAIL",
         lambda t: t.sub_a("ride/index.html", '<p><span data-term="Criticality Compass">Criticality Compass</span></p>', ""))
    case("(page) a status page is missing", A, "compass-status", "FAIL",
         lambda t: t.acfg["status_pages"].append("compass/introduction/index.html"))
    # fragments
    case("the exempt dangling fragment, exemption removed", A, "fragments", "FAIL",
         lambda t: t.acfg.__setitem__("fragment_exempt", []))
    case("a dangling single-quoted fragment", A, "fragments", "FAIL",
         lambda t: t.sub_a("expert/index.html", "<h1>Expert</h1>", "<h1>Expert</h1><a href='#nope'>n</a>"))

    F = "ftm"
    case("a page names the annex host", F, "one-way", "FAIL",
         lambda t: t.sub_f("at/index.html", "<h1>AT</h1>", f'<h1>AT</h1><a href="{ABASE}x/">x</a>'))
    case("a script names the bare repository name", F, "one-way", "FAIL", lambda t: t.f("js/x.js", "// side-site\n"))
    case("a stub with a script", F, "stub-shape", "FAIL",
         lambda t: t.sub_f("compass/index.html", "</body>", "<script>1</script></body>"))
    case("a stub whose link text is not the target's title", F, "stub-shape", "FAIL",
         lambda t: t.sub_f("compass/index.html", ">Compass page</a>", ">Something</a>"))
    case("a page links the stub", F, "stub-unlinked", "FAIL",
         lambda t: t.sub_f("index.html", "<h1>Free the Math</h1>", '<h1>Free the Math</h1><a href="compass/">c</a>'))
    case("the sitemap lists the stub", F, "stub-unlinked", "FAIL",
         lambda t: t.sub_f("sitemap.xml", "</urlset>", f"<url><loc>{FBASE}compass/</loc></url></urlset>"))
    case("a public page nothing links", F, "orphans", "FAIL",
         lambda t: t.f("lonely/index.html", page("Lonely", '<a class="way-down" href="../">s</a>')))
    case("a declared unlisted page is missing", F, "unlisted", "FAIL",
         lambda t: t.fcfg["unlisted"].append({"page": "x/index.html", "why": "t", "robots": "noindex"}))
    case("(a) the landing has no switch", F, "layers", "FAIL", lambda t: t.sub_f("index.html", ' data-switch="expert"', ""))
    case("(a) the landing has a hatch", F, "layers", "FAIL",
         lambda t: t.sub_f("index.html", "<h1>", '<a class="hatch" href="x/">back to it</a><h1>'))
    case("(b) a page without the way down first", F, "layers", "FAIL",
         lambda t: t.sub_f("at/index.html", '<a class="way-down" href="../">', '<p>x</p><a class="way-down" href="../">'))
    case("(b) a way down that leads elsewhere", F, "layers", "FAIL",
         lambda t: t.sub_f("at/index.html", '<a class="way-down" href="../">', '<a class="way-down" href="../404.html">'))
    case("a ride directory on the FTM root", F, "ride-direction", "FAIL", lambda t: t.f("ride/stations.json", "{}"))
    case("an og:image that is not a file", F, "og-images", "FAIL", lambda t: os.remove(os.path.join(t.ftm, "og.png")))
    for term in REAL_FTM["forbidden_terms"]:
        case(f"the term {term!r}", F, "ftm-content", "FAIL",
             lambda t, w=term: t.sub_f("at/index.html", "<h1>AT</h1>", f"<h1>AT</h1><p>{w}</p>"))
    case("a dangling fragment", F, "fragments", "FAIL", lambda t: t.sub_f("at/index.html", "<h1>AT</h1>", '<h1>AT</h1><a href="#s9">9</a>'))
    basics = [
        ("no favicon.svg", lambda t: os.remove(os.path.join(t.ftm, "favicon.svg"))),
        ("no 404.html", lambda t: os.remove(os.path.join(t.ftm, "404.html"))),
        ("a page without the favicon link", lambda t: t.sub_f("at/index.html", '<link rel="icon" href="../favicon.svg">', "")),
        ("a title over 65 characters", lambda t: t.sub_f("at/index.html", "<title>AT</title>", "<title>" + "A" * 66 + "</title>")),
        ("a canonical that is not the page's own URL", lambda t: t.sub_f("index.html", f'href="{FBASE}"', 'href="https://freethemath.org"')),
        ("two canonicals", lambda t: t.sub_f("at/index.html", "<title>", f'<link rel="canonical" href="{FBASE}at/"><title>')),
        ("a relative src that is not a file", lambda t: t.sub_f("at/index.html", "<h1>AT</h1>", '<h1>AT</h1><img src="../img/none.svg" alt="">')),
        ("a reference without a DOI or a reason", lambda t: t.sub_f("index.html", ' data-no-doi="none issued"', "")),
        ("the sitemap misses a page", lambda t: t.sub_f("sitemap.xml", f"<url><loc>{FBASE}at/</loc></url>", "")),
        ("no sitemap.xml", lambda t: os.remove(os.path.join(t.ftm, "sitemap.xml"))),
        ("robots.txt does not name the sitemap", lambda t: t.f("robots.txt", "User-agent: *\n")),
        ("no arXiv link on the landing", lambda t: t.sub_f("index.html", "https://arxiv.org/abs/2601.22389", "https://arxiv.org/abs/0000.00000")),
    ]
    for label, fn in basics:
        case(label, F, "ftm-basics", "FAIL", fn)

    print(("ALL PASS" if not fails else f"FAILED {len(fails)}: " + "; ".join(fails)))
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
