/* cd-sim.js — the simulation core of the criticality-detection tutorial (window.CD). Plain ES2019, no deps,
 * no build. Node loads it with require() for the self-test (cd-sim.selftest.mjs) and the precompute; a page
 * loads cc-tutor.js first, whose CC.core.mulberry32 is the only random source used here.
 *
 * Science code is structure, not control. Every estimator returns one value of the tagged union below, and
 * every estimate carries its interval from a named method. `not-evaluated` is returned only where the
 * estimator is mathematically undefined (zero events, a variance of fewer than two points, a lag-k
 * autocorrelation of fewer than k + 1 points, a constant series, b-hat = 0 exactly). Domain boundaries
 * (an avalanche cut off at N_CENS, a profile maximum on a grid edge) are declared output values. Every
 * numeral an estimator uses lives in BOUNDS, PARAMS or CUTS, each entry with its reason.
 *
 * UNION (kind):
 *   value          {v, lo, hi, se, method, n, boot_len?, dependence?}   an estimate and its 95 % interval
 *   curve          {x:[], y:[], lo:[], hi:[]}
 *   hist           {bins:[{x, count, lo, hi, width}]}                   non-empty bins only (count >= 1)
 *   table          {rows:[{model, loglik, params, R, p}]}
 *   event          {S, D}                                               an avalanche that ended
 *   censored       {size_ge}                                            an avalanche cut off at the boundary
 *   tipped         {t, x_le}
 *   absorbed       {t, H:[]}
 *   edge           {param, at}                                          a profile maximum on a grid edge
 *   not-evaluated  {why}
 *   not-applicable {}
 */
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var CD = factory(root, node ? require('./cc-tutor.js') : root.CC);
  if (node) module.exports = CD;
  if (root && root.document) root.CD = CD;
})(typeof window !== 'undefined' ? window : globalThis, function (root, CC) {
'use strict';

/* ================================================================ the three declared objects */

var BOUNDS = {
  N_CENS: { v: 1e5, why: 'the avalanche-size domain: a running size that reaches it is returned as censored {size_ge}, never as an event' },
  X_ABS: { v: -2, why: "the fold series' domain: first passage to x <= X_ABS ends the series with the value tipped" },
  R0_MAX: { v: 0.5, why: "the correlation function's domain, as a fraction of L: a C(r) with no zero inside L/2 is censored at L/2" }
};

var PARAMS = {
  /* --- model A: avalanches */
  gw_n: { v: 1e4, why: 'avalanches per sample (family 1 and generators G1/G2): 10^4 gives the Borel S = 1 fraction a 0.005 se' },
  lognormal_gen: { v: { mu: 2, s: 1.5, n: 1e4 }, why: "G3: S = ceil(exp X), X ~ N(2, 1.5^2); the round-up convention the fitted pmf uses" },
  bins_per_decade: { v: 5, why: 'logarithmic histogram bins: 5 per decade keeps every bin above S = 3 holding at least one integer and the tail readable at 10^4 events' },
  tau_grid: { v: { lo: 1.01, hi: 4, step: 0.001 }, why: 'the power-law exponent grid: (1, 4] covers every avalanche exponent in the cited literature; step 0.001 is 1/20 of the n = 10^4 se' },
  profile_drop: { v: 1.92, why: 'profile-likelihood 95 % interval: half the 95 % quantile of chi-square with one degree of freedom (3.84 / 2)' },
  xmin_max: { v: 50, why: 'x_min is chosen by KS over 1 <= x_min <= 50 (Clauset et al. 2009 scan the lower tail)' },
  lognormal_grid: {
    v: { pass1: { mu: [-40, 12, 0.5], s: [0.25, 12, 0.25] }, pass2: { mu_halfwidth: 1, s_halfwidth: 0.5, mu_step: 0.05, s_step: 0.025 } },
    why: "two declared passes, no convergence check; pass 1 covers mu as far toward the power-law limit as the data can place it (a grid stopping at mu = 0 was a clamp); a pass-1 maximum on its edge is the output edge"
  },
  zeta_em: { v: { N: 20, B: [1 / 12, -1 / 720, 1 / 30240, -1 / 1209600] }, why: 'Hurwitz zeta by Euler-Maclaurin: 20 direct terms, the tail integral, the half term and four Bernoulli corrections B_2j/(2j)!: exact to double precision for s in the tau grid' },
  phi_as: { v: { p: 0.3275911, a: [0.254829592, -0.284496736, 1.421413741, -1.453152027, 1.061405429] }, why: 'the normal CDF by Abramowitz-Stegun 7.1.26 (|error| < 1.5e-7), a declared rational form with no iteration' },
  /* --- samplers J */
  poisson_switch: { v: 10, why: 'Poisson: inversion by sequential search below lambda = 10, PTRS (Hormann 1993a) at and above; both exact' },
  ptrs: { v: { b0: 0.931, b1: 2.53, a0: -0.059, a1: 0.02483, ia0: 1.1239, ia1: 1.1328, ia2: 3.4, vr0: 0.9277, vr1: 3.6224, vrc: 2, k0: 0.43, us_sq: 0.07, us_rej: 0.013 }, why: 'the constants of PTRS as published (Hormann 1993a)' },
  binomial_switch: { v: 30, why: 'Binomial: inversion for n min(p, 1-p) < 30, BTRD (Hormann 1993b) above; both exact' },
  btrd: { v: { b0: 1.15, b1: 2.53, a0: -0.0873, a1: 0.0248, a2: 0.01, al0: 2.83, al1: 5.1, vr0: 0.92, vr1: 4.2, ur: 0.86, u1: 0.43, u2: 0.93, km_rec: 15, r0: 0.625 }, why: 'the constants of BTRD as published (Hormann 1993b)' },
  fc_table: { v: [0.08106146679532726, 0.04134069595540929, 0.02767792568499834, 0.02079067210376509, 0.01664469118982119, 0.01387612882307075, 0.01189670994589177, 0.01041126526197209, 0.009255462182712733, 0.008330563433362871], why: "Stirling-series corrections fc(k) = ln k! - (k + 1/2) ln(k + 1) + (k + 1) - ln(2 pi)/2 for k = 0..9 (Hormann 1993b); the series 1/12(k+1) - 1/360(k+1)^3 + 1/1260(k+1)^5 above" },
  stirling: { v: [1 / 12, 1 / 360, 1 / 1260], why: 'the Stirling-series coefficients of fc(k) for k >= 10' },
  /* --- model B: driven activity */
  modelB: { v: { sigma: 0.98, h: 1, burn: 1000, n_mount: 1e4, n_test: 1e5, p_sub: 0.1 }, why: 'family-2 defaults: <A> = h/(1 - sigma) = 50; the burn-in is 20 relaxation times at sigma = 0.98 (t_relax = 49.5)' },
  iid_null: { v: { sigma: 0, h: 50 }, why: 'the i.i.d. Poisson null of family 2: no branching, the same mean activity' },
  k_max: { v: 20, why: 'MR fits r_k = b sigma^k over k = 1..20 lags (Wilting and Priesemann 2018 use a range of lags well inside the relaxation time)' },
  mr_grid: { v: { lo: 0.001, hi: 1.2, step: 0.001 }, why: 'the MR sigma grid, open at 0 by construction (at sigma = 0 the model r_k = b 0^k carries no b, so 0 is outside the parameter domain); 1.2 is the top of the slider' },
  pw: { v: { c: 2, K_N_min: 5, m_max_frac: 0.25 }, why: 'Politis-White block length (Politis and White 2004, Patton, Politis and White 2009): significance c sqrt(log10 n / n) with c = 2; K_N = max(5, ceil(sqrt(log10 n))) consecutive insignificant lags; the scan ends at m_max = n/4' },
  boot_B: { v: 200, why: 'bootstrap resamples per series: 200 percentile resamples set the 2.5 and 97.5 % ranks at the 5th and 195th' },
  ci_level: { v: 0.95, why: 'every interval in the tutorial is a 95 % interval' },
  z95: { v: 1.959963984540054, why: 'the two-sided 95 % normal quantile; se = interval width / (2 z95)' },
  /* --- the coverage rule (self-test) */
  cov_pilot_seeds: { v: 200, why: 'a coverage pilot of 200 seeds measures each method’s actual coverage once, off the reader’s machine' },
  cov_alpha: { v: 0.01, why: 'the coverage test may false-fail at most 1 % of the time at the pilot rate’s lower bound' },
  cov_lower_conf: { v: 0.95, why: 'the pilot rate enters the rule through its one-sided 95 % Clopper-Pearson lower bound, read on a 0.001 grid' },
  cov_p_step: { v: 0.001, why: 'the declared grid {0.001, ..., 1.000} on which the pilot’s lower bound is read (no root-finding)' },
  /* --- later phases (declared here so the object is whole) */
  snap_flips: { v: 2, why: 'sweep-equivalents of Wolff flips between Ising snapshots (m^2 decorrelates in 1-2 cluster updates at T_c)' },
  snap_grains: { v: 1, why: 'L^2 multiples: grains added between sandpile snapshots (one grain per site, the sandpile’s own clock)' },
  p1_pairs: { v: 200, why: 'consecutive-step snapshot pairs for the one-sweep persistence P1' },
  eps_demo: { v: 0.01, why: 'the extrapolation panel’s dissipative sandpile: loses 1 % of every transferred grain in the bulk' },
  dinf_grid: { v: { dinf: [-0.2, 0.6, 0.0005], gamma: [0.05, 4, 0.01], dchi2: 3.84 }, why: 'the limiting-deficit fit delta(L) = dinf + a L^-gamma on a declared grid (sigma_inf in [0.40, 1.20], the MR grid’s reach); profile interval at delta chi^2 = 3.84' },
  ccdf_level: { v: 1e-2, why: 's_c(L) is the size at which the complementary CDF falls below 10^-2' },
  blocks: { v: 20, why: 'Monte-Carlo errors by blocking: 20 equal blocks' },
  wolff_flips: { v: 20, why: 'Wolff equilibration until 20 L^2 sites have flipped (twenty sweep-equivalents, the same rule at every T)' },
  fss_T_grid: { v: [2.0, 2.6, 0.05], why: 'the FSS one-shot’s 13 temperatures around T_c = 2.269' },
  fss_clusters: { v: { burn: 200, measure: 2000 }, why: 'Wolff clusters per (T, L) in the FSS one-shot' },
  kc_F_steps: { v: 2000, why: 'points sampled on F in [F0, 1/n) for the Kinouchi-Copelli response curve' },
  zipf_B: { v: { mount: 50, node: 200 }, why: 'bootstrap resamples of the Zipf slope' },
  boot_events_B: { v: 100, why: 'bootstrap resamples of the event list for s_c(L)' },
  sweep_reps: { v: 5, why: 'independent up-and-down sweeps for the loop area and the peak distance (t-quantile 2.78 at 4 dof)' },
  window: { v: 4, why: 'F7 on a field: 4 x 4 windows make 16-bit patterns, as the latent model’s 16 units' },
  height_bin: { v: 2, why: 'F7 on a sandpile height field: h >= 2 maps to 1' },
  surrogates: { v: 200, why: 'AR(1) surrogates per Kendall trend (Dakos et al. 2012)' },
  WITNESS_STRIDE: { v: 10, why: 'indicators evaluated every 10 steps: neighbouring windows share >= 99.8 % of their points' },
  detrend_trunc: { v: 4, why: 'the Gaussian detrending kernel is cut at 4 bandwidths (omitted weight e^-8 of the peak)' }
};

/* The capstone's classification cuts (rules of the game on typed outputs, not estimator validity; §1.9). */
var CUTS = {
  F1_tau: { lo: 1.2, hi: 2.5, why: 'a power-law exponent window that holds every avalanche exponent the cited sources report' },
  F1_vuong_p: { lo: 0, hi: 0.1, why: 'a Vuong test favours a model when its two-sided p < 0.1 (Clauset et al. 2009 use 0.1)' },
  F2_width: { lo: 0, hi: 0.1, why: 'an MR interval 0.10 wide or wider is uninformative about the dial' },
  F2_window: { lo: 0.95, hi: 1.05, why: 'the critical window on the branching dial' },
  F3_p: { lo: 0, hi: 0.05, why: 'a Kendall trend is significant when its surrogate p < 0.05' },
  F4_kappa: { lo: 0.7, hi: 1.3, why: 'r0 grows with L (kappa ~ 1 at T_c, ~0.53 at 1.3 T_c across seeds): the cut sits where the measurement separates' },
  F5_dU_in: { lo: -0.05, hi: 0.05, why: 'Binder curves that cross: the spread of U over L is within 0.05' },
  F5_dU_out: { lo: -0.1, hi: 0.1, why: 'Binder curves that separate: the spread is entirely beyond 0.10' },
  F5_Ds: { lo: 1.5, hi: 3.5, why: 'a cutoff that grows with the box: D_s inside [1.5, 3.5]' },
  F6_Ah: { lo: -0.01, hi: 0.01, why: 'no loop: the signed loop area within 0.01' },
  F6_d: { lo: 0, hi: 0.05, why: 'on the peak: the operating point within 0.05 of argmax chi' },
  F7_slope: { lo: -1.3, hi: -0.7, why: 'a Zipf rank-frequency slope near -1' },
  F8_spec: { lo: -1.2, hi: -0.8, why: 'a 1/f spectrum: slope near -1' },
  F8_dfa: { lo: 0.8, hi: 1.2, why: 'DFA exponent near 1' }
};

var MOUNT_DEFAULTS = { autoplay: false };

/* ================================================================ union constructors */

function notEval(why) { return { kind: 'not-evaluated', why: why }; }
function edge(param, at) { return { kind: 'edge', param: param, at: at }; }

/* ================================================================ samplers J (exact, total) */

var HALF_LN_2PI = 0.5 * Math.log(2 * Math.PI);
function fc(k) {
  var T = PARAMS.fc_table.v, S = PARAMS.stirling.v, k1 = k + 1, k2 = k1 * k1;
  return k < T.length ? T[k] : (S[0] - (S[1] - S[2] / k2) / k2) / k1;
}
function logFactorial(k) { return (k + 0.5) * Math.log(k + 1) - (k + 1) + HALF_LN_2PI + fc(k); }

/* Inversion by sequential search. It ends: rng() <= 1 - 2^-32 and the accumulated mass reaches
 * 1 - O(1e-15), so U <= F is reached; this is the declared range of the source, not a cap. */
function poissonInv(lam, rng) {
  var p = Math.exp(-lam), F = p, x = 0, U = rng();
  while (U > F) { x++; p *= lam / x; F += p; }
  return x;
}
function poissonPTRS(lam, rng) {
  var C = PARAMS.ptrs.v, slam = Math.sqrt(lam), loglam = Math.log(lam);
  var b = C.b0 + C.b1 * slam, a = C.a0 + C.a1 * b, invalpha = C.ia0 + C.ia1 / (b - C.ia2), vr = C.vr0 - C.vr1 / (b - C.vrc);
  for (;;) {
    var U = rng() - 0.5, V = rng(), us = 0.5 - Math.abs(U), k = Math.floor((2 * a / us + b) * U + lam + C.k0);
    if (us >= C.us_sq && V <= vr) return k;
    if (k >= 0 && !(us < C.us_rej && V > us) &&
        Math.log(V) + Math.log(invalpha) - Math.log(a / (us * us) + b) <= -lam + k * loglam - logFactorial(k)) return k;
  }
}
/* One sampler, defined piecewise on its parameter's domain; both pieces exact. */
function poisson(lam, rng) { return lam < PARAMS.poisson_switch.v ? poissonInv(lam, rng) : poissonPTRS(lam, rng); }

/* Binomial inversion (p <= 1/2): ends for the same reason as poissonInv. */
function binomialInv(n, p, rng) {
  var q = 1 - p, s = p / q, a = (n + 1) * s, r = Math.pow(q, n), U = rng(), x = 0;
  while (U > r) { U -= r; x++; r *= a / x - s; }
  return x;
}
function binomialBTRD(n, p, rng) {
  var C = PARAMS.btrd.v, q = 1 - p, m = Math.floor((n + 1) * p), r = p / q, nr = (n + 1) * r, npq = n * p * q, spq = Math.sqrt(npq);
  var b = C.b0 + C.b1 * spq, a = C.a0 + C.a1 * b + C.a2 * p, c = n * p + 0.5, alpha = (C.al0 + C.al1 / b) * spq;
  var vr = C.vr0 - C.vr1 / b, urvr = C.ur * vr;
  for (;;) {
    var V = rng(), U;
    if (V <= urvr) { U = V / vr - C.u1; return Math.floor((2 * a / (0.5 - Math.abs(U)) + b) * U + c); }
    if (V >= vr) { U = rng() - 0.5; } else { U = V / vr - C.u2; U = (U < 0 ? -0.5 : 0.5) - U; V = rng() * vr; }
    var us = 0.5 - Math.abs(U), k = Math.floor((2 * a / us + b) * U + c);
    if (k < 0 || k > n) continue;
    V = V * alpha / (a / (us * us) + b);
    var km = Math.abs(k - m), i;
    if (km <= C.km_rec) {
      var f = 1;
      if (m < k) { for (i = m + 1; i <= k; i++) f *= nr / i - r; } else { for (i = k + 1; i <= m; i++) V *= nr / i - r; }
      if (V <= f) return k;
      continue;
    }
    V = Math.log(V);
    var rho = (km / npq) * (((km / 3 + C.r0) * km + 1 / 6) / npq + 0.5), t = -km * km / (2 * npq);
    if (V < t - rho) return k;
    if (V > t + rho) continue;
    var nm = n - m + 1, hh = (m + 0.5) * Math.log((m + 1) / (r * nm)) + fc(m) + fc(n - m), nk = n - k + 1;
    if (V <= hh + (n + 1) * Math.log(nm / nk) + (k + 0.5) * Math.log(nk * r / (k + 1)) - fc(k) - fc(n - k)) return k;
  }
}
function binomialHalf(n, p, rng) { return n * p < PARAMS.binomial_switch.v ? binomialInv(n, p, rng) : binomialBTRD(n, p, rng); }
/* p > 1/2 by the symmetry X(n, p) = n - X(n, 1 - p): one total sampler on p in [0, 1]. */
function binomial(n, p, rng) { return p <= 0.5 ? binomialHalf(n, p, rng) : n - binomialHalf(n, 1 - p, rng); }
/* Box-Muller; 1 - rng() is in (0, 1], so the logarithm is finite. */
function gauss(rng) { return Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng()); }

/* ================================================================ model A: avalanches */

function gwOffspring(sigma, Z, rng) { return poisson(sigma * Z, rng); }
/* Galton-Watson by generation: Z_0 = 1, Z_{g+1} ~ Poisson(sigma Z_g); S = sum Z_g; D = generations with Z_g > 0.
 * The size domain is [1, N_CENS): a running size that reaches N_CENS is the declared value censored. */
function gwAvalanche(sigma, rng) {
  var NC = BOUNDS.N_CENS.v, Z = 1, S = 1, D = 1;
  while (Z > 0 && S < NC) { Z = gwOffspring(sigma, Z, rng); S += Z; D += Math.sign(Z); }
  return S < NC ? { kind: 'event', S: S, D: D } : { kind: 'censored', size_ge: NC };
}
function gwSample(sigma, n, rng) { var out = new Array(n); for (var i = 0; i < n; i++) out[i] = gwAvalanche(sigma, rng); return out; }
function thousands(x) { return String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
/* The censored bar's label is a total table on the regime. */
function censoredLabel(sigma) {
  return sigma > 1 ? 'this avalanche never ends' : 'longer than ' + thousands(BOUNDS.N_CENS.v) + ' (cut off for time)';
}
/* G3: S = ceil(exp X), X ~ N(mu, s^2); exp X > 0, so S >= 1. Duration is not a channel of this generator. */
function lognormalSample(n, rng, mu, s) {
  var G = PARAMS.lognormal_gen.v, m = mu === undefined ? G.mu : mu, sd = s === undefined ? G.s : s, out = new Array(n);
  for (var i = 0; i < n; i++) out[i] = { kind: 'event', S: Math.ceil(Math.exp(m + sd * gauss(rng))), D: { kind: 'not-applicable' } };
  return out;
}

/* Typed log-log histogram: bins over S >= 1 (the domain of the logarithm); zero-size events and censored
 * events are their own declared categories. A bin exists only once an event lands in it, so count >= 1. */
function logHist(events) {
  var bpd = PARAMS.bins_per_decade.v, map = new Map(), zeros = 0, cens = 0, size_ge = [];
  events.forEach(function (e) {
    if (e.kind === 'censored') { cens++; size_ge.push(e.size_ge); return; }
    if (e.S === 0) { zeros++; return; }
    var j = Math.floor(bpd * Math.log10(e.S));
    map.set(j, (map.get(j) || 0) + 1);
  });
  var bins = Array.from(map.keys()).sort(function (a, b) { return a - b; }).map(function (j) {
    var lo = Math.pow(10, j / bpd), hi = Math.pow(10, (j + 1) / bpd);
    return { x: Math.pow(10, (j + 0.5) / bpd), count: map.get(j), lo: lo, hi: hi, width: Math.ceil(hi) - Math.ceil(lo) };
  });
  return { kind: 'hist', bins: bins, zeros: zeros, censored: cens, size_ge: size_ge.length ? Math.min.apply(null, size_ge) : BOUNDS.N_CENS.v, n: events.length };
}

/* ================================================================ special functions */

/* Hurwitz zeta(s, a), s > 1, a >= 1, by Euler-Maclaurin (PARAMS.zeta_em). */
function hurwitz(s, a) {
  var E = PARAMS.zeta_em.v, N = E.N, sum = 0, k;
  for (k = 0; k < N; k++) sum += Math.exp(-s * Math.log(a + k));
  var x = a + N, lx = Math.log(x), xs = Math.exp(-s * lx);
  sum += x * xs / (s - 1) + 0.5 * xs;
  var rise = s, pw = xs / x;                 /* (s)_{2j-1} and x^{-s-2j+1}, j = 1 */
  for (var j = 0; j < E.B.length; j++) {
    sum += E.B[j] * rise * pw;
    rise *= (s + 2 * j + 1) * (s + 2 * j + 2);
    pw /= x * x;
  }
  return sum;
}

/* ln Q(z), Q the upper normal tail, by A-S 7.1.26 in log space: no value underflows, so no cell
 * probability is ever 0 and no 0/0 is formed. */
function lnQpos(z) {
  var P = PARAMS.phi_as.v, A = P.a, t = 1 / (1 + P.p * z / Math.SQRT2);
  var poly = t * (A[0] + t * (A[1] + t * (A[2] + t * (A[3] + t * A[4]))));
  return Math.log(0.5) + Math.log(poly) - 0.5 * z * z;
}
function lnQ(z) { return z >= 0 ? lnQpos(z) : Math.log1p(-Math.exp(lnQpos(-z))); }
function lnPhi(z) { return lnQ(-z); }
/* ln(Phi(zb) - Phi(za)), za < zb, evaluated on the tail that does not cancel. */
function lnPhiDiff(za, zb) {
  return za >= 0 ? lnQ(za) + Math.log1p(-Math.exp(lnQ(zb) - lnQ(za)))
                 : lnPhi(zb) + Math.log1p(-Math.exp(lnPhi(za) - lnPhi(zb)));
}
function Phi(z) { return Math.exp(lnPhi(z)); }
/* x ln y with its continuous extension 0 ln 0 = 0 (the standard xlogy). */
function xlogy(x, y) { return x === 0 ? 0 : x * Math.log(y); }

function gridOf(spec) { var n = Math.round((spec[1] - spec[0]) / spec[2]), g = new Float64Array(n + 1); for (var i = 0; i <= n; i++) g[i] = spec[0] + i * spec[2]; return g; }

/* ================================================================ event fits (family 1) */

/* The tail of an event list at x_min: distinct observed values with counts, and the censoring points. */
function tailOf(events, xmin) {
  var obs = new Map(), cens = new Map(), nObs = 0, nCens = 0, sumLog = 0;
  events.forEach(function (e) {
    if (e.kind === 'censored') { if (e.size_ge >= xmin) { cens.set(e.size_ge, (cens.get(e.size_ge) || 0) + 1); nCens++; } return; }
    if (e.S >= xmin) { obs.set(e.S, (obs.get(e.S) || 0) + 1); nObs++; sumLog += Math.log(e.S); }
  });
  var xs = Array.from(obs.keys()).sort(function (a, b) { return a - b; });
  var cs = Array.from(cens.keys()).sort(function (a, b) { return a - b; });
  return { xmin: xmin, xs: xs, cnt: xs.map(function (x) { return obs.get(x); }), cs: cs, ccnt: cs.map(function (c) { return cens.get(c); }),
    nObs: nObs, nCens: nCens, n: nObs + nCens, sumLog: sumLog };
}

/* Discrete power law with right-censoring: l(tau) = sum_obs[-tau ln s - ln zeta(tau, xmin)] + sum_cens ln[zeta(tau, c)/zeta(tau, xmin)],
 * maximised on PARAMS.tau_grid; interval = the profile set l >= l_max - 1.92 (a hull: l is concave in tau). */
function plProfile(T) {
  var g = gridOf([PARAMS.tau_grid.v.lo, PARAMS.tau_grid.v.hi, PARAMS.tau_grid.v.step]), ll = new Float64Array(g.length), best = 0;
  for (var i = 0; i < g.length; i++) {
    var tau = g[i], lz = Math.log(hurwitz(tau, T.xmin)), l = -tau * T.sumLog - T.nObs * lz;
    for (var j = 0; j < T.cs.length; j++) l += T.ccnt[j] * (Math.log(hurwitz(tau, T.cs[j])) - lz);
    ll[i] = l;
    if (l > ll[best]) best = i;
  }
  return { g: g, ll: ll, best: best };
}
function fitPowerLawAt(events, xmin) {
  var T = tailOf(events, xmin);
  if (T.nObs === 0) return notEval('zero events at or above x_min: the likelihood is empty');
  var P = plProfile(T), g = P.g, ll = P.ll, best = P.best, last = g.length - 1;
  if (best === 0 || best === last) return edge('tau', g[best]);
  var cut = ll[best] - PARAMS.profile_drop.v, lo = best, hi = best;
  while (ll[lo - 1] >= cut && lo > 0) lo--;
  while (ll[hi + 1] >= cut && hi < last) hi++;
  var tau = g[best], step = PARAMS.tau_grid.v.step;
  /* Clauset's se 1/sqrt(n Var ln X), Var ln X = d^2 ln zeta / d tau^2 at tau-hat (central difference on the grid step) */
  var d2 = (Math.log(hurwitz(tau + step, xmin)) - 2 * Math.log(hurwitz(tau, xmin)) + Math.log(hurwitz(tau - step, xmin))) / (step * step);
  return { kind: 'value', v: tau, lo: g[lo], hi: g[hi], se: (g[hi] - g[lo]) / (2 * PARAMS.z95.v), method: 'profile likelihood on the tau grid',
    n: T.n, xmin: xmin, n_cens: T.nCens, loglik: ll[best], se_clauset: 1 / Math.sqrt(T.n * d2), tail: T };
}
/* KS distance between the tail's ECDF (all events >= x_min, censored included as "not <= x") and the fitted CDF,
 * over x in [x_min, c_min): both are step functions on the integers, so the supremum is at an observed value or just below one. */
function ksDistance(fit) {
  var T = fit.tail, tau = fit.v, zx = hurwitz(tau, T.xmin), cum = 0, D = 0;
  function F(x) { return 1 - hurwitz(tau, x + 1) / zx; }
  for (var i = 0; i < T.xs.length; i++) {
    var x = T.xs[i];
    D = Math.max(D, Math.abs(cum / T.n - F(x - 1)));
    cum += T.cnt[i];
    D = Math.max(D, Math.abs(cum / T.n - F(x)));
  }
  var tailEnd = T.cs.length ? F(T.cs[0] - 1) : 1;
  return Math.max(D, Math.abs(cum / T.n - tailEnd));
}
/* fitPowerLaw(events, {xmin}) fits at a fixed x_min; without xmin it chooses x_min by KS over 1..PARAMS.xmin_max
 * among the candidates whose fit is a value. */
function fitPowerLaw(events, opts) {
  if (opts && opts.xmin !== undefined) return fitPowerLawAt(events, opts.xmin);
  var bestFit = fitPowerLawAt(events, 1), bestD = bestFit.kind === 'value' ? ksDistance(bestFit) : Infinity;
  for (var x = 2; x <= PARAMS.xmin_max.v; x++) {
    var f = fitPowerLawAt(events, x);
    if (f.kind !== 'value') continue;
    var d = ksDistance(f);
    if (d < bestD) { bestD = d; bestFit = f; }
  }
  return bestFit.kind === 'value' ? Object.assign({}, bestFit, { ks: bestD }) : bestFit;
}

/* Discrete log-normal in the round-up convention: p(s) = Phi((ln s - mu)/s_ln) - Phi((ln(s-1) - mu)/s_ln), renormalised on
 * [x_min, inf) by Z = Q((ln(x_min - 1) - mu)/s_ln); censored c contributes ln Q((ln(c-1) - mu)/s_ln) - ln Z. */
function lnCells(T, mu, s) {
  var out = new Float64Array(T.xs.length), lnZ = lnQ((Math.log(T.xmin - 1) - mu) / s);
  for (var i = 0; i < T.xs.length; i++) out[i] = lnPhiDiff((Math.log(T.xs[i] - 1) - mu) / s, (Math.log(T.xs[i]) - mu) / s) - lnZ;
  var cens = new Float64Array(T.cs.length);
  for (var j = 0; j < T.cs.length; j++) cens[j] = lnQ((Math.log(T.cs[j] - 1) - mu) / s) - lnZ;
  return { obs: out, cens: cens };
}
function lnLoglik(T, mu, s) {
  var C = lnCells(T, mu, s), l = 0, i;
  for (i = 0; i < C.obs.length; i++) l += T.cnt[i] * C.obs[i];
  for (i = 0; i < C.cens.length; i++) l += T.ccnt[i] * C.cens[i];
  return l;
}
function argmax2(mus, ss, T) {
  var best = { l: -Infinity, i: 0, j: 0 };
  for (var i = 0; i < mus.length; i++) for (var j = 0; j < ss.length; j++) {
    var l = lnLoglik(T, mus[i], ss[j]);
    if (l > best.l) best = { l: l, i: i, j: j };
  }
  return best;
}
function fitLognormalTail(T) {
  var G = PARAMS.lognormal_grid.v, mu1 = gridOf(G.pass1.mu), s1 = gridOf(G.pass1.s), b1 = argmax2(mu1, s1, T);
  if (b1.i === 0 || b1.i === mu1.length - 1) return edge('mu', mu1[b1.i]);
  if (b1.j === 0 || b1.j === s1.length - 1) return edge('s_ln', s1[b1.j]);
  var M = mu1[b1.i], S = s1[b1.j], P2 = G.pass2;
  var mu2 = gridOf([M - P2.mu_halfwidth, M + P2.mu_halfwidth, P2.mu_step]);
  /* the s_ln window intersected with the parameter's domain (0, inf) */
  var s2 = Array.from(gridOf([S - P2.s_halfwidth, S + P2.s_halfwidth, P2.s_step])).filter(function (s) { return s > 0; });
  var b2 = argmax2(mu2, s2, T);
  return { kind: 'table', rows: [{ model: 'log-normal', loglik: b2.l, params: { mu: mu2[b2.i], s_ln: s2[b2.j], pass1: { mu: M, s_ln: S } } }] };
}
function fitLognormal(events, xmin) {
  var T = tailOf(events, xmin === undefined ? 1 : xmin);
  return T.nObs === 0 ? notEval('zero events at or above x_min: the likelihood is empty') : fitLognormalTail(T);
}
/* Geometric on [x_min, inf) with right-censoring: closed-form MLE. */
function fitGeometricTail(T) {
  var ex = 0, i;
  for (i = 0; i < T.xs.length; i++) ex += T.cnt[i] * (T.xs[i] - T.xmin);
  for (i = 0; i < T.cs.length; i++) ex += T.ccnt[i] * (T.cs[i] - T.xmin);
  var p = T.nObs / (T.nObs + ex), l = T.nObs * Math.log(p) + xlogy(ex, 1 - p);
  return { kind: 'table', rows: [{ model: 'geometric', loglik: l, params: { p: p } }] };
}
function fitGeometric(events, xmin) {
  var T = tailOf(events, xmin === undefined ? 1 : xmin);
  return T.nObs === 0 ? notEval('zero events at or above x_min: the likelihood is empty') : fitGeometricTail(T);
}

/* Pointwise log-likelihoods of the tail's events (distinct values with counts) under each model. */
function pointwisePL(T, tau) {
  var lz = Math.log(hurwitz(tau, T.xmin));
  return { obs: T.xs.map(function (s) { return -tau * Math.log(s) - lz; }), cens: T.cs.map(function (c) { return Math.log(hurwitz(tau, c)) - lz; }) };
}
function pointwiseGeo(T, p) {
  return { obs: T.xs.map(function (s) { return Math.log(p) + xlogy(s - T.xmin, 1 - p); }), cens: T.cs.map(function (c) { return xlogy(c - T.xmin, 1 - p); }) };
}
/* Vuong's test (Clauset et al. 2009 §C): R = sum of pointwise log-likelihood ratios (positive favours the power law),
 * normalised by sigma sqrt(n); two-sided normal p. Undefined below two events (a variance of fewer than two points). */
function vuongRow(T, A, B) {
  var n = T.n, sum = 0, sq = 0, i, d;
  for (i = 0; i < T.xs.length; i++) { d = A.obs[i] - B.obs[i]; sum += T.cnt[i] * d; sq += T.cnt[i] * d * d; }
  for (i = 0; i < T.cs.length; i++) { d = A.cens[i] - B.cens[i]; sum += T.ccnt[i] * d; sq += T.ccnt[i] * d * d; }
  var mean = sum / n, sd = Math.sqrt(sq / n - mean * mean), z = sum / (sd * Math.sqrt(n));
  return { R: sum, z: z, p: 2 * Math.exp(lnQ(Math.abs(z))) };
}
/* Family 1's "Fit a power law": tau by the censored profile MLE at x_min by KS, with the log-likelihood table against the
 * discrete log-normal and the geometric (Vuong) at the same x_min — a table, never a verdict. */
function fitAvalanches(events) {
  if (events.length < 2) return notEval('fewer than two events: the Vuong variance is undefined');
  var tau = fitPowerLaw(events);
  if (tau.kind !== 'value') return tau;
  var T = tau.tail, PL = pointwisePL(T, tau.v), ln = fitLognormalTail(T), geo = fitGeometricTail(T), rows = [];
  rows.push({ model: 'power law', loglik: tau.loglik, params: { tau: tau.v, xmin: tau.xmin } });
  if (ln.kind === 'edge') rows.push({ model: 'log-normal', params: ln });
  else {
    var lp = ln.rows[0].params, C = lnCells(T, lp.mu, lp.s_ln);
    rows.push(Object.assign({}, ln.rows[0], vuongRow(T, PL, { obs: Array.from(C.obs), cens: Array.from(C.cens) })));
  }
  rows.push(Object.assign({}, geo.rows[0], vuongRow(T, PL, pointwiseGeo(T, geo.rows[0].params.p))));
  var t = Object.assign({}, tau); delete t.tail;
  return { kind: 'table', rows: rows, tau: t, xmin: tau.xmin, ks: tau.ks, n_tail: T.n, n_cens: T.nCens };
}

/* ================================================================ model B: driven activity (family 2) */

/* A_{t+1} | A_t ~ Poisson(sigma A_t + h), from A_0 = 0 through the burn-in. */
function activity(sigma, h, nSteps, burn, rng) {
  var A = 0, out = new Float64Array(nSteps), t;
  for (t = 0; t < burn; t++) A = poisson(sigma * A + h, rng);
  for (t = 0; t < nSteps; t++) { A = poisson(sigma * A + h, rng); out[t] = A; }
  return out;
}
/* a_t ~ Binomial(A_t, p), independently each step. */
function subsample(A, p, rng) { var out = new Float64Array(A.length); for (var t = 0; t < A.length; t++) out[t] = binomial(A[t], p, rng); return out; }

function meanOf(x) { var s = 0; for (var i = 0; i < x.length; i++) s += x[i]; return s / x.length; }

/* Least-squares slope of x_{t+1} on x_t: needs two pairs and a non-constant regressor. */
function naiveSlope(x) {
  var m = x.length - 1, mx = 0, my = 0, t;
  for (t = 0; t < m; t++) { mx += x[t]; my += x[t + 1]; }
  mx /= m; my /= m;
  var sxx = 0, sxy = 0;
  for (t = 0; t < m; t++) { var dx = x[t] - mx; sxx += dx * dx; sxy += dx * (x[t + 1] - my); }
  return sxx > 0 ? { kind: 'value', v: sxy / sxx } : notEval('the regressor is constant');
}

/* MR (Wilting and Priesemann 2018), stationary-mean form: r_k = [sum_t (x_t - xbar)(x_{t+k} - xbar)/(n - k)] / [sum (x - xbar)^2 / n]. */
function mrRk(x, K) {
  var n = x.length, mean = meanOf(x), y = new Float64Array(n), v = 0, t, k;
  for (t = 0; t < n; t++) { y[t] = x[t] - mean; v += y[t] * y[t]; }
  v /= n;
  var r = new Float64Array(K);
  for (k = 1; k <= K; k++) { var c = 0; for (t = 0; t + k < n; t++) c += y[t] * y[t + k]; r[k - 1] = c / (n - k) / v; }
  return { r: r, v: v };
}
var MRG = null;   /* the sigma grid and its power table, built once from PARAMS */
function mrGrid() {
  if (MRG) return MRG;
  var G = PARAMS.mr_grid.v, K = PARAMS.k_max.v, g = gridOf([G.lo, G.hi, G.step]), pw = new Float64Array(g.length * K), s2 = new Float64Array(g.length);
  for (var j = 0; j < g.length; j++) { var p = 1; for (var k = 0; k < K; k++) { p *= g[j]; pw[j * K + k] = p; s2[j] += p * p; } }
  MRG = { g: g, pw: pw, s2: s2, K: K };
  return MRG;
}
/* The profile fit of r_k = b sigma^k: for each grid sigma b(sigma) is linear and closed-form, RSS(sigma) = sum r^2 - (sum r sigma^k)^2 / sum sigma^2k. */
function mrProfile(r) {
  var M = mrGrid(), K = M.K, rr = 0, best = 0, bestScore = -Infinity, k, j;
  for (k = 0; k < K; k++) rr += r[k] * r[k];
  var rss = new Float64Array(M.g.length), num = new Float64Array(M.g.length);
  for (j = 0; j < M.g.length; j++) {
    var s = 0; for (k = 0; k < K; k++) s += r[k] * M.pw[j * K + k];
    num[j] = s;
    var score = s * s / M.s2[j];
    rss[j] = rr - score;
    if (score > bestScore) { bestScore = score; best = j; }
  }
  return { sigma: M.g[best], i: best, b: num[best] / M.s2[best], rss: rss, g: M.g };
}
function mrPoint(x) {
  var K = PARAMS.k_max.v;
  if (x.length < K + 1) return notEval('a lag-' + K + ' autocorrelation needs at least ' + (K + 1) + ' points');
  var R = mrRk(x, K);
  if (!(R.v > 0)) return notEval('the series is constant');
  var P = mrProfile(R.r);
  return P.b === 0 ? notEval('b-hat = 0 exactly: the fit carries no sigma') : { kind: 'value', v: P.sigma, i: P.i, b: P.b, r: R.r, rss: P.rss, g: P.g };
}

/* Politis-White automatic block length for the moving-block bootstrap (Politis and White 2004 with the Patton, Politis and
 * White 2009 correction), mapped onto b in N, b >= 1 in three declared cases carried as `dependence`. Biased autocovariances
 * R(k) = (1/n) sum_{t < n-k} (x_t - xbar)(x_{t+k} - xbar); R(k) = 0 for k >= n (the empty sum). */
function blockLength(x) {
  var n = x.length, P = PARAMS.pw.v, mean = meanOf(x), y = new Float64Array(n), t;
  for (t = 0; t < n; t++) y[t] = x[t] - mean;
  var cache = [];
  function R(k) {
    if (cache[k] === undefined) { var c = 0; for (var u = 0; u + k < n; u++) c += y[u] * y[u + k]; cache[k] = c / n; }
    return cache[k];
  }
  var R0 = R(0), lg = Math.log10(n), thr = P.c * Math.sqrt(lg / n), KN = Math.max(P.K_N_min, Math.ceil(Math.sqrt(lg))), mMax = Math.floor(P.m_max_frac * n);
  var run = 0, m = -1, k;
  for (k = 1; k <= mMax + KN && m < 0; k++) {
    run = Math.abs(R(k) / R0) < thr ? run + 1 : 0;
    if (run === KN) m = k - KN;
  }
  var dependence = m === 0 ? 'none detected' : m > 0 ? 'm-lag' : 'beyond m_max';
  if (dependence === 'none detected') return { b: 1, dependence: dependence, m: 0, M: 0 };
  var M = 2 * (m > 0 ? m : mMax), G = 0, D0 = R0;
  for (k = 1; k <= M; k++) { var u = k / M, lam = u <= 0.5 ? 1 : 2 * (1 - u), rk = R(k); G += 2 * lam * k * rk; D0 += 2 * lam * rk; }
  var D = (4 / 3) * D0 * D0, bPW = Math.pow(2 * G * G / D, 1 / 3) * Math.pow(n, 1 / 3);
  return { b: Math.ceil(bPW), dependence: dependence, m: m > 0 ? m : mMax, M: M, b_pw: bPW };
}
/* Moving-block resample: ceil(n/b) blocks of length b from uniform starts in 0..n-b, truncated to n. */
function mbbResample(x, b, rng, out) {
  var n = x.length, nb = Math.ceil(n / b), pos = 0;
  for (var i = 0; i < nb; i++) {
    var s = Math.floor(rng() * (n - b + 1));
    for (var j = 0; j < b && pos < n; j++) out[pos++] = x[s + j];
  }
  return out;
}
/* Nearest-rank percentile of a sorted array (total for length >= 1). */
function rank(sorted, q) { return sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)]; }
/* The interval (plan 1566 ruling A1): centred on the full-series estimate, v +- z95 se, se = the 2.5-97.5 percentile width / (2 z95).
 * The percentile range itself is kept on the output (pct_lo, pct_hi) for the record; it is not the interval, because joining blocks
 * weakens the lag 1..k_max autocorrelations and shifts the resampled estimates below v (pilot: percentile coverage 0.76).
 * An estimator on a grid (grid = {g, i}: the grid and v's index) has its bounds at grid points: index i -+ ceil(z95 se / step),
 * which snaps outward, and the index range is the grid's own (0 .. last), so a bound lies on the grid by construction. */
