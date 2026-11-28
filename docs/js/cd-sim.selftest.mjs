#!/usr/bin/env node
/* cd-sim.selftest.mjs — the self-test of the criticality-detection simulation core (docs/js/cd-sim.js).
 *
 *   node docs/js/cd-sim.selftest.mjs                      run against the core beside this file
 *   node docs/js/cd-sim.selftest.mjs --engine <path>      run against another copy (used to see a test go red)
 *   node docs/js/cd-sim.selftest.mjs --only 4,5           run the named tests only
 *   node docs/js/cd-sim.selftest.mjs --pilot <from> <to>  coverage pilot: model-B series for pilot seeds from..to-1,
 *                                                         one JSON line per series on stdout (run off the reader's machine)
 *   node docs/js/cd-sim.selftest.mjs --pilot-merge <file>... writes cd-sim.pilot.json (rates, lower bounds, k_min)
 *   node docs/js/cd-sim.selftest.mjs --identity <ref.js>    the fit-core identity test (ruling A5) and the FSS identity (ruling A9):
 *                                                         this engine vs a reference copy
 *   node docs/js/cd-sim.selftest.mjs --pilot17 <from> <to>     test-17 pilot: one JSON line per pilot seed (off the reader's machine)
 *   node docs/js/cd-sim.selftest.mjs --pilot17-merge <file>...  adds the test-17 rates (s17_a..s17_f) and record to cd-sim.pilot.json
 *
 * Part 1 (plan 1566 phase 2a): the known answers of §1.8 tests 1-5, 13(a), 15 and 19, and the §1.7 declared objects.
 * Part 2 (phase 2b): tests 6 (fold first passage, held ramp), 11 (RBN one-step law; lambda-hat on the all-pairs mean),
 * 12 (H-null DFA) and 13(a) for the time-series, RBN and 1/f estimators.
 * Part 3 (phase 2c): tests 7 (2D Ising Binder at T_c), 8 (1D chain exact and sampled), 9 (Kinouchi-Copelli dynamic range),
 * 13(a) for the field, Ising and response estimators, 14 (Landau chi_eq and the loop), 17 (the spatial clauses across seeds,
 * from the 200-seed pilot: --pilot17 / --pilot17-merge) and 18 (the Fisher-information identity; argmax recorded).
 * Part 4 (phase 2d): tests 10 (the latent model's Zipf slope and c(T_f)), 13(a) for the latent, sandpile, extrapolation and
 * hysteresis estimators, 13(b) (the classification rule is a total first-match partition; the null mapping covers the six
 * nulls; the generated table's cells), 13(c) (the rubric is total and exclusive) and 16 (BTW against Dhar's exact <s>).
 * Part 5 (phase 3b, Ruling A9): tests 7b (fssSize in order = fssSweep), 11c (the Derrida map against the exact one-step law,
 * binomial) and 12b (dfaPoints reproduces dfa by OLS); the --identity mode gains the FSS identity block.
 * Ruling A10: test 13d (tValue reads t at n - 1 df) and the third --identity block (t-reps: only lo and hi move).
 * Every bound below is the derived one of §1.8; none is tuned. A coverage test reads its k_min from the pilot's rate by
 * the one binomial rule (coverageRule), and the pilot seeds are distinct from the test seeds (two salts).
 * No dependencies. Exit 1 on any failure.
 */

import { createHash } from 'node:crypto';

/* ---------------------------------------------------------------- the binomial coverage rule (§0, §1.8 (4)) */
function lnGamma(x) {
  var g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  var y = x, t = x + 5.5, s = 1.000000000190015;
  t -= (x + 0.5) * Math.log(t);
  for (var j = 0; j < 6; j++) s += g[j] / ++y;
  return -t + Math.log(2.5066282746310005 * s / x);
}
function binPmf(k, n, p) {
  if (p === 1) return k === n ? 1 : 0;
  return Math.exp(lnGamma(n + 1) - lnGamma(k + 1) - lnGamma(n - k + 1) + k * Math.log(p) + (n - k) * Math.log(1 - p));
}
/* P(X < k | n, p) */
export function binBelow(k, n, p) { var s = 0; for (var i = 0; i < k; i++) s += binPmf(i, n, p); return s; }
/* p_lo: the smallest p on {step, 2 step, ..., 1} with P(X >= x | n, p) >= 1 - conf (the one-sided Clopper-Pearson bound);
 * k_min: the largest k with P(X < k | m, p_lo) <= alpha. */
export function coverageRule(x, n, m, P) {
  var step = P.cov_p_step.v, tail = 1 - P.cov_lower_conf.v, alpha = P.cov_alpha.v, pLo = 1, i, N = Math.round(1 / step);
  for (i = 1; i <= N; i++) { var p = i * step; if (1 - binBelow(x, n, p) >= tail) { pLo = Math.round(p / step) * step; break; } }
  var kMin = 0;
  for (var k = 0; k <= m; k++) if (binBelow(k, m, pLo) <= alpha) kMin = k;
  return { p_hat: x / n, p_lo: +pLo.toFixed(3), k_min: kMin, false_fail: binBelow(kMin, m, pLo) };
}

/* ---------------------------------------------------------------- the model-B series both the pilot and tests 4-5 run */
export const TRUTH = { sigma: 0.98, naive: 0.98 * (12.626262626262626 / (12.626262626262626 + 4.5)), b: 12.626262626262626 / (12.626262626262626 + 4.5) };
export function seriesB(CD, kind, seed) {
  const C = CD.core, M = CD.PARAMS.modelB.v, rng = CD.rng(seed);
  if (kind === 'sub') {
    const A = C.activity(M.sigma, M.h, M.n_test, M.burn, rng), a = C.subsample(A, M.p_sub, rng), r = C.mr(a, rng);
    return { kind, seed, mr: pick(r), b: pick(r.b), naive: pick(r.naive), r1: r.rk ? r.rk[0] : null };
  }
  const N = CD.PARAMS.iid_null.v, x = C.activity(N.sigma, N.h, M.n_test, M.burn, rng), r = C.mr(x, rng), nv = C.naive(x, rng);
  return { kind, seed, mr: pick(r), b: pick(r.b), naive: pick(nv) };
}
function pick(o) { return o === undefined ? { kind: 'absent' } : o.kind === 'value' ? { kind: o.kind, v: o.v, lo: o.lo, hi: o.hi, se: o.se, boot_len: o.boot_len, dependence: o.dependence, n_undefined: o.n_undefined, method: o.method, pct_lo: o.pct_lo, pct_hi: o.pct_hi } : o; }
const covers = (o, t) => o.kind === 'value' && o.lo <= t && t <= o.hi;
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) * (x - m), 0) / (a.length - 1)); };
const median = (a) => { const b = a.slice().sort((p, q) => p - q), n = b.length; return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2; };
const UNION = new Set(['value', 'curve', 'hist', 'table', 'event', 'censored', 'tipped', 'absorbed', 'edge', 'not-evaluated', 'not-applicable']);

/* Devroye (1986, X.6) rejection sampler for the zeta law P(X = k) = k^-a / zeta(a), a > 1: exact. */
function zetaSample(a, rng) {
  const b = Math.pow(2, a - 1);
  for (;;) {
    const U = 1 - rng(), V = rng(), X = Math.floor(Math.pow(U, -1 / (a - 1))), T = Math.pow(1 + 1 / X, a - 1);
    if (V * X * (T - 1) / (b - 1) <= T / b) return X;
  }
}

/* ---------------------------------------------------------------- test 17: one seed of the spatial clauses (pilot and test) */
const vpick = (o) => (o && o.kind === 'value' ? { kind: 'value', v: o.v, lo: o.lo, hi: o.hi, se: o.se } : { kind: o ? o.kind : 'absent' });
export const S17_KEYS = ['a', 'b', 'c', 'd', 'e', 'f'];
export function seed17(CD, salt, k) {
  const C = CD.core, P = CD.PARAMS, Tc = C.ISING_TC, rng = CD.rng(CD.seedFor(salt, k)), cut = CD.CUTS.F4_kappa.lo;
  const tc = C.cavagnaPanel({ model: 'ising', T: Tc }, rng), hot = C.cavagnaPanel({ model: 'ising', T: 1.3 * Tc }, rng);
  const p1 = C.p1Of(C.metropolisFrames(32, Tc, P.p1_pairs.v, rng)), p1n = C.p1Of(C.dNullFrames(32, P.p1_pairs.v + 1, rng));
  const at = (t, L) => t.rows.find((r) => r.L === L), val = (o) => o.kind === 'value';
  const r0h = hot.rows.map((r) => r.r0), mt = at(tc, 32).moran, mh = at(hot, 32).moran;
  const clause = {
    a: val(tc.kappa) && tc.kappa.lo <= 1 && 1 <= tc.kappa.hi,
    b: val(hot.kappa) && hot.kappa.hi < cut,
    c: r0h.every(val) && r0h.every((r, i) => i === 0 || r.v > r0h[i - 1].v),
    d: val(p1) && p1.lo > 0,
    e: val(p1n) && p1n.lo <= 0 && 0 <= p1n.hi,
    f: val(mt) && val(mh) && mt.lo > 0.3 && mh.lo > 0.3
  };
  const rowRec = (t) => t.rows.map((r) => ({ L: r.L, r0: vpick(r.r0), c: vpick(r.c), moran: vpick(r.moran), censored: r.r0.censored }));
  return { seed: k, clause, kappa_tc: vpick(tc.kappa), kappa_hot: vpick(hot.kappa), tc: rowRec(tc), hot: rowRec(hot), p1_tc: vpick(p1), p1_null: vpick(p1n) };
}
const describe = (a) => (a.length ? { mean: mean(a), sd: a.length > 1 ? sd(a) : null, min: Math.min(...a), max: Math.max(...a), n: a.length } : { n: 0 });
export function record17(rows) {
  const vs = (f) => rows.map(f).filter((o) => o && o.kind === 'value').map((o) => o.v), out = {};
  out.kappa_tc = describe(vs((r) => r.kappa_tc)); out.kappa_hot = describe(vs((r) => r.kappa_hot));
  out.p1_tc = describe(vs((r) => r.p1_tc)); out.p1_null = describe(vs((r) => r.p1_null));
  for (const T of ['tc', 'hot']) for (const i of [0, 1, 2]) {
    const L = rows[0][T][i].L;
    out['r0_' + T + '_L' + L] = describe(vs((r) => r[T][i].r0)); out['c_' + T + '_L' + L] = describe(vs((r) => r[T][i].c));
    out['moran_' + T + '_L' + L] = describe(vs((r) => r[T][i].moran)); out['censored_' + T + '_L' + L] = describe(rows.map((r) => r[T][i].censored || 0));
  }
  return out;
}

