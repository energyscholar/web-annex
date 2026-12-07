#!/usr/bin/env python3
"""Generate the figures for freethemath.org/compass/ from simulated or schematic data.

Run from the repo root:  python3 figures-src/make_compass_figures.py

Writes only img/compass-*: five page figures, the card thumbnail and the
social card. Deterministic: fixed seed, fixed SVG hash salt, no date metadata.
Needs numpy, scipy and matplotlib. Self-contained: it copies the few helpers
it needs from make_figures.py rather than importing that script.
"""

import logging
import os
import warnings

import numpy as np
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.colors import ListedColormap  # noqa: E402
from matplotlib.patches import Polygon, FancyArrowPatch, Wedge, Circle  # noqa: E402
from matplotlib.path import Path  # noqa: E402
from scipy.ndimage import gaussian_filter  # noqa: E402

logging.getLogger("matplotlib.font_manager").setLevel(logging.ERROR)
warnings.filterwarnings("ignore", message="Glyph .* missing from font")

SEED = 20261201
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG = os.path.join(ROOT, "docs", "criticality-compass", "introduction", "img")

# ---- palette: the house slate theme (same values as make_figures.py) --------
BG = "#1e293b"
INK = "#cbd5e1"
HEAD = "#f1f5f9"
MUTED = "#94a3b8"
GRID = "#334155"
NAVY = "#172554"
BLUE = "#3b82f6"
RED = "#ef4444"
AMBER = "#f59e0b"
PURPLE = "#a855f7"
CYAN = "#06b6d4"
GREEN = "#22c55e"

matplotlib.rcParams.update({
    "svg.hashsalt": "compass",
    "svg.fonttype": "none",
    "font.family": "sans-serif",
    "font.sans-serif": ["system-ui", "Segoe UI", "Roboto", "DejaVu Sans"],
    "font.size": 11,
    "figure.facecolor": BG,
    "axes.facecolor": BG,
    "savefig.facecolor": BG,
    "axes.edgecolor": GRID,
    "axes.labelcolor": INK,
    "axes.titlecolor": HEAD,
    "text.color": INK,
    "xtick.color": MUTED,
    "ytick.color": MUTED,
    "lines.linewidth": 1.8,
    "path.simplify": True,
})

TC = 2.0 / np.log(1 + np.sqrt(2))       # 2D Ising critical temperature
LATTICE_CMAP = ListedColormap([NAVY, CYAN])


def rng_for(k):
    """One independent, reproducible stream per figure."""
    return np.random.default_rng([SEED, k])


def save_svg(fig, name):
    path = os.path.join(IMG, name)
    fig.savefig(path, format="svg", metadata={"Date": None})
    plt.close(fig)
    return path


def ising_snapshot(rng, temp, size=96, sweeps=1200, ordered=False):
    """Checkerboard Metropolis on a periodic 2D Ising lattice (copied helper)."""
    s = np.ones((size, size), dtype=np.int8) if ordered else \
        rng.choice(np.array([-1, 1], dtype=np.int8), size=(size, size))
    ii, jj = np.indices((size, size))
    masks = [((ii + jj) % 2 == c) for c in (0, 1)]
    beta = 1.0 / temp
    for _ in range(sweeps):
        for m in masks:
            nb = (np.roll(s, 1, 0) + np.roll(s, -1, 0) +
                  np.roll(s, 1, 1) + np.roll(s, -1, 1)).astype(np.int16)
            de = 2 * s.astype(np.int16) * nb
            flip = (de <= 0) | (rng.random(s.shape) < np.exp(-beta * de))
            s = np.where(m & flip, -s, s).astype(np.int8)
    return s


_SNAPS = None


def magnet_snaps():
    """Three simulated magnets: cold (ordered), critical, hot (disordered)."""
    global _SNAPS
    if _SNAPS is None:
        rng = rng_for(1)
        _SNAPS = [
            ising_snapshot(rng, 1.6, ordered=True, sweeps=300),
            ising_snapshot(rng, TC),
            ising_snapshot(rng, 4.5, sweeps=200),
        ]
    return _SNAPS


def bare(ax):
    ax.set_xticks([])
    ax.set_yticks([])
    for sp in ax.spines.values():
        sp.set_visible(False)


