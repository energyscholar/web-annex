#!/usr/bin/env python3
"""gloss-build.py: the tooltips of the criticality-detection pages (plan 1566 section 1.6), from docs/ride/glossary.json.

  python3 scripts/gloss-build.py           # rewrite the pages in PAGES
  python3 scripts/gloss-build.py --check   # rebuild in memory; exit 1 with one FAIL line per problem

Thin on purpose: the matcher and the writer are 1564's (ride_gloss.py, and gl_span / gloss_first / GL_END / levels
loaded from ride-build.py by importlib), and the judge is 1564's jargon check (jargon_problems, loaded from
check-stations.py). The block is one <article class="cd-panel">, the unit both of them see, so a key is glossed once,
at its first occurrence in the article, and is a repeat everywhere after it.

For each page and each article: (1) strip every builder gloss (a .tip.gl whose .tt id starts "cdgl-") back to its
bare word; (2) gloss_first(article, gl, prefix="cdgl-<tag>-<sid>-", skip_h3=True); (3) write the page.

--check FAILs on:
  stale         the page differs from its rebuild
  hand-placed   a .tip.gl that is not the builder's (no "cdgl-" id)
  data-term     a data-term that names no glossary key
  jargon        jargon_problems reports the page: a first occurrence inside a link or a heading, which gloss_first
                counts but never wraps (re-phrase the text)
  math-in-easy  on a surface page, a glossed key whose levels hold <math>, a TeX delimiter or an integral, sum,
                partial or nabla sign (conform's B2 regex)
  apostrophe    a possessive spelling the matcher can never wrap (APOSTROPHE_FORMS)
  block-shape   a <section id> that is not exactly one h2 plus one article.cd-panel; an article holding a tag outside
                ARTICLE_TAGS (an empty <div>, a mount or quiz container, is allowed; so is <span>, which is the
                builder's own gloss shape and is judged by hand-placed); a void tag inside a/em/strong/code; or a
                <summary> whose text holds a glossary word
A page with no article.cd-panel yet (a placeholder) is reported as such and not judged by jargon.
"""
import argparse, contextlib, html, importlib.util, io, os, re, sys
from html.parser import HTMLParser

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S = os.path.join(HERE, "scripts")
sys.path.insert(0, S)
import ride_gloss  # noqa: E402

# the two pages, their id tag and their conform role (conform.py scores the beginner page "surface")
PAGES = {"criticality-detection/index.html": ("easy", "surface"),
         "criticality-detection/expert/index.html": ("expert", "expert")}
APOSTROPHE_FORMS = ("Moran's", "Zipf's")
ARTICLE_TAGS = ("p", "h3", "ul", "ol", "li", "em", "strong", "code", "a", "details", "summary", "br")
FORBIDDEN = ("svg", "script", "style", "template", "button", "label", "input", "select", "textarea", "canvas", "img")
VOID = ("area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr")
B2 = re.compile(r"<math\b|\\\(|\\\[|\$\$|[∫∑∂∇]")


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, os.path.join(S, file))
    m = importlib.util.module_from_spec(spec)
    with contextlib.redirect_stdout(io.StringIO()):
        spec.loader.exec_module(m)
    return m


rb = load("ride_build", "ride-build.py")
cs = load("check_stations", "check-stations.py")

ARTICLE = re.compile(r'(<article class="cd-panel"[^>]*>)(.*?)(</article>)', re.S)
SECTION = re.compile(r"<section\b([^>]*)>(.*?)</section>", re.S)
BUILT = re.compile(r'<span class="tip gl" tabindex="0" data-term="[^"]*">([^<]*)<span class="tt" id="cdgl-[^"]*">.*?'
                   + re.escape(rb.GL_END) + r"</span></span>", re.S)


def strip(markup):
    return BUILT.sub(lambda m: m.group(1), markup)


def sid_at(raw, pos):
    """The id of the <section> that is open at pos, else the article's own id, else 'page'."""
    best = None
    for m in SECTION.finditer(raw):
        if m.start() < pos < m.end():
            best = (re.search(r'\bid="([^"]+)"', m.group(1)) or [None, None])[1]
    if best:
        return best
    a = re.match(r'<article[^>]*\bid="([^"]+)"', raw[pos:])
    return a.group(1) if a else "page"


def build(raw, gl, tag):
    out, last = [], 0
    for m in ARTICLE.finditer(raw):
        sid = sid_at(raw, m.start())
        out.append(raw[last:m.start()])
        out.append(m.group(1) + rb.gloss_first(strip(m.group(2)), gl, prefix=f"cdgl-{tag}-{sid}-", skip_h3=True) + m.group(3))
        last = m.end()
    out.append(raw[last:])
    return "".join(out)


