#!/usr/bin/env python3
"""
site-check.py — the structural checks for the two sites: the web annex (this repository's docs/) and
freethemath.org (its own repository, checked from here with --root; nothing of this tooling is committed there).

  python3 scripts/site-check.py --config scripts/site-annex.json [--ftm-root DIR]
  python3 scripts/site-check.py --config scripts/site-ftm.json --root DIR
  ... [--only NAME,NAME] [--names]

One line per check, "PASS name" or "FAIL name: detail; detail". Exit 0 if and only if no check fails.
--names prints only the failing names, sorted, space-separated, on one line.

Checks (the site each runs on is in CHECKS below):
  one-way           no text file on freethemath.org names the annex (its host and path, or the bare repository
                    name), except the declared stubs; a byte search, not link parsing
  stub-shape        every `redirects` row is a stub: <title>, exactly the sentence
                    <p>This page has moved: <a href="TARGET">TARGET TITLE</a>.</p>, one canonical, one meta refresh
                    "0; url=...", exactly one <a>, no other <link>, no script, no nav, under 2 KB; the three URLs are
                    equal after resolution against the stub's own address and equal the declared target; where the
                    target's tree is at hand, TARGET TITLE is the target page's <title>
  stub-unlinked     no page links to a stub and no stub is in sitemap.xml
  orphans           every public page is reachable from the landing page by static <a href> links, counting only
                    links that are not inside an element whose data-level is other than "0"
  unlisted          each `unlisted` row exists, carries its declared robots value (null: no robots meta), is not
                    linked from the landing page at any level and is not reachable; each `indexed` page exists and
                    carries no noindex
  removed           each `removed` page and its directory are absent; no file under the root and no JSON file beside
                    the config names it, except the `removed` key of the config that declares it
  layers            the two-layer pedagogy (STANDARD.md): see layers_annex and layers_ftm
  ride-direction    annex: every URL station or spur page is on https://freethemath.org/ (and, with --ftm-root, maps to
                    a file there); ftm: there is no ride at all
  landing-identity  the annex landing says what the site is and who made it, at level 0, before the station list
  landing-research  the annex landing links every `research_links` URL at level 0; no element is data-level="hub"
  landing-delist    no landing link and no MANIFEST row names an `unlisted` page
  doi-lock          the files under the DOI-locked directory are exactly those listed in the lock file
  og-images         every og:image / twitter:image on the site's own host is a file
  compass-status    each `status_pages` entry links its status source (a[data-status-source] to kicked-recovery/) and
                    no status page, nor ride/stations.json, nor ride/glossary.json, nor any page that renders the
                    Criticality Compass tooltip (data-term="Criticality Compass"), says "shown to work"; if the glossary
                    has that term, at least one page must render it
  ftm-content       no non-stub file on freethemath.org contains a `forbidden_terms` entry
  fragments         every same-page href="#x" has an id="x" or name="x" in the same file, except `fragment_exempt`
  ftm-basics        favicon, 404.html, sitemap.xml, robots.txt, titles of at most 65 characters, one self canonical
                    per public page, every relative href/src a file, a DOI or a declared reason on every reference
                    item (id="nN"), and the landing's `research_links`

Page classes: game (by prefix; pruned from every walk, never opened), stub (a `redirects` row), unlisted (a declared
row), 404.html (exempt from orphans and the sitemap), everything else public. Stdlib only.
"""
import argparse, fnmatch, html, json, os, re, sys
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit, urlunsplit

TEXT_EXT = {".html", ".js", ".json", ".css", ".svg", ".xml", ".txt", ".md", ".py"}
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
FTM_URL = re.compile(r"^https://freethemath\.org/")
STOPS_MARK = "BEGIN STOPS"


# ---------------------------------------------------------------- parsing