function centredValue(v, list, n, BL, grid, extra) {
  if (list.length === 0) return notEval('no resample gave a defined estimate');
  var a = list.slice().sort(function (p, q) { return p - q; }), al = (1 - PARAMS.ci_level.v) / 2, plo = rank(a, al), phi = rank(a, 1 - al);
  var z = PARAMS.z95.v, se = (phi - plo) / (2 * z), lo = v - z * se, hi = v + z * se;
  if (grid) {
    var last = grid.g.length - 1, k = Math.ceil(z * se / grid.step);
    lo = grid.g[Math.max(0, grid.i - k)]; hi = grid.g[Math.min(last, grid.i + k)];
  }
  return Object.assign({ kind: 'value', v: v, lo: lo, hi: hi, se: se, method: 'block-bootstrap-se',
    n: n, boot_len: BL.b, dependence: BL.dependence, B: PARAMS.boot_B.v, n_undefined: PARAMS.boot_B.v - list.length, pct_lo: plo, pct_hi: phi }, extra || {});
}
/* Run the bootstrap once, applying each statistic (series -> union value with v) to each resample. */
function bootstrap(x, rng, stats) {
  var BL = blockLength(x), n = x.length;
  if (BL.b > n) return { BL: BL, lists: null };
  var buf = new Float64Array(n), lists = stats.map(function () { return []; });
  for (var r = 0; r < PARAMS.boot_B.v; r++) {
    mbbResample(x, BL.b, rng, buf);
    stats.forEach(function (f, i) { var o = f(buf); if (o.kind === 'value') lists[i].push(o.v); });
  }
  return { BL: BL, lists: lists };
}