export function suite(CD, pilot) {
  const C = CD.core, S = CD.samplers, P = CD.PARAMS, B = CD.BOUNDS, seedFor = CD.seedFor;
  const TEST_SEEDS = 20, cache = {};
  const series = (kind) => cache[kind] || (cache[kind] = Array.from({ length: TEST_SEEDS }, (_, i) => seriesB(CD, kind, seedFor('cd-test-B-' + kind, i))));
  const rbn = (K) => cache['rbn' + K] || (cache['rbn' + K] = C.rbnEnsemble(K, CD.rng(seedFor('cd-test-11', K))));
  function covTest(ok, note, label, outs, truth, pkey) {
    const k = outs.filter((o) => covers(o, truth)).length;
    if (!pilot || !pilot.rates || !pilot.rates[pkey]) { ok(false, 'no pilot rate for ' + pkey + ' (run --pilot, then --pilot-merge)'); return; }
    const R = pilot.rates[pkey];
    note(label + ': covered ' + k + '/20, pilot p_hat ' + R.p_hat + ' (' + R.x + '/' + R.n + '), p_lo ' + R.p_lo + ', k_min ' + R.k_min + ', P(false fail | p_lo) ' + R.false_fail.toFixed(4));
    ok(k >= R.k_min, label + ' covered ' + k + ' < k_min ' + R.k_min);
  }
  return [
    ['0 §1.7: BOUNDS, PARAMS, CUTS and MOUNT_DEFAULTS are declared', function (ok) {
      ok(B.N_CENS.v === 1e5 && B.X_ABS.v === -2 && B.R0_MAX.v === 0.5, 'BOUNDS values');
      for (const [k, e] of Object.entries(B)) ok(typeof e.why === 'string' && e.why.length > 0, 'BOUNDS.' + k + ' has no why');
      for (const [k, e] of Object.entries(P)) ok(e && 'v' in e && typeof e.why === 'string' && e.why.trim().length > 0, 'PARAMS.' + k + ' has no why');
      for (const [k, e] of Object.entries(CD.CUTS)) ok(typeof e.lo === 'number' && typeof e.hi === 'number' && e.lo < e.hi && e.why, 'CUTS.' + k);
      ok(P.k_max.v === 20 && P.boot_B.v === 200 && P.xmin_max.v === 50 && P.cov_pilot_seeds.v === 200, 'PARAMS values');
      ok(P.pw.v.c === 2 && P.pw.v.K_N_min === 5 && P.pw.v.m_max_frac === 0.25, 'PARAMS.pw');
      ok(P.mr_grid.v.lo === 0.001 && P.mr_grid.v.hi === 1.2 && P.tau_grid.v.lo === 1.01 && P.tau_grid.v.hi === 4, 'grids');
      ok(CD.MOUNT_DEFAULTS.autoplay === false, 'autoplay off');
    }],
    ['0 the coverage rule reproduces the plan’s worked examples', function (ok, note) {
      const a = coverageRule(176, 200, 20, P), b = coverageRule(190, 200, 20, P);
      note('176/200 -> p_lo ' + a.p_lo + ', k_min ' + a.k_min + ', ' + a.false_fail.toFixed(4) + '; 190/200 -> p_lo ' + b.p_lo + ', k_min ' + b.k_min + ', ' + b.false_fail.toFixed(4));
      ok(a.p_lo === 0.836 && a.k_min === 12 && Math.abs(a.false_fail - 0.0025) < 0.0005, '176: ' + JSON.stringify(a));
      ok(b.p_lo === 0.917 && b.k_min === 15 && Math.abs(b.false_fail - 0.0046) < 0.0005, '190: ' + JSON.stringify(b));
    }],
    ['1 GW mean offspring at sigma = 1 is 1 +- 0.01 (1e5 draws)', function (ok) {
      const rng = CD.rng(seedFor('cd-test-1', 0)); let s = 0;
      for (let i = 0; i < 1e5; i++) s += C.gwOffspring(1, 1, rng);
      ok(Math.abs(s / 1e5 - 1) < 0.01, 'mean ' + s / 1e5);
    }],
    ['2 Borel at sigma = 1: P(S = 1) = e^-1 +- 0.015, censored 0.0025 +- 0.0015, the regime label', function (ok, note) {
      const ev = C.gwSample(1, P.gw_n.v, CD.rng(seedFor('cd-test-2', 0)));
      const one = ev.filter((e) => e.kind === 'event' && e.S === 1).length / ev.length, cens = ev.filter((e) => e.kind === 'censored');
      note('P(S=1) ' + one.toFixed(4) + ', censored ' + cens.length + '/' + ev.length);
      ok(Math.abs(one - Math.exp(-1)) < 0.015, 'P(S=1) ' + one);
      ok(Math.abs(cens.length / ev.length - 0.0025) < 0.0015, 'censored fraction ' + cens.length / ev.length);
      ok(cens.every((e) => e.size_ge === B.N_CENS.v), 'censored carry size_ge = N_CENS');
      ok(ev.every((e) => e.kind === 'censored' || (e.kind === 'event' && e.S >= 1 && e.S < B.N_CENS.v && e.D >= 1)), 'events lie in [1, N_CENS)');
      ok(C.censoredLabel(1) === 'longer than 100 000 (cut off for time)' && C.censoredLabel(0.9) === C.censoredLabel(1), 'label at sigma <= 1');
      ok(C.censoredLabel(1.05) === 'this avalanche never ends', 'label at sigma > 1');
      const h = C.logHist(ev);
      ok(h.kind === 'hist' && h.bins.every((b) => b.count >= 1) && h.censored === cens.length && h.bins.reduce((s, b) => s + b.count, 0) + h.zeros + h.censored === ev.length, 'typed histogram partitions the events');
    }],
    ['3 discrete MLE on a zeta(1.5) sample: tau-hat 1.5 +- 0.016, interval width within 20 % of 0.020; censored at 1e4 likewise', function (ok, note) {
      const rng = CD.rng(seedFor('cd-test-3', 0)), xs = Array.from({ length: 1e4 }, () => zetaSample(1.5, rng));
      const ev = xs.map((s) => ({ kind: 'event', S: s, D: { kind: 'not-applicable' } }));
      const h = 1e-4, l = (t) => Math.log(C.hurwitz(t, 1)), varLn = (l(1.5 + h) - 2 * l(1.5) + l(1.5 - h)) / (h * h), se = 1 / Math.sqrt(1e4 * varLn);
      const f = C.fitPowerLaw(ev, { xmin: 1 });
      note('Var(ln X) at tau = 1.5: ' + varLn.toFixed(4) + ' (plan 3.855), se ' + se.toFixed(5) + '; tau-hat ' + f.v + ' [' + f.lo + ', ' + f.hi + ']');
      ok(Math.abs(varLn - 3.855) < 0.005, 'Var(ln X) ' + varLn);
      ok(f.kind === 'value' && Math.abs(f.v - 1.5) < 3 * se, 'tau-hat ' + JSON.stringify(f.v));
      ok(f.kind === 'value' && Math.abs((f.hi - f.lo) / (2 * P.z95.v * se) - 1) < 0.2, 'width ' + (f.hi - f.lo));
      const cev = xs.map((s) => (s >= 1e4 ? { kind: 'censored', size_ge: 1e4 } : { kind: 'event', S: s, D: { kind: 'not-applicable' } }));
      const fc = C.fitPowerLaw(cev, { xmin: 1 });
      note('censored at 1e4: ' + cev.filter((e) => e.kind === 'censored').length + ' events; tau-hat ' + fc.v + ' [' + fc.lo + ', ' + fc.hi + ']');
      ok(fc.kind === 'value' && Math.abs(fc.v - 1.5) < 3 * se, 'censored tau-hat ' + JSON.stringify(fc.v));
    }],
    ['4 naive vs MR under subsampling (sigma 0.98, p 0.1, 1e5 steps, 20 seeds): means, coverage >= k_min, se vs sd', function (ok, note) {
      const R = series('sub'), sig = R.map((r) => r.mr), nv = R.map((r) => r.naive), bb = R.map((r) => r.b);
      ok(R.every((r) => r.mr.kind === 'value' && r.naive.kind === 'value' && r.b.kind === 'value'), 'every output is a value');
      const ms = mean(sig.map((o) => o.v)), mn = mean(nv.map((o) => o.v)), mb = mean(bb.map((o) => o.v));
      note('mean sigma-hat ' + ms.toFixed(5) + ' (sd ' + sd(sig.map((o) => o.v)).toFixed(5) + '), naive ' + mn.toFixed(5) + ' (sd ' + sd(nv.map((o) => o.v)).toFixed(5) + '), b-hat ' + mb.toFixed(5));
      note('block lengths ' + JSON.stringify(sig.map((o) => o.boot_len)) + ', cases ' + JSON.stringify([...new Set(sig.map((o) => o.dependence))]));
      ok(Math.abs(ms - TRUTH.sigma) <= 3 * 0.0011 / Math.sqrt(20) + P.mr_grid.v.step, 'mean sigma-hat ' + ms);
      ok(Math.abs(mn - TRUTH.naive) <= 3 * 0.010 / Math.sqrt(20), 'mean naive ' + mn + ' vs ' + TRUTH.naive);
      ok(Math.abs(mb - TRUTH.b) <= 0.01, 'mean b-hat ' + mb);
      covTest(ok, note, 'sigma-hat', sig, TRUTH.sigma, 'sub_sigma');
      covTest(ok, note, 'naive', nv, TRUTH.naive, 'sub_naive');
      covTest(ok, note, 'b-hat', bb, TRUTH.b, 'sub_b');
      for (const [lab, arr] of [['sigma-hat', sig], ['naive', nv]]) {
        const ms2 = median(arr.map((o) => o.se)), s2 = sd(arr.map((o) => o.v));
        note(lab + ': median bootstrap se ' + ms2.toFixed(5) + ', across-seed sd ' + s2.toFixed(5));
        ok(ms2 / s2 >= 0.5 && ms2 / s2 <= 2, lab + ' se/sd ' + ms2 / s2);
      }
      const bv = C.bartlettVarR1(TRUTH.b, TRUTH.sigma, P.modelB.v.n_test), r1 = R.map((r) => r.r1);
      note('Bartlett se(r1) ' + Math.sqrt(bv.v).toFixed(5) + ' (plan 0.0066) vs across-seed sd(r1) ' + sd(r1).toFixed(5));
      ok(bv.kind === 'value' && Math.abs(Math.sqrt(bv.v) - 0.0066) < 0.00005, 'Bartlett closed form ' + Math.sqrt(bv.v));
      ok(C.bartlettVarR1(0.7, 1, 1e5).kind === 'not-evaluated', 'Bartlett at sigma = 1 is not-evaluated');
    }],
    ['5 i.i.d. null (sigma 0, h 50, 1e5 steps, 20 seeds): naive ~ 0, MR wide, i.i.d. bootstrap', function (ok, note) {
      const R = series('iid'), nv = R.map((r) => r.naive), sig = R.map((r) => r.mr);
      ok(R.every((r) => r.mr.kind === 'value' && r.naive.kind === 'value' && r.b.kind === 'value'), 'every output is a value (nothing not-evaluated)');
      const mn = mean(nv.map((o) => o.v)), widths = sig.map((o) => o.hi - o.lo), fit1 = R.map((r) => Math.abs(r.mr.v * r.b.v));
      note('mean naive ' + mn.toFixed(5) + '; MR widths min ' + Math.min(...widths).toFixed(3) + ' max ' + Math.max(...widths).toFixed(3) + '; max |b sigma| ' + Math.max(...fit1).toExponential(2));
      ok(Math.abs(mn) < 0.002, 'mean naive ' + mn);
      covTest(ok, note, 'naive (i.i.d.)', nv, 0, 'iid_naive');
      ok(widths.every((w) => w >= 0.25), 'MR width < 0.25 in ' + widths.filter((w) => w < 0.25).length + ' seeds');
      ok(fit1.every((v) => v < 0.01), '|b sigma| >= 0.01');
      ok(R.every((r) => r.mr.dependence === 'none detected' && r.mr.boot_len === 1 && r.naive.dependence === 'none detected' && r.naive.boot_len === 1), 'block cases ' + JSON.stringify(R.map((r) => r.mr.dependence + '/' + r.mr.boot_len)));
    }],
    ['13a totality: every P2a estimator on inputs of length 0, 1 and 5 returns a union value and throws nothing', function (ok) {
      const rng = CD.rng(1), ser = [[], [1], [1, 2, 3, 4, 5]], evs = ser.map((s) => s.map((x) => ({ kind: 'event', S: x, D: 1 })));
      const outs = [];
      ser.forEach((x, i) => {
        const f = Float64Array.from(x);
        outs.push(['naive', i, C.naive(f, rng)], ['mr', i, C.mr(f, rng)], ['bartlett', i, C.bartlettVarR1(0.5, 0.5, Math.max(1, x.length))]);
        outs.push(['fitPowerLaw', i, C.fitPowerLaw(evs[i])], ['fitLognormal', i, C.fitLognormal(evs[i], 1)], ['fitGeometric', i, C.fitGeometric(evs[i], 1)], ['fitAvalanches', i, C.fitAvalanches(evs[i])]);
        outs.push(['logHist', i, C.logHist(evs[i])]);
      });
      for (const [nm, i, o] of outs) {
        ok(o && UNION.has(o.kind), nm + '(n=' + ser[i].length + ') kind ' + (o && o.kind));
        if (o && o.kind === 'not-evaluated') ok(typeof o.why === 'string' && o.why.length > 0, nm + ' why');
        /* n = 0: every estimator is undefined. n = 1: the series estimators and the Vuong table are undefined; a one-event
         * likelihood is defined, so the single-model fits return their own kind (recorded, see the P2a report). */
        const undefinedAt = i === 0 ? nm !== 'logHist' && nm !== 'bartlett' : i === 1 && ['naive', 'mr', 'fitAvalanches'].includes(nm);
        if (undefinedAt) ok(o.kind === 'not-evaluated', nm + '(n=' + ser[i].length + ') should be not-evaluated, got ' + o.kind);
      }
      const n5 = C.naive(Float64Array.from([1, 2, 3, 4, 5]), rng);
      ok(n5.kind === 'value' && n5.v === 1, 'naive slope of [1..5] = 1, got ' + JSON.stringify(n5.v));
      ok(C.mr(Float64Array.from([1, 2, 3, 4, 5]), rng).kind === 'not-evaluated', 'MR at n = 5 < k_max + 1 is not-evaluated');
      ok(C.mr(new Float64Array(100).fill(3), rng).kind === 'not-evaluated', 'MR on a constant series is not-evaluated');
      [0.6, 1, 1.2].forEach((s) => { const a = C.gwAvalanche(s, rng); ok(a.kind === 'event' || a.kind === 'censored', 'gwAvalanche kind'); });
      const g = C.lognormalSample(5, rng);
      ok(g.every((e) => e.kind === 'event' && e.S >= 1 && Number.isInteger(e.S) && e.D.kind === 'not-applicable'), 'G3 events');
    }],
    ['15 samplers J: Poisson (1, 50, 1e5) and Binomial ((50, 0.1), (1e5, 0.1)), 1e5 draws each', function (ok) {
      const cases = [['poisson', [1], 1, 1], ['poisson', [50], 50, 50], ['poisson', [1e5], 1e5, 1e5], ['binomial', [50, 0.1], 5, 4.5], ['binomial', [1e5, 0.1], 1e4, 9000]];
      cases.forEach(([f, args, mu, v], ci) => {
        const rng = CD.rng(seedFor('cd-test-15', ci)), n = 1e5; let s = 0, s2 = 0, bad = 0;
        for (let i = 0; i < n; i++) {
          const x = S[f](...args, rng);
          if (!Number.isInteger(x) || x < 0) bad++;
          s += x; s2 += x * x;
        }
        const m = s / n, va = (s2 - n * m * m) / (n - 1);
        ok(bad === 0, f + args + ': ' + bad + ' invalid draws');
        ok(Math.abs(m - mu) < 3 * Math.sqrt(v / n), f + args + ' mean ' + m);
        ok(Math.abs(va / v - 1) < 0.02, f + args + ' var ratio ' + va / v);
      });
    }],
    ['19 log-normal fit on G3 (mu 2, s 1.5, n 1e4, x_min 1, 20 seeds): interior, mu-hat and s-hat within bounds', function (ok, note) {
      const fits = Array.from({ length: 20 }, (_, i) => C.fitLognormal(C.lognormalSample(1e4, CD.rng(seedFor('cd-test-19', i))), 1));
      ok(fits.every((f) => f.kind === 'table'), 'edge in ' + fits.filter((f) => f.kind !== 'table').length + ' seeds');
      const mus = fits.filter((f) => f.kind === 'table').map((f) => f.rows[0].params.mu), ss = fits.filter((f) => f.kind === 'table').map((f) => f.rows[0].params.s_ln);
      note('mu-hat mean ' + mean(mus).toFixed(4) + ' sd ' + sd(mus).toFixed(4) + ' (continuous se 0.015); s-hat mean ' + mean(ss).toFixed(4) + ' sd ' + sd(ss).toFixed(4) + ' (0.0106)');
      ok(Math.abs(mean(mus) - 2) <= 3 * 0.015 / Math.sqrt(20) + 0.05, 'mu-hat ' + mean(mus));
      ok(Math.abs(mean(ss) - 1.5) <= 3 * 0.0106 / Math.sqrt(20) + 0.025, 's-hat ' + mean(ss));
      ok(sd(mus) <= 1.5 * 0.015 && sd(ss) <= 1.5 * 0.0106, 'underpowered: across-seed sd ' + sd(mus) + ', ' + sd(ss));
    }],
    /* ------------------------------------------------------------------------------------------------ part 2 (P2b) */
    ['6 fold first passage (s = 0: tipped, x_le = -2, after mu crosses 0, inside the ramp); held ramp at mu = 0.5: mean x = sqrt(0.5) +- 0.02', function (ok, note) {
      const M = P.modelC.v, f = C.modelC('fold', { s: 0 }, CD.rng(seedFor('cd-test-6', 0)));
      note('deterministic fold: kind ' + f.kind + (f.kind === 'tipped' ? ', t* ' + f.t.toFixed(2) + ', mu(t*) ' + f.mu.toFixed(4) + ' (lag estimate -0.077), x_le ' + f.x_le : ''));
      ok(f.kind === 'tipped', 'the deterministic fold returned ' + f.kind + ', not tipped');
      ok(f.kind === 'tipped' && f.x_le === B.X_ABS.v && f.x_le === -2, 'x_le ' + f.x_le);
      ok(f.kind === 'tipped' && f.t > (M.fold.mu0 - 0) / M.rate && f.mu < 0 && f.mu > M.fold.mu_end, (f.kind === 'tipped' ? 'passage at t ' + f.t + ', mu ' + f.mu : 'no passage (' + f.kind + ')') + ': not after mu crosses 0 inside the ramp');
      ok(f.kind === 'tipped' && Array.isArray(f.y) && f.y.every((v) => v > B.X_ABS.v), 'the series before passage lies in x > X_ABS');
      const fs = C.modelC('fold', {}, CD.rng(seedFor('cd-test-6', 1)));
      note('stochastic fold (s = ' + M.s + '): kind ' + fs.kind + (fs.kind === 'tipped' ? ', t* ' + fs.t.toFixed(2) + ', mu(t*) ' + fs.mu.toFixed(4) : ''));
      const muEnd = P.held_ramp.v.mu_end, h = C.modelC('fold', { mu_end: muEnd }, CD.rng(seedFor('cd-test-6', 2))), tHold = (M.fold.mu0 - muEnd) / M.rate;
      ok(h.kind === 'curve' && h.y.length === M.n_steps, 'held ramp: kind ' + h.kind + ', ' + (h.y ? h.y.length : 0) + ' points');
      if (h.kind === 'curve') {
        const held = h.y.filter((_, k) => h.x[k] >= tHold), mh = mean(held);
        note('held part: ' + held.length + ' steps from t = ' + tHold.toFixed(2) + ', mean x ' + mh.toFixed(4) + ' (sqrt 0.5 = 0.7071), sd ' + sd(held).toFixed(4) + ' (plan 0.030)');
        ok(Math.abs(mh - Math.sqrt(0.5)) <= 0.02, 'held mean ' + mh);
        ok(h.mu.every((m) => m >= muEnd) && h.mu[h.mu.length - 1] === muEnd, 'the held schedule');
      }
    }],
    ['11a RBN one-step law: mean H_1 over 200 pairs = K/2 +- 3 sqrt(K/400), K = 1..4', function (ok, note) {
      for (const K of [1, 2, 3, 4]) {
        const ens = rbn(K), h1 = ens.flat().map((o) => (o.H.length > 1 ? o.H[1] : 0)), m = mean(h1), tol = 3 * Math.sqrt(K / 400), law = C.rbnOneStep(K);
        note('K = ' + K + ': mean H_1 ' + m.toFixed(3) + ' (K/2 = ' + K / 2 + ' +- ' + tol.toFixed(3) + '), sample var ' + sd(h1) ** 2 + ' (law ' + law.variance + '), pairs ' + h1.length);
        ok(h1.length === 200, 'K = ' + K + ': ' + h1.length + ' pairs');
        ok(Math.abs(m - K / 2) <= tol, 'K = ' + K + ': mean H_1 ' + m);
        ok(law.kind === 'value' && law.v === K / 2 && law.variance === K / 2 && law.method === 'exact', 'one-step law K = ' + K);
      }
    }],
    ['11b RBN lambda-hat on the all-pairs mean: K = 3 > 0.2, |K = 2| < 0.15, K = 1 < 0; every pair curve or absorbed', function (ok, note) {
      const steps = P.rbn.v.steps;
      for (const K of [1, 2, 3, 4]) {
        const ens = rbn(K), pairs = ens.flat();
        const typed = pairs.every((o) => (o.kind === 'curve' && o.H.length === steps + 1 && o.H.every((h) => h >= 1)) ||
          (o.kind === 'absorbed' && o.t >= 1 && o.t <= steps && o.H.length === o.t && o.H.every((h) => h >= 1)));
        ok(typed, 'K = ' + K + ': a pair output is neither a curve with every H >= 1 nor an absorbed value');
        const L = C.rbnLambda(ens), ann = C.rbnAnnealed(K);
        note('K = ' + K + ': lambda-hat ' + L.kind + ' ' + (typeof L.v === 'number' ? L.v.toFixed(4) + ' [' + L.lo.toFixed(4) + ', ' + L.hi.toFixed(4) + '] se ' + L.se.toFixed(4) : '') +
          (L.kind === 'absorbed' ? ' (t0 ' + L.t + ')' : '') + ', absorbed fraction at step 10 ' + L.absorbed_frac + ', absorbed pairs (any step) ' + pairs.filter((o) => o.kind === 'absorbed').length +
          ', annealed ln(K/2) ' + ann.v.toFixed(4));
        ok(L.kind === 'value' || L.kind === 'absorbed' || (L.kind === 'not-evaluated' && L.t0 >= 1 && L.t0 <= 2), 'K = ' + K + ': lambda-hat kind ' + L.kind);
        if (L.kind === 'value' || L.kind === 'absorbed')
          ok([L.v, L.lo, L.hi, L.se].every(Number.isFinite) && L.lo <= L.hi && L.se >= 0 && L.method === 'bootstrap-pct' && typeof L.absorbed_frac === 'number', 'K = ' + K + ': interval ' + JSON.stringify([L.lo, L.hi, L.se, L.method]));
        if (K === 3) ok((L.kind === 'value' || L.kind === 'absorbed') && L.v > 0.2, 'K = 3: lambda-hat ' + L.v);
        if (K === 2) ok((L.kind === 'value' || L.kind === 'absorbed') && Math.abs(L.v) < 0.15, 'K = 2: lambda-hat ' + L.v);
        if (K === 1) ok((L.kind === 'value' || L.kind === 'absorbed') && L.v < 0, 'K = 1: lambda-hat ' + L.v);
      }
    }],
    ['12 H-null: alpha_DFA = 1.00 +- 0.15 over box sizes 10-1000 on 2^14 steps', function (ok, note) {
      const th = C.hNullThetas(), want = [1, 5.62, 31.6, 178, 1000];
      ok(th.length === 5 && th.every((t, i) => Math.abs(t / want[i] - 1) < 0.005), 'theta_i ' + JSON.stringify(th));
      const x = C.hNull(P.h_null.v.n, CD.rng(seedFor('cd-test-12', 0))), a = C.dfa(x), w = C.welchSpectrum(x);
      note('alpha_DFA ' + (a.kind === 'value' ? a.v.toFixed(4) + ' [' + a.lo.toFixed(4) + ', ' + a.hi.toFixed(4) + '] se ' + a.se.toFixed(4) + ' over ' + a.n + ' sizes ' + JSON.stringify(a.sizes) : a.kind));
      note('spectrum slope (recorded, not asserted) ' + (w.kind === 'value' ? w.v.toFixed(4) + ' [' + w.lo.toFixed(4) + ', ' + w.hi.toFixed(4) + '] over ' + w.n + ' frequencies, segment ' + w.seg : w.kind));
      ok(x.length === 16384, 'series length ' + x.length);
      ok(a.kind === 'value' && Math.abs(a.v - 1) <= 0.15, 'alpha_DFA ' + a.v);
      ok(a.kind === 'value' && a.method === 'ols-se' && a.lo < a.v && a.v < a.hi, 'alpha_DFA carries its OLS interval');
    }],
    ['11c Derrida one-step map (Ruling A9): S = sum H_1 over 200 networks x 1 pair within 3.5 binomial sd of 200 N q, q = (1 - (1 - d/N)^K)/2, in all 28 cells (K = 1..4, 7 h0); x = d/N exactly', function (ok, note) {
      const N = P.rbn.v.N, h0 = P.derrida.v.h0, nets = 200;
      for (const K of [1, 2, 3, 4]) {
        const D = C.derridaCurve(K, h0, nets, 1, CD.rng(seedFor('cd-test-derrida', K))), cells = [];
        ok(D.kind === 'curve' && D.d.length === h0.length && D.sumH1.length === h0.length, 'K = ' + K + ': shape');
        h0.forEach((h, g) => {
          const d = Math.round(h * N), q = 0.5 * (1 - Math.pow(1 - d / N, K)), n = nets * N, S = D.sumH1[g], tol = 3.5 * Math.sqrt(n * q * (1 - q));
          ok(D.d[g] === d && D.x[g] === d / N, 'K = ' + K + ', h0 ' + h + ': d ' + D.d[g] + ', x ' + D.x[g]);
          ok(Number.isInteger(S) && Math.abs(S - n * q) <= tol, 'K = ' + K + ', d = ' + d + ': S ' + S + ' vs ' + (n * q).toFixed(1) + ' +- ' + tol.toFixed(1));
          cells.push('d ' + d + ': ' + ((S - n * q) / Math.sqrt(n * q * (1 - q))).toFixed(2) + ' sd');
        });
        note('K = ' + K + ': ' + cells.join(', '));
      }
    }],
    ['12b dfaPoints (Ruling A9): OLS over its points reproduces dfa(x)’s alpha, intercept and se exactly (H-null, seed cd-test-12)', function (ok, note) {
      const x = C.hNull(P.h_null.v.n, CD.rng(seedFor('cd-test-12', 0))), a = C.dfa(x), p = C.dfaPoints(x);
      ok(p.kind === 'curve' && a.kind === 'value' && p.x.length === a.n && JSON.stringify(p.sizes) === JSON.stringify(a.sizes), 'shape: ' + p.kind + ' ' + (p.x || []).length + ' points vs n ' + a.n);
      const m = p.x.length, mean = (v) => { let t = 0; for (let i = 0; i < v.length; i++) t += v[i]; return t / v.length; }, mx = mean(p.x), my = mean(p.y);
      let sxx = 0, sxy = 0, rss = 0;
      for (let i = 0; i < m; i++) { sxx += (p.x[i] - mx) * (p.x[i] - mx); sxy += (p.x[i] - mx) * (p.y[i] - my); }
      const b = sxy / sxx, c = my - b * mx;
      for (let i = 0; i < m; i++) { const e = p.y[i] - c - b * p.x[i]; rss += e * e; }
      const se = Math.sqrt(rss / (m - 2) / sxx);
      note('alpha ' + b + ' vs ' + a.v + ', se ' + se + ' vs ' + a.se);
      ok(Object.is(b, a.v) && Object.is(c, a.intercept) && Object.is(se, a.se), 'OLS over the points differs from dfa');
    }],
    ['13a totality (P2b): the time-series, RBN and 1/f estimators on inputs of length 0, 1 and 5', function (ok) {
      const ser = [[], [1], [1, 2, 3, 4, 5]], rng = CD.rng(seedFor('cd-test-13b', 0)), outs = [];
      ser.forEach((x, i) => {
        const f = Float64Array.from(x);
        for (const nm of ['variance', 'ac1', 'skewness', 'kendall', 'detrend', 'welchSpectrum', 'dfa']) outs.push([nm, i, C[nm](f)]);
        outs.push(['ewsTrends', i, C.ewsTrends(f, rng)]);
        for (const w of ['fold', 'pitchfork', 'ou']) outs.push(['modelC ' + w, i, C.modelC(w, { n_steps: x.length }, rng)]);
      });
      const ens = rbn(2);
      [0, 1, 5].forEach((k, i) => outs.push(['rbnLambda', i, C.rbnLambda(ens.slice(0, k))]));
      for (const [nm, i, o] of outs) {
        ok(o && UNION.has(o.kind), nm + '(n=' + ser[i].length + ') kind ' + (o && o.kind));
        if (o && o.kind === 'not-evaluated') ok(typeof o.why === 'string' && o.why.length > 0, nm + ' why');
        if (o && o.kind === 'table') for (const r of o.rows) ok(UNION.has(r.tau.kind) && UNION.has(r.p.kind), nm + ' row ' + r.model);
        const undefinedAt = i === 0 ? !nm.startsWith('modelC') : i === 1 && ['variance', 'ac1', 'skewness', 'kendall', 'welchSpectrum', 'dfa'].includes(nm);
        if (undefinedAt) ok(o.kind === 'not-evaluated', nm + '(n=' + ser[i].length + ') should be not-evaluated, got ' + o.kind);
      }
      const five = Float64Array.from([1, 2, 3, 4, 5]), v = C.variance(five), r = C.ac1(five), t = C.kendall(five);
      ok(v.kind === 'value' && v.v === 2.5, 'variance of [1..5] = 2.5, got ' + JSON.stringify(v.v));
      ok(r.kind === 'value' && Math.abs(r.v - 0.4) < 1e-12, 'lag-1 autocorrelation of [1..5] = 0.4, got ' + JSON.stringify(r.v));
      ok(t.kind === 'value' && t.v === 1, 'tau_K of [1..5] = 1, got ' + JSON.stringify(t.v));
      ok(C.ac1(new Float64Array(10).fill(3)).kind === 'not-evaluated', 'AC1 of a constant series is not-evaluated');
      [1, 2, 3, 4].forEach((K) => ok(C.rbnAnnealed(K).kind === 'value', 'annealed K = ' + K));
    }],
    /* ------------------------------------------------------------------------------------------------ P2b amendment (ruling A3) */
    ['A3 surrogate p = (k+1)/(N+1) (North, Curtis and Sham 2002): p > 0 on every row; 1/(N+1) where no surrogate reaches a strong trend', function (ok, note) {
      /* The OU null with its noise rising 0.05 -> 0.20 has a variance trend no stationary AR(1) surrogate reaches (k = 0). */
      const x = C.modelC('ou', {}, CD.rng(seedFor('cd-test-A3', 0))), T = C.ewsTrends(x.y, CD.rng(seedFor('cd-test-A3', 1)));
      ok(T.kind === 'table', 'ewsTrends kind ' + T.kind);
      for (const r of T.kind === 'table' ? T.rows : []) {
        const p = r.p, N = p.n, k = p.kind === 'value' ? p.v * (N + 1) - 1 : NaN;
        note(r.model + ': tau_K ' + (r.tau.kind === 'value' ? r.tau.v.toFixed(4) : r.tau.kind) + ', p ' + (p.kind === 'value' ? p.v.toFixed(5) + ' (k = ' + Math.round(k) + ' of N = ' + N + ')' : p.kind));
        ok(p.kind === 'value' && p.v > 0, r.model + ': p = ' + JSON.stringify(p.v) + ' is not > 0');
        ok(p.kind === 'value' && Math.abs(k - Math.round(k)) < 1e-9 && Math.round(k) >= 0 && Math.round(k) <= N, r.model + ': p (N + 1) - 1 = ' + k + ' is not a count in 0..N');
      }
      const v = T.kind === 'table' ? T.rows.find((r) => r.model === 'variance') : null;
      ok(v && v.p.kind === 'value' && Math.abs(v.p.v - 1 / (v.p.n + 1)) < 1e-12, 'variance row: p ' + (v && v.p.v) + ', want 1/(N+1) (k = 0 on a strong trend)');
    }],
    /* ------------------------------------------------------------------------------------------------ part 3 (P2c) */
    ['7 2D Ising Binder at T_c (Wolff, 4e3 burn-in + 4e4 measured clusters, 20 blocks): |U16 - U*| < 0.01 + 3 se, |U32 - U*| < 0.003 + 3 se, se <= 0.002', function (ok, note) {
      /* U* = 1 - 1/(3 Q), Q = 0.856216 (Kamieniarz and Blote 1993); c_16 = 0.01 accepted, c_32 = 0.01 (16/32)^(7/4) (Salas and Sokal 2000) */
      const Ustar = 1 - 1 / (3 * 0.856216), Tc = C.ISING_TC;
      for (const [L, allow] of [[16, 0.01], [32, 0.01 * Math.pow(16 / 32, 7 / 4)]]) {
        const ms = C.wolffSeries('square', L, Tc, 4000, 40000, CD.rng(seedFor('cd-test-7', L))), M = C.isingMomentsOf(ms, L * L, Tc);
        ok(M.kind === 'value' && M.method === 'blocking', 'L = ' + L + ': U kind ' + M.kind + ' method ' + M.method);
        if (M.kind !== 'value') continue;
        note('L = ' + L + ': U ' + M.v.toFixed(5) + ' se ' + M.se.toFixed(5) + ' [' + M.lo.toFixed(4) + ', ' + M.hi.toFixed(4) + '], |U - U*| ' + Math.abs(M.v - Ustar).toFixed(5) +
          ' against ' + allow.toFixed(4) + ' + 3 se = ' + (allow + 3 * M.se).toFixed(5) + ' (allowance ' + (100 * allow / (allow + 3 * M.se)).toFixed(0) + ' % of the margin); <m^2> ' + M.m2.v.toFixed(5) + ', <m^4> ' + M.m4.v.toFixed(5));
        ok(M.se <= 0.002, 'L = ' + L + ': underpowered, se(U) ' + M.se + ' > 0.002');
        ok(Math.abs(M.v - Ustar) < allow + 3 * M.se, 'L = ' + L + ': U ' + M.v + ' vs U* ' + Ustar);
      }
    }],
    ['7b FSS (Ruling A9): fssSize over PARAMS.fss_L in order with one rng deep-equals fssSweep at the same seed (cd-test-fss 0); each row carries absm', function (ok, note) {
      const sweep = C.fssSweep(CD.rng(seedFor('cd-test-fss', 0))), r = CD.rng(seedFor('cd-test-fss', 0));
      const grid = sweep.rows[0].U.x, parts = { kind: 'table', rows: P.fss_L.v.map((L) => C.fssSize(L, grid.slice(), P.fss_clusters.v, r)) };
      ok(JSON.stringify(parts) === JSON.stringify(sweep), 'per-size sequence differs from fssSweep');
      ok(sweep.rows.every((w) => w.absm && w.absm.kind === 'curve' && w.absm.y.length === grid.length && w.absm.y.every((v, j) => w.absm.lo[j] <= v && v <= w.absm.hi[j])), 'absm curve with its interval');
      note('rows ' + sweep.rows.map((w) => w.L).join(', ') + '; keys ' + Object.keys(sweep.rows[0]).join(','));
    }],
    ['8 1D Ising chain: (a) isingChainExact = the §1.4 E table to four digits, strictly decreasing in L on T = 0.3..50; (b) Wolff at L = 16, T = 1, 2 (2e6 clusters) within 3 se, se(U) <= 0.005', function (ok, note) {
      const TABLE = { 0.5: [0.6591, 0.6376, 0.5647], 1: [0.4183, 0.2289, 0.1147], 2: [0.1622, 0.0811, 0.0406], 4: [0.0904, 0.0452, 0.0226], 50: [0.0450, 0.0225, 0.0113] };
      for (const [T, us] of Object.entries(TABLE)) [16, 32, 64].forEach((L, i) => {
        const E = C.isingChainExact(L, +T);
        ok(E.kind === 'value' && E.method === 'exact' && E.lo === E.v && E.hi === E.v, 'exact kind at L ' + L + ' T ' + T);
        ok(Math.abs(E.U.v - us[i]) < 5e-5, 'U_' + L + '(' + T + ') = ' + E.U.v.toFixed(6) + ', table ' + us[i]);
      });
      let pairs = 0, worst = Infinity;
      for (let j = 0; j <= 497; j++) {
        const T = 0.3 + j / 10, Us = [8, 16, 32, 64, 128].map((L) => C.isingChainExact(L, T).U.v);
        for (let i = 1; i < Us.length; i++) { pairs++; worst = Math.min(worst, Us[i - 1] - Us[i]); ok(Us[i] < Us[i - 1], 'not strictly decreasing at T ' + T.toFixed(1) + ': ' + Us.join(', ')); }
      }
      note('strict decrease checked on ' + pairs + ' (T, L) pairs; smallest U_L - U_2L ' + worst.toExponential(3) + '; T -> inf limit 2/(3L) at L = 16: ' + (2 / 48).toFixed(4) + ', U_16(50) ' + C.isingChainExact(16, 50).U.v.toFixed(4));
      for (const T of [1, 2]) {
        const E = C.isingChainExact(16, T), ms = C.wolffSeries('chain', 16, T, 0, 2e6, CD.rng(seedFor('cd-test-8', T))), M = C.isingMomentsOf(ms, 16, T);
        ok(M.kind === 'value', 'T ' + T + ' kind ' + M.kind);
        if (M.kind !== 'value') continue;
        note('L = 16, T = ' + T + ': <m^2> ' + M.m2.v.toFixed(5) + ' +- ' + M.m2.se.toFixed(5) + ' (exact ' + E.m2.v.toFixed(5) + '), U ' + M.v.toFixed(5) + ' +- ' + M.se.toFixed(5) + ' (exact ' + E.U.v.toFixed(5) + ')');
        ok(M.se <= 0.005, 'T ' + T + ': underpowered, se(U) ' + M.se + ' > 0.005');
        ok(Math.abs(M.m2.v - E.m2.v) < 3 * M.m2.se, 'T ' + T + ': <m^2> ' + M.m2.v + ' vs exact ' + E.m2.v);
        ok(Math.abs(M.v - E.U.v) < 3 * M.se, 'T ' + T + ': U ' + M.v + ' vs exact ' + E.U.v);
      }
    }],
    ['9 KC: Delta(sigma) on the 0.01 grid is maximal at sigma = 1.00 +- 0.02; F0 = 0 exactly for sigma <= 1', function (ok, note) {
      const D = C.kcDynamicRange(), A = D.argmax;
      ok(D.kind === 'curve' && A && A.kind === 'value', 'kcDynamicRange kind ' + D.kind);
      if (D.kind !== 'curve') return;
      note('argmax sigma ' + A.v.toFixed(2) + ' [' + A.lo.toFixed(2) + ', ' + A.hi.toFixed(2) + '] (' + A.method + '), Delta max ' + Math.max(...D.y).toFixed(3) + ' dB; Delta(0) ' + D.y[0].toFixed(3) + ', Delta(2) ' + D.y[D.y.length - 1].toFixed(3));
      ok(Math.abs(A.v - 1) <= 0.02 + 1e-12, 'argmax sigma ' + A.v);
      let sub = 0;
      D.x.forEach((sg, i) => { if (sg <= 1 + 1e-12) { sub++; ok(D.F0[i] === 0, 'F0(' + sg + ') = ' + D.F0[i]); } });
      ok(sub === 101, 'sigma <= 1 grid points ' + sub);
      const hi = D.x.findIndex((sg) => sg > 1.5);
      ok(D.F0[hi] > 0, 'F0 > 0 above 1 (sigma ' + D.x[hi] + ': ' + D.F0[hi] + ')');
    }],
    ['13a totality (P2c): the field, Ising and response estimators on inputs of length 0, 1 and 5', function (ok, note) {
      const outs = [], rng = CD.rng(seedFor('cd-test-13c', 0));
      [0, 1, 5].forEach((n) => {
        const ms = Float64Array.from({ length: n }, (_, i) => (i % 3 - 1) / 2), f = Int8Array.from({ length: n * n }, () => (rng() < 0.5 ? 1 : -1));
        const frames = Array.from({ length: n }, () => Float64Array.from({ length: 16 }, () => rng() - 0.5)), snaps = Array.from({ length: n }, () => Int8Array.from({ length: 256 }, () => (rng() < 0.5 ? 1 : -1)));
        outs.push(['isingMomentsOf', n, C.isingMomentsOf(ms, 16, 2)], ['p1Of', n, C.p1Of(frames)], ['corrFunc', n, C.corrFunc(f, n)], ['r0Snapshot', n, C.r0Snapshot(f, n)],
          ['moranSnapshot', n, C.moranSnapshot(f, n)], ['r0Of', n, C.r0Of(snaps, 16)], ['moranOf', n, C.moranOf(snaps, 16)], ['isingChainExact', n, C.isingChainExact(n, 1)],
          ['fisherCW', n, C.fisherCW(1, n)], ['kappaOf', n, C.kappaOf([8, 16, 32, 64, 128].slice(0, n).map((L) => ({ L, r0: { kind: 'value', v: L / 4, lo: L / 4 - 0.2, hi: L / 4 + 0.2, se: 0.1 } })))]);
      });
      for (const T of [0.5, 1, 1.1, 11 / 9, 1.25, 2]) outs.push(['landauChiEq', T, C.landauChiEq(T)], ['landauLoop', T, C.landauLoop(T)]);
      for (const sg of [0, 1, 2]) outs.push(['kcDelta', sg, C.kcDelta(sg)], ['kcResponse', sg, C.kcResponse(sg)]);
      outs.push(['curieWeiss', '-', C.curieWeiss()], ['landauLoopArea', '-', C.landauLoopArea()], ['fisherCurve', 100, C.fisherCurve(100)]);
      for (const [nm, n, o] of outs) {
        ok(o && UNION.has(o.kind), nm + '(' + n + ') kind ' + (o && o.kind));
        if (o && o.kind === 'not-evaluated') ok(typeof o.why === 'string' && o.why.length > 0, nm + ' why');
      }
      const k = (nm, n) => outs.find((o) => o[0] === nm && o[1] === n)[2].kind;
      for (const n of [0, 1, 5]) { ok(k('isingMomentsOf', n) === 'not-evaluated', 'isingMomentsOf(' + n + ' < 20 blocks) ' + k('isingMomentsOf', n)); ok(k('p1Of', n) === 'not-evaluated', 'p1Of(' + n + ' frames) ' + k('p1Of', n)); }
      ok(k('corrFunc', 0) === 'not-evaluated' && k('r0Snapshot', 1) === 'not-evaluated' && k('moranSnapshot', 1) === 'not-evaluated', 'empty / one-site field not-evaluated');
      ok(k('kappaOf', 0) === 'not-evaluated' && k('kappaOf', 1) === 'not-evaluated', 'kappa of fewer than two sizes not-evaluated');
      const K5 = outs.find((o) => o[0] === 'kappaOf' && o[1] === 5)[2];
      ok(K5.kind === 'value' && Math.abs(K5.v - 1) < 1e-12, 'kappa of r0 = L/4 at five sizes = 1, got ' + JSON.stringify(K5.v));
      const E1 = C.isingChainExact(1, 1);
      ok(E1.kind === 'value' && Math.abs(E1.U.v - 2 / 3) < 1e-15, 'a one-site chain: U = 2/3, got ' + JSON.stringify(E1.U && E1.U.v));
      note('outputs checked: ' + outs.length);
    }],
    ['14 Landau chi_eq on T = 1.000..1.500: chi(1) = 1, rises to the cusp 4.5 at 11/9 and falls; the loop m_up - m_down > 0 exactly on (1, 1.25); A_h closed form = trapezoid to 1e-5', function (ok, note) {
      const Ts = Array.from({ length: 501 }, (_, i) => 1 + i / 1000), chi = Ts.map((T) => C.landauChiEq(T)), Tco = 1 + 2 / 9;
      ok(chi.every((o) => o.kind === 'value' && o.method === 'exact'), 'every chi_eq an exact value');
      ok(Math.abs(chi[0].v - 1) < 1e-12, 'chi_eq(1) = ' + chi[0].v);
      let up = true, down = true;
      for (let i = 1; i < Ts.length; i++) {
        if (Ts[i] < Tco) up = up && chi[i].v > chi[i - 1].v;
        if (Ts[i - 1] > Tco) down = down && chi[i].v < chi[i - 1].v;
      }
      ok(up, 'not increasing up to 11/9'); ok(down, 'not decreasing after 11/9');
      const left = C.landauChiEq(Tco - 1e-12).v, right = C.landauChiEq(Tco + 1e-12).v, at = C.landauChiEq(Tco).v;
      ok(Math.abs(left - 4.5) < 1e-9 && Math.abs(right - 4.5) < 1e-9 && Math.abs(at - 4.5) < 1e-9, 'one-sided limits at 11/9: ' + left + ', ' + right + ', at ' + at);
      const vs = chi.map((o) => o.v), imax = vs.indexOf(Math.max(...vs)), inear = Math.round((Tco - 1) * 1000);
      note('grid max ' + vs[imax].toFixed(6) + ' at T = ' + Ts[imax].toFixed(3) + ' (nearest grid point to 11/9: ' + Ts[inear].toFixed(3) + '); chi_eq(11/9) = ' + at.toFixed(12) + '; left/right limits ' + left.toFixed(12) + ' / ' + right.toFixed(12));
      /* The plan's 'attained at the grid point nearest 11/9' is false on this grid: the disordered side falls as 1/a (slope 20.25
       * at the cusp), the ordered side as 1/(m+ - 2a) (slope 101), so 1.223 (4.4843) beats the nearer 1.222 (4.4775). Asserted
       * instead: the grid maximum sits on one of the two grid points bracketing 11/9 (reported to the Auditor). */
      ok(Ts[imax] < Tco + 1e-3 && Ts[imax] > Tco - 1e-3, 'grid argmax ' + Ts[imax] + ' does not bracket 11/9');
      ok(Math.max(...vs) <= 4.5 + 1e-9 && Math.abs(at - 4.5) < 1e-9, 'the maximum of chi_eq is 4.5 +- 1e-9, attained at 11/9');
      const loopT = Array.from({ length: 701 }, (_, i) => 0.8 + i / 1000);
      for (const T of loopT) {
        const o = C.landauLoop(T), inside = T > 1 + 1e-12 && T < 1.25 - 1e-12;
        ok(o.kind === 'value' && (inside ? o.v > 0 : o.v === 0), 'loop at T ' + T.toFixed(3) + ': m_up - m_down = ' + o.v);
      }
      const A = C.landauLoopArea(), h = 1e-3, up_ = (a) => (1 + Math.sqrt(1 - 4 * a)) / 2;
      let trap = 0.5 * (up_(0) + up_(0.25)); for (let i = 1; i < 250; i++) trap += up_(i * h); trap *= h;
      note('A_h closed form ' + A.v.toFixed(8) + ' (5/24 = ' + (5 / 24).toFixed(8) + '), trapezoid of the upper branch on the closed interval [1, 1.25] at 1e-3: ' + trap.toFixed(8) + ', difference ' + (trap - A.v).toExponential(2));
      ok(A.kind === 'value' && A.method === 'exact' && Math.abs(A.v - trap) < 1e-5, 'A_h ' + A.v + ' vs trapezoid ' + trap);
    }],
    ['17 spatial (D) across 20 seeds: clauses (a)-(f) each in >= k_min seeds (k_min from the 200-seed pilot)', function (ok, note) {
      if (!pilot || !pilot.rates || !S17_KEYS.every((c) => pilot.rates['s17_' + c])) { ok(false, 'no test-17 pilot rates (run --pilot17, then --pilot17-merge)'); return; }
      const rows = Array.from({ length: TEST_SEEDS }, (_, i) => seed17(CD, 'cd-test-17', i));
      for (const c of S17_KEYS) {
        const R = pilot.rates['s17_' + c], x = rows.filter((r) => r.clause[c]).length;
        note('(' + c + ') held in ' + x + '/20; pilot p_hat ' + R.p_hat + ' (' + R.x + '/' + R.n + '), p_lo ' + R.p_lo + ', k_min ' + R.k_min + ', P(false fail | p_lo) ' + R.false_fail.toFixed(4) + (R.p_hat < 0.8 ? '  [pilot rate below 0.80: a reported finding]' : ''));
        ok(x >= R.k_min, 'clause (' + c + ') held in ' + x + ' < k_min ' + R.k_min);
      }
      const rec = record17(rows), f = (d) => (d.n ? d.mean.toFixed(3) + ' sd ' + (d.sd === null ? '-' : d.sd.toFixed(3)) + ' [' + d.min.toFixed(3) + ', ' + d.max.toFixed(3) + ']' : 'none');
      for (const [k, d] of Object.entries(rec)) note(k + ': ' + f(d));
    }],
    ['18 Fisher information of the finite-N Curie-Weiss magnetisation: sum definition = Var(M^2)/(4 N^2 T^4) to 1e-10 at N = 100 on T = 0.50..2.00; argmax recorded at N = 100, 1000', function (ok, note) {
      let worst = 0;
      for (let i = 0; i <= 150; i++) {
        const T = 0.5 + i / 100, o = C.fisherCW(T, 100);
        ok(o.kind === 'value', 'fisherCW kind at T ' + T);
        const rel = Math.abs(o.v - o.closed) / Math.abs(o.closed); worst = Math.max(worst, rel);
        ok(rel < 1e-10, 'T ' + T.toFixed(2) + ': sum ' + o.v + ' vs closed ' + o.closed);
      }
      note('worst relative difference ' + worst.toExponential(2) + '; I(0.5) ' + C.fisherCW(0.5, 100).v.toFixed(1) + ', I(1.0) ' + C.fisherCW(1, 100).v.toFixed(1) + ', I(2.0) ' + C.fisherCW(2, 100).v.toFixed(3) + ' at N = 100');
      for (const N of [100, 1000]) { const F = C.fisherCurve(N); note('N = ' + N + ': argmax T ' + F.argmax.v.toFixed(2) + ' [' + F.argmax.lo.toFixed(2) + ', ' + F.argmax.hi.toFixed(2) + '], max I/N ' + (Math.max(...F.y) / N).toFixed(3)); }
    }],
    /* ---------------------------------------------------------------- part 4 (phase 2d): the latent model, the sandpile, the capstone */
    ['10 SNM: narrow (s_h 0.3) |slope| < 0.3; broad (s_h 3) slope -1.23 +- 0.10 with bootstrap width < 0.1; broad c(T_f) peak in [0.8, 1.1]', function (ok, note) {
      const G = P.snm.v, rng = CD.rng(seedFor('cd-test-10', 0)), B = P.zipf_B.v.node;
      const nar = C.zipfSlope(C.snmSample(G.s_narrow, G.n, rng), B, rng), xb = C.snmSample(G.s_broad, G.n, rng), br = C.zipfSlope(xb, B, rng), h = C.specificHeat(xb);
      note('narrow slope ' + nar.v.toFixed(3) + ' [' + nar.lo.toFixed(3) + ', ' + nar.hi.toFixed(3) + ']; broad ' + br.v.toFixed(3) + ' [' + br.lo.toFixed(3) + ', ' + br.hi.toFixed(3) + '] over ' + br.ranks + ' ranks; c(T_f) argmax ' + (h.argmax && h.argmax.v.toFixed(2)) + ', ' + h.distinct + ' distinct patterns');
      ok(nar.kind === 'value' && Math.abs(nar.v) < 0.3, 'narrow |slope| ' + nar.v);
      ok(br.kind === 'value' && Math.abs(br.v - -1.23) <= 0.1, 'broad slope ' + br.v);
      ok(br.kind === 'value' && br.hi - br.lo < 0.1, 'broad bootstrap width ' + (br.hi - br.lo));
      ok(h.kind === 'curve' && h.argmax.v >= 0.8 - 1e-12 && h.argmax.v <= 1.1 + 1e-12, 'c(T_f) argmax ' + (h.argmax && h.argmax.v));
    }],
    ['13a totality (P2d): the latent, sandpile, extrapolation and hysteresis estimators on inputs of length 0, 1 and 5', function (ok, note) {
      const outs = [], rng = CD.rng(seedFor('cd-test-13d', 0)), val = (v) => ({ kind: 'value', v, lo: v - 0.01, hi: v + 0.01, se: 0.005 });
      [0, 1, 5].forEach((n) => {
        const codes = Int32Array.from({ length: n }, (_, i) => i + 1), ev = Array.from({ length: n }, (_, i) => ({ kind: 'event', S: i + 1, D: 1 }));
        const reps = Array.from({ length: n }, () => ({ T: [1, 1.5, 2], up: { absm: [0.9, 0.5, 0.1], chi: [1, 3, 1] }, down: { absm: [0.9, 0.5, 0.1], chi: [1, 3, 1] } }));
        outs.push(['zipfSlope', n, C.zipfSlope(codes, 20, rng)], ['specificHeat', n, C.specificHeat(codes)], ['btwMeanSize', n, C.btwMeanSize(ev)], ['scOf', n, C.scOf(ev, 20, rng)],
          ['dsOf', n, C.dsOf([16, 32, 64, 128, 256].slice(0, n).map((L) => ({ L, sc: val(L * L) })))],
          ['extrapolateSigma', n, C.extrapolateSigma([16, 32, 64, 128, 256].slice(0, n).map((L) => ({ L, sigma: val(1 - 2 / L) })))],
          ['tValue', n, C.tValue(Array.from({ length: n }, (_, i) => i + 1))], ['hysteresisOf', n, C.hysteresisOf(reps, 1.5)]);
      });
      outs.push(['dharMeanSize', 0, C.dharMeanSize(0)], ['dharMeanSize', 1, C.dharMeanSize(1)], ['landauHysteresis', '-', C.landauHysteresis(1.2)]);
      for (const [nm, n, o] of outs) {
        ok(o && UNION.has(o.kind), nm + '(' + n + ') kind ' + (o && o.kind));
        if (o && o.kind === 'not-evaluated') ok(typeof o.why === 'string' && o.why.length > 0, nm + ' why');
      }
      const k = (nm, n) => outs.find((o) => o[0] === nm && o[1] === n)[2];
      for (const nm of ['zipfSlope', 'specificHeat', 'btwMeanSize', 'scOf', 'dsOf', 'extrapolateSigma', 'tValue', 'hysteresisOf'])
        for (const n of [0, 1]) ok(k(nm, n).kind === 'not-evaluated', nm + '(' + n + ') ' + k(nm, n).kind);
      const t5 = k('tValue', 5), d5 = k('dsOf', 5), z5 = k('zipfSlope', 5);
      ok(t5.kind === 'value' && t5.v === 3 && Math.abs(t5.se - Math.sqrt(2.5 / 5)) < 1e-12, 'tValue([1..5]) mean 3, se sqrt(2.5/5), got ' + JSON.stringify([t5.v, t5.se]));
      ok(d5.kind === 'value' && Math.abs(d5.v - 2) < 1e-12, 'D_s of s_c = L^2 at five sizes = 2, got ' + d5.v);
      ok(z5.kind === 'value' && z5.v === 0, 'five distinct patterns once each: slope 0, got ' + z5.v);
      ok(k('dharMeanSize', 0).kind === 'not-evaluated' && k('dharMeanSize', 1).v === 0.25, 'Dhar: empty box not-evaluated; one site <s> = 1/4');
      const L5 = k('landauHysteresis', '-');
      ok(Math.abs(L5.Ah.v - 5 / 24) < 1e-12 && L5.Ah.lo === L5.Ah.hi && Math.abs(L5.d.v - Math.abs(1.2 - 11 / 9)) < 1e-12, 'G5 exact: A_h 5/24, d |1.2 - 11/9|, got ' + JSON.stringify([L5.Ah.v, L5.d.v]));
      note('outputs checked: ' + outs.length + '; extrapolateSigma(5) ' + k('extrapolateSigma', 5).kind + ', hysteresisOf(5) ' + k('hysteresisOf', 5).kind);
    }],
    ['13d tValue uses t at n − 1 df', function (ok, note) {
      const t5 = C.tValue([1, 2, 3, 4, 5]), t2 = C.tValue([1, 2]), t20 = C.tValue(Array.from({ length: 20 }, (_, i) => i + 1)), t21 = C.tValue(Array.from({ length: 21 }, (_, i) => i + 1));
      ok(t5.kind === 'value' && t5.hi - t5.v === 2.776 * t5.se && t5.v - t5.lo === 2.776 * t5.se, 'n = 5: half-width ' + (t5.hi - t5.v) + ' vs 2.776 se ' + 2.776 * t5.se);
      ok(t2.kind === 'value' && Math.abs((t2.hi - t2.v) - 12.706 * t2.se) <= 1e-12, 'n = 2: half-width ' + (t2.hi - t2.v) + ' vs 12.706 se ' + 12.706 * t2.se);
      ok(t20.kind === 'value' && Math.abs((t20.hi - t20.v) - 2.093 * t20.se) <= 1e-12, 'n = 20: ' + t20.kind);
      ok(t21.kind === 'not-evaluated', 'n = 21: ' + t21.kind);
      note('n = 5: t ' + ((t5.hi - t5.v) / t5.se) + '; n = 2: t ' + ((t2.hi - t2.v) / t2.se).toFixed(3) + '; n = 20: t ' + ((t20.hi - t20.v) / t20.se).toFixed(3) + '; n = 21 ' + t21.kind);
    }],
    ['13b the classification rule: every row ends in otherwise; every input at and across each cut maps to exactly one of TO, AMB, AWAY, N/A; the nulls are covered', function (ok, note) {
      const K = CD.capstone, R = K.RULES, CUTS = CD.CUTS, E = 1e-9, OUT = new Set(K.OUTCOMES);
      for (const [k, c] of Object.entries(CUTS)) ok(typeof c.why === 'string' && c.why.length > 0, 'CUTS.' + k + ' has no why');
      for (const [row, r] of Object.entries(R)) {
        const last = r.list[r.list.length - 1];
        ok(last && last.when === 'otherwise', row + ': the last entry is not otherwise');
        ok(r.list.filter((e) => e.when === 'otherwise').length === 1, row + ': otherwise appears ' + r.list.filter((e) => e.when === 'otherwise').length + ' times');
      }
      for (const F of ['F7', 'F8']) ok(R[F].list.every((e) => e.then !== 'TO'), F + ' has a TO entry');
      /* the cuts each row reads, and the inputs at and across each edge */
      const CUT_OF = { F1: ['F1_tau'], F2_single: ['F2_window', 'F2_width'], F2_four: ['F2_window'], F3: ['F3_p'], F4: ['F4_kappa'], F5_ising: ['F5_dU_in', 'F5_dU_out'], F5_event: ['F5_Ds'], F6: ['F6_Ah', 'F6_d'], F7: ['F7_slope'], F8: ['F8_spec', 'F8_dfa'] };
      const kinds = [{ kind: 'censored', size_ge: 1 }, { kind: 'not-applicable' }, { kind: 'not-evaluated', why: 'test' }, { kind: 'edge', param: 'test', at: 0 }];
      const iv = (lo, hi) => ({ kind: 'value', v: (lo + hi) / 2, lo, hi, se: (hi - lo) / 4 });
      function domain(cutNames, slot) {
        const pts = new Set([0, -100, 100]);
        for (const nm of cutNames) for (const x of [CUTS[nm].lo, CUTS[nm].hi]) for (const d of [-E, 0, E]) pts.add(x + d);
        if (cutNames.includes('F2_width')) for (const x of [CUTS.F2_window.lo, CUTS.F2_window.hi]) for (const w of [CUTS.F2_width.hi - E, CUTS.F2_width.hi, CUTS.F2_width.hi + E]) { pts.add(x + w); pts.add(x - w); }
        const a = [...pts].sort((p, q) => p - q), out = [];
        for (let i = 0; i < a.length; i++) for (let j = i; j < a.length; j++) out.push(iv(a[i], a[j]));
        return out.concat(kinds);
      }
      const vuong = [], tally = {};
      for (const Rv of [-5, 0, 5]) for (const p of [CUTS.F1_vuong_p.hi - E, CUTS.F1_vuong_p.hi, CUTS.F1_vuong_p.hi + E, 0.5]) vuong.push({ model: 'test', R: Rv, z: 0, p });
      let n = 0, bad = 0, firstBad = '';
      for (const [row, r] of Object.entries(R)) {
        const doms = r.slots.map((s) => (row === 'F1' && s !== 'tau' ? vuong.concat(kinds) : domain(CUT_OF[row], s)));
        const idx = doms.map(() => 0);
        tally[row] = {};
        for (;;) {
          const x = {}; r.slots.forEach((s, i) => { x[s] = doms[i][idx[i]]; });
          const o = K.classifyRow(row, x);
          n++; tally[row][o.outcome] = (tally[row][o.outcome] || 0) + 1;
          if (!OUT.has(o.outcome)) { bad++; if (!firstBad) firstBad = row + ' ' + JSON.stringify(x) + ' -> ' + o.outcome + ' (' + o.by + ')'; }
          let q = 0; while (q < idx.length && ++idx[q] === doms[q].length) idx[q++] = 0;
          if (q === idx.length) break;
        }
        ok(OUT.has(K.classifyRow(row, { kind: 'not-applicable' }).outcome), row + ': a missing channel');
      }
      ok(bad === 0, bad + ' of ' + n + ' inputs mapped to no outcome, first: ' + firstBad);
      /* the plan's example: an F2 interval [1.01, 1.04] in both forms */
      const ex = iv(1.01, 1.04), e1 = K.classifyRow('F2_single', { sigma: ex }), e4 = K.classifyRow('F2_four', { sigma_inf: ex });
      ok(OUT.has(e1.outcome) && OUT.has(e4.outcome), 'F2 on [1.01, 1.04]: ' + e1.outcome + ' / ' + e4.outcome);
      note('inputs ' + n + '; F2 on [1.01, 1.04]: single ' + e1.outcome + ' ' + e1.by + ', four ' + e4.outcome + ' ' + e4.by + '; tallies ' + JSON.stringify(tally));
      /* the null mapping: the union of what a TO rules out is the six nulls, and every own null is one of them */
      const U = new Set(Object.values(K.DISCRIMINATES).flat());
      ok(U.size === K.NULLS.length && K.NULLS.every((v) => U.has(v)), 'the union of the witness -> null sets is ' + [...U].join(', '));
      for (const [g, G] of Object.entries(K.GENERATORS)) ok(G.truth === 'poised-or-SOC' ? G.own_null === null : K.NULLS.includes(G.own_null), g + ' own null ' + G.own_null);
      /* the generated table: every cell one of the four outcomes, F7/F8 never TO */
      const T = K.table();
      ok(T && T.cells, 'the witness table has not been generated');
      if (T && T.cells) for (const g of Object.keys(K.GENERATORS)) for (const F of K.WITNESSES) {
        const c = T.cells[g] && T.cells[g][F];
        ok(c && OUT.has(c.outcome), g + ' ' + F + ' cell ' + JSON.stringify(c));
        if (c && (F === 'F7' || F === 'F8')) ok(c.outcome !== 'TO', g + ' ' + F + ' reads TO');
      }
    }],
    ['13c the rubric: every (verdict, truth, evidence, null choice) matches exactly one row', function (ok, note) {
      const K = CD.capstone, W = K.WITNESSES, O = K.OUTCOMES, V = ['convict', 'acquit'];
      for (const r of K.RUBRIC) ok(['HIT', 'LUCKY', 'FALSE CONVICTION', 'RIGHT, WRONG REASON', 'DEFENSIBLE', 'MISS'].includes(r.outcome), 'rubric outcome ' + r.outcome);
      let n = 0, bad = 0, firstBad = '';
      const idx = W.map(() => 0);
      for (;;) {
        const e = K.evidence(W.map((F, i) => ({ F, outcome: O[idx[i]] })));
        for (const v of V) {
          for (const nu of K.NULLS) {
            n++; const m = K.rubricRows(v, 'poised-or-SOC', e, nu, null).length;
            if (m !== 1) { bad++; if (!firstBad) firstBad = v + ' poised-or-SOC n_TO ' + e.n_TO + ' w ' + e.w + ' nu ' + nu + ': ' + m + ' rows'; }
            for (const own of K.NULLS) {
              n++; const m2 = K.rubricRows(v, 'not', e, nu, own).length;
              if (m2 !== 1) { bad++; if (!firstBad) firstBad = v + ' not nu ' + nu + ' own ' + own + ': ' + m2 + ' rows'; }
            }
          }
        }
        let q = 0; while (q < idx.length && ++idx[q] === O.length) idx[q++] = 0;
        if (q === idx.length) break;
      }
      ok(bad === 0, bad + ' of ' + n + ' cases matched other than one row, first: ' + firstBad);
      const s = K.score('G1', 'acquit', [{ F: 'F2', outcome: 'TO' }, { F: 'F1', outcome: 'AWAY' }], 'subcritical');
      ok(s.outcome === 'DEFENSIBLE', 'G1 acquitted on F2 TO, F1 AWAY: ' + s.outcome);
      note('cases ' + n + '; G1 acquitted on one TO scores ' + s.outcome + ' (' + s.points + ')');
    }],
    ['13e the (b) weight: HIT-able counts from the shipped score; AGAINST; non-critical; one-more-call steps', function (ok, note) {
      /* Ruling A16 (+ rev 2, rev 3): the callable witnesses of a case are those whose table cell is not N/A; for budget B, every
       * subset of exactly min(B, callable) of them, with their table outcomes; a subset is HIT-able when the shipped score gives
       * HIT on convict for at least one null. The counts are written first, so that a red run shows them. */
      const K = CD.capstone, AG = K.AGAINST || {};
      const callable = (id) => K.WITNESSES.filter((F) => K.tableCell(id, F).outcome !== 'N/A');
      const asW = (id, Fs) => Fs.map((F) => ({ F, outcome: K.tableCell(id, F).outcome }));
      const subsets = (a, k) => (k === 0 ? [[]] : a.length < k ? [] : subsets(a.slice(1), k - 1).map((s) => [a[0]].concat(s)).concat(subsets(a.slice(1), k)));
      const hitable = (id, Fs) => K.NULLS.some((nu) => K.score(id, 'convict', asW(id, Fs), nu).outcome === 'HIT');
      const counts = {}, steps = [];
      for (const [lev, B] of [['deep', 4], ['easy', 3]]) for (const id of ['G1', 'G7', 'G9']) {
        const c = callable(id), S = subsets(c, Math.min(B, c.length));
        counts[lev + ' ' + id] = S.filter((s) => hitable(id, s)).length + '/' + S.length;
      }
      const perG = {};
      for (const id of ['G1', 'G7', 'G9']) {
        const c = callable(id); perG[id] = 0;
        for (let k = 1; k <= 3; k++) for (const s of subsets(c, k)) if (hitable(id, s)) for (const F of c) {
          if (s.includes(F)) continue;
          const t = c.filter((x) => s.includes(x) || x === F);
          if (!hitable(id, t)) { perG[id]++; steps.push(id + ' ' + s.join('+') + ' +' + F); }
        }
      }
      note('HIT-able: ' + Object.entries(counts).map(([k, v]) => k + ' ' + v).join(', '));
      note('one-more-call steps: G1 ' + perG.G1 + ', G7 ' + perG.G7 + ', G9 ' + perG.G9 + (steps.length <= 4 ? ' (' + steps.join('; ') + ')' : ''));
      note('AGAINST: ' + K.WITNESSES.map((F) => F + ' ' + AG[F]).join(', '));
      const want = { 'deep G1': '1/1', 'deep G7': '22/35', 'deep G9': '9/35', 'easy G1': '2/4', 'easy G7': '13/35', 'easy G9': '5/35' };
      for (const [k, v] of Object.entries(want)) ok(counts[k] === v, k + ': HIT-able ' + counts[k] + ', want ' + v);
      ok(K.WITNESSES.every((F) => AG[F] === !['F3', 'F7', 'F8'].includes(F)), 'AGAINST false for exactly F3, F7, F8: ' + JSON.stringify(AG));
      let fc = 0, notFc = '';
      for (const [, B] of [['deep', 4], ['easy', 3]]) for (const id of ['G2', 'G3', 'G4', 'G5', 'G6', 'G8']) {
        const c = callable(id);
        for (const s of subsets(c, Math.min(B, c.length))) for (const nu of K.NULLS) {
          const o = K.score(id, 'convict', asW(id, s), nu).outcome; fc++;
          if (o !== 'FALSE CONVICTION' && !notFc) notFc = id + ' ' + s.join('+') + ' ' + nu + ' -> ' + o;
        }
      }
      ok(!notFc, 'a not-critical case convicted other than FALSE CONVICTION: ' + notFc);
      ok(steps.join('; ') === 'G9 F1+F2+F5 +F4; G9 F2+F4+F5 +F1', 'one-more-call steps: ' + steps.length + (steps.length <= 6 ? ' (' + steps.join('; ') + ')' : ''));
      note('not-critical convictions checked: ' + fc);
    }],
    ['16 BTW mean avalanche size (Dhar convention, S = 0 counted) at L = 16, 32, 64 within 3 blocked se of Dhar’s exact <s>', function (ok, note) {
      const Bt = P.btw.v;
      for (const L of Bt.dhar_L) {
        const rng = CD.rng(seedFor('cd-test-16', L)), r = C.btwRun(L, 0, rng, { snaps: 0, p1_pairs: 0 }), M = C.btwMeanSize(r.events), D = C.dharMeanSize(L);
        if (M.kind !== 'value') { ok(false, 'L = ' + L + ': ' + M.kind + ' ' + (M.why || '')); continue; }
        note('L = ' + L + ': mean ' + M.v.toFixed(2) + ' +- ' + M.se.toFixed(2) + ' (blocked), Dhar ' + D.v.toFixed(2) + ', S = 0 fraction ' + M.zero_frac.toFixed(3) + ', mean over S > 0 ' + (M.mean_pos.v === undefined ? M.mean_pos.toFixed(1) : M.mean_pos.kind) + ', burn-in ' + r.burn + ' grains');
        ok(M.se <= Bt.se_frac * D.v, 'L = ' + L + ': underpowered (se ' + M.se.toFixed(2) + ' > ' + Bt.se_frac + ' <s>)');
        ok(Math.abs(M.v - D.v) <= 3 * M.se, 'L = ' + L + ': mean ' + M.v.toFixed(2) + ' vs Dhar ' + D.v.toFixed(2) + ' (3 se = ' + (3 * M.se).toFixed(2) + ')');
      }
    }]
  ];
}