class Doc(HTMLParser):
    """One pass: every element in document order, with its parent, the flags it inherits, the text inside it and
    the hrefs of the links inside it."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.els, self.open, self.title, self._in = [], [], "", None
        self.comments = []          # (element count at the comment, comment text)
        self.body_first = None      # the first element opened directly after <body>

    def handle_starttag(self, tag, attrs):
        a = {k: (v if v is not None else "") for k, v in attrs}
        par = self.open[-1] if self.open else None
        lvl = a.get("data-level")
        style = re.sub(r"\s+", "", a.get("style", "")).lower()
        el = {"tag": tag, "attrs": a, "i": len(self.els), "parent": par["tag"] if par else None,
              "text": "", "hrefs": [],
              "lvl_hidden": (par["lvl_hidden"] if par else False) or (lvl is not None and lvl != "0"),
              "hidden": (par["hidden"] if par else False) or "hidden" in a or "display:none" in style}
        self.els.append(el)
        if par is not None and par["tag"] == "body" and self.body_first is None:
            self.body_first = el
        if tag == "a" and "href" in a:
            for o in self.open:
                o["hrefs"].append(a["href"])
        if tag in ("script", "style") or (tag == "title" and not any(o["tag"] == "svg" for o in self.open)):
            self._in = tag
        if tag not in VOID:
            self.open.append(el)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID and self.open and self.open[-1]["tag"] == tag:
            self.open.pop()

    def handle_endtag(self, tag):
        if tag == self._in:
            self._in = None
        if any(o["tag"] == tag for o in self.open):
            while self.open:
                if self.open.pop()["tag"] == tag:
                    break

    def handle_data(self, d):
        if self._in == "title":
            self.title += d
        elif self._in in ("script", "style"):
            return
        for o in self.open:
            o["text"] += d

    def handle_comment(self, d):
        self.comments.append((len(self.els), d))

    # helpers
    def links(self, level0=False):
        return [e for e in self.els if e["tag"] == "a" and "href" in e["attrs"] and not (level0 and e["lvl_hidden"])]

    def by_tag(self, tag):
        return [e for e in self.els if e["tag"] == tag]

    def metas(self, key, val):
        return [e for e in self.els if e["tag"] == "meta" and e["attrs"].get(key, "").lower() == val]


def classes(el):
    return el["attrs"].get("class", "").split()


def norm_space(s):
    return re.sub(r"\s+", " ", s).strip()


def visible(el):
    return not el["lvl_hidden"] and not el["hidden"]


# ---------------------------------------------------------------- the site

class Site:
    def __init__(self, cfg, cfg_path, root, ftm_root, peer_root):
        self.cfg, self.cfg_path = cfg, os.path.abspath(cfg_path)
        self.kind = cfg["site"]
        self.root = os.path.abspath(root)
        self.base = cfg["base_url"]
        self.landing = cfg.get("landing", "index.html")
        self.game = cfg.get("game_prefixes", [])
        self.redirects = {r["from"]: r["to"] for r in cfg.get("redirects", [])}
        self.unlisted = {r["page"]: r for r in cfg.get("unlisted", [])}
        self.ftm_root = os.path.abspath(ftm_root) if ftm_root else None
        self.peer_url = cfg.get("peer_url")
        self.peer_root = os.path.abspath(peer_root) if peer_root else None
        self._docs, self._raw = {}, {}
        self.files = self._walk()
        self.pages = [f for f in self.files if f.endswith(".html")]

    def _walk(self):
        out = []
        for d, dirs, files in os.walk(self.root):
            rel = os.path.relpath(d, self.root).replace(os.sep, "/")
            rel = "" if rel == "." else rel + "/"
            dirs[:] = sorted(x for x in dirs if not x.startswith(".")
                             and not any(fnmatch.fnmatch(rel + x + "/", g) for g in self.game))
            out += [rel + f for f in sorted(files) if not f.startswith(".")]
        return sorted(out)

    def is_game(self, p):
        return any(fnmatch.fnmatch(p, g + "*") or fnmatch.fnmatch(p + "/", g) for g in self.game)

    def cls(self, p):
        if self.is_game(p):
            return "game"
        if p in self.redirects:
            return "stub"
        if p in self.unlisted:
            return "unlisted"
        if p == "404.html":
            return "404"
        return "public"

    def public(self):
        return [p for p in self.pages if self.cls(p) == "public"]

    def raw(self, p):
        if p not in self._raw:
            self._raw[p] = open(os.path.join(self.root, p), encoding="utf-8", errors="replace").read()
        return self._raw[p]

    def doc(self, p):
        if p not in self._docs:
            d = Doc()
            d.feed(self.raw(p))
            self._docs[p] = d
        return self._docs[p]

    def url_of(self, p):
        return self.base + (p[: -len("index.html")] if p.endswith("index.html") else p)

    @staticmethod
    def _to_path(rest, root):
        rest = rest.split("?")[0]
        if rest == "" or rest.endswith("/"):
            return rest + "index.html"
        if not os.path.splitext(rest)[1] and root and os.path.isdir(os.path.join(root, rest)):
            return rest + "/index.html"
        return rest

    def resolve(self, page, href):
        """(site path, fragment) for a link on this site, or (None, None) for anything else."""
        if href is None:
            return None, None
        href = href.strip()
        if not href or href.startswith(("mailto:", "javascript:", "data:", "tel:")):
            return None, None
        u = urlsplit(urljoin(self.base + page, href))
        full = urlunsplit((u.scheme, u.netloc, u.path, "", ""))
        for pre in (self.base, self.base.replace("https://", "http://", 1)):
            if full.startswith(pre):
                return self._to_path(full[len(pre):], self.root), u.fragment
        return None, None

    def exists(self, p):
        return p is not None and os.path.isfile(os.path.join(self.root, p))

    def reach(self):
        seen, q = {self.landing}, [self.landing]
        while q:
            p = q.pop()
            if not self.exists(p) or not p.endswith(".html"):
                continue
            for a in self.doc(p).links(level0=True):
                t, _ = self.resolve(p, a["attrs"]["href"])
                if t and t not in seen and t.endswith(".html") and self.exists(t) and not self.is_game(t):
                    seen.add(t)
                    q.append(t)
        return seen

    def stations(self):
        f = os.path.join(self.root, "ride", "stations.json")
        return json.load(open(f, encoding="utf-8")) if os.path.isfile(f) else None

    def title_at(self, url):
        """The <title> of the page at an absolute URL, if its tree is at hand; else None."""
        for base, root in ((self.base, self.root), ("https://freethemath.org/", self.ftm_root),
                           (self.peer_url, self.peer_root)):
            if base and root and url.startswith(base):
                p = self._to_path(url[len(base):], root)
                f = os.path.join(root, p)
                if not os.path.isfile(f):
                    return ("missing", p)
                d = Doc()
                d.feed(open(f, encoding="utf-8", errors="replace").read())
                return ("ok", norm_space(d.title))
        return None


def is_url(p):
    return "://" in p or p.startswith("//")


def robots_of(doc):
    m = doc.metas("name", "robots")
    if not m:
        return None
    return ", ".join(x.strip() for x in m[0]["attrs"].get("content", "").lower().split(",") if x.strip())


def norm_robots(v):
    return None if v is None else ", ".join(x.strip() for x in v.lower().split(",") if x.strip())


def text_files(site):
    return [f for f in site.files if os.path.splitext(f)[1].lower() in TEXT_EXT]


# ---------------------------------------------------------------- checks

def c_one_way(site):
    host = site.peer_url.split("://", 1)[1].rstrip("/")
    needles = [host, host.rsplit("/", 1)[-1]]
    probs = []
    for f in text_files(site):
        if f in site.redirects:
            continue
        b = open(os.path.join(site.root, f), "rb").read()
        hits = [n for n in needles if n.encode() in b]
        if hits:
            probs.append(f"{f} names {hits[-1]}")
    return probs


def c_stub_shape(site):
    probs = []
    for frm, to in site.redirects.items():
        if not site.exists(frm):
            probs.append(f"{frm}: missing")
            continue
        raw = site.raw(frm)
        d = site.doc(frm)
        p = []
        if len(raw.encode("utf-8")) >= 2048:
            p.append("2 KB or more")
        if not norm_space(d.title):
            p.append("no <title>")
        anchors = d.by_tag("a")
        if len(anchors) != 1:
            p.append(f"{len(anchors)} <a>, not 1")
        links = d.by_tag("link")
        canon = [e for e in links if e["attrs"].get("rel", "").lower() == "canonical"]
        if len(canon) != 1 or len(links) != 1:
            p.append("not exactly one <link>, the canonical")
        if d.by_tag("script") or d.by_tag("nav"):
            p.append("has a script or a nav")
        refresh = d.metas("http-equiv", "refresh")
        m = re.match(r"^\s*0\s*;\s*url\s*=\s*(\S.*)$", refresh[0]["attrs"].get("content", ""), re.I) if len(refresh) == 1 else None
        if not m:
            p.append("no single meta refresh '0; url=...'")
        sent = re.findall(r'<p>This page has moved: <a href="([^"]+)">([^<]+)</a>\.</p>', raw)
        if len(sent) != 1:
            p.append("not exactly one 'This page has moved' sentence")
        if not p:
            own = site.url_of(frm)
            want = to if is_url(to) else site.base + to
            got = {urljoin(own, canon[0]["attrs"]["href"].strip()), urljoin(own, m.group(1).strip().strip("'\"")),
                   urljoin(own, html.unescape(sent[0][0]))}
            if len(got) != 1:
                p.append("canonical, refresh and link differ: " + ", ".join(sorted(got)))
            elif got != {want}:
                p.append(f"points at {got.pop()}, not the declared {want}")
            else:
                t = site.title_at(want)
                if t and t[0] == "missing":
                    p.append(f"target {t[1]} is missing")
                elif t and norm_space(html.unescape(sent[0][1])) != t[1]:
                    p.append(f"link text is not the target's title {t[1]!r}")
        probs += [f"{frm}: {x}" for x in p]
    return probs


def c_stub_unlinked(site):
    probs = []
    for p in site.pages:
        if p in site.redirects or site.is_game(p):
            continue
        for a in site.doc(p).links():
            t, _ = site.resolve(p, a["attrs"]["href"])
            if t in site.redirects:
                probs.append(f"{p} links the stub {t}")
    sm = os.path.join(site.root, "sitemap.xml")
    if os.path.isfile(sm):
        locs = re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", open(sm, encoding="utf-8").read())
        probs += [f"sitemap.xml lists the stub {s}" for s in site.redirects if site.url_of(s) in locs]
    return probs


def c_orphans(site):
    r = site.reach()
    return [f"orphan: {p}" for p in site.public() if p not in r]


def c_unlisted(site):
    probs, r = [], site.reach()
    land = site.doc(site.landing) if site.exists(site.landing) else None
    linked = {site.resolve(site.landing, a["attrs"]["href"])[0] for a in land.links()} if land else set()
    for p, row in site.unlisted.items():
        if not site.exists(p):
            probs.append(f"{p}: missing")
            continue
        want, got = norm_robots(row.get("robots")), robots_of(site.doc(p))
        if want != got:
            probs.append(f"{p}: robots {got!r}, declared {want!r}")
        if p in linked:
            probs.append(f"{p}: linked from the landing page")
        elif p in r:
            probs.append(f"{p}: reachable from the landing page")
    for p in site.cfg.get("indexed", []):
        if not site.exists(p):
            probs.append(f"{p}: missing")
        elif "noindex" in (robots_of(site.doc(p)) or ""):
            probs.append(f"{p}: carries noindex")
    return probs


def c_removed(site):
    probs = []
    removed = site.cfg.get("removed", [])
    for p in removed:
        if os.path.exists(os.path.join(site.root, p)):
            probs.append(f"{p}: still in the tree")
        dn = os.path.dirname(p)
        if dn and os.path.isdir(os.path.join(site.root, dn)):
            probs.append(f"{dn}/: still in the tree")
    needles = {p: (os.path.dirname(p) + "/" if p.endswith("/index.html") else p) for p in removed}
    sources = [(os.path.join(site.root, f), f) for f in site.files]
    cdir = os.path.dirname(site.cfg_path)
    for f in sorted(os.listdir(cdir)):
        if f.endswith(".json"):
            sources.append((os.path.join(cdir, f), "config dir: " + f))
    for path, label in sources:
        try:
            b = open(path, "rb").read()
        except OSError:
            continue
        if os.path.abspath(path) == site.cfg_path:
            c = dict(site.cfg)
            c.pop("removed", None)
            b = json.dumps(c).encode()
        for p, n in needles.items():
            if n.encode() in b:
                probs.append(f"{label} names {n}")
    return probs


def layers_annex(site):
    probs = []
    st = site.stations() or {"stations": [], "spurs": []}
    S, SP = st.get("stations", []), st.get("spurs", [])
    urls = {p for s in S for p in [s.get("expert")] + list(s.get("also") or []) if p and is_url(p)}
    urls |= {sp["expert"] for sp in SP if is_url(sp.get("expert", ""))}
    # (a) the beginner surfaces carry a visible switch
    land = site.doc(site.landing)
    if not (any(site.resolve(site.landing, a["attrs"]["href"])[0] == "ride/index.html" for a in land.links(level0=True)
                if visible(a))
            or any(visible(a) and a["attrs"].get("data-switch") == "expert" for a in land.links())):
        probs.append("(a) the landing page has no level-0 link to the ride and no visible switch")
    begin = ["ride/index.html"] + [sp["beginner"] for sp in SP if sp.get("beginner")]
    for p in begin:
        if not site.exists(p):
            probs.append(f"(a) {p}: missing")
        elif not any(visible(a) and a["attrs"].get("data-switch") == "expert" for a in site.doc(p).links()):
            probs.append(f"(a) {p}: no visible switch")
    starts = sorted({f for f in site.pages if f.endswith("/start/index.html")} | {s["start"] for s in S if s.get("start")})
    for p in starts:
        if not site.exists(p):
            probs.append(f"(a) {p}: missing")
            continue
        n = sum(1 for a in site.doc(p).links() if a["attrs"].get("data-switch") == "expert" and visible(a))
        if n != 1:
            probs.append(f"(a) {p}: {n} visible switches, not 1")
    # (b), (c) the hatch on every local expert, also and spur page leads to a beginner surface
    surfaces = set(begin) | {s["start"] for s in S if s.get("start")}
    local = [(p, s) for s in S for p in [s.get("expert")] + list(s.get("also") or []) if p and not is_url(p)]
    local += [(sp["expert"], None) for sp in SP if not is_url(sp["expert"])]
    for p, s in local:
        if not site.exists(p):
            probs.append(f"(b) {p}: missing")
            continue
        h = site.doc(p).body_first
        if not h or h["tag"] != "a" or "hatch" not in classes(h):
            probs.append(f"(b) {p}: <body> does not open with a.hatch")
            continue
        t, _ = site.resolve(p, h["attrs"].get("href"))
        if t not in surfaces:
            probs.append(f"(c) {p}: hatch leads to {t}, not a beginner surface")
    # (d) a start page and its expert page round-trip
    for s in S:
        if s.get("start") and s.get("expert") and not is_url(s["expert"]) and site.exists(s["start"]) and site.exists(s["expert"]):
            sw = [a for a in site.doc(s["start"]).links() if a["attrs"].get("data-switch") == "expert"]
            if not sw or site.resolve(s["start"], sw[0]["attrs"]["href"])[0] != s["expert"]:
                probs.append(f"(d) station {s['id']}: the start page's switch does not lead to its expert page")
            h = site.doc(s["expert"]).body_first
            if not h or site.resolve(s["expert"], h["attrs"].get("href"))[0] != s["start"]:
                probs.append(f"(d) station {s['id']}: the expert page's hatch does not lead to its start page")
    # (e) a link to an FTM station opens a new tab, and its station-data row is marked external
    for p in ("ride/index.html", site.landing):
        if not site.exists(p):
            continue
        for a in site.doc(p).links():
            if a["attrs"]["href"].strip() in urls:
                if a["attrs"].get("target") != "_blank" or "noopener" not in a["attrs"].get("rel", "").split():
                    probs.append(f"(e) {p}: the link to {a['attrs']['href']} does not open a new tab with noopener")
    sd = os.path.join(site.root, "js", "station-data.js")
    if urls and os.path.isfile(sd):
        t = open(sd, encoding="utf-8").read()
        m = re.search(r"=\s*(\[.*\])\s*;", t, re.S)
        rows = json.loads(m.group(1)) if m else []
        for r in rows:
            if r.get("expert") and is_url(r["expert"]) and r.get("external") is not True:
                probs.append(f"(e) js/station-data.js: station {r.get('id')} is a URL without \"external\": true")
    return probs


def layers_ftm(site):
    probs = []
    land = site.doc(site.landing)
    if not any(visible(a) and a["attrs"].get("data-switch") == "expert" for a in land.links()):
        probs.append("(a) the landing page has no visible switch")
    if any("hatch" in classes(a) for a in land.by_tag("a")):
        probs.append("(a) the landing page has a hatch")
    for p in site.public():
        if p == site.landing:
            continue
        h = site.doc(p).body_first
        if not h or h["tag"] != "a" or "way-down" not in classes(h):
            probs.append(f"(b) {p}: <body> does not open with a.way-down")
        elif site.resolve(p, h["attrs"].get("href"))[0] != site.landing:
            probs.append(f"(b) {p}: the way down does not lead to the landing page")
    return probs


def c_layers(site):
    return layers_annex(site) if site.kind == "annex" else layers_ftm(site)


def c_ride_direction(site):
    if site.kind == "ftm":
        rides = [f for f in site.files if f.startswith("ride/") or os.path.basename(f) == "stations.json"]
        return ([f"a ride on this root: {', '.join(rides[:5])}"] if rides else [], "no ride on this root")
    st = site.stations() or {"stations": [], "spurs": []}
    pages = [(f"station {s['id']}", p) for s in st["stations"] for p in [s.get("expert")] + list(s.get("also") or []) if p]
    pages += [(f"spur {sp['expert']}", sp["expert"]) for sp in st["spurs"]]
    probs = []
    for who, p in pages:
        if not is_url(p):
            continue
        if not FTM_URL.match(p):
            probs.append(f"{who}: {p} is not on https://freethemath.org/")
        elif site.ftm_root:
            f = Site._to_path(p[len("https://freethemath.org/"):].split("#")[0], site.ftm_root)
            if not os.path.isfile(os.path.join(site.ftm_root, f)):
                probs.append(f"{who}: {p} is not a file under the FTM root ({f})")
    return probs


def c_landing_identity(site):
    d = site.doc(site.landing)
    stops = next((i for i, c in d.comments if STOPS_MARK in c), None)
    before = [e for e in d.els if (stops is None or e["i"] < stops) and not e["lvl_hidden"]]
    probs = []
    if stops is None:
        probs.append("no <!-- BEGIN STOPS marker")
    if not any(e["tag"] == "h1" for e in before):
        probs.append("no level-0 <h1> before the station list")
    pur = [e for e in before if e["attrs"].get("id") == "site-purpose"]
    if not pur:
        probs.append('no level-0 id="site-purpose" before the station list')
    elif not ("research" in pur[0]["text"].lower() and "tutorial" in pur[0]["text"].lower()):
        probs.append('site-purpose does not say "research" and "tutorial"')
    au = [e for e in before if e["attrs"].get("id") == "site-author"]
    who = site.cfg.get("author", {})
    if not au:
        probs.append('no level-0 id="site-author" before the station list')
    else:
        if who.get("name", "\0") not in norm_space(au[0]["text"]):
            probs.append("site-author does not name the author")
        if "https://orcid.org/" + who.get("orcid", "\0") not in [h.strip() for h in au[0]["hrefs"]]:
            probs.append("site-author does not link the ORCID")
    return probs


def _norm_url(site, page, u):
    full = urljoin(site.base + page, u.strip()).split("#")[0]
    return full[: -len("index.html")] if full.endswith("/index.html") else full


def c_landing_research(site):
    d = site.doc(site.landing)
    have = {_norm_url(site, site.landing, a["attrs"]["href"]) for a in d.links(level0=True)}
    probs = [f"no level-0 link to {u}" for u in site.cfg.get("research_links", [])
             if _norm_url(site, site.landing, u) not in have]
    probs += [f"<{e['tag']}> has data-level=\"hub\"" for e in d.els if e["attrs"].get("data-level") == "hub"]
    return probs


def c_landing_delist(site):
    d, raw = site.doc(site.landing), site.raw(site.landing)
    probs = []
    for p in site.unlisted:
        if any(site.resolve(site.landing, a["attrs"]["href"])[0] == p for a in d.links()):
            probs.append(f"the landing page links {p}")
        rows = re.findall(r"""\bpath\s*:\s*(['"])(.*?)\1""", raw)
        if any(site.resolve(site.landing, r[1])[0] == p for r in rows):
            probs.append(f"MANIFEST has a row for {p}")
    return probs


def c_doi_lock(site):
    lock = site.cfg.get("doi_lock")
    if not lock:
        return []
    lf = os.path.join(os.path.dirname(site.cfg_path), lock["list"])
    want = [l.strip() for l in open(lf, encoding="utf-8") if l.strip() and not l.startswith("#")]
    have = [f for f in site.files if f.startswith(lock["dir"])]
    probs = [f"added: {f}" for f in have if f not in want] + [f"gone: {f}" for f in want if f not in have]
    return probs


def c_og_images(site):
    probs = []
    for p in site.pages:
        if site.is_game(p):
            continue
        d = site.doc(p)
        for e in d.metas("property", "og:image") + d.metas("name", "twitter:image"):
            u = e["attrs"].get("content", "").strip()
            t, _ = site.resolve(p, u)
            if t is not None and not site.exists(t):
                probs.append(f"{p}: {t} is missing")
    return sorted(set(probs))


def c_compass_status(site):
    probs = []
    for p in site.cfg.get("status_pages", []):
        if not site.exists(p):
            probs.append(f"{p}: missing")
            continue
        src = [a for a in site.doc(p).links() if "data-status-source" in a["attrs"]]
        if not any(site.resolve(p, a["attrs"]["href"])[0] == "kicked-recovery/index.html" for a in src):
            probs.append(f"{p}: no a[data-status-source] to kicked-recovery/")
        if "shown to work" in site.raw(p).lower():
            probs.append(f"{p}: says 'shown to work'")
    sj = os.path.join(site.root, "ride", "stations.json")
    if os.path.isfile(sj) and "shown to work" in open(sj, encoding="utf-8").read().lower():
        probs.append("ride/stations.json: says 'shown to work'")
    gj = os.path.join(site.root, "ride", "glossary.json")
    term = None
    if os.path.isfile(gj):
        graw = open(gj, encoding="utf-8").read()
        if "shown to work" in graw.lower():
            probs.append("ride/glossary.json: says 'shown to work'")
        term = (json.loads(graw).get("terms") or {}).get("Criticality Compass")
    tip = [p for p in site.pages if 'data-term="Criticality Compass"' in site.raw(p)]
    probs += [f"{p}: renders the Criticality Compass tooltip and says 'shown to work'" for p in tip
              if "shown to work" in site.raw(p).lower()]
    if term is not None and not tip:
        probs.append("ride/glossary.json has the term Criticality Compass but no page renders it")
    return probs


def c_ftm_content(site):
    probs = []
    for f in text_files(site):
        if f in site.redirects:
            continue
        t = open(os.path.join(site.root, f), encoding="utf-8", errors="replace").read()
        probs += [f"{f}: {w!r}" for w in site.cfg.get("forbidden_terms", []) if w in t]
    return probs


def c_fragments(site):
    ex = {(r["page"], r["fragment"]) for r in site.cfg.get("fragment_exempt", [])}
    probs = []
    for p in site.pages:
        if site.cls(p) in ("game", "stub"):
            continue
        raw = site.raw(p)
        targets = {m.group(2) for m in re.finditer(r"""\bhref=(["'])#([^"']+)\1""", raw)}
        ids = {m.group(2) for m in re.finditer(r"""\b(?:id|name)=(["'])([^"']*)\1""", raw)}
        probs += [f"{p}: #{x}" for x in sorted(targets - ids) if (p, x) not in ex]
    return probs


def c_ftm_basics(site):
    probs = []
    pub = site.public()
    if not site.exists("favicon.svg"):
        probs.append("no favicon.svg")
    if not site.exists("404.html"):
        probs.append("no 404.html")
    for p in pub:
        d = site.doc(p)
        icons = [e for e in d.by_tag("link") if "icon" in e["attrs"].get("rel", "").lower().split()]
        if not any(site.resolve(p, e["attrs"].get("href"))[0] == "favicon.svg" for e in icons):
            probs.append(f"{p}: does not link favicon.svg")
        canon = [e for e in d.by_tag("link") if e["attrs"].get("rel", "").lower() == "canonical"]
        if len(canon) != 1 or canon[0]["attrs"].get("href", "").strip() != site.url_of(p):
            probs.append(f"{p}: not exactly one canonical equal to {site.url_of(p)}")
    for p in site.pages:
        t = norm_space(site.doc(p).title)
        if len(t) > 65:
            probs.append(f"{p}: <title> of {len(t)} characters")
        for e in site.doc(p).els:
            for k in ("href", "src"):
                v = e["attrs"].get(k)
                if v is None or not v.strip() or re.match(r"^([a-z][a-z0-9+.-]*:|//|#)", v.strip(), re.I):
                    continue
                t2, _ = site.resolve(p, v)
                if t2 is None or not site.exists(t2):
                    probs.append(f"{p}: {k}={v!r} is not a file")
        for e in site.doc(p).els:
            if re.match(r"^n\d+$", e["attrs"].get("id", "")):
                if not any(h.strip().startswith("https://doi.org/") for h in e["hrefs"]) \
                        and not e["attrs"].get("data-no-doi", "").strip():
                    probs.append(f"{p}: reference {e['attrs']['id']} has no DOI link and no data-no-doi")
    sm = os.path.join(site.root, "sitemap.xml")
    if not os.path.isfile(sm):
        probs.append("no sitemap.xml")
    else:
        locs = re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", open(sm, encoding="utf-8").read())
        want = {site.url_of(p) for p in pub if "noindex" not in (robots_of(site.doc(p)) or "")}
        if sorted(locs) != sorted(want):
            probs.append("sitemap.xml lists " + ", ".join(sorted(set(locs) ^ want) or ["duplicates"]) + " wrongly")
    rb = os.path.join(site.root, "robots.txt")
    if not os.path.isfile(rb) or not re.search(r"(?im)^\s*sitemap:\s*" + re.escape(site.base + "sitemap.xml") + r"\s*$",
                                               open(rb, encoding="utf-8").read()):
        probs.append("robots.txt does not name the sitemap")
    if site.exists(site.landing):
        have = {_norm_url(site, site.landing, a["attrs"]["href"]) for a in site.doc(site.landing).links()}
        probs += [f"the landing page does not link {u}" for u in site.cfg.get("research_links", [])
                  if _norm_url(site, site.landing, u) not in have]
    return probs


CHECKS = [
    ("one-way", {"ftm"}, c_one_way),
    ("stub-shape", {"annex", "ftm"}, c_stub_shape),
    ("stub-unlinked", {"ftm"}, c_stub_unlinked),
    ("orphans", {"annex", "ftm"}, c_orphans),
    ("unlisted", {"annex", "ftm"}, c_unlisted),
    ("removed", {"annex"}, c_removed),
    ("layers", {"annex", "ftm"}, c_layers),
    ("ride-direction", {"annex", "ftm"}, c_ride_direction),
    ("landing-identity", {"annex"}, c_landing_identity),
    ("landing-research", {"annex"}, c_landing_research),
    ("landing-delist", {"annex"}, c_landing_delist),
    ("doi-lock", {"annex"}, c_doi_lock),
    ("og-images", {"annex", "ftm"}, c_og_images),
    ("compass-status", {"annex"}, c_compass_status),
    ("ftm-content", {"ftm"}, c_ftm_content),
    ("fragments", {"annex", "ftm"}, c_fragments),
    ("ftm-basics", {"ftm"}, c_ftm_basics),
]


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--config", required=True)
    ap.add_argument("--root")
    ap.add_argument("--ftm-root")
    ap.add_argument("--only")
    ap.add_argument("--names", action="store_true")
    a = ap.parse_args()
    cfg = json.load(open(a.config, encoding="utf-8"))
    cdir = os.path.dirname(os.path.abspath(a.config))
    root = a.root or (os.path.join(cdir, cfg["root"]) if cfg.get("root") else None)
    if not root or not os.path.isdir(root):
        sys.exit(f"site-check: no root for site {cfg.get('site')!r}: give --root DIR")
    peer_root = os.path.join(cdir, cfg["peer_root"]) if cfg.get("peer_root") else None
    site = Site(cfg, a.config, root, a.ftm_root, peer_root)
    only = set(x.strip() for x in a.only.split(",")) if a.only else None
    if only:
        unknown = only - {n for n, _, _ in CHECKS}
        if unknown:
            sys.exit(f"site-check: unknown check(s): {', '.join(sorted(unknown))}")
    failed = []
    for name, sites, fn in CHECKS:
        if site.kind not in sites or (only and name not in only):
            continue
        res = fn(site)
        note = None
        if isinstance(res, tuple):
            res, note = res
        if res:
            failed.append(name)
        if not a.names:
            if res:
                print(f"FAIL {name}: " + "; ".join(res))
            else:
                print(f"PASS {name}" + (f" ({note})" if note else ""))
    if a.names:
        print(" ".join(sorted(failed)))
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