def draw_strip(fig, gs_row, labels=True, highlight=True):
    """The magnet strip: ordered | critical | disordered."""
    snaps = magnet_snaps()
    names = ["ordered:\nall aligned",
             "the critical point:\npatches of every size",
             "disordered:\nfine noise"]
    axes = []
    for k, snap in enumerate(snaps):
        a = fig.add_subplot(gs_row[k])
        a.imshow(snap, cmap=LATTICE_CMAP, interpolation="none",
                 vmin=-1, vmax=1)
        a.set_xticks([])
        a.set_yticks([])
        for sp in a.spines.values():
            sp.set_visible(True)
            sp.set_linewidth(2.0 if (k == 1 and highlight) else 1.0)
            sp.set_color(AMBER if (k == 1 and highlight) else GRID)
        if labels:
            a.set_xlabel(names[k], fontsize=10,
                         color=AMBER if k == 1 else INK, labelpad=6)
        axes.append(a)
    return axes


# ---- F1: order, disorder, and the interesting middle ------------------------

def figure_f1():
    fig = plt.figure(figsize=(8.4, 3.6))
    gs = fig.add_gridspec(1, 3, wspace=0.12, left=0.03, right=0.97,
                          top=0.95, bottom=0.27)
    axes = draw_strip(fig, [gs[0, 0], gs[0, 1], gs[0, 2]])
    fig.text(0.5, 0.035, "colder  ←   temperature   →  hotter",
             ha="center", color=MUTED, fontsize=10)
    del axes
    return [save_svg(fig, "compass-f1.svg")]


# ---- F2: a gauge above the strip ---------------------------------------------

NEEDLE_POS = 0.33     # where the schematic system sits along the strip (0..1)


def draw_gauge(ax, pos, labels=True):
    """A half-dial: left = ordered, top = critical point, right = disordered."""
    ax.set_xlim(-1.25, 1.25)
    ax.set_ylim(-0.18, 1.18)
    ax.set_aspect("equal")
    bare(ax)
    # coloured scale: blue (order) → amber (edge) → blue-grey (disorder)
    n = 60
    cols = []
    for i in range(n):
        t = i / (n - 1)
        d = abs(t - 0.5) * 2          # 0 at the edge, 1 at either end
        cols.append(AMBER if d < 0.12 else (BLUE if t < 0.5 else MUTED))
    for i in range(n):
        th1 = 180 - 180 * i / n
        th0 = 180 - 180 * (i + 1) / n
        ax.add_patch(Wedge((0, 0), 1.0, th0, th1, width=0.18,
                           facecolor=cols[i], edgecolor=cols[i], lw=0.3))
    # ticks
    for t in np.linspace(0, 1, 11):
        th = np.pi * (1 - t)
        r0, r1 = 0.76, 0.81
        ax.plot([r0 * np.cos(th), r1 * np.cos(th)],
                [r0 * np.sin(th), r1 * np.sin(th)], color=MUTED, lw=1)
    # needle
    th = np.pi * (1 - pos)
    ax.add_patch(FancyArrowPatch((0, 0), (0.9 * np.cos(th), 0.9 * np.sin(th)),
                                 arrowstyle="-|>", mutation_scale=16,
                                 color=HEAD, lw=2.4))
    ax.add_patch(Circle((0, 0), 0.06, color=HEAD))
    if labels:
        ax.text(-1.12, -0.12, "ordered", ha="left", color=BLUE, fontsize=10)
        ax.text(1.12, -0.12, "disordered", ha="right", color=MUTED,
                fontsize=10)
        ax.text(0, 1.07, "the edge", ha="center", color=AMBER, fontsize=10)


def figure_f2():
    fig = plt.figure(figsize=(8.4, 5.6))
    gs = fig.add_gridspec(2, 3, height_ratios=[1.15, 1], wspace=0.12,
                          hspace=0.12, left=0.03, right=0.97, top=0.97,
                          bottom=0.12)
    ax_g = fig.add_subplot(gs[0, :])
    draw_gauge(ax_g, NEEDLE_POS)
    ax_g.text(-1.22, 0.95, "how far from\nthe edge?", ha="left", va="top",
              color=HEAD, fontsize=11, fontweight="semibold")
    draw_strip(fig, [gs[1, 0], gs[1, 1], gs[1, 2]])
    return [save_svg(fig, "compass-f2.svg")]


# ---- F3, F4: a map with two settings ------------------------------------------

MC = np.array([0.55, 0.52])       # where the two edge lines meet


def edge_lines():
    """Two schematic boundary lines that meet at one point, MC."""
    t = np.linspace(0, 1, 200)
    # edge 1: from the lower left up to MC
    e1 = np.column_stack([MC[0] * t,
                          0.10 + (MC[1] - 0.10) * t ** 0.75])
    # edge 2: from MC out to the upper right
    e2 = np.column_stack([MC[0] + (1.0 - MC[0]) * t,
                          MC[1] + (0.94 - MC[1]) * t ** 1.4])
    # edge 3: from MC down to the lower right
    e3 = np.column_stack([MC[0] + (0.92 - MC[0]) * t,
                          MC[1] - MC[1] * t ** 0.8])
    return e1, e2, e3