/* ---------------------------------------------------------------- the fit-core identity test (ruling A5)
 * The event-fit core (x_min scan, log-normal grid) was rewritten for speed with no change of result. This compares a
 * reference engine (the core before the rewrite) with the engine under test on the P2 test seeds (tests 2, 3, 13(a), 19)
 * and the eight F1 timing seeds, leaf by leaf over every output. Target: bit-identical. A number may differ by at most
 * IDENTITY_REL relative (summation order); every such leaf is counted and the largest is printed. Any other difference
 * (a kind, a grid value, a shape) fails. */
export const IDENTITY_REL = 1e-12;
export function identityInputs(CD) {
  const C = CD.core, P = CD.PARAMS, seedFor = CD.seedFor, out = [];
  out.push(['test 2 (GW sigma 1)', C.gwSample(1, P.gw_n.v, CD.rng(seedFor('cd-test-2', 0)))]);
  const rng3 = CD.rng(seedFor('cd-test-3', 0)), xs = Array.from({ length: 1e4 }, () => zetaSample(1.5, rng3));
  out.push(['test 3 (zeta 1.5)', xs.map((s) => ({ kind: 'event', S: s, D: { kind: 'not-applicable' } }))]);
  out.push(['test 3 (zeta 1.5, censored at 1e4)', xs.map((s) => (s >= 1e4 ? { kind: 'censored', size_ge: 1e4 } : { kind: 'event', S: s, D: { kind: 'not-applicable' } }))]);
  [[], [1], [1, 2, 3, 4, 5]].forEach((s) => out.push(['test 13a (n = ' + s.length + ')', s.map((x) => ({ kind: 'event', S: x, D: 1 }))]));
  for (let i = 0; i < 20; i++) out.push(['test 19 seed ' + i, C.lognormalSample(1e4, CD.rng(seedFor('cd-test-19', i)))]);
  for (let k = 1; k <= 8; k++) out.push(['F1 timing seed ' + k + ' (sigma 1)', C.gwSample(1, P.gw_n.v, CD.rng(seedFor('f1', k)))]);
  return out;
}
export function identityCompare(CD, REF, log) {
  const inA = identityInputs(CD), inB = identityInputs(REF), calls = [
    ['fitAvalanches', (C, ev) => C.fitAvalanches(ev)], ['fitPowerLaw x_min 1', (C, ev) => C.fitPowerLaw(ev, { xmin: 1 })],
    ['fitLognormal x_min 1', (C, ev) => C.fitLognormal(ev, 1)], ['fitGeometric x_min 1', (C, ev) => C.fitGeometric(ev, 1)]];
  const tot = { leaves: 0, identical: 0, near: 0, nearAt: [], bad: [], max: { rel: 0, at: '' } };
  function walk(a, b, at) {
    if (typeof a === 'number' && typeof b === 'number') {
      tot.leaves++;
      if (Object.is(a, b)) { tot.identical++; return; }
      const rel = Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b));
      if (rel <= IDENTITY_REL) { tot.near++; tot.nearAt.push(at + ' (rel ' + rel.toExponential(2) + ')'); if (rel > tot.max.rel) tot.max = { rel, at }; return; }
      tot.bad.push(at + ': ' + a + ' vs ' + b + ' (rel ' + rel.toExponential(2) + ')'); return;
    }
    if (a && b && typeof a === 'object' && typeof b === 'object') {
      const ka = Object.keys(a), kb = Object.keys(b);
      if (ka.length !== kb.length || ka.some((k, i) => k !== kb[i])) { tot.bad.push(at + ': keys ' + ka.join(',') + ' vs ' + kb.join(',')); return; }
      for (const k of ka) walk(a[k], b[k], at + '.' + k);
      return;
    }
    tot.leaves++;
    if (Object.is(a, b)) tot.identical++; else tot.bad.push(at + ': ' + JSON.stringify(a) + ' vs ' + JSON.stringify(b));
  }
  inA.forEach(([label, ev], i) => {
    walk(ev, inB[i][1], label + ' (input)');
    for (const [nm, f] of calls) {
      const t0 = Date.now(), a = f(CD.core, ev), t1 = Date.now(), b = f(REF.core, inB[i][1]), t2 = Date.now();
      walk(a, b, label + ' ' + nm);
      if (log) log(label + ' ' + nm + ': ' + (a && a.kind) + (a && a.kind === 'table' && a.tau ? ' tau ' + a.tau.v + ' x_min ' + a.xmin : '') + '  (' + (t1 - t0) + ' ms vs ref ' + (t2 - t1) + ' ms)');
    }
  });
  return tot;
}

