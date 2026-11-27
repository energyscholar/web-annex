#!/usr/bin/env node
/* cd-sim.selftest.mjs — the self-test of the criticality-detection simulation core (docs/js/cd-sim.js).
 *
 *   node docs/js/cd-sim.selftest.mjs                      run against the core beside this file
 *   node docs/js/cd-sim.selftest.mjs --engine <path>      run against another copy (used to see a test go red)
 *   node docs/js/cd-sim.selftest.mjs --only 4,5           run the named tests only
 *   node docs/js/cd-sim.selftest.mjs --pilot <from> <to>  coverage pilot: model-B series for pilot seeds from..to-1,
 *                                                         one JSON line per series on stdout (run off the reader's machine)
 *   node docs/js/cd-sim.selftest.mjs --pilot-merge <file>... writes cd-sim.pilot.json (rates, lower bounds, k_min)
 *
 * Part 1 (plan 1566 phase 2a): the known answers of §1.8 tests 1-5, 13(a), 15 and 19, and the §1.7 declared objects.
 * Part 2 (phase 2b): tests 6 (fold first passage, held ramp), 11 (RBN one-step law; lambda-hat on the all-pairs mean),
 * 12 (H-null DFA) and 13(a) for the time-series, RBN and 1/f estimators.
 * Every bound below is the derived one of §1.8; none is tuned. A coverage test reads its k_min from the pilot's rate by
 * the one binomial rule (coverageRule), and the pilot seeds are distinct from the test seeds (two salts).
 * No dependencies. Exit 1 on any failure.
 */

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
    }]
  ];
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
  if (argv.includes('--pilot')) {
    const i = argv.indexOf('--pilot'), from = +argv[i + 1], to = +argv[i + 2];
    for (let k = from; k < to; k++) for (const kind of ['sub', 'iid']) console.log(JSON.stringify(seriesB(CD, kind, CD.seedFor('cd-pilot-B-' + kind, k))));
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