def draw_map(ax, labels=True):
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    bare(ax)
    for sp in ("left", "bottom"):
        ax.spines[sp].set_visible(True)
        ax.spines[sp].set_color(MUTED)
    e1, e2, e3 = edge_lines()
    # shade the three regions lightly
    corner_ul = np.vstack([[0, 1], e1, e2, [1, 1]])
    corner_lr = np.vstack([[1, 0], e3[::-1], e2])
    corner_ll = np.vstack([[0, 0], e1, e3])
    ax.add_patch(Polygon(corner_ul, closed=True, facecolor=BLUE, alpha=0.13,
                         lw=0))
    ax.add_patch(Polygon(corner_lr, closed=True, facecolor=PURPLE, alpha=0.13,
                         lw=0))
    ax.add_patch(Polygon(corner_ll, closed=True, facecolor=MUTED, alpha=0.10,
                         lw=0))
    for e in (e1, e2, e3):
        ax.plot(e[:, 0], e[:, 1], color=AMBER, lw=2.6, solid_capstyle="round")
    ax.add_patch(Circle(MC, 0.022, color=HEAD, zorder=5))
    if labels:
        ax.set_xlabel("setting 1  →", color=INK, fontsize=10)
        ax.set_ylabel("setting 2  →", color=INK, fontsize=10)
        ax.text(0.18, 0.80, "one kind\nof order", color=BLUE, fontsize=10,
                ha="center")
        ax.text(0.86, 0.38, "another kind\nof order", color=PURPLE,
                fontsize=10, ha="center")
        ax.text(0.40, 0.12, "disorder", color=MUTED, fontsize=10,
                ha="center")
    return e1, e2, e3


def figure_f3():
    fig, ax = plt.subplots(figsize=(6.4, 5.0))
    fig.subplots_adjust(left=0.08, right=0.97, top=0.97, bottom=0.1)
    draw_map(ax)
    ax.annotate("edges meet here", xy=MC, xytext=(0.20, 0.55),
                color=HEAD, fontsize=10.5, ha="center",
                arrowprops=dict(arrowstyle="-|>", color=HEAD, lw=1.3))
    ax.text(0.80, 0.80, "edge", color=AMBER, fontsize=10, rotation=40)
    return [save_svg(fig, "compass-f3.svg")]


def figure_f4():
    fig, ax = plt.subplots(figsize=(6.4, 5.0))
    fig.subplots_adjust(left=0.08, right=0.97, top=0.97, bottom=0.1)
    e1, e2, e3 = draw_map(ax)
    # a steered path held just on the ordered (subcritical) side of edge 1,
    # drifting about that target and corrected back toward it
    rng = rng_for(4)
    line = e1[25:188]
    tang = np.gradient(line, axis=0)
    norm = np.column_stack([-tang[:, 1], tang[:, 0]])   # points into the order
    norm /= np.linalg.norm(norm, axis=1, keepdims=True)
    offset = 0.024
    dev = 0.012 * np.sin(np.linspace(0, 5 * np.pi, len(line)))
    dev += 0.002 * gaussian_filter(rng.standard_normal(len(line)), 3)
    path = line + norm * (offset + dev)[:, None]
    ax.plot(path[:, 0], path[:, 1], color=GREEN, lw=2.0, ls=(0, (5, 2)))
    ax.add_patch(FancyArrowPatch(path[-2], path[-1] + (path[-1] - path[-2]) * 4,
                                 arrowstyle="-|>", mutation_scale=14,
                                 color=GREEN, lw=2.0))
    # correction arrows where the path strays furthest from the edge:
    # short white arrows from just above the path down toward the edge line
    idx = [i for i in range(1, len(dev) - 1)
           if dev[i] > 0 and dev[i] > dev[i - 1] and dev[i] >= dev[i + 1]]
    for i in idx:
        start = line[i] + norm[i] * (offset + dev[i] + 0.05)
        end = line[i] + norm[i] * 0.006
        ax.add_patch(FancyArrowPatch(start, end, arrowstyle="-|>",
                                     mutation_scale=11, shrinkA=0, shrinkB=0,
                                     color=HEAD, lw=1.5, zorder=6))
    ax.text(0.06, 0.68, "steered, and held\njust on the ordered\nside of the edge",
            color=HEAD, fontsize=9.5, ha="left", va="top")
    ax.text(0.36, 0.56, "path", color=GREEN, fontsize=10.5)
    return [save_svg(fig, "compass-f4.svg")]


# ---- F5: a leaf with patches of open and closed pores -------------------------