/* The FSS identity (Ruling A9, the second --identity block): the reference engine's fssSweep against this engine's, restricted
 * to the reference's keys (model, L, U, chi, m2), at the mount seed and two test seeds. The digest is the sha256 of the three
 * joined JSON strings. */
export function fssIdentity(CD, REF, log) {
  const seeds = [['cd-f5-fss', 0], ['cd-test-fss', 0], ['cd-test-fss', 1]], strs = [];
  let same = 0;
  for (const [salt, k] of seeds) {
    const old = REF.core.fssSweep(REF.rng(REF.seedFor(salt, k))), neu = CD.core.fssSweep(CD.rng(CD.seedFor(salt, k)));
    const keys = Object.keys(old.rows[0]), cut = { kind: neu.kind, rows: neu.rows.map((r) => Object.fromEntries(keys.map((q) => [q, r[q]]))) };
    const a = JSON.stringify(old), b = JSON.stringify(cut);
    if (a === b) same++;
    strs.push(b);
    if (log) log(salt + ' ' + k + ': ' + (a === b ? 'identical' : 'DIFFERS') + ' on keys ' + keys.join(','));
  }
  return { n: seeds.length, same, digest: createHash('sha256').update(strs.join('')).digest('hex') };
}

/* The t-reps identity (Ruling A10, the third --identity block): hysteresisOf on inputs with spread (n = 2, 5; T_op 1.4) and
 * tValue([1..n]) (n = 2, 5, 10), this engine against the reference. Every leaf except lo and hi is Object.is-identical; every
 * lo and hi leaf differs (the declared df fix). */
