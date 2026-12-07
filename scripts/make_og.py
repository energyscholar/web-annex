#!/usr/bin/env python3
"""make_og.py — draw a 1200x630 og:image card for a page, in the style of the cards in docs/art/og/.

    python3 scripts/make_og.py kosterlitz-thouless renormalization-group

Each argument is a page directory under docs/; the card is written to docs/art/og/<name>.png. The title and
the description are read from the page's own og:title and og:description. The fonts are Noto Sans Regular and
Bold, located with fc-match. Needs Pillow.
"""
import html, os, re, subprocess, sys
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCS = os.path.join(ROOT, "docs")
W, H = 1200, 630
BG0, BG1 = (20, 32, 57), (15, 23, 42)          # gradient: top-left to the rest of the card
ACCENT = (6, 182, 212)                         # the "Tutorial" accent of the existing cards
TITLE, BODY, FOOT, DIM = (248, 250, 252), (203, 213, 225), (226, 232, 240), (148, 163, 184)
LEFT, RIGHT = 80, 1120
NODES = [(956, 110, 9), (1056, 140, 7), (876, 190, 7), (996, 210, 8), (1106, 220, 6)]
EDGES = [(0, 1), (1, 4), (0, 2), (0, 3), (2, 3), (3, 4)]


def font(style, size):
    path = subprocess.run(["fc-match", "-f", "%{file}", f"Noto Sans:style={style}"],
                          capture_output=True, text=True, check=True).stdout
    return ImageFont.truetype(path, size)


def meta(page, prop):
    s = open(os.path.join(DOCS, page, "index.html"), encoding="utf-8").read()
    m = re.search(r'<meta property="%s" content="([^"]*)"' % re.escape(prop), s)
    if not m:
        sys.exit(f"{page}: no {prop}")
    return html.unescape(m.group(1))


def wrap(draw, text, f, width, max_lines):
    words, lines, cur = text.split(), [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if draw.textlength(t, font=f) <= width:
            cur = t
        else:
            lines.append(cur)
            cur = w
    lines.append(cur)
    if len(lines) > max_lines:
        lines = lines[:max_lines]
        last = lines[-1]
        while draw.textlength(last + "…", font=f) > width:
            last = last.rsplit(" ", 1)[0]
        lines[-1] = last.rstrip(",;:—– ") + "…"
    return lines


def card(page):
    im = Image.new("RGB", (W, H), BG1)
    px = im.load()
    for y in range(H):
        for x in range(W):
            t = min(1.0, ((x / W) ** 2 + (y / H) ** 2) ** 0.5 / 1.0)
            px[x, y] = tuple(round(a + (b - a) * t) for a, b in zip(BG0, BG1))
    d = ImageDraw.Draw(im, "RGBA")
    d.rectangle([0, 0, 11, H], fill=ACCENT)
    for a, b in EDGES:
        d.line([NODES[a][:2], NODES[b][:2]], fill=ACCENT + (110,), width=2)
    for x, y, r in NODES:
        d.ellipse([x - r, y - r, x + r, y + r], fill=ACCENT + (230,))

    tag = font("Bold", 20)
    x = LEFT
    for ch in "TUTORIAL":
        d.text((x, 76), ch, font=tag, fill=ACCENT)
        x += d.textlength(ch, font=tag) + 4

    title = meta(page, "og:title")
    tf = font("Bold", 64)
    lines = wrap(d, title, tf, RIGHT - LEFT, 2)
    y = 112
    for ln in lines:
        d.text((LEFT, y), ln, font=tf, fill=TITLE)
        y += 76
    bf = font("Regular", 29)
    y += 18
    for ln in wrap(d, meta(page, "og:description"), bf, RIGHT - LEFT - 70, 3 if len(lines) == 1 else 2):
        d.text((LEFT, y), ln, font=bf, fill=BODY)
        y += 39

    ff, fr = font("Bold", 22), font("Regular", 22)
    d.text((LEFT, 530), "Argus & Bruce Stephenson", font=ff, fill=FOOT)
    host = "energyscholar.github.io"
    d.text((RIGHT - d.textlength(host, font=fr), 530), host, font=fr, fill=DIM)
    out = os.path.join(DOCS, "art", "og", page.strip("/").replace("/", "-") + ".png")
    im.save(out, optimize=True)
    print("wrote", os.path.relpath(out, ROOT))


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    for p in sys.argv[1:]:
        card(p)