def leaf_outline(n=400):
    t = np.linspace(0, 2 * np.pi, n)
    # a broad, slightly pointed leaf, long axis horizontal
    x = np.cos(t)
    y = 0.62 * np.sin(t) * (1 - 0.18 * np.cos(t)) * (0.75 + 0.25 * np.abs(np.sin(t)))
    return np.column_stack([x, y])


def figure_f5():
    rng = rng_for(5)
    fig, ax = plt.subplots(figsize=(7.2, 4.2))
    fig.subplots_adjust(left=0.02, right=0.98, top=0.98, bottom=0.12)
    ax.set_xlim(-1.35, 1.12)
    ax.set_ylim(-0.72, 0.72)
    ax.set_aspect("equal")
    bare(ax)
    outline = leaf_outline()
    ax.add_patch(Polygon(outline, closed=True, facecolor="#14532d",
                         edgecolor=GREEN, lw=2.0, zorder=1))
    # stem and midrib
    ax.plot([-1.30, -1.0], [0.0, 0.0], color=GREEN, lw=3, zorder=2)
    ax.plot([-1.0, 0.95], [0.0, 0.0], color="#4ade80", lw=1.2, alpha=0.7,
            zorder=2)
    # a patchy field: smoothed noise, thresholded into open/closed patches
    field = gaussian_filter(rng.standard_normal((60, 100)), 4.5)
    leaf = Path(outline)
    gx, gy = np.meshgrid(np.linspace(-0.97, 0.97, 52),
                         np.linspace(-0.58, 0.58, 30))
    pts = np.column_stack([gx.ravel(), gy.ravel()])
    pts = pts + rng.uniform(-0.008, 0.008, pts.shape)
    inside = leaf.contains_points(pts, radius=-0.05)
    pts = pts[inside]
    fi = ((pts[:, 1] + 0.62) / 1.24 * 59).astype(int)
    fj = ((pts[:, 0] + 1.0) / 2.0 * 99).astype(int)
    is_open = field[fi, fj] > 0.0
    ax.scatter(pts[is_open, 0], pts[is_open, 1], s=9, color=CYAN, lw=0,
               zorder=3)
    ax.scatter(pts[~is_open, 0], pts[~is_open, 1], s=9, color=NAVY, lw=0,
               zorder=3)
    ax.scatter([], [], s=30, color=CYAN, label="open pores")
    ax.scatter([], [], s=30, color=NAVY, edgecolor=MUTED, lw=0.6,
               label="closed pores")
    leg = ax.legend(loc="upper center", bbox_to_anchor=(0.5, -0.01), ncol=2,
                    frameon=False, fontsize=10, labelcolor=INK)
    del leg
    return [save_svg(fig, "compass-f5.svg")]


# ---- card thumbnail and social card -------------------------------------------

def draw_thumb(fig, labels):
    gs = fig.add_gridspec(1, 4, width_ratios=[1, 1, 1, 1.35], wspace=0.08,
                          left=0.02, right=0.98, top=0.94, bottom=0.06)
    draw_strip(fig, [gs[0, 0], gs[0, 1], gs[0, 2]], labels=False)
    ax = fig.add_subplot(gs[0, 3])
    draw_map(ax, labels=False)
    ax.spines["left"].set_visible(False)
    ax.spines["bottom"].set_visible(False)


def figure_thumb():
    # 560 x 160 px for the card on the landing page
    fig = plt.figure(figsize=(560 / 72, 160 / 72))
    draw_thumb(fig, labels=False)
    out = [save_svg(fig, "compass-thumb.svg")]

    # 1200 x 630 social card, no text
    fig = plt.figure(figsize=(12, 6.3), dpi=100)
    gs = fig.add_gridspec(2, 3, height_ratios=[1.05, 1], wspace=0.06,
                          hspace=0.08, left=0.17, right=0.83, top=0.96,
                          bottom=0.04)
    ax_g = fig.add_subplot(gs[0, :])
    draw_gauge(ax_g, NEEDLE_POS, labels=False)
    draw_strip(fig, [gs[1, 0], gs[1, 1], gs[1, 2]], labels=False)
    path = os.path.join(IMG, "compass-thumb.png")
    fig.savefig(path, format="png", dpi=100, metadata={"Software": None})
    plt.close(fig)
    out.append(path)
    return out


def main():
    os.makedirs(IMG, exist_ok=True)
    written = []
    for make in (figure_f1, figure_f2, figure_f3, figure_f4, figure_f5,
                 figure_thumb):
        written += make()
    total = 0
    for p in written:
        size = os.path.getsize(p)
        total += size
        print(f"{size:>9,d}  {os.path.relpath(p, ROOT)}")
    print(f"{total:>9,d}  total bytes")


if __name__ == "__main__":
    main()