export function tRepsIdentity(CD, REF, log) {
  const repsOf = (n) => Array.from({ length: n }, (_, r) => ({ T: [1, 1.5, 2], up: { absm: [0.9, 0.5 + 0.01 * r, 0.1], chi: r % 2 ? [3, 1, 1] : [1, 3, 1] }, down: { absm: [0.9, 0.5, 0.1], chi: r % 2 ? [3, 1, 1] : [1, 3, 1] } }));
  const cases = [];
  for (const n of [2, 5]) cases.push(['hysteresisOf n ' + n, (C) => C.hysteresisOf(repsOf(n), 1.4)]);
  for (const n of [2, 5, 10]) cases.push(['tValue n ' + n, (C) => C.tValue(Array.from({ length: n }, (_, i) => i + 1))]);
  const r = { same: 0, moved: [], bad: [] };
  function walk(a, b, at, key) {
    if (a && b && typeof a === 'object' && typeof b === 'object') {
      const ka = Object.keys(a), kb = Object.keys(b);
      if (ka.length !== kb.length || ka.some((k, i) => k !== kb[i])) { r.bad.push(at + ': keys differ'); return; }
      for (const k of ka) walk(a[k], b[k], at + '.' + k, k);
      return;
    }
    const eq = Object.is(a, b);
    if (key === 'lo' || key === 'hi') { if (eq) r.bad.push(at + ': ' + key + ' did not move (' + a + ')'); else r.moved.push(at + ': ' + b + ' -> ' + a); }
    else if (eq) r.same++; else r.bad.push(at + ': ' + JSON.stringify(b) + ' -> ' + JSON.stringify(a));
  }
  for (const [label, f] of cases) walk(f(CD.core), f(REF.core), label, '');
  if (log) { for (const m of r.moved) log('MOVED ' + m); for (const b of r.bad) log('BAD ' + b); }
  return r;
}