class Shape(HTMLParser):
    """The static tags of one article: what block-shape judges."""

    def __init__(self, words_pat):
        super().__init__(convert_charrefs=True)
        self.stack, self.bad, self.pat, self.summ = [], [], words_pat, None

    def handle_starttag(self, tag, attrs):
        if tag in FORBIDDEN:
            self.bad.append(f"static <{tag}>")
        elif tag not in ARTICLE_TAGS and tag not in ("div", "span"):
            self.bad.append(f"<{tag}> is not an article tag")
        if tag in VOID and any(t in ("a", "em", "strong", "code") for t in self.stack):
            self.bad.append(f"void <{tag}> inside <{[t for t in self.stack if t in ('a', 'em', 'strong', 'code')][-1]}>")
        if tag in VOID:
            return
        if tag == "summary":
            self.summ = []
        self.stack.append(tag)
        if "div" in self.stack[:-1]:
            self.bad.append(f"<{tag}> inside a <div> (a mount or quiz container is empty in the source)")

    def handle_endtag(self, tag):
        if tag == "summary" and self.summ is not None:
            t = "".join(self.summ)
            m = self.pat.search(t)
            if m:
                self.bad.append(f"<summary> holds {m.group(0)!r}")
            self.summ = None
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i] == tag:
                del self.stack[i:]
                break

    def handle_data(self, data):
        if self.summ is not None:
            self.summ.append(data)
        if data.strip() and self.stack and self.stack[-1] == "div":
            self.bad.append("text inside a <div> (a mount or quiz container is empty in the source)")


def block_shape(raw, gl):
    pat = ride_gloss.pattern(ride_gloss.jargon(gl))
    probs = []
    for m in SECTION.finditer(raw):
        sid = (re.search(r'\bid="([^"]+)"', m.group(1)) or [None, "?"])[1]
        body = m.group(2)
        mm = re.fullmatch(r'\s*<h2\b[^>]*>[^<]*</h2>\s*<article class="cd-panel"[^>]*>(.*)</article>\s*', body, re.S)
        if not mm or "<article" in mm.group(1):
            probs.append((sid, "not exactly one h2 (plain text) plus one article.cd-panel"))
            continue
        p = Shape(pat)
        p.feed(strip(mm.group(1)))
        for b in dict.fromkeys(p.bad):
            probs.append((sid, b))
    return probs


def text_of(raw):
    t = re.sub(r"<(script|style)\b.*?</\1>", " ", raw, flags=re.S)
    return html.unescape(re.sub(r"<[^>]+>", " ", t)).replace("’", "'")


def check(rel, raw, built, gl, path):
    tag, role = PAGES[rel]
    fails = []
    if built != raw:
        fails.append(f"FAIL gloss stale {rel}")
    s = strip(raw)
    for c in re.findall(r'class="([^"]*)"', s):
        if {"tip", "gl"} <= set(c.split()):
            fails.append(f"FAIL gloss hand-placed {rel} (a .tip.gl without a cdgl- id)")
    # plan 1566 P9 (gate B, ruling A14 B1): with the builder's own spans stripped, no tooltip class may remain on either page
    for c in re.findall(r'class="([^"]*)"', s):
        if {"tip", "tt"} & set(c.split()):
            fails.append(f"FAIL gloss tip-unbuilt {rel} (a tooltip the builder did not write)")
    for t in re.findall(r'data-term="([^"]*)"', raw):
        if html.unescape(t) not in gl["terms"]:
            fails.append(f"FAIL gloss data-term {rel} {html.unescape(t)!r}")
    if ARTICLE.search(raw):
        for pr in cs.jargon_problems(path, gl):
            m = re.match(r"(.*?): the first '(.*?)' is", pr)
            fails.append(f"FAIL gloss jargon {rel} {m.group(1)} {m.group(2)}" if m else f"FAIL gloss jargon {rel} {pr}")
    else:
        print(f"note: {rel} has no article.cd-panel yet (a placeholder); jargon not judged")
    if role == "surface":
        for k in dict.fromkeys(html.unescape(t) for t in re.findall(r'data-term="([^"]*)"', built)):
            if k in gl["terms"] and B2.search(rb.levels(k, gl["terms"][k])):
                fails.append(f"FAIL gloss math-in-easy {rel} {k}")
    # a cite line quotes a source's title verbatim and the matcher never scans it (gloss_first skips p.cite), so a
    # possessive in a title is not a spelling to re-phrase (plan 1566 P5b: Schwab et al. 2014, Aitchison et al. 2016)
    txt = text_of(re.sub(r'<p class="cite">.*?</p>', " ", raw, flags=re.S))
    for f in APOSTROPHE_FORMS:
        if f in txt:
            fails.append(f"FAIL gloss apostrophe {rel} {f}")
    for sid, why in block_shape(raw, gl):
        fails.append(f"FAIL gloss block-shape {rel} {sid}: {why}")
    return fails


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--root", default=os.path.join(HERE, "docs"))
    a = ap.parse_args()
    gl = ride_gloss.load(os.path.join(a.root, "ride", "glossary.json"))
    fails = []
    for rel, (tag, role) in PAGES.items():
        path = os.path.join(a.root, rel)
        raw = open(path, encoding="utf-8").read()
        built = build(raw, gl, tag)
        n = len(re.findall(r'id="cdgl-', built))
        if a.check:
            fails += check(rel, raw, built, gl, path)
        elif built != raw:
            open(path, "w", encoding="utf-8").write(built)
            print(f"rewrote: {rel} ({n} glosses)")
        else:
            print(f"unchanged: {rel} ({n} glosses)")
    if a.check:
        for f in fails:
            print(f)
        print(f"gloss-build --check: {len(fails)} problem(s)")
        sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