/* The naive dial: the least-squares slope of x_{t+1} on x_t with its moving-block bootstrap interval. */
function naive(x, rng) {
  if (x.length < 3) return notEval('a least-squares slope needs at least two pairs');
  var pt = naiveSlope(x);
  if (pt.kind !== 'value') return pt;
  var bs = bootstrap(x, rng, [naiveSlope]);
  return bs.lists ? centredValue(pt.v, bs.lists[0], x.length, bs.BL, null) : notEval('the block is longer than the series');
}
/* MR sigma-hat with b-hat and the naive dial, all from one bootstrap of the same series. */
function mr(x, rng) {
  var pt = mrPoint(x);
  if (pt.kind !== 'value') return pt;
  var nv = naiveSlope(x);
  var bs = bootstrap(x, rng, [mrPoint, function (y) { var o = mrPoint(y); return o.kind === 'value' ? { kind: 'value', v: o.b } : o; }, naiveSlope]);
  if (!bs.lists) return notEval('the block is longer than the series');
  var bv = centredValue(pt.b, bs.lists[1], x.length, bs.BL, null);
  var nvv = nv.kind === 'value' ? centredValue(nv.v, bs.lists[2], x.length, bs.BL, null) : nv;
  return centredValue(pt.v, bs.lists[0], x.length, bs.BL, { g: pt.g, i: pt.i, step: PARAMS.mr_grid.v.step }, {
    b: bv, naive: nvv, rk: Array.from(pt.r),
    profile: { kind: 'curve', x: Array.from(pt.g), y: Array.from(pt.rss), lo: [], hi: [] }
  });
}
/* Bartlett (1946): Var(r_1) for rho_0 = 1, rho_k = b sigma^k (k >= 1), in closed form:
 * (1/n)[(1 + b sigma^2 - 2 b^2 sigma^2)^2 + c^2 sigma^2 / (1 - sigma^2)], c = b(1 + sigma^2 - 2 b sigma^2). The series diverges at sigma >= 1. */