export function run(CD, pilot) {
  const fail = [];
  let pass = 0;
  for (const [name, fn] of suite(CD, pilot)) {
    const bad = [];
    try { fn((c, msg) => { if (!c) bad.push(msg); }, () => {}); } catch (e) { bad.push('threw ' + e.message); }
    if (bad.length) fail.push(name + ': ' + bad.slice(0, 3).join('; ')); else pass++;
  }
  return { pass, fail };
}

const isMain = typeof process !== 'undefined' && process.argv && process.argv[1] &&
  import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { createRequire } = await import('node:module');
  const path = await import('node:path');
  const fs = await import('node:fs');
  const argv = process.argv, arg = (f) => { const i = argv.indexOf(f); return i > 0 ? argv[i + 1] : undefined; };
  const eng = arg('--engine') ? path.resolve(arg('--engine')) : new URL('./cd-sim.js', import.meta.url).pathname;
  const pilotPath = new URL('./cd-sim.pilot.json', import.meta.url).pathname;
  const CD = createRequire(import.meta.url)(eng);
  if (argv.includes('--identity')) {
    const REF = createRequire(import.meta.url)(path.resolve(arg('--identity'))), t = identityCompare(CD, REF, (m) => console.log('  ' + m));
    console.log('identity (' + eng + ' vs ' + path.resolve(arg('--identity')) + '): ' + t.leaves + ' leaves, ' + t.identical + ' bit-identical, ' + t.near + ' within ' + IDENTITY_REL + ' relative, ' + t.bad.length + ' different');
    console.log('max relative difference ' + t.max.rel.toExponential(3) + (t.max.at ? ' at ' + t.max.at : ''));
    for (const b of t.bad.slice(0, 12)) console.log('  DIFF ' + b);
    for (const b of t.nearAt) console.log('  NEAR ' + b);
    console.log(t.bad.length ? 'FAIL identity' : t.near ? 'PASS identity (not bit-identical: ' + t.near + ' leaves within ' + IDENTITY_REL + ')' : 'PASS identity (bit-identical)');
    const f = fssIdentity(CD, REF, (m) => console.log('  ' + m));
    console.log('FSS identity (Ruling A9): ' + f.same + '/' + f.n + ' seeds identical on the old keys; sha256 ' + f.digest);
    console.log(f.same === f.n ? 'PASS FSS identity' : 'FAIL FSS identity');
    const q = tRepsIdentity(CD, REF, (m) => console.log('  ' + m));
    const qok = q.bad.length === 0 && q.moved.length > 0;
    console.log('t-reps identity (Ruling A10): ' + q.same + ' leaves identical, ' + q.moved.length + ' lo/hi leaves moved, ' + q.bad.length + ' bad');
    console.log(qok ? 'PASS t-reps identity' : 'FAIL t-reps identity');
    process.exit(t.bad.length || f.same !== f.n || !qok ? 1 : 0);
  }
  if (argv.includes('--pilot')) {
    const i = argv.indexOf('--pilot'), from = +argv[i + 1], to = +argv[i + 2];
    for (let k = from; k < to; k++) for (const kind of ['sub', 'iid']) console.log(JSON.stringify(seriesB(CD, kind, CD.seedFor('cd-pilot-B-' + kind, k))));
    process.exit(0);
  }
  if (argv.includes('--pilot17')) {
    const i = argv.indexOf('--pilot17'), from = +argv[i + 1], to = +argv[i + 2];
    for (let k = from; k < to; k++) console.log(JSON.stringify(seed17(CD, 'cd-pilot-17', k)));
    process.exit(0);
  }
  if (argv.includes('--pilot17-merge')) {
    const files = argv.slice(argv.indexOf('--pilot17-merge') + 1).filter((f, j, a) => f !== '--out' && a[j - 1] !== '--out'), rows = files.flatMap((f) => fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l)));
    const outPath = arg('--out') || pilotPath, out = fs.existsSync(pilotPath) ? JSON.parse(fs.readFileSync(pilotPath, 'utf8')) : { rates: {} };
    for (const c of S17_KEYS) { const x = rows.filter((r) => r.clause[c]).length; out.rates['s17_' + c] = Object.assign({ x, n: rows.length }, coverageRule(x, rows.length, 20, CD.PARAMS)); }
    out.s17 = { what: 'test-17 pilot of plan 1566 §1.8 (17): ' + rows.length + ' seeds (salt cd-pilot-17, disjoint from the test salt cd-test-17); per-clause rates above as rates.s17_*, the across-seed record here',
      clauses: { a: 'kappa interval at T_c contains 1.0', b: 'kappa interval at 1.3 T_c entirely below CUTS.F4_kappa.lo', c: 'r0 increases with L at 1.3 T_c', d: 'P1 at T_c (L = 32) a value with its interval above 0', e: 'the D-null P1 interval contains 0', f: 'Moran I at L = 32 above 0.3 at T_c and at 1.3 T_c' },
      record: record17(rows) };
    fs.writeFileSync(outPath, JSON.stringify(out, null, 1) + '\n');
    console.log(JSON.stringify({ rates: Object.fromEntries(S17_KEYS.map((c) => ['s17_' + c, out.rates['s17_' + c]])), record: out.s17.record }, null, 1));
    process.exit(0);
  }
  if (argv.includes('--pilot-merge')) {
    const files = argv.slice(argv.indexOf('--pilot-merge') + 1).filter((f, j, a) => f !== '--out' && a[j - 1] !== '--out'), rows = files.flatMap((f) => fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l)));
    const sub = rows.filter((r) => r.kind === 'sub'), iid = rows.filter((r) => r.kind === 'iid'), rates = {};
    const one = (key, arr, truth) => { const x = arr.filter((o) => covers(o, truth)).length; rates[key] = Object.assign({ x, n: arr.length }, coverageRule(x, arr.length, 20, CD.PARAMS)); };
    one('sub_sigma', sub.map((r) => r.mr), TRUTH.sigma); one('sub_naive', sub.map((r) => r.naive), TRUTH.naive); one('sub_b', sub.map((r) => r.b), TRUTH.b);
    one('iid_naive', iid.map((r) => r.naive), 0);
    /* the percentile range of the same resamples, kept for the record (ruling A1: it is not the interval) */
    const pct = (o) => ({ kind: o.kind, lo: o.pct_lo, hi: o.pct_hi }), percentile = {};
    for (const [key, arr, truth] of [['sub_sigma', sub.map((r) => r.mr), TRUTH.sigma], ['sub_naive', sub.map((r) => r.naive), TRUTH.naive], ['sub_b', sub.map((r) => r.b), TRUTH.b], ['iid_naive', iid.map((r) => r.naive), 0]])
      percentile[key] = { x: arr.filter((o) => covers(pct(o), truth)).length, n: arr.length }; one('iid_sigma_width_ge_0.25', iid.map((r) => r.mr.kind === 'value' && r.mr.hi - r.mr.lo >= 0.25 ? { kind: 'value', lo: 0, hi: 0 } : { kind: 'x' }), 0);
    const bl = (arr) => ({ median: median(arr.map((o) => o.boot_len)), min: Math.min(...arr.map((o) => o.boot_len)), max: Math.max(...arr.map((o) => o.boot_len)),
      cases: arr.reduce((m, o) => (m[o.dependence] = (m[o.dependence] || 0) + 1, m), {}) });
    const out = { what: 'coverage pilot of plan 1566 §1.8 (4)-(5): ' + sub.length + ' subsampled and ' + iid.length + ' i.i.d. model-B series, pilot seeds disjoint from the test seeds', truth: TRUTH, interval: 'block-bootstrap-se (v +- z95 se; ruling A1)', rates, percentile,
      block_length: { sub: bl(sub.map((r) => r.mr)), iid: bl(iid.map((r) => r.mr)) },
      spread: { sub_sigma_sd: sd(sub.map((r) => r.mr.v)), sub_naive_sd: sd(sub.map((r) => r.naive.v)), sub_sigma_median_se: median(sub.map((r) => r.mr.se)), sub_naive_median_se: median(sub.map((r) => r.naive.se)),
        iid_sigma_width_min: Math.min(...iid.map((r) => r.mr.hi - r.mr.lo)), iid_naive_mean: mean(iid.map((r) => r.naive.v)) } };
    /* the test-17 entries belong to --pilot17-merge: carried over unchanged */
    const prev = fs.existsSync(pilotPath) ? JSON.parse(fs.readFileSync(pilotPath, 'utf8')) : null;
    if (prev && prev.s17) { out.s17 = prev.s17; for (const c of S17_KEYS) if (prev.rates['s17_' + c]) out.rates['s17_' + c] = prev.rates['s17_' + c]; }
    fs.writeFileSync(arg('--out') || pilotPath, JSON.stringify(out, null, 1) + '\n');
    console.log(JSON.stringify(out, null, 1));
    process.exit(0);
  }
  const pilot = fs.existsSync(pilotPath) ? JSON.parse(fs.readFileSync(pilotPath, 'utf8')) : null;
  const only = arg('--only') ? new Set(arg('--only').split(',')) : null;
  const tests = suite(CD, pilot).filter(([name]) => !only || only.has(name.split(' ')[0]));
  let failed = 0;
  for (const [name, fn] of tests) {
    const bad = [], notes = [], t0 = Date.now();
    try { fn((c, msg) => { if (!c) bad.push(msg); }, (m) => notes.push(m)); } catch (e) { bad.push('threw ' + e.stack); }
    console.log((bad.length ? 'FAIL ' : 'ok   ') + name + '  (' + (Date.now() - t0) + ' ms)' + (bad.length ? '\n       ' + bad.slice(0, 3).join('\n       ') : ''));
    for (const m of notes) console.log('       · ' + m);
    if (bad.length) failed++;
  }
  console.log(`\n${tests.length - failed}/${tests.length} passed`);
  process.exit(failed ? 1 : 0);
}