function bartlettVarR1(b, sigma, n) {
  if (!(sigma < 1)) return notEval('the Bartlett sum diverges for sigma >= 1');
  var s2 = sigma * sigma, first = 1 + b * s2 - 2 * b * b * s2, c = b * (1 + s2 - 2 * b * s2), v = (first * first + c * c * s2 / (1 - s2)) / n;
  return { kind: 'value', v: v, lo: v, hi: v, se: 0, method: 'exact', n: n };
}

/* ================================================================ export */

var CD = {
  version: '0.1.0', BOUNDS: BOUNDS, PARAMS: PARAMS, CUTS: CUTS, MOUNT_DEFAULTS: MOUNT_DEFAULTS,
  rng: CC.core.mulberry32, seedFor: CC.core.seedFor
};
CD.samplers = { poisson: poisson, binomial: binomial, gauss: gauss, logFactorial: logFactorial, fc: fc };
CD.core = {
  hurwitz: hurwitz, Phi: Phi, lnQ: lnQ,
  gwOffspring: gwOffspring, gwAvalanche: gwAvalanche, gwSample: gwSample, censoredLabel: censoredLabel,
  lognormalSample: lognormalSample, logHist: logHist,
  fitPowerLaw: fitPowerLaw, fitLognormal: fitLognormal, fitGeometric: fitGeometric, fitAvalanches: fitAvalanches,
  activity: activity, subsample: subsample, naive: naive, mr: mr, blockLength: blockLength, bartlettVarR1: bartlettVarR1
};
return CD;
});
