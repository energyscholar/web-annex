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
 *   tipped         {t, x_le}                                            a fold series that reached X_ABS (the series rides along)
 *   absorbed       {t, H:[]}  or  {t, v, lo, hi, se}                    an RBN pair that died; lambda-hat truncated at t0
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
  /* --- models D, E, F (phase 2c) */
  fss_L: { v: [8, 16, 32], why: 'the FSS sweep’s three box sizes (§1.4 E: cost about 1.7 10^7 site visits); each size task ≤ 1500 ms, sweep total ≤ 2000 ms (Ruling A9)' },
  cavagna: { v: { L: [16, 32, 64], snaps: 60 }, why: 'the Cavagna panel: r0 at L = 16, 32, 64 from 60 snapshots per L in 20 blocks (§1.4 D)' },
  dnull: { v: { width_frac: 0.25 }, why: 'the D-null field: a circular Gaussian kernel of width L/4, so the smooth part scales with the box (the trap: r0 ~ L without criticality)' },
  kc: { v: { n: 5, K: 10, dt: 1, sigma_grid: [0, 2, 0.01] }, why: 'Kinouchi and Copelli 2006: n = 5 states, K = 10 neighbours, dt = 1 ms; their Fig. 2D spans sigma 0..2, on the 0.01 grid' },
  cw: { v: { m_steps: 400, T_hi: 2, T_steps: 100 }, why: 'the Curie-Weiss curve: m swept on (0, 1) in 400 steps below T = 1 (T(m) explicit), T swept on (1, 2] in 100 steps above' },
  fisher: { v: { N: 100, T_grid: [0.5, 2, 0.01] }, why: 'the Fisher panel: 100 spins (§1.4 F), I(T) on T = 0.50..2.00 at step 0.01' },
  zipf_B: { v: { mount: 50, node: 200 }, why: 'bootstrap resamples of the Zipf slope' },
  boot_events_B: { v: 100, why: 'bootstrap resamples of the event list for s_c(L)' },
  sweep_reps: { v: 5, why: 'independent up-and-down sweeps for the loop area and the peak distance (t-quantile 2.78 at 4 dof)' },
  window: { v: 4, why: 'F7 on a field: 4 x 4 windows make 16-bit patterns, as the latent model’s 16 units' },
  height_bin: { v: 2, why: 'F7 on a sandpile height field: h >= 2 maps to 1' },
  surrogates: { v: 200, why: 'AR(1) surrogates per Kendall trend (Dakos et al. 2012)' },
  WITNESS_STRIDE: { v: 10, why: 'indicators evaluated every 10 steps: neighbouring windows share >= 99.8 % of their points' },
  detrend_trunc: { v: 4, why: 'the Gaussian detrending kernel is cut at 4 bandwidths (omitted weight e^-8 of the peak)' },
  /* --- model C: time series toward a transition (family 3) */
  modelC: {
    v: { dt: 0.01, s: 0.05, n_steps: 2e4, rate: 0.006,
      fold: { mu0: 1, mu_end: -0.2, x0: 1 }, pitchfork: { mu0: -1, mu_end: 0.2, x0: 0 }, ou: { s0: 0.05, s1: 0.2, x0: 0 } },
    why: 'Euler-Maruyama at dt = 0.01 for 2 10^4 steps (200 time units); |dmu/dt| = 0.006 carries the fold from 1.0 to -0.2 and the pitchfork from -1.0 to +0.2 in exactly the run; the OU null drifts its noise 0.05 -> 0.20 at fixed mu'
  },
  held_ramp: { v: { mu_end: 0.5 }, why: 'the held ramp: the fold ramp at the same rate from 1.0 down to 0.5, then mu held at 0.5 for the rest of the run (the well at sqrt(0.5) is the known answer)' },
  ews: { v: { bandwidth_frac: 0.1, window_frac: 0.5 }, why: 'Dakos et al. 2012: Gaussian-kernel detrending with bandwidth 10 % of the series, rolling window 50 % of the series' },
  /* --- model H: RBN and the 1/f readouts (family 8) */
  rbn: { v: { N: 256, p: 0.5, networks: 20, pairs: 10, steps: 50, fit_steps: 10, activity_steps: 16384 }, why: 'family 8: N = 256 nodes, bias 1/2; 20 quenched networks x 10 one-bit perturbations followed 50 steps; lambda-hat fitted over steps 1-10; 2^14 steps of summed activity for the spectrum and DFA' },
  RBN_BOOT: { v: { resamples: 2000, seed: 'cd-rbn-boot' }, why: 'the lambda-hat interval: 2000 resamples of the 20 networks with replacement, from this declared seed (salt for seedFor)' },
  derrida: { v: { h0: [0.02, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5], nets: 20, pairs: 10 }, why: 'the Derrida map (Derrida and Pomeau 1986): normalised start distances h0 and the networks × pairs per point (the declared rbn 20 × 10); networks are the resampling unit (Ruling A9)' },
  welch: { v: { segments: 8, f_lo: 1 / 1024, f_hi: 1 / 8 }, why: 'Welch 1967: 8 non-overlapping Hann-windowed segments, each the largest power of two that fits 8 times; the slope is fitted over f in [1/1024, 1/8] cycles per step (about two decades at 2^14 steps)' },
  dfa: { v: { s_min: 10, s_max: 1000, sizes: 20 }, why: 'DFA-1 (Peng et al. 1994) over 20 log-spaced box sizes 10...1000' },
  h_null: { v: { log10_theta: [0, 3], count: 5, n: 16384 }, why: 'the H-null (van der Ziel 1950): five unit-variance AR(1) processes with theta_i log-spaced over 10^0...10^3 (1, 5.62, 31.6, 178, 1000), summed, 2^14 steps' },
  /* --- model G: the latent (SNM) model (phase 2d) */
  snm: { v: { N: 16, n: 1e5, s_narrow: 0.3, s_broad: 3, ranks: 100, Tf_grid: [0.5, 2, 0.05] }, why: 'Schwab, Nemenman and Mehta 2014: 16 units, 10^5 samples; the latent spread s_h runs 0.3 (narrow) to 3 (broad, G4); the Zipf slope over ranks 1-100; c(T_f) on T_f = 0.50..2.00 at step 0.05' },
  /* --- model I: the BTW sandpile (phase 2d) */
  btw: { v: { L: [16, 32, 64, 128], single_L: 32, dhar_L: [16, 32, 64], burn_per_site: 200, grains: 1e4, snaps: 60, threshold: 4, se_frac: 0.1 }, why: 'Bak, Tang and Wiesenfeld 1987 at four box sides; F1, F3, F8 and P1 read L = 32; Dhar 1990 exact <s> at 16, 32, 64; 200 grains per site of burn-in (the stationary state is reached after about L^2 grains), 10^4 measured grains; threshold 4 (z_c = 2d); test 16 is underpowered when its blocked se exceeds 10 % of <s>' },
  /* --- the capstone (phase 2d, §1.9) */
  capstone: { v: { sigma_G1: 0.99, sigma_G2: 0.9, h: 1, n_steps: 1e5, burn: 2000, hot: 1.3, seeds: 20 }, why: 'G1 held at sigma = 0.99 and G2 at 0.90, h = 1, n_steps = 10^5; the burn-in is 20 relaxation times at sigma = 0.99 (t_relax = 99.5); G8 at 1.3 T_c; the generated table runs 20 seeds per generator' },
  g5: { v: { dt: 0.05, s: 0.05, T0: 0.8, T1: 1.2, n_steps: 1e4, T_op: 1.2 }, why: 'G5 (§1.4 F): Euler-Maruyama in the Landau well, dt = 0.05, noise 0.05, T ramped 0.8 -> 1.2 over 10^4 steps from the ordered minimum; the operating point is the end of the ramp' },
  ising_cap: { v: { L: 32, n_steps: 2e4, sweep_T: [1.8, 2.8, 0.02], per_T: 5000, discard: 1000, field_L: [16, 32, 64], p1_sweeps: 200 }, why: 'G7/G8 (§1.9): L = 32, m_t over 2 10^4 Metropolis sweeps; the sweep channel on T = 1.80..2.80 at 0.02, 5000 sweeps per point with the first 1000 discarded; the field at L = 16, 32, 64; P1 from 200 sweeps at L = 32' },
  t975: { v: [12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.160, 2.145, 2.131, 2.120, 2.110, 2.101, 2.093], why: 'the two-sided 95 % Student t quantiles at 1..19 degrees of freedom (2.776 at 4: the five sweep repetitions; 2.093 at 19: the Derrida curve’s 20 networks, Ruling A9)' },
  capstone_seeds: { v: { table: 'cd-capstone-', panel: 'cd-panel-eps' }, why: 'seed salts: the table seed k of generator Gi is seedFor(table + Gi, k); the shipped bundle of every generator G1-G9 is table seed 0; the panel series at eps_demo is seedFor(panel, 0)' }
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

function tauGrid() { return gridOf([PARAMS.tau_grid.v.lo, PARAMS.tau_grid.v.hi, PARAMS.tau_grid.v.step]); }
/* ln zeta(tau_i, x) down the tau grid, one Euler-Maclaurin evaluation per tau. */
function lnZetaColumn(g, x) { var c = new Float64Array(g.length); for (var i = 0; i < g.length; i++) c[i] = Math.log(hurwitz(g[i], x)); return c; }
/* The x_min scan's columns ln zeta(tau_i, x), x = 1..X (ruling A5), by the recurrence zeta(tau, x) = zeta(tau, x + 1) + x^-tau
 * run DOWN from one Euler-Maclaurin evaluation at x = X: every step adds a positive term, so nothing cancels (run up,
 * zeta(tau, x + 1) = zeta(tau, x) - x^-tau loses ~5 digits at tau = 4, x = 50). It agrees with the direct evaluation to
 * the last few bits (the identity test bounds the effect on every output at 1e-12 relative). cols[x] for x in 1..X. */
function lnZetaScan(g, X) {
  var cols = new Array(X + 1), z = new Float64Array(g.length), i, x;
  for (i = 0; i < g.length; i++) z[i] = hurwitz(g[i], X);
  cols[X] = z.map(Math.log);
  for (x = X - 1; x >= 1; x--) {
    var lx = Math.log(x);
    for (i = 0; i < g.length; i++) z[i] += Math.exp(-g[i] * lx);
    cols[x] = z.map(Math.log);
  }
  return cols;
}
/* The censoring points of an event list, each with its column ln zeta(tau_i, c) (shared by every x_min of a scan). */
function censColumns(g, events) {
  var m = new Map();
  events.forEach(function (e) { if (e.kind === 'censored') m.set(e.size_ge, null); });
  m.forEach(function (_, c) { m.set(c, lnZetaColumn(g, c)); });
  return m;
}
/* Discrete power law with right-censoring: l(tau) = sum_obs[-tau ln s - ln zeta(tau, xmin)] + sum_cens ln[zeta(tau, c)/zeta(tau, xmin)],
 * maximised on PARAMS.tau_grid; interval = the profile set l >= l_max - 1.92 (a hull: l is concave in tau).
 * Z = {g, lzx: ln zeta(., xmin), lzc: Map c -> ln zeta(., c)} are the precomputed columns. */
function plProfile(T, Z) {
  var g = Z.g, lzx = Z.lzx, lzc = T.cs.map(function (c) { return Z.lzc.get(c); }), ll = new Float64Array(g.length), best = 0;
  for (var i = 0; i < g.length; i++) {
    var tau = g[i], lz = lzx[i], l = -tau * T.sumLog - T.nObs * lz;
    for (var j = 0; j < T.cs.length; j++) l += T.ccnt[j] * (lzc[j][i] - lz);
    ll[i] = l;
    if (l > ll[best]) best = i;
  }
  return { g: g, ll: ll, best: best };
}
function fitPowerLawAt(events, xmin, Z) {
  var T = tailOf(events, xmin);
  if (T.nObs === 0) return notEval('zero events at or above x_min: the likelihood is empty');
  var P = plProfile(T, Z), g = P.g, ll = P.ll, best = P.best, last = g.length - 1;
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
  var g = tauGrid(), lzc = censColumns(g, events);
  if (opts && opts.xmin !== undefined) return fitPowerLawAt(events, opts.xmin, { g: g, lzx: lnZetaColumn(g, opts.xmin), lzc: lzc });
  var X = PARAMS.xmin_max.v, cols = lnZetaScan(g, X), at = function (x) { return fitPowerLawAt(events, x, { g: g, lzx: cols[x], lzc: lzc }); };
  var bestFit = at(1), bestD = bestFit.kind === 'value' ? ksDistance(bestFit) : Infinity;
  for (var x = 2; x <= X; x++) {
    var f = at(x);
    if (f.kind !== 'value') continue;
    var d = ksDistance(f);
    if (d < bestD) { bestD = d; bestFit = f; }
  }
  return bestFit.kind === 'value' ? Object.assign({}, bestFit, { ks: bestD }) : bestFit;
}

/* Discrete log-normal in the round-up convention: p(s) = Phi((ln s - mu)/s_ln) - Phi((ln(s-1) - mu)/s_ln), renormalised on
 * [x_min, inf) by Z = Q((ln(x_min - 1) - mu)/s_ln); censored c contributes ln Q((ln(c-1) - mu)/s_ln) - ln Z. */
/* Ruling A5: the cell bounds are integers t (x - 1 and x for an observed x, x_min - 1, c - 1 for a censoring point), and
 * neighbouring cells share a bound, so a tail's distinct bounds t_k are listed once (with ln t_k) and, at each (mu, s_ln),
 * ln Q and ln Phi = ln Q(-z) are formed once per bound instead of twice per cell. Cell x is (t_a, t_b) = (x - 1, x), adjacent
 * in the list (no integer lies between). Every number is formed by the same expression as lnPhiDiff applied cell by cell,
 * so the result is the same to the bit. */
function lnBounds(T) {
  var set = new Set([T.xmin - 1]);
  T.xs.forEach(function (x) { set.add(x - 1); set.add(x); });
  T.cs.forEach(function (c) { set.add(c - 1); });
  var t = Array.from(set).sort(function (a, b) { return a - b; }), at = new Map();
  t.forEach(function (v, k) { at.set(v, k); });
  return { lnt: Float64Array.from(t, Math.log), ia: Int32Array.from(T.xs, function (x) { return at.get(x - 1); }),
    ic: Int32Array.from(T.cs, function (c) { return at.get(c - 1); }), iz: at.get(T.xmin - 1),
    z: new Float64Array(t.length), lq: new Float64Array(t.length), lp: new Float64Array(t.length) };
}
/* At (mu, s): z_k for every bound; k0 = the number of bounds with z < 0 (z rises with t, so they come first). A cell whose
 * lower z is < 0 is evaluated on the Phi side (lnPhiDiff's second branch), and needs ln Phi at bounds 0..k0; the others,
 * the normaliser and the censoring points need ln Q at bounds k0.. and at iz, ic. */
function lnFill(K, mu, s) {
  var n = K.lnt.length, z = K.z, k, k0 = 0;
  for (k = 0; k < n; k++) z[k] = (K.lnt[k] - mu) / s;
  while (k0 < n && z[k0] < 0) k0++;
  for (k = 0; k <= k0 && k < n; k++) K.lp[k] = lnQ(-z[k]);
  for (k = k0; k < n; k++) K.lq[k] = lnQ(z[k]);
  K.lq[K.iz] = lnQ(z[K.iz]);
  for (k = 0; k < K.ic.length; k++) K.lq[K.ic[k]] = lnQ(z[K.ic[k]]);
  return k0;
}
function lnCell(K, a, k0, lnZ) {
  return (a < k0 ? K.lp[a + 1] + Math.log1p(-Math.exp(K.lp[a] - K.lp[a + 1])) : K.lq[a] + Math.log1p(-Math.exp(K.lq[a + 1] - K.lq[a]))) - lnZ;
}
function lnCells(T, K, mu, s) {
  var k0 = lnFill(K, mu, s), lnZ = K.lq[K.iz], out = new Float64Array(T.xs.length), cens = new Float64Array(T.cs.length);
  for (var i = 0; i < T.xs.length; i++) out[i] = lnCell(K, K.ia[i], k0, lnZ);
  for (var j = 0; j < T.cs.length; j++) cens[j] = K.lq[K.ic[j]] - lnZ;
  return { obs: out, cens: cens };
}
function lnLoglik(T, K, mu, s) {
  var k0 = lnFill(K, mu, s), lnZ = K.lq[K.iz], l = 0, i;
  for (i = 0; i < T.xs.length; i++) l += T.cnt[i] * lnCell(K, K.ia[i], k0, lnZ);
  for (i = 0; i < T.cs.length; i++) l += T.ccnt[i] * (K.lq[K.ic[i]] - lnZ);
  return l;
}
function argmax2(mus, ss, T, K) {
  var best = { l: -Infinity, i: 0, j: 0 };
  for (var i = 0; i < mus.length; i++) for (var j = 0; j < ss.length; j++) {
    var l = lnLoglik(T, K, mus[i], ss[j]);
    if (l > best.l) best = { l: l, i: i, j: j };
  }
  return best;
}
function fitLognormalTail(T) {
  var G = PARAMS.lognormal_grid.v, K = lnBounds(T), mu1 = gridOf(G.pass1.mu), s1 = gridOf(G.pass1.s), b1 = argmax2(mu1, s1, T, K);
  if (b1.i === 0 || b1.i === mu1.length - 1) return edge('mu', mu1[b1.i]);
  if (b1.j === 0 || b1.j === s1.length - 1) return edge('s_ln', s1[b1.j]);
  var M = mu1[b1.i], S = s1[b1.j], P2 = G.pass2;
  var mu2 = gridOf([M - P2.mu_halfwidth, M + P2.mu_halfwidth, P2.mu_step]);
  /* the s_ln window intersected with the parameter's domain (0, inf) */
  var s2 = Array.from(gridOf([S - P2.s_halfwidth, S + P2.s_halfwidth, P2.s_step])).filter(function (s) { return s > 0; });
  var b2 = argmax2(mu2, s2, T, K);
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
    var lp = ln.rows[0].params, C = lnCells(T, lnBounds(T), lp.mu, lp.s_ln);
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

/* ================================================================ shared numerics (P2b) */

function exact(v, n) { return { kind: 'value', v: v, lo: v, hi: v, se: 0, method: 'exact', n: n }; }
/* Iterative radix-2 FFT in place on (re, im), length a power of two; inverse when inv. */
function fft(re, im, inv) {
  var n = re.length, i, j = 0, len, k;
  for (i = 1; i < n; i++) {
    var bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { var tr = re[i]; re[i] = re[j]; re[j] = tr; var ti = im[i]; im[i] = im[j]; im[j] = ti; }
  }
  for (len = 2; len <= n; len <<= 1) {
    var ang = 2 * Math.PI / len * (inv ? 1 : -1), wr = Math.cos(ang), wi = Math.sin(ang), half = len >> 1;
    for (i = 0; i < n; i += len) {
      var cr = 1, ci = 0;
      for (k = 0; k < half; k++) {
        var a = i + k, b = a + half, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        var nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
  if (inv) for (i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
function pow2AtLeast(n) { var L = 1; while (L < n) L <<= 1; return L; }
/* Ordinary least squares slope with its se, sqrt(RSS / (m - 2) / Sxx): defined from three points with a non-constant regressor. */
function olsSlope(xs, ys) {
  var m = xs.length, mx = meanOf(xs), my = meanOf(ys), sxx = 0, sxy = 0, i;
  for (i = 0; i < m; i++) { sxx += (xs[i] - mx) * (xs[i] - mx); sxy += (xs[i] - mx) * (ys[i] - my); }
  var b = sxy / sxx, a = my - b * mx, rss = 0;
  for (i = 0; i < m; i++) { var e = ys[i] - a - b * xs[i]; rss += e * e; }
  return { slope: b, intercept: a, se: Math.sqrt(rss / (m - 2) / sxx) };
}
function olsValue(xs, ys, method, extra) {
  if (xs.length < 3) return notEval('fewer than three points: the OLS se of a slope is undefined');
  var F = olsSlope(xs, ys), z = PARAMS.z95.v;
  return Object.assign({ kind: 'value', v: F.slope, lo: F.slope - z * F.se, hi: F.slope + z * F.se, se: F.se, method: method, n: xs.length, intercept: F.intercept }, extra || {});
}

/* ================================================================ model C: time series toward a transition (family 3) */

/* The control schedule, piecewise by definition: mu(t) = mu0 + dmu t while the ramp runs (t < t_end), mu_end after it. */
function schedule(mu0, muEnd, rate) {
  var dmu = muEnd < mu0 ? -rate : rate, tEnd = (muEnd - mu0) / dmu;
  return function (t) { return t < tEnd ? mu0 + dmu * t : muEnd; };
}
/* modelC(which, opts, rng): which = 'fold' | 'pitchfork' | 'ou'. opts may set s, n_steps and mu_end (the held ramp).
 * fold:      dx = (mu - x^2) dt + s dW. Its domain is x > X_ABS: the first step that reaches x <= X_ABS ends the series with
 *            {kind:'tipped', t, x_le: X_ABS} (the series before it rides along as x, y); a run whose ramp ends first is a curve.
 * pitchfork: dx = (mu x - x^3) dt + s dW, bounded, a curve.
 * ou:        dx = -x dt + s(t) dW, s(t) linear s0 -> s1 over the run, a curve.
 * A curve is {kind:'curve', x: times, y: states, mu: control values, lo:[], hi:[]}. */
function modelC(which, opts, rng) {
  var M = PARAMS.modelC.v, o = opts || {}, dt = M.dt, n = o.n_steps === undefined ? M.n_steps : o.n_steps, sq = Math.sqrt(dt);
  var cfg = M[which], s = o.s === undefined ? M.s : o.s, XABS = BOUNDS.X_ABS.v;
  var mu = which === 'ou' ? function () { return 0; } : schedule(cfg.mu0, o.mu_end === undefined ? cfg.mu_end : o.mu_end, M.rate);
  var sAt = which === 'ou' ? function (k) { return cfg.s0 + (cfg.s1 - cfg.s0) * (n > 1 ? k / (n - 1) : 0); } : function () { return s; };
  var drift = which === 'fold' ? function (x, m) { return m - x * x; } : which === 'pitchfork' ? function (x, m) { return m * x - x * x * x; } : function (x) { return -x; };
  var ts = [], xs = [], ms = [], x = cfg.x0, k;
  for (k = 0; k < n; k++) {
    var t = k * dt, m = mu(t);
    if (which === 'fold' && x <= XABS) return { kind: 'tipped', t: t, x_le: XABS, mu: m, x: ts, y: xs, mus: ms };
    ts.push(t); xs.push(x); ms.push(m);
    x = x + drift(x, m) * dt + sAt(k) * sq * gauss(rng);
  }
  return { kind: 'curve', x: ts, y: xs, mu: ms, lo: [], hi: [] };
}

/* Window moments of a series (two-pass: exact for a constant series). */
function moments(x) {
  var n = x.length, m = meanOf(x), s2 = 0, s3 = 0, c1 = 0, i;
  for (i = 0; i < n; i++) { var d = x[i] - m; s2 += d * d; s3 += d * d * d; if (i + 1 < n) c1 += d * (x[i + 1] - m); }
  return { n: n, m: m, s2: s2, s3: s3, c1: c1 };
}
/* Sample variance (n - 1 denominator). */
function variance(x) {
  if (x.length < 2) return notEval('a variance of fewer than two points is undefined');
  return exact(moments(x).s2 / (x.length - 1), x.length);
}
/* Lag-1 autocorrelation, biased form sum (x_t - xbar)(x_{t+1} - xbar) / sum (x_t - xbar)^2. */
function ac1(x) {
  if (x.length < 2) return notEval('a lag-1 autocorrelation needs at least two points');
  var M = moments(x);
  return M.s2 > 0 ? exact(M.c1 / M.s2, x.length) : notEval('the series is constant');
}
/* Skewness m3 / m2^(3/2) with biased central moments. */
function skewness(x) {
  if (x.length < 2) return notEval('a skewness of fewer than two points is undefined');
  var M = moments(x), n = x.length;
  return M.s2 > 0 ? exact((M.s3 / n) / Math.pow(M.s2 / n, 1.5), n) : notEval('the series is constant');
}

/* Kendall tau_a of a sequence against (strictly increasing) time: (C - D) / P, D = the inversions counted by merge sort,
 * T = tied pairs from the sorted runs, C = P - D - T; with no ties it is 1 - 4 inv / (m(m - 1)). */
function kendallCore(y) {
  var m = y.length, a = Float64Array.from(y), b = new Float64Array(m), inv = 0, w, i;
  for (w = 1; w < m; w <<= 1) {
    for (i = 0; i < m; i += 2 * w) {
      var mid = Math.min(i + w, m), end = Math.min(i + 2 * w, m), p = i, q = mid, o = i;
      while (p < mid && q < end) { if (a[q] < a[p]) { inv += mid - p; b[o++] = a[q++]; } else b[o++] = a[p++]; }
      while (p < mid) b[o++] = a[p++];
      while (q < end) b[o++] = a[q++];
    }
    var t = a; a = b; b = t;
  }
  var ties = 0, run = 1;
  for (i = 1; i <= m; i++) { if (i < m && a[i] === a[i - 1]) run++; else { ties += run * (run - 1) / 2; run = 1; } }
  var P = m * (m - 1) / 2;
  return (P - inv - ties - inv) / P;
}
function kendall(y) {
  if (y.length < 2) return notEval('a rank trend needs at least two points');
  return exact(kendallCore(y), y.length);
}

/* Nadaraya-Watson Gaussian smoothing, bandwidth h = bandwidth_frac n steps, kernel cut at R = floor(detrend_trunc h):
 * trend_t = sum_d K(d) x_{t+d} / sum_d K(d) over the d that stay inside the series. Both sums are one circular convolution of
 * length L = 2^ceil(log2(n + 2R)) >= n + 8 h, so nothing wraps: (x + i 1) * K, K real and even, so its transform is real. */
function detrend(x) {
  var n = x.length;
  if (n === 0) return notEval('an empty series has no trend');
  var h = PARAMS.ews.v.bandwidth_frac * n, R = Math.floor(PARAMS.detrend_trunc.v * h), L = pow2AtLeast(n + 2 * R), i;
  var re = new Float64Array(L), im = new Float64Array(L), kr = new Float64Array(L), ki = new Float64Array(L);
  for (i = 0; i < n; i++) { re[i] = x[i]; im[i] = 1; }
  for (var d = -R; d <= R; d++) kr[(d + L) % L] = Math.exp(-d * d / (2 * h * h));
  fft(re, im, false); fft(kr, ki, false);
  for (i = 0; i < L; i++) { re[i] *= kr[i]; im[i] *= kr[i]; }
  fft(re, im, true);
  var trend = new Float64Array(n), resid = new Float64Array(n);
  for (i = 0; i < n; i++) { trend[i] = re[i] / im[i]; resid[i] = x[i] - trend[i]; }
  return { kind: 'curve', x: Array.from({ length: n }, function (_, j) { return j; }), y: trend, resid: resid, lo: [], hi: [], bandwidth: h, trunc: R };
}

/* Rolling indicators on the declared stride by cumulative sums (O(n)): windows of w = floor(window_frac n) points starting at
 * 0, stride, 2 stride, ... <= n - w, each stamped at its last index. The sums are taken about the series mean (a shift). A
 * point exists only where its window's variance is positive (a constant window has no AC1 or skewness): a typed list. */
function rolling(x) {
  var n = x.length, w = Math.floor(PARAMS.ews.v.window_frac * n), st = PARAMS.WITNESS_STRIDE.v, out = { ar1: [], variance: [], skewness: [], t: [], w: w, stride: st };
  if (w < 2) return out;
  var c = meanOf(x), S1 = new Float64Array(n + 1), S2 = new Float64Array(n + 1), S3 = new Float64Array(n + 1), P = new Float64Array(n), i;
  for (i = 0; i < n; i++) { var y = x[i] - c; S1[i + 1] = S1[i] + y; S2[i + 1] = S2[i] + y * y; S3[i + 1] = S3[i] + y * y * y; }
  for (i = 0; i + 1 < n; i++) P[i + 1] = P[i] + (x[i] - c) * (x[i + 1] - c);
  for (i = 0; i + w <= n; i += st) {
    var e = i + w, s1 = S1[e] - S1[i], s2 = S2[e] - S2[i], s3 = S3[e] - S3[i], p = P[e - 1] - P[i], m = s1 / w;
    var den = s2 - w * m * m;
    if (!(den > 0)) continue;
    var first = x[i] - c, last = x[e - 1] - c, num = p - m * (s1 - last) - m * (s1 - first) + (w - 1) * m * m;
    var m2 = den / w, m3 = s3 / w - 3 * m * s2 / w + 2 * m * m * m;
    out.t.push(e - 1); out.ar1.push(num / den); out.variance.push(den / (w - 1)); out.skewness.push(m3 / Math.pow(m2, 1.5));
  }
  return out;
}
var INDICATORS = ['ar1', 'variance', 'skewness'];
function trendsOf(x) { var r = rolling(x); return INDICATORS.map(function (k) { return r[k].length >= 2 ? kendallCore(r[k]) : null; }); }
/* The surrogate p of N surrogates of which k reach the observed trend: p = (k + 1)/(N + 1) (plan 1566 ruling A3; North, Curtis
 * and Sham 2002). The observed series counts as one draw of the null, so a finite surrogate set places p in [1/(N+1), 1]: 0 is
 * outside the output's domain by construction. se is the binomial Monte-Carlo se of that fraction. */
function surrogateP(k, N) {
  var p = (k + 1) / (N + 1);
  return { kind: 'value', v: p, lo: p, hi: p, se: Math.sqrt(p * (1 - p) / (N + 1)), method: 'ar1-surrogate-p', n: N, k: k };
}
/* Family 3 / F3: detrend; rolling AR(1), variance and skewness; Kendall tau_K of each against time; its one-sided p from
 * PARAMS.surrogates AR(1) surrogates fitted to the detrended series (Dakos et al. 2012), p = (k + 1)/(N + 1) with k the surrogates
 * whose tau_K is at least the observed one (ruling A3). Surrogates are drawn stationary (y_0 ~ N(0, v), innovations v(1 - phi^2)) and are not
 * re-detrended. A table: one row per indicator, {model, tau, p}; tau and p are union values. */
function ewsTrends(x, rng) {
  var D = detrend(x);
  if (D.kind !== 'curve') return D;
  var r = D.resid, R = rolling(r), N = PARAMS.surrogates.v, n = r.length;
  var obs = INDICATORS.map(function (k) { return kendall(R[k]); });
  var phi = ac1(r), v = variance(r), counts = [0, 0, 0], defined = [0, 0, 0], mean = meanOf(r);
  var canSurrogate = phi.kind === 'value' && v.kind === 'value';
  if (canSurrogate) {
    var buf = new Float64Array(n), innov = Math.sqrt(v.v * (1 - phi.v * phi.v)), sd0 = Math.sqrt(v.v);
    for (var j = 0; j < N; j++) {
      var y = sd0 * gauss(rng);
      for (var t = 0; t < n; t++) { buf[t] = mean + y; y = phi.v * y + innov * gauss(rng); }
      var ts = trendsOf(buf);
      for (var q = 0; q < 3; q++) if (ts[q] !== null && obs[q].kind === 'value') { defined[q]++; if (ts[q] >= obs[q].v) counts[q]++; }
    }
  }
  var rows = INDICATORS.map(function (k, q) {
    var p = !canSurrogate ? (phi.kind !== 'value' ? phi : v)
      : obs[q].kind !== 'value' ? obs[q]
      : defined[q] === 0 ? notEval('no surrogate gave a defined trend')
      : surrogateP(counts[q], defined[q]);
    return { model: k, tau: obs[q], p: p, curve: { kind: 'curve', x: R.t, y: R[k], lo: [], hi: [] } };
  });
  return { kind: 'table', rows: rows, w: R.w, stride: R.stride, ar1_fit: phi, var_fit: v, bandwidth: D.bandwidth };
}

/* ================================================================ model H: random Boolean network (family 8) */

/* A quenched RBN: every one of the N K input slots drawn uniformly from the N nodes (so out-degree ~ Binomial(NK, 1/N)), every
 * truth-table entry 1 with probability p. */
function rbnNetwork(K, rng) {
  var R = PARAMS.rbn.v, N = R.N, T = 1 << K, inputs = new Int32Array(N * K), table = new Uint8Array(N * T), i;
  for (i = 0; i < N * K; i++) inputs[i] = Math.floor(rng() * N);
  for (i = 0; i < N * T; i++) table[i] = rng() < R.p ? 1 : 0;
  return { K: K, N: N, inputs: inputs, table: table };
}
function rbnStep(net, s, out) {
  var K = net.K, T = 1 << K;
  for (var i = 0; i < net.N; i++) {
    var idx = 0;
    for (var k = 0; k < K; k++) idx = (idx << 1) | s[net.inputs[i * K + k]];
    out[i] = net.table[i * T + idx];
  }
  return out;
}
function randomState(N, rng) { var s = new Uint8Array(N); for (var i = 0; i < N; i++) s[i] = rng() < 0.5 ? 1 : 0; return s; }
/* The Derrida map (Derrida and Pomeau 1986; Ruling A9): one synchronous step of nets fresh networks (rbnNetwork: the same law
 * as the ensembles, not the same instances), each over the h0 grid and pairs perturbed pairs, in that loop order. A pair is a
 * random state and its copy with d = round(h0 N) distinct bits flipped (a partial Fisher-Yates shuffle over an index array,
 * drawn after the state); h1 = H_1/N. x is the realised d/N. The interval: se = sd of the per-network means / sqrt(nets), with
 * t at nets - 1 degrees of freedom from PARAMS.t975 (not-evaluated where none is declared). The slope K/2 at the origin is
 * the one-bit law, tested by selftest 11a; this curve is drawn beside the exact annealed map 1/2 [1 - (1 - h)^K]. */
function derridaCurve(K, h0, nets, pairs, rng) {
  var N = PARAMS.rbn.v.N, G = h0.length, d = h0.map(function (h) { return Math.round(h * N); }), idx = new Int32Array(N);
  var a2 = new Uint8Array(N), b2 = new Uint8Array(N), sumH1 = d.map(function () { return 0; }), per = d.map(function () { return []; }), n, g, q, i;
  for (n = 0; n < nets; n++) {
    var net = rbnNetwork(K, rng);
    for (g = 0; g < G; g++) {
      var s = 0;
      for (q = 0; q < pairs; q++) {
        var a = randomState(N, rng), b = Uint8Array.from(a);
        for (i = 0; i < N; i++) idx[i] = i;
        for (i = 0; i < d[g]; i++) { var j = i + Math.floor(rng() * (N - i)), t = idx[i]; idx[i] = idx[j]; idx[j] = t; b[idx[i]] ^= 1; }
        rbnStep(net, a, a2); rbnStep(net, b, b2);
        var h = 0; for (i = 0; i < N; i++) h += a2[i] ^ b2[i];
        s += h;
      }
      sumH1[g] += s; per[g].push(s / pairs / N);
    }
  }
  var tq = PARAMS.t975.v[nets - 2], NE = { kind: 'not-evaluated', why: 'no declared t quantile at nets − 1 df' };
  var y = sumH1.map(function (S) { return S / (nets * pairs * N); });
  var se = per.map(function (m, k) { var ss = 0; m.forEach(function (v) { ss += (v - y[k]) * (v - y[k]); }); return Math.sqrt(ss / (nets - 1) / nets); });
  return { kind: 'curve', x: d.map(function (v) { return v / N; }), y: y,
    lo: tq === undefined ? NE : y.map(function (v, k) { return v - tq * se[k]; }), hi: tq === undefined ? NE : y.map(function (v, k) { return v + tq * se[k]; }),
    se: se, d: d, sumH1: sumH1, K: K, nets: nets, pairs: pairs, method: 'network-t' };
}
/* One perturbed pair: a random state and its copy with one bit flipped, updated together. Two equal states stay equal, so a
 * Hamming distance that reaches 0 at step t_abs is the declared value {kind:'absorbed', t: t_abs, H: [H_0 ... H_{t_abs - 1}]};
 * otherwise {kind:'curve', H: [H_0 ... H_steps]}. Every H listed is >= 1. */
function rbnPair(net, rng) {
  var N = net.N, steps = PARAMS.rbn.v.steps, a = randomState(N, rng), b = Uint8Array.from(a), a2 = new Uint8Array(N), b2 = new Uint8Array(N);
  b[Math.floor(rng() * N)] ^= 1;
  var H = [1];
  for (var t = 1; t <= steps; t++) {
    rbnStep(net, a, a2); rbnStep(net, b, b2);
    var tmp = a; a = a2; a2 = tmp; tmp = b; b = b2; b2 = tmp;
    var h = 0; for (var i = 0; i < N; i++) h += a[i] ^ b[i];
    if (h === 0) return { kind: 'absorbed', t: t, H: H };
    H.push(h);
  }
  return { kind: 'curve', x: H.map(function (_, j) { return j; }), y: H, H: H, lo: [], hi: [] };
}
/* The ensemble: networks x pairs (an array of networks, each an array of pair outputs). */
function rbnEnsemble(K, rng) {
  var R = PARAMS.rbn.v, out = [];
  for (var g = 0; g < R.networks; g++) { var net = rbnNetwork(K, rng), pairs = []; for (var j = 0; j < R.pairs; j++) pairs.push(rbnPair(net, rng)); out.push(pairs); }
  return out;
}
/* A pair's true distance at step t: its listed H_t, or 0 from t_abs on. */
function pairH(o, t) { return t < o.H.length ? o.H[t] : 0; }
/* The pooled all-pairs estimator on a multiset of networks (per-network sums at t = 0..fit_steps): mean_t = total H_t / pairs;
 * t0 = the first t <= fit_steps with mean_t = 0 exactly (integer sums); the slope of ln mean_t by OLS over t = 1 .. t0 - 1 (or
 * 1 .. fit_steps). Fewer than two points is undefined (null). */
function pooledSlope(sums, counts, pick) {
  var T = PARAMS.rbn.v.fit_steps, xs = [], ys = [], tot = 0, i, t, t0 = 0;
  for (i = 0; i < pick.length; i++) tot += counts[pick[i]];
  for (t = 1; t <= T; t++) {
    var s = 0; for (i = 0; i < pick.length; i++) s += sums[pick[i]][t];
    if (s === 0) { t0 = t; break; }
    xs.push(t); ys.push(Math.log(s / tot));
  }
  if (xs.length < 2) return { t0: t0, slope: null };
  var mx = meanOf(xs), my = meanOf(ys), sxx = 0, sxy = 0;
  for (i = 0; i < xs.length; i++) { sxx += (xs[i] - mx) * (xs[i] - mx); sxy += (xs[i] - mx) * (ys[i] - my); }
  return { t0: t0, slope: sxy / sxx };
}
/* lambda-hat with its interval by a bootstrap over networks of the same pooled estimator (PARAMS.RBN_BOOT, declared seed):
 * se = sd of the resampled slopes, lo/hi their 2.5/97.5 % ranks (method 'bootstrap-pct', ruling A4: whole networks are
 * resampled, so there are no block joins to bias the percentile centre). Truncated at t0 it is {kind:'absorbed', t: t0, v, lo, hi, se};
 * always reported with the absorbed fraction at step fit_steps. */
function rbnLambda(ens) {
  if (ens.length === 0) return notEval('no networks: the all-pairs mean is undefined');
  var T = PARAMS.rbn.v.fit_steps, sums = [], counts = [], absorbed = 0, pairs = 0, g, t;
  for (g = 0; g < ens.length; g++) {
    var row = new Float64Array(T + 1);
    ens[g].forEach(function (o) { for (var u = 0; u <= T; u++) row[u] += pairH(o, u); if (o.kind === 'absorbed' && o.t <= T) absorbed++; });
    sums.push(row); counts.push(ens[g].length); pairs += ens[g].length;
  }
  var all = ens.map(function (_, j) { return j; }), full = pooledSlope(sums, counts, all), frac = absorbed / pairs;
  if (full.slope === null) return Object.assign(notEval('fewer than two points before the all-pairs mean reaches 0'), { t0: full.t0, absorbed_frac: frac });
  var B = PARAMS.RBN_BOOT.v, rng = CC.core.mulberry32(CC.core.seedFor(B.seed, ens.length)), list = [], pick = new Array(ens.length);
  for (var r = 0; r < B.resamples; r++) {
    for (g = 0; g < ens.length; g++) pick[g] = Math.floor(rng() * ens.length);
    var e = pooledSlope(sums, counts, pick);
    if (e.slope !== null) list.push(e.slope);
  }
  if (list.length === 0) return Object.assign(notEval('no resample of the networks gave a defined slope'), { t0: full.t0, absorbed_frac: frac });
  list.sort(function (p, q) { return p - q; });
  var m = meanOf(list), ss = 0; for (t = 0; t < list.length; t++) ss += (list[t] - m) * (list[t] - m);
  var se = list.length > 1 ? Math.sqrt(ss / (list.length - 1)) : 0, al = (1 - PARAMS.ci_level.v) / 2;
  var out = { v: full.slope, lo: rank(list, al), hi: rank(list, 1 - al), se: se, method: 'bootstrap-pct', n: pairs, networks: ens.length,
    B: B.resamples, n_undefined: B.resamples - list.length, absorbed_frac: frac };
  return full.t0 ? Object.assign({ kind: 'absorbed', t: full.t0 }, out) : Object.assign({ kind: 'value' }, out);
}
/* The annealed Lyapunov exponent ln(2 K p (1 - p)) (Derrida and Pomeau 1986; Luque and Sole 2000); zero at K = 2, p = 1/2. */
function rbnAnnealed(K) { var p = PARAMS.rbn.v.p; return exact(Math.log(2 * K * p * (1 - p)), 1); }
/* The one-step law: E[H_1] = K/2 and Var(H_1) = K/2 (d ~ Binomial(NK, 1/N), H_1 | d ~ Binomial(d, 1/2)). */
function rbnOneStep(K) { return Object.assign(exact(K / 2, 1), { variance: K / 2 }); }
/* Summed activity sum_i s_i(t) of one network from a random state, n steps. */
function rbnActivity(net, n, rng) {
  var s = randomState(net.N, rng), s2 = new Uint8Array(net.N), out = new Float64Array(n);
  for (var t = 0; t < n; t++) { rbnStep(net, s, s2); var tmp = s; s = s2; s2 = tmp; var a = 0; for (var i = 0; i < net.N; i++) a += s[i]; out[t] = a; }
  return out;
}

/* ================================================================ 1/f readouts: Welch spectrum, DFA, the H-null */

/* Welch (1967): `segments` non-overlapping segments of the largest power-of-two length that fits, each mean-removed and Hann-
 * windowed; the averaged periodogram at f_k = k / seg. The slope of log10 P against log10 f by OLS over the declared band, on
 * the frequencies whose averaged power is positive (a typed list: nothing is logged at zero). */
function welchSpectrum(x) {
  var W = PARAMS.welch.v, seg = 1;
  while (seg * 2 * W.segments <= x.length) seg *= 2;
  if (seg * W.segments > x.length || seg < 2) return notEval('the series is shorter than ' + (2 * W.segments) + ' points: no Welch segment');
  var win = new Float64Array(seg), U = 0, j, k, P = new Float64Array(seg / 2 + 1);
  for (j = 0; j < seg; j++) { win[j] = 0.5 * (1 - Math.cos(2 * Math.PI * j / seg)); U += win[j] * win[j]; }
  for (var g = 0; g < W.segments; g++) {
    var re = new Float64Array(seg), im = new Float64Array(seg), m = 0;
    for (j = 0; j < seg; j++) m += x[g * seg + j];
    m /= seg;
    for (j = 0; j < seg; j++) re[j] = (x[g * seg + j] - m) * win[j];
    fft(re, im, false);
    for (k = 0; k <= seg / 2; k++) P[k] += (re[k] * re[k] + im[k] * im[k]) / (U * W.segments);
  }
  var lf = [], lp = [], f = [], zero = 0;
  for (k = 1; k <= seg / 2; k++) {
    var fk = k / seg;
    if (fk < W.f_lo || fk > W.f_hi) continue;
    if (P[k] > 0) { lf.push(Math.log10(fk)); lp.push(Math.log10(P[k])); f.push(fk); } else zero++;
  }
  return olsValue(lf, lp, 'ols-se', { seg: seg, band: [W.f_lo, W.f_hi], n_zero: zero, spectrum: { kind: 'curve', x: f, y: lp.map(function (v) { return Math.pow(10, v); }), lo: [], hi: [] } });
}
/* DFA-1 (Peng et al. 1994): profile Y_k = sum_{j <= k}(x_j - xbar); for each box size s, floor(n/s) forward boxes, a least-
 * squares line in each, F(s) = sqrt(mean squared residual). alpha_DFA = the OLS slope of log10 F on log10 s over the declared
 * sizes that fit the series (s <= n) and have F > 0 (a typed list), with its OLS se. */
function dfaSizes() {
  var D = PARAMS.dfa.v, a = Math.log10(D.s_min), b = Math.log10(D.s_max), out = [];
  for (var i = 0; i < D.sizes; i++) { var s = Math.round(Math.pow(10, a + (b - a) * i / (D.sizes - 1))); if (out.indexOf(s) < 0) out.push(s); }
  return out;
}
/* the boxes of size s in a series of n: floor(n/s) forward boxes */
function dfaBoxes(n, s) { return Math.floor(n / s); }
/* The shared DFA loop: the points (log10 s, log10 F(s)) over the declared sizes, or not-evaluated (an empty series). dfa and
 * dfaPoints are both built on it (Ruling A9: dfa's return is untouched). */
function dfaLoop(x, boxes) {
  var n = x.length;
  if (n === 0) return notEval('an empty series has no profile');
  var m = meanOf(x), Y = new Float64Array(n), c = 0, i;
  for (i = 0; i < n; i++) { c += x[i] - m; Y[i] = c; }
  var ls = [], lF = [], sizes = [];
  dfaSizes().forEach(function (s) {
    var nb = boxes(n, s);
    if (nb < 1) return;
    var jm = (s - 1) / 2, sjj = s * (s * s - 1) / 12, rss = 0;
    for (var b = 0; b < nb; b++) {
      var o = b * s, my = 0, j;
      for (j = 0; j < s; j++) my += Y[o + j];
      my /= s;
      var syy = 0, sjy = 0;
      for (j = 0; j < s; j++) { var d = Y[o + j] - my; syy += d * d; sjy += (j - jm) * d; }
      rss += syy - sjy * sjy / sjj;
    }
    var F2 = rss / (nb * s);
    if (F2 > 0) { ls.push(Math.log10(s)); lF.push(0.5 * Math.log10(F2)); sizes.push(s); }
  });
  return { kind: 'points', ls: ls, lF: lF, sizes: sizes };
}
function dfa(x) {
  var D = dfaLoop(x, dfaBoxes);
  if (D.kind !== 'points') return D;
  return olsValue(D.ls, D.lF, 'ols-se', { sizes: D.sizes });
}
/* DFA's points as a curve: x = log10 s, y = log10 F(s), over the sizes dfa fits (the F8 panel draws them) */
function dfaPoints(x) {
  var D = dfaLoop(x, dfaBoxes);
  if (D.kind !== 'points') return D;
  return { kind: 'curve', x: D.ls, y: D.lF, sizes: D.sizes };
}
/* The H-null (van der Ziel 1950): theta_i log-spaced (deterministic), phi_i = e^{-1/theta_i}, each a unit-variance stationary
 * AR(1) (y_0 ~ N(0, 1), innovations 1 - phi^2), summed. */
function hNullThetas() { var H = PARAMS.h_null.v, a = H.log10_theta[0], b = H.log10_theta[1], out = []; for (var i = 0; i < H.count; i++) out.push(Math.pow(10, a + (b - a) * i / (H.count - 1))); return out; }
function hNull(n, rng) {
  var th = hNullThetas(), phi = th.map(function (t) { return Math.exp(-1 / t); }), y = phi.map(function () { return gauss(rng); }), out = new Float64Array(n);
  for (var t = 0; t < n; t++) {
    var s = 0;
    for (var i = 0; i < phi.length; i++) { s += y[i]; y[i] = phi[i] * y[i] + Math.sqrt(1 - phi[i] * phi[i]) * gauss(rng); }
    out[t] = s;
  }
  return out;
}

/* ================================================================ blocking (models D, E): 20 equal blocks */

/* Block means of one or more per-sample columns: B = PARAMS.blocks blocks of b = floor(n / B) samples (the first B b samples).
 * Defined for n >= B (each block holds a sample); below that the blocked se is undefined. */
function blockCols(cols) {
  var B = PARAMS.blocks.v, n = cols[0].length, b = Math.floor(n / B);
  if (b < 1) return notEval('fewer samples (' + n + ') than the ' + B + ' blocks: the blocked se is undefined');
  var out = cols.map(function () { return new Float64Array(B); }), j, i, c;
  for (c = 0; c < cols.length; c++) for (j = 0; j < B; j++) { var acc = 0; for (i = 0; i < b; i++) acc += cols[c][j * b + i]; out[c][j] = acc / b; }
  return { kind: 'blocks', means: out, B: B, n: B * b };
}
/* g(column means) with its se propagated from the block means (delta method on their covariance / B); the interval is
 * v +- z95 se, method 'blocking'. */
function propagate(BK, g, grad) {
  var k = BK.means.length, B = BK.B, mu = new Float64Array(k), c, d, j;
  for (c = 0; c < k; c++) mu[c] = meanOf(BK.means[c]);
  var v = g(mu), G = grad(mu), varg = 0;
  for (c = 0; c < k; c++) for (d = 0; d < k; d++) {
    var s = 0; for (j = 0; j < B; j++) s += (BK.means[c][j] - mu[c]) * (BK.means[d][j] - mu[d]);
    varg += G[c] * G[d] * s / (B - 1);
  }
  var se = Math.sqrt(varg / B), z = PARAMS.z95.v;
  return { kind: 'value', v: v, lo: v - z * se, hi: v + z * se, se: se, method: 'blocking', n: BK.n, blocks: B };
}
function blockedMean(xs) {
  var BK = blockCols([xs]);
  return BK.kind === 'blocks' ? propagate(BK, function (m) { return m[0]; }, function () { return [1]; }) : BK;
}

/* ================================================================ model E: Ising (families 4, 5) */

var ISING_TC = 2 / Math.log(1 + Math.SQRT2);   /* Onsager 1944: the square-lattice critical temperature, J = k_B = 1 */
function chainNeighbours(L) { var nb = new Int32Array(2 * L); for (var i = 0; i < L; i++) { nb[2 * i] = (i + 1) % L; nb[2 * i + 1] = (i + L - 1) % L; } return nb; }
var GEOM = {
  square: { sites: function (L) { return L * L; }, deg: 4, nb: function (L) { return CC.toy.neighbours(L); } },
  chain: { sites: function (L) { return L; }, deg: 2, nb: chainNeighbours }
};
/* A periodic lattice from a hot start (each spin +-1 with probability 1/2); M = the summed spin, kept current by wolffStep. */
function isingLattice(geom, L, T, rng) {
  var G = GEOM[geom], N = G.sites(L), s = new Int8Array(N), M = 0;
  for (var i = 0; i < N; i++) { s[i] = rng() < 0.5 ? 1 : -1; M += s[i]; }
  return { geom: geom, L: L, N: N, T: T, deg: G.deg, nb: G.nb(L), s: s, M: M, padd: -Math.expm1(-2 / T), stack: new Int32Array(N) };
}
/* One Wolff single-cluster update (Wolff 1989): grow from a uniformly chosen seed over like neighbours, each bond added with
 * p = 1 - exp(-2/T), each site flipped as it joins (a flipped site no longer matches the old sign, so it is never added twice
 * and the stack holds at most N sites). Returns the cluster size. */
function wolffStep(lat, rng) {
  var s = lat.s, nb = lat.nb, d = lat.deg, st = lat.stack, p = lat.padd, i = (rng() * lat.N) | 0, sg = s[i], top = 0, size = 1;
  s[i] = -sg; st[top++] = i;
  while (top > 0) {
    var j = st[--top];
    for (var k = 0; k < d; k++) { var n = nb[d * j + k]; if (s[n] === sg && rng() < p) { s[n] = -sg; st[top++] = n; size++; } }
  }
  lat.M -= 2 * sg * size;
  return size;
}
/* Cluster updates until `sweeps` N sites have flipped: the same equilibration rule at every T (PARAMS.wolff_flips). */
function wolffFlips(lat, sweeps, rng) { var target = sweeps * lat.N, f = 0; while (f < target) f += wolffStep(lat, rng); return f; }
/* The per-cluster magnetisation m = M/N of a Wolff run: hot start, equilibration by flip count, `burn` clusters discarded,
 * then one measurement per cluster for `measure` clusters. geom: 'square' (L x L) or 'chain' (L sites). */
function wolffSeries(geom, L, T, burn, measure, rng) {
  var lat = isingLattice(geom, L, T, rng), out = new Float64Array(measure), k;
  wolffFlips(lat, PARAMS.wolff_flips.v, rng);
  for (k = 0; k < burn; k++) wolffStep(lat, rng);
  for (k = 0; k < measure; k++) { wolffStep(lat, rng); out[k] = lat.M / lat.N; }
  return out;
}
/* Blocked moments of a magnetisation series on N sites at T. Returns the Binder cumulant U_L = 1 - <m^4>/(3 <m^2>^2) as the
 * value, with <m^2>, <m^4>, <|m|> and chi = (N/T)(<m^2> - <|m|>^2) beside it, each blocked (20 blocks) and U, chi propagated
 * from the block means. */
function isingMomentsOf(ms, N, T) {
  var n = ms.length, a1 = new Float64Array(n), a2 = new Float64Array(n), a4 = new Float64Array(n), i;
  for (i = 0; i < n; i++) { var x = ms[i], x2 = x * x; a1[i] = Math.abs(x); a2[i] = x2; a4[i] = x2 * x2; }
  var BK = blockCols([a2, a4, a1]);
  if (BK.kind !== 'blocks') return BK;
  var one = function (c) { return propagate(BK, function (m) { return m[c]; }, function () { return c === 0 ? [1, 0, 0] : c === 1 ? [0, 1, 0] : [0, 0, 1]; }); };
  var U = propagate(BK, function (m) { return 1 - m[1] / (3 * m[0] * m[0]); }, function (m) { return [2 * m[1] / (3 * m[0] * m[0] * m[0]), -1 / (3 * m[0] * m[0]), 0]; });
  var chi = propagate(BK, function (m) { return N / T * (m[0] - m[2] * m[2]); }, function (m) { return [N / T, 0, -2 * N * m[2] / T]; });
  return Object.assign(U, { quantity: 'U_L', m2: one(0), m4: one(1), absm: one(2), chi: chi });
}

/* The 1D chain, exact (§1.4 E). With t = tanh(1/T): C2(r) = (t^r + t^(L-r))/(1 + t^L), and four sites at cyclic gaps a, b, c, d
 * have <s s s s> = (t^(a+c) + t^(b+d))/(1 + t^L) (coincident sites included: a zero gap reduces it to C2). <m^4> sums over all
 * ordered quadruples: fix the first site at 0 (translation, x L), sort the other three, q2 <= q3 <= q4, and the value depends on
 * u = a + c = q2 + q4 - q3 alone; W_L(u) counts the ordered triples per u (3!/multiplicities), O(L^3) once per L, then each T
 * is O(L). */
var CHAIN_W = {};
function chainWeights(L) {
  if (CHAIN_W[L]) return CHAIN_W[L];
  var W = new Float64Array(L + 1), q2, q3, q4;
  for (q2 = 0; q2 < L; q2++) for (q3 = q2; q3 < L; q3++) for (q4 = q3; q4 < L; q4++)
    W[q2 + q4 - q3] += q2 === q4 ? 1 : (q2 === q3 || q3 === q4) ? 3 : 6;
  CHAIN_W[L] = W;
  return W;
}
function isingChainExact(L, T) {
  if (L === 0) return notEval('a chain of zero sites has no magnetisation');
  var t = Math.tanh(1 / T), tL = Math.pow(t, L), W = chainWeights(L), m2 = 0, m4 = 0, r;
  for (r = 0; r < L; r++) m2 += (Math.pow(t, r) + Math.pow(t, L - r)) / (1 + tL);
  m2 /= L;
  for (r = 0; r < L; r++) m4 += W[r] * (Math.pow(t, r) + Math.pow(t, L - r)) / (1 + tL);
  m4 /= L * L * L;
  var U = 1 - m4 / (3 * m2 * m2);
  return Object.assign(exact(U, L), { quantity: 'U_L', U: exact(U, L), m2: exact(m2, L), m4: exact(m4, L) });
}

/* The FSS one-shot (family 5): per L in PARAMS.fss_L and T on PARAMS.fss_T_grid, a Wolff run of fss_clusters (burn, measure).
 * A table, one row per L, each with the curves U(T), chi(T), <m^2>(T) and <|m|>(T) (blocked 95 % intervals). One size: fssSize. */
function fssSize(L, Ts, Cl, rng) {
  var Ms = Ts.map(function (T) { return isingMomentsOf(wolffSeries('square', L, T, Cl.burn, Cl.measure, rng), L * L, T); });
  var curve = function (f) { var o = Ms.map(f); return { kind: 'curve', x: Ts.slice(), y: o.map(function (q) { return q.v; }), lo: o.map(function (q) { return q.lo; }), hi: o.map(function (q) { return q.hi; }) }; };
  return { model: 'L = ' + L, L: L, U: curve(function (M) { return M; }), chi: curve(function (M) { return M.chi; }), m2: curve(function (M) { return M.m2; }), absm: curve(function (M) { return M.absm; }) };
}
/* the sizes in order, each through fssSize with the same rng object (Ruling A9: the mount runs one size per task, the same way) */
function fssSweep(rng) {
  var Ts = Array.from(gridOf(PARAMS.fss_T_grid.v)), Cl = PARAMS.fss_clusters.v;
  return { kind: 'table', rows: PARAMS.fss_L.v.map(function (L) { return fssSize(L, Ts, Cl, rng); }) };
}

/* ================================================================ model D: spatial field (family 4) */

/* Connected correlation of one L x L snapshot: C(r) = <(s_i - m)(s_j - m)> with m the snapshot mean, j at lattice distance r
 * along an axis, r = 0 .. floor(L/2) (BOUNDS.R0_MAX). On the torus the +x and -x sums are equal (and +y, -y), so the average
 * over the four axis directions is the average over x and y. Lo = hi: one snapshot's C is a descriptive statistic. */
function corrFunc(s, L) {
  var N = L * L;
  if (N === 0) return notEval('an empty lattice has no correlation function');
  var h = Math.floor(BOUNDS.R0_MAX.v * L), d = new Float64Array(N), m = 0, i, r, x, y;
  for (i = 0; i < N; i++) m += s[i];
  m /= N;
  for (i = 0; i < N; i++) d[i] = s[i] - m;
  var C = [], R = [];
  for (r = 0; r <= h; r++) {
    var acc = 0;
    for (y = 0; y < L; y++) { var row = y * L, rowr = ((y + r) % L) * L; for (x = 0; x < L; x++) acc += d[row + x] * (d[row + (x + r) % L] + d[rowr + x]); }
    C.push(acc / (2 * N)); R.push(r);
  }
  return { kind: 'curve', x: R, y: C, lo: C.slice(), hi: C.slice(), mean: m };
}
/* r0 of one snapshot: the first zero crossing of C(r), by linear interpolation between the last positive r and the first
 * non-positive one (Cavagna et al. 2010). No zero inside L/2: censored {size_ge: L/2}. A uniform snapshot has C = 0 at every r
 * (no fluctuation to correlate): not-evaluated. */
function r0Snapshot(s, L) {
  var C = corrFunc(s, L);
  if (C.kind !== 'curve') return C;
  var y = C.y;
  if (y[0] === 0) return notEval('a uniform snapshot (C(0) = 0) has no connected correlation');
  for (var r = 1; r < y.length; r++) if (y[r] <= 0) return exact(r - 1 + y[r - 1] / (y[r - 1] - y[r]), 1);
  return { kind: 'censored', size_ge: BOUNDS.R0_MAX.v * L };
}
/* r0 over a snapshot set, blocked (20 blocks): a censored snapshot enters at its boundary value L/2 and is counted
 * (`censored`), so the estimate is a lower bound whenever that count is non-zero; a set censored throughout is itself
 * censored. An undefined snapshot leaves the set's r0 undefined. */
function r0Of(snaps, L) {
  var xs = new Float64Array(snaps.length), cens = 0;
  for (var i = 0; i < snaps.length; i++) {
    var o = r0Snapshot(snaps[i], L);
    if (o.kind === 'not-evaluated') return notEval('snapshot ' + i + ': ' + o.why);
    if (o.kind === 'censored') { cens++; xs[i] = o.size_ge; } else xs[i] = o.v;
  }
  var V = blockedMean(xs);
  if (V.kind !== 'value') return V;
  return cens === snaps.length ? { kind: 'censored', size_ge: BOUNDS.R0_MAX.v * L, n: snaps.length } : Object.assign(V, { censored: cens, n_snap: snaps.length });
}
/* Moran's I of one snapshot (Moran 1950), 4-neighbour binary weights on the torus, W = 4N:
 * I = sum_i (s_i - m) sum_{j ~ i} (s_j - m) / (4 sum_i (s_i - m)^2). */
function moranSnapshot(s, L) {
  var N = L * L;
  if (N === 0) return notEval('an empty lattice has no Moran statistic');
  var nb = CC.toy.neighbours(L), m = 0, den = 0, num = 0, i;
  for (i = 0; i < N; i++) m += s[i];
  m /= N;
  for (i = 0; i < N; i++) {
    var di = s[i] - m; den += di * di;
    num += di * (s[nb[4 * i]] + s[nb[4 * i + 1]] + s[nb[4 * i + 2]] + s[nb[4 * i + 3]] - 4 * m);
  }
  if (den === 0) return notEval('a uniform snapshot has no variance: Moran I is 0/0');
  return exact(num / (4 * den), N);
}
function moranOf(snaps, L) {
  var xs = new Float64Array(snaps.length);
  for (var i = 0; i < snaps.length; i++) { var o = moranSnapshot(snaps[i], L); if (o.kind !== 'value') return notEval('snapshot ' + i + ': ' + o.why); xs[i] = o.v; }
  return blockedMean(xs);
}
/* kappa = d ln r0 / d ln L by weighted least squares over the sizes, weights 1/se(ln r0)^2 = (r0/se)^2, slope se
 * 1/sqrt(sum w (x - x_w)^2) propagated from the blocked se of each r0; interval kappa +- z95 se (method 'wls'). Fitted on
 * values only: a censored or undefined r0 at any size leaves kappa undefined. */
function kappaOf(rows) {
  if (rows.length < 2) return notEval('fewer than two sizes: d ln r0 / d ln L is undefined');
  var x = [], y = [], w = [], i;
  for (i = 0; i < rows.length; i++) {
    var o = rows[i].r0;
    if (o.kind !== 'value') return notEval('r0 at L = ' + rows[i].L + ' is ' + o.kind + ': kappa is fitted on values only');
    x.push(Math.log(rows[i].L)); y.push(Math.log(o.v)); w.push((o.v / o.se) * (o.v / o.se));
  }
  var sw = 0, sx = 0, sy = 0;
  for (i = 0; i < x.length; i++) { sw += w[i]; sx += w[i] * x[i]; sy += w[i] * y[i]; }
  var xw = sx / sw, yw = sy / sw, sxx = 0, sxy = 0;
  for (i = 0; i < x.length; i++) { sxx += w[i] * (x[i] - xw) * (x[i] - xw); sxy += w[i] * (x[i] - xw) * (y[i] - yw); }
  var k = sxy / sxx, se = 1 / Math.sqrt(sxx), z = PARAMS.z95.v;
  return { kind: 'value', v: k, lo: k - z * se, hi: k + z * se, se: se, method: 'wls', n: rows.length, intercept: yw - k * xw };
}
function scaleValue(o, f) { return o.kind === 'value' ? Object.assign({}, o, { v: o.v * f, lo: o.lo * f, hi: o.hi * f, se: o.se * f }) : o; }

/* Snapshots for family 4: a hot start equilibrated by Wolff until PARAMS.wolff_flips L^2 sites have flipped, then `count`
 * snapshots PARAMS.snap_flips L^2 flipped sites apart. */
function wolffSnapshots(L, T, count, rng) {
  var lat = isingLattice('square', L, T, rng), out = [];
  wolffFlips(lat, PARAMS.wolff_flips.v, rng);
  for (var k = 0; k < count; k++) { out.push(Int8Array.from(lat.s)); wolffFlips(lat, PARAMS.snap_flips.v, rng); }
  return out;
}
/* Live evolution (Play): `sweeps` Metropolis sweeps of CC.toy's Ising model from an equilibrated snapshot; sweeps + 1 frames. */
function metropolisFrames(L, T, sweeps, rng) {
  var lat = isingLattice('square', L, T, rng), M = CC.toy.models.ising, P = { T: T, h: 0 };
  wolffFlips(lat, PARAMS.wolff_flips.v, rng);
  var out = [Int8Array.from(lat.s)];
  for (var k = 0; k < sweeps; k++) { M.sweep(lat.s, lat.nb, lat.N, P, rng); out.push(Int8Array.from(lat.s)); }
  return out;
}
/* The D-null: field = eps + Phi, eps i.i.d. N(0, 1), Phi the circular (periodic) convolution of i.i.d. N(0, 1) with a Gaussian
 * kernel of width w = PARAMS.dnull.width_frac L, separable (rows then columns), divided by sum_d k(d)^2 so Var(Phi) = 1 exactly
 * (the separable 2D kernel's squared sum is (sum k^2)^2). Each call draws an independent field. */
function dNullKernel(L) {
  var w = PARAMS.dnull.v.width_frac * L, k = new Float64Array(L), ss = 0;
  for (var d = 0; d < L; d++) { var e = Math.min(d, L - d); k[d] = Math.exp(-e * e / (2 * w * w)); ss += k[d] * k[d]; }
  return { k: k, norm: ss };
}
function dNullField(L, rng, K) {
  var N = L * L, z = new Float64Array(N), a = new Float64Array(N), out = new Float64Array(N), x, y, d, i;
  K = K || dNullKernel(L);
  for (i = 0; i < N; i++) z[i] = gauss(rng);
  for (y = 0; y < L; y++) for (x = 0; x < L; x++) { var s = 0; for (d = 0; d < L; d++) s += K.k[d] * z[y * L + (x + d) % L]; a[y * L + x] = s; }
  for (y = 0; y < L; y++) for (x = 0; x < L; x++) { var t = 0; for (d = 0; d < L; d++) t += K.k[d] * a[((y + d) % L) * L + x]; out[y * L + x] = gauss(rng) + t / K.norm; }
  return out;
}
function dNullFrames(L, count, rng) { var K = dNullKernel(L), out = []; for (var k = 0; k < count; k++) out.push(dNullField(L, rng, K)); return out; }
/* P1 := <(s_i(t) - m_t)(s_i(t+1) - m_{t+1})> over sites and the consecutive frame pairs, each frame centred on its own mean;
 * blocked over the pairs (20 blocks). */
function p1Of(frames) {
  var n = Math.max(0, frames.length - 1), q = new Float64Array(n), t, i;
  for (t = 0; t < n; t++) {
    var A = frames[t], Bf = frames[t + 1], N = A.length, ma = 0, mb = 0, acc = 0;
    for (i = 0; i < N; i++) { ma += A[i]; mb += Bf[i]; }
    ma /= N; mb /= N;
    for (i = 0; i < N; i++) acc += (A[i] - ma) * (Bf[i] - mb);
    q[t] = acc / N;
  }
  return blockedMean(q);
}
/* The Cavagna panel: r0, c = r0/L and Moran I at each L of PARAMS.cavagna for one source, {model: 'ising', T} (Wolff snapshots)
 * or {model: 'dnull'} (independent D-null fields), and kappa over the sizes. One-shot. */
function cavagnaPanel(src, rng) {
  var P = PARAMS.cavagna.v, rows = P.L.map(function (L) {
    var snaps = src.model === 'dnull' ? dNullFrames(L, P.snaps, rng) : wolffSnapshots(L, src.T, P.snaps, rng), r0 = r0Of(snaps, L);
    return { model: 'L = ' + L, L: L, r0: r0, c: scaleValue(r0, 1 / L), moran: moranOf(snaps, L) };
  });
  return { kind: 'table', rows: rows, kappa: kappaOf(rows), source: src };
}

/* ================================================================ model F: response (family 6) */

/* Curie-Weiss parametrised by m, no root-finding: on the spontaneous branch T(m) = m / artanh(m), chi = 1/(T/(1 - m^2) - 1),
 * m swept on (0, 1); above T = 1, m = 0 and chi = 1/(T - 1), T swept on (1, T_hi]. An exact curve, ascending in T. */
function curieWeiss() {
  var P = PARAMS.cw.v, x = [], y = [], m = [], i;
  for (i = P.m_steps - 1; i >= 1; i--) { var mm = i / P.m_steps, T = mm / Math.atanh(mm); x.push(T); y.push(1 / (T / (1 - mm * mm) - 1)); m.push(mm); }
  for (i = 1; i <= P.T_steps; i++) { var Tu = 1 + i * (P.T_hi - 1) / P.T_steps; x.push(Tu); y.push(1 / (Tu - 1)); m.push(0); }
  return { kind: 'curve', x: x, y: y, lo: y.slice(), hi: y.slice(), m: m, method: 'exact' };
}
/* First-order Landau: f(m) = a m^2/2 - m^3/3 + m^4/4, a = T - 1; f'(m) = m (a - m + m^2). The ordered root
 * m+ = (1 + sqrt(1 - 4a))/2 has f'' = m+ - 2a (using m+^2 = m+ - a): a local minimum for a < 1/4 (at a = 1/4, f'' = 0: the
 * upper spinodal, T = 1.25); m = 0 has f'' = a: a local minimum for a > 0 (the lower spinodal, T = 1). f(m+) = 0 with
 * f'(m+) = 0 gives m+ = 2/3, a = 2/9 (coexistence, T = 11/9); f(m+) < 0 below it. */
var LANDAU = { a_spin: 1 / 4, a_coex: 2 / 9 };
function landauOrdered(a) { return (1 + Math.sqrt(1 - 4 * a)) / 2; }
/* chi_eq = 1/f'' at the global minimum: the ordered branch below coexistence (f'' = m+ - 2a), the disordered one above (f'' = a).
 * Both equal 2/9 at a = 2/9, so chi_eq is continuous with its cusp 4.5 there; only m jumps (2/3 -> 0). */
function landauChiEq(T) {
  var a = T - 1;
  if (a < LANDAU.a_coex) { var m = landauOrdered(a); return Object.assign(exact(1 / (m - 2 * a), 1), { m: m, branch: 'ordered' }); }
  return Object.assign(exact(1 / a, 1), { m: 0, branch: 'disordered' });
}
/* The metastable sweep: m_up follows the ordered local minimum while it exists (a < 1/4) and is 0 after; m_down stays on m = 0
 * while that is a local minimum (a > 0) and is on the ordered branch at and below a = 0. The value is m_up - m_down. */
function landauLoop(T) {
  var a = T - 1, up = a < LANDAU.a_spin ? landauOrdered(a) : 0, down = a > 0 ? 0 : landauOrdered(a);
  return Object.assign(exact(up - down, 1), { m_up: up, m_down: down });
}
/* A_h = integral over T in [1, 1.25] of (m_up - m_down) = integral_0^{1/4} (1 + sqrt(1 - 4a))/2 da
 *     = a_s/2 + (1 - (1 - 4 a_s)^{3/2})/12 at a_s = 1/4, = 1/8 + 1/12 = 5/24. Exact. */
function landauLoopArea() { var as = LANDAU.a_spin; return exact(as / 2 + (1 - Math.pow(1 - 4 * as, 1.5)) / 12, 1); }

/* Kinouchi and Copelli 2006, eq. (3), mean field, transcribed from the arXiv text (q-bio/0601037):
 *   F = (1 - (n - 1) F) [1 - (1 - sigma F / K)^K (1 - lambda(r))],  lambda(r) = 1 - exp(-r dt),
 * solved for the per-step stimulus probability as an explicit function of the stationary activity F:
 *   lambda(F) = 1 - [1 - F / (1 - (n - 1) F)] / (1 - sigma F / K)^K.
 * F_max = F(lambda = 1) = 1/n (the paper: F <= 1/n). F0 = the zero of the sampled lambda(F) on [0, 1/n) (the last sample with
 * lambda <= 0, interpolated to the next): lambda(0) = 0 and, for sigma <= 1, lambda > 0 on (0, 1/n), so F0 = 0 exactly there.
 * The paper defines the dynamic range on the stimulus RATE r: Delta = 10 log10(r_0.9 / r_0.1), r_x = -ln(1 - lambda_x)/dt
 * read at F_x = F0 + x (F_max - F0). */
function kcLambda(F, sigma, n, K) { return 1 - (1 - F / (1 - (n - 1) * F)) / Math.pow(1 - sigma * F / K, K); }
function kcSample(F0, Fmax, sigma, P, steps) {
  var F = new Float64Array(steps), h = new Float64Array(steps);
  for (var i = 0; i < steps; i++) { F[i] = F0 + (Fmax - F0) * i / steps; h[i] = kcLambda(F[i], sigma, P.n, P.K); }
  return { F: F, h: h };
}
function kcAt(S, pos) { var i = Math.floor(pos), f = pos - i; return S.h[i] + f * (S.h[i + 1] - S.h[i]); }
function kcResponse(sigma) {
  var P = PARAMS.kc.v, steps = PARAMS.kc_F_steps.v, Fmax = 1 / P.n, S0 = kcSample(0, Fmax, sigma, P, steps), j = 0, i;
  for (i = 0; i < steps; i++) if (S0.h[i] <= 0) j = i;
  var F0 = S0.F[j] + (S0.F[j + 1] - S0.F[j]) * (-S0.h[j]) / (S0.h[j + 1] - S0.h[j]);
  var S = kcSample(F0, Fmax, sigma, P, steps), r = Array.from(S.h, function (h) { return -Math.log1p(-h) / P.dt; });
  var h01 = kcAt(S, 0.1 * steps), h09 = kcAt(S, 0.9 * steps);
  return { kind: 'curve', x: r, y: Array.from(S.F), lo: Array.from(S.F), hi: Array.from(S.F), lambda: Array.from(S.h), F0: F0, Fmax: Fmax,
    r01: -Math.log1p(-h01) / P.dt, r09: -Math.log1p(-h09) / P.dt, sigma: sigma, method: 'exact' };
}
function kcDelta(sigma) {
  var R = kcResponse(sigma);
  return Object.assign(exact(10 * Math.log10(R.r09 / R.r01), 1), { F0: R.F0, Fmax: R.Fmax, r01: R.r01, r09: R.r09, sigma: sigma });
}
/* Delta(sigma) on PARAMS.kc.sigma_grid; its argmax carries the grid step as its interval (method 'grid-step'). */
function gridArgmax(x, y, step) {
  var b = 0; for (var i = 1; i < y.length; i++) if (y[i] > y[b]) b = i;
  return { kind: 'value', v: x[b], lo: x[b] - step, hi: x[b] + step, se: step / PARAMS.z95.v, method: 'grid-step', n: y.length, i: b };
}
function kcDynamicRange() {
  var G = PARAMS.kc.v.sigma_grid, xs = Array.from(gridOf(G)), D = xs.map(kcDelta), y = D.map(function (d) { return d.v; });
  return { kind: 'curve', x: xs, y: y, lo: y.slice(), hi: y.slice(), F0: D.map(function (d) { return d.F0; }), argmax: gridArgmax(xs, y, G[2]), method: 'exact' };
}

/* Fisher information of the finite-N Curie-Weiss magnetisation (Prokopenko et al. 2011): P_T(M) proportional to
 * binom(N, (N+M)/2) exp(M^2/(2NT)), M = -N, -N+2, ..., N. d_T ln P = -(M^2 - <M^2>_T)/(2 N T^2) exactly, so the summed
 * definition I = sum_M P (d_T ln P)^2 (the value) equals Var_T(M^2)/(4 N^2 T^4) (`closed`), = C_V/T^2 with E = -M^2/(2N). */
function fisherCW(T, N) {
  if (N === 0) return notEval('a Curie-Weiss model of zero spins has no magnetisation distribution (the coupling is M^2/2N)');
  var lf = new Float64Array(N + 1), lw = new Float64Array(N + 1), k, mx = -Infinity;
  for (k = 1; k <= N; k++) lf[k] = lf[k - 1] + Math.log(k);
  for (k = 0; k <= N; k++) { var M = 2 * k - N; lw[k] = lf[N] - lf[k] - lf[N - k] + M * M / (2 * N * T); mx = Math.max(mx, lw[k]); }
  var Z = 0, p = new Float64Array(N + 1);
  for (k = 0; k <= N; k++) { p[k] = Math.exp(lw[k] - mx); Z += p[k]; }
  var m2 = 0, m4 = 0;
  for (k = 0; k <= N; k++) { p[k] /= Z; var M2 = (2 * k - N) * (2 * k - N); m2 += p[k] * M2; m4 += p[k] * M2 * M2; }
  var I = 0;
  for (k = 0; k <= N; k++) { var g = -((2 * k - N) * (2 * k - N) - m2) / (2 * N * T * T); I += p[k] * g * g; }
  return Object.assign(exact(I, N), { closed: (m4 - m2 * m2) / (4 * N * N * T * T * T * T), mean_M2: m2 });
}
function fisherCurve(N) {
  var G = PARAMS.fisher.v.T_grid, xs = Array.from(gridOf(G)), y = xs.map(function (T) { return fisherCW(T, N).v; });
  return { kind: 'curve', x: xs, y: y, lo: y.slice(), hi: y.slice(), argmax: gridArgmax(xs, y, G[2]), N: N, method: 'exact' };
}

/* ================================================================ model G: the latent (SNM) model (family 7, generator G4) */

/* Schwab, Nemenman and Mehta 2014, the conditionally independent form: per sample a latent h ~ N(0, s_h^2) is drawn, then each
 * of the PARAMS.snm N units is 1 with probability 1/(1 + e^-h), independently. A sample is its code: bit k = unit k. */
function snmSample(sh, n, rng) {
  var N = PARAMS.snm.v.N, out = new Int32Array(n), i, k;
  for (i = 0; i < n; i++) {
    var p = 1 / (1 + Math.exp(-sh * gauss(rng))), c = 0;
    for (k = 0; k < N; k++) c |= (rng() < p ? 1 : 0) << k;
    out[i] = c;
  }
  return out;
}
/* G4's activity channel: A_t = the number of active units in sample t (i.i.d. in t). */
function snmActivity(codes) {
  var out = new Float64Array(codes.length);
  for (var i = 0; i < codes.length; i++) { var c = codes[i], b = 0; while (c) { b += c & 1; c >>>= 1; } out[i] = b; }
  return out;
}
/* Pattern frequencies, largest first, the R largest (R = Infinity: all): one numeric sort and a run count. */
function patternFreqs(codes, R) {
  var a = Int32Array.from(codes).sort(), runs = [], i = 0;
  while (i < a.length) { var j = i; while (j < a.length && a[j] === a[i]) j++; runs.push(j - i); i = j; }
  runs.sort(function (p, q) { return q - p; });
  return runs.slice(0, R);
}
/* The rank-frequency slope: least squares of ln(frequency) on ln(rank) over ranks 1..m. */
function zipfPoint(f) {
  var xs = f.map(function (_, r) { return Math.log(r + 1); }), ys = f.map(function (c) { return Math.log(c); });
  return olsSlope(xs, ys).slope;
}
/* F7: the rank-frequency slope over ranks 1..PARAMS.snm.ranks (all ranks that exist when fewer patterns are distinct), with its
 * interval by an ordinary bootstrap of the sample list (B resamples; percentile interval, method 'bootstrap-pct'; se = the
 * resamples' sd). Defined from three distinct patterns (a least-squares slope with a residual). */
function zipfSlope(codes, B, rng) {
  var n = codes.length, R = PARAMS.snm.v.ranks;
  if (n === 0) return notEval('no samples: the rank-frequency list is empty');
  var f = patternFreqs(codes, R);
  if (f.length < 3) return notEval('fewer than three distinct patterns: the slope over ranks has no residual');
  var v = zipfPoint(f), buf = new Int32Array(n), list = [];
  for (var b = 0; b < B; b++) {
    for (var i = 0; i < n; i++) buf[i] = codes[(rng() * n) | 0];
    var g = patternFreqs(buf, R);
    if (g.length >= 3) list.push(zipfPoint(g));
  }
  if (list.length < 2) return notEval('fewer than two resamples gave a slope: the bootstrap spread is undefined');
  var a = list.slice().sort(function (p, q) { return p - q; }), al = (1 - PARAMS.ci_level.v) / 2, m = meanOf(list), ss = 0;
  for (var k = 0; k < list.length; k++) ss += (list[k] - m) * (list[k] - m);
  return { kind: 'value', v: v, lo: rank(a, al), hi: rank(a, 1 - al), se: Math.sqrt(ss / (list.length - 1)), method: 'bootstrap-pct', n: n,
    B: B, n_undefined: B - list.length, ranks: f.length, freqs: f };
}
/* The "specific heat" of the empirical distribution (Mora and Bialek 2011): E = -ln p-hat(x) over the observed patterns,
 * p_T proportional to p-hat^(1/T), c(T) = Var_T(E)/T^2 on PARAMS.snm.Tf_grid; its argmax carries the grid step (method
 * 'grid-step'). Defined from two distinct patterns: on one pattern E is constant, c(T) = 0 at every T and its argmax is no point. */
function specificHeat(codes) {
  var n = codes.length;
  if (n === 0) return notEval('no samples: the empirical distribution is empty');
  var f = patternFreqs(codes, Infinity);
  if (f.length < 2) return notEval('one distinct pattern: E = -ln p-hat is constant, so c(T_f) = 0 everywhere and has no peak');
  var E = f.map(function (c) { return -Math.log(c / n); }), G = PARAMS.snm.v.Tf_grid, xs = Array.from(gridOf(G));
  var y = xs.map(function (T) {
    var mx = -Infinity, Z = 0, m1 = 0, v = 0, k, w = new Float64Array(E.length);
    for (k = 0; k < E.length; k++) mx = Math.max(mx, -E[k] / T);
    for (k = 0; k < E.length; k++) { w[k] = Math.exp(-E[k] / T - mx); Z += w[k]; m1 += w[k] * E[k]; }
    m1 /= Z;
    for (k = 0; k < E.length; k++) v += w[k] * (E[k] - m1) * (E[k] - m1);   /* two-pass: a sum of squares, >= 0 by construction */
    return v / Z / (T * T);
  });
  return { kind: 'curve', x: xs, y: y, lo: y.slice(), hi: y.slice(), argmax: gridArgmax(xs, y, G[2]), distinct: f.length, method: 'exact' };
}
/* F7 on a field: non-overlapping PARAMS.window x PARAMS.window blocks of every snapshot, each binarised by the field's declared
 * alphabet (pm1: (s + 1)/2, its own two values; height: h >= PARAMS.height_bin), read as a code (bit k = cell k of the block). */
var BINARISE = {
  pm1: function (s) { return (s + 1) >> 1; },
  height: function (s) { return s >= PARAMS.height_bin.v ? 1 : 0; }
};
function fieldPatterns(sets, alphabet) {
  var w = PARAMS.window.v, bin = BINARISE[alphabet], out = [];
  sets.forEach(function (set) {
    var L = set.L, nb = Math.floor(L / w);
    set.snaps.forEach(function (s) {
      for (var by = 0; by < nb; by++) for (var bx = 0; bx < nb; bx++) {
        var c = 0, k = 0;
        for (var y = 0; y < w; y++) for (var x = 0; x < w; x++) c |= bin(s[(by * w + y) * L + bx * w + x]) << k++;
        out.push(c);
      }
    });
  });
  return Int32Array.from(out);
}

/* ================================================================ model I: the BTW sandpile (family 2's panel, generator G9) */

/* Bak, Tang and Wiesenfeld 1987 on an L x L box with open boundaries: a grain is added at a uniformly chosen site; every site at
 * height >= PARAMS.btw.threshold topples, all of them at once in each parallel sub-step, sending one grain to each of its four
 * neighbours; a grain sent across the boundary leaves the box. Bulk dissipation eps (model I's one parameter): each grain a
 * toppling sends to a neighbour inside the box is lost with probability eps, independently, so the grains delivered by a
 * toppling are Binomial(4, 1 - eps) in law; at eps = 0 every grain is delivered and no random number is drawn (rng() < 0 is
 * never true, so the draw is skipped without changing the law). Dhar's convention (Dhar 1990): one avalanche = one added grain,
 * its size S = the topplings it causes (S = 0 when the grain topples nothing) and its duration D = its sub-steps. */
function btwLattice(L) {
  var N = L * L;
  return { L: L, N: N, h: new Int32Array(N), cur: new Int32Array(N), nxt: new Int32Array(N), mark: new Int32Array(N), stamp: 0, D: 0 };
}
/* Add one grain at site i and relax it. Returns S and leaves D in lat.D; `rec` (an array, or null) receives each sub-step's
 * topplings. The active set is exact: a site joins the next sub-step's list when a grain or its own toppling leaves it at or
 * above the threshold (marked once per sub-step), and the list is filtered to the sites still unstable when the sub-step
 * begins, so each site unstable at the start of a sub-step topples exactly once in it. */
function btwAdd(lat, i, eps, rng, rec) {
  var h = lat.h, L = lat.L, cur = lat.cur, nxt = lat.nxt, mark = lat.mark, th = PARAMS.btw.v.threshold, S = 0, D = 0, nc = 0;
  h[i]++;
  cur[0] = i; nc = h[i] >= th ? 1 : 0;
  while (nc > 0) {
    var st = ++lat.stamp, nn = 0, a, j, k, x;
    for (a = 0; a < nc; a++) {
      j = cur[a]; h[j] -= th; x = j % L;
      if (x > 0 && !(eps > 0 && rng() < eps)) { k = j - 1; if (++h[k] >= th && mark[k] !== st) { mark[k] = st; nxt[nn++] = k; } }
      if (x < L - 1 && !(eps > 0 && rng() < eps)) { k = j + 1; if (++h[k] >= th && mark[k] !== st) { mark[k] = st; nxt[nn++] = k; } }
      if (j >= L && !(eps > 0 && rng() < eps)) { k = j - L; if (++h[k] >= th && mark[k] !== st) { mark[k] = st; nxt[nn++] = k; } }
      if (j < lat.N - L && !(eps > 0 && rng() < eps)) { k = j + L; if (++h[k] >= th && mark[k] !== st) { mark[k] = st; nxt[nn++] = k; } }
      if (h[j] >= th && mark[j] !== st) { mark[j] = st; nxt[nn++] = j; }
    }
    S += nc; D++;
    if (rec) rec.push(nc);
    nc = 0;
    for (a = 0; a < nn; a++) if (h[nxt[a]] >= th) cur[nc++] = nxt[a];
  }
  lat.D = D;
  return S;
}
/* One sandpile run at side L and dissipation eps (§1.4 I): burn-in PARAMS.btw.burn_per_site L^2 grains, then the channels in
 * order: `grains` measured grains (events {S, D}, S = 0 included; A_t = each grain's sub-step topplings followed by one zero),
 * `snaps` height snapshots PARAMS.snap_grains L^2 grains apart (alphabet 'height'), then PARAMS.p1_pairs + 1 frames one grain
 * apart (the sandpile's step for P1). opt may set burn, grains, snaps and p1_pairs (the self-test's test 16 reads events only). */
function btwRun(L, eps, rng, opt) {
  var B = PARAMS.btw.v, o = opt || {}, lat = btwLattice(L), N = lat.N, g, k;
  var burn = o.burn === undefined ? B.burn_per_site * N : o.burn, n = o.grains === undefined ? B.grains : o.grains;
  var nsnap = o.snaps === undefined ? B.snaps : o.snaps, np1 = o.p1_pairs === undefined ? PARAMS.p1_pairs.v : o.p1_pairs, gap = PARAMS.snap_grains.v * N;
  var drop = function (rec) { return btwAdd(lat, (rng() * N) | 0, eps, rng, rec); };
  for (g = 0; g < burn; g++) drop(null);
  var events = new Array(n), At = [];
  for (g = 0; g < n; g++) { var S = drop(At); events[g] = { kind: 'event', S: S, D: lat.D }; At.push(0); }
  var snaps = [], frames = [];
  for (k = 0; k < nsnap; k++) { if (k > 0) for (g = 0; g < gap; g++) drop(null); snaps.push(Uint8Array.from(lat.h)); }
  for (k = 0; k <= np1 && np1 > 0; k++) { if (k > 0) drop(null); frames.push(Uint8Array.from(lat.h)); }
  return { L: L, eps: eps, burn: burn, events: events, At: Float64Array.from(At), snaps: snaps, p1frames: frames, alphabet: 'height' };
}
/* Test 16's estimator, in Dhar's convention: the mean number of topplings per added grain over every grain (S = 0 counted),
 * blocked (20 blocks); beside it the fraction of S = 0 grains and the mean over S > 0, so a convention slip is visible. */
function btwMeanSize(events) {
  var xs = new Float64Array(events.length), z = 0, pos = 0, sp = 0;
  for (var i = 0; i < events.length; i++) { var s = events[i].S; xs[i] = s; z += s === 0 ? 1 : 0; pos += s > 0 ? 1 : 0; sp += s; }
  var V = blockedMean(xs);
  return V.kind === 'value' ? Object.assign(V, { zero_frac: z / events.length, mean_pos: pos > 0 ? sp / pos : notEval('no grain toppled') }) : V;
}
/* Dhar 1990, exact: <s> = the mean row sum of Delta^-1, Delta = 4 I - A_open on the L x L box, i.e. the mean of x with
 * Delta x = 1. Delta is symmetric positive definite with bandwidth L in the row-major order, so Gaussian elimination without
 * pivoting stays inside the band: finite, O(L^4) operations (1.7 10^7 at L = 64), no iteration. */
function dharMeanSize(L) {
  var N = L * L;
  if (N === 0) return notEval('an empty box has no toppling matrix');
  var w = L, W = 2 * w + 1, A = new Float64Array(N * W), b = new Float64Array(N), x = new Float64Array(N), i, j, k;
  for (i = 0; i < N; i++) {
    var c = i % L; b[i] = 1; A[i * W + w] = PARAMS.btw.v.threshold;
    if (c > 0) A[i * W + w - 1] = -1;
    if (c < L - 1) A[i * W + w + 1] = -1;
    if (i >= L) A[i * W] = -1;
    if (i < N - L) A[i * W + 2 * w] = -1;
  }
  for (k = 0; k < N; k++) {
    var piv = A[k * W + w], top = Math.min(k + w, N - 1);
    for (i = k + 1; i <= top; i++) {
      var f = A[i * W + k - i + w] / piv;
      for (j = k; j <= top; j++) A[i * W + j - i + w] -= f * A[k * W + j - k + w];
      b[i] -= f * b[k];
    }
  }
  for (i = N - 1; i >= 0; i--) { var s = b[i], tp = Math.min(i + w, N - 1); for (j = i + 1; j <= tp; j++) s -= A[i * W + j - i + w] * x[j]; x[i] = s / A[i * W + w]; }
  return Object.assign(exact(meanOf(x), N), { L: L });
}
/* s_c: the size at which the complementary CDF Fbar(s) = #(S >= s)/n of the event list first falls below PARAMS.ccdf_level,
 * by linear interpolation in ln s between the two distinct sizes that bracket the crossing. A censored event enters at its
 * size_ge (a lower bound, counted). Undefined when the CCDF never falls below the level (fewer than 1/level events) or when
 * the bracket's lower size is 0 (ln 0). */
function scPoint(sizes) {
  var q = PARAMS.ccdf_level.v, a = Float64Array.from(sizes).sort(), n = a.length, i = 0, prevS = -1, prevF = 1;
  while (i < n) {
    var s = a[i], F = (n - i) / n;
    if (F < q) return prevS > 0 ? Math.exp(Math.log(prevS) + (Math.log(s) - Math.log(prevS)) * (prevF - q) / (prevF - F)) : null;
    prevS = s; prevF = F;
    while (i < n && a[i] === s) i++;
  }
  return null;
}
function scOf(events, B, rng) {
  var n = events.length, cens = 0, sizes = new Float64Array(n), i;
  if (n === 0) return notEval('no events: the complementary CDF is empty');
  for (i = 0; i < n; i++) { var e = events[i]; cens += e.kind === 'censored' ? 1 : 0; sizes[i] = e.kind === 'censored' ? e.size_ge : e.S; }
  var v = scPoint(sizes);
  if (v === null) return notEval('the CCDF does not cross ' + PARAMS.ccdf_level.v + ' between two positive sizes');
  var buf = new Float64Array(n), list = [];
  for (var b = 0; b < B; b++) { for (i = 0; i < n; i++) buf[i] = sizes[(rng() * n) | 0]; var r = scPoint(buf); if (r !== null) list.push(r); }
  if (list.length < 2) return notEval('fewer than two resamples gave s_c: the bootstrap spread is undefined');
  var a = list.slice().sort(function (p, q) { return p - q; }), al = (1 - PARAMS.ci_level.v) / 2, m = meanOf(list), ss = 0;
  for (i = 0; i < list.length; i++) ss += (list[i] - m) * (list[i] - m);
  return { kind: 'value', v: v, lo: rank(a, al), hi: rank(a, 1 - al), se: Math.sqrt(ss / (list.length - 1)), method: 'bootstrap-pct', n: n, B: B, n_undefined: B - list.length, censored: cens };
}
/* D_s = d ln s_c / d ln L by weighted least squares over the sizes, weights (s_c/se)^2 (the se of ln s_c propagated), slope se
 * 1/sqrt(sum w (x - x_w)^2); interval D_s +- z95 se (method 'wls'). Fitted on values only. */
function dsOf(rows) {
  if (rows.length < 2) return notEval('fewer than two sizes: d ln s_c / d ln L is undefined');
  var x = [], y = [], w = [], i;
  for (i = 0; i < rows.length; i++) {
    var o = rows[i].sc;
    if (o.kind !== 'value') return notEval('s_c at L = ' + rows[i].L + ' is ' + o.kind + ': D_s is fitted on values only');
    if (o.se === 0) return notEval('s_c at L = ' + rows[i].L + ' has se 0: its weight is undefined');
    x.push(Math.log(rows[i].L)); y.push(Math.log(o.v)); w.push((o.v / o.se) * (o.v / o.se));
  }
  var sw = 0, sx = 0, sy = 0;
  for (i = 0; i < x.length; i++) { sw += w[i]; sx += w[i] * x[i]; sy += w[i] * y[i]; }
  var xw = sx / sw, yw = sy / sw, sxx = 0, sxy = 0;
  for (i = 0; i < x.length; i++) { sxx += w[i] * (x[i] - xw) * (x[i] - xw); sxy += w[i] * (x[i] - xw) * (y[i] - yw); }
  if (sxx === 0) return notEval('one box size repeated: the regressor is constant');
  var k = sxy / sxx, se = 1 / Math.sqrt(sxx), z = PARAMS.z95.v;
  return { kind: 'value', v: k, lo: k - z * se, hi: k + z * se, se: se, method: 'wls', n: rows.length, intercept: yw - k * xw };
}
/* F2 at four sizes (§1.9, Auditor ruling on dry run 6): the deficit delta(L) = 1 - sigma-hat(L) fitted by the declared model
 * delta(L) = dinf + a L^-gamma, weights 1/se(sigma-hat(L))^2, on PARAMS.dinf_grid; a is linear and closed-form at each
 * (dinf, gamma); chi^2 profiled over gamma at each dinf; dinf's interval = the profile set {dinf : min_gamma chi^2 <= chi^2_min
 * + dchi2}, and sigma_inf = 1 - dinf with interval [1 - dinf_hi, 1 - dinf_lo] (method 'profile-dchi2', se = width/(2 z95)).
 * `edge` when the set reaches a dinf grid end, or when the minimising gamma at any dinf in the set is a gamma grid end (the
 * boundary exponent is not identified at these sizes, so neither is dinf). Never a retry, never a wider grid. Defined from four
 * sizes: the model has three parameters, so fewer sizes leave no degree of freedom for chi^2. */
function extrapolateSigma(rows) {
  if (rows.length < 4) return notEval('fewer than four sizes: three parameters (dinf, a, gamma) leave no degree of freedom');
  var Ls = [], dl = [], w = [], i;
  for (i = 0; i < rows.length; i++) {
    var o = rows[i].sigma;
    if (o.kind !== 'value') return notEval('sigma-hat at L = ' + rows[i].L + ' is ' + o.kind + ': the fit takes values only');
    if (o.se === 0) return notEval('sigma-hat at L = ' + rows[i].L + ' has se 0: its weight is undefined');
    Ls.push(rows[i].L); dl.push(1 - o.v); w.push(1 / (o.se * o.se));
  }
  var G = PARAMS.dinf_grid.v, D = gridOf(G.dinf), Gm = gridOf(G.gamma), m = Ls.length, nG = Gm.length, nD = D.length;
  var P = new Float64Array(nG * m), Sww = new Float64Array(nG), g, d, l;
  for (g = 0; g < nG; g++) for (l = 0; l < m; l++) { P[g * m + l] = Math.pow(Ls[l], -Gm[g]); Sww[g] += w[l] * P[g * m + l] * P[g * m + l]; }
  var prof = new Float64Array(nD), gh = new Int32Array(nD), ah = new Float64Array(nD);
  for (d = 0; d < nD; d++) {
    var best = Infinity, bg = 0, ba = 0;
    for (g = 0; g < nG; g++) {
      var num = 0; for (l = 0; l < m; l++) num += w[l] * (dl[l] - D[d]) * P[g * m + l];
      var a = num / Sww[g], c2 = 0;
      for (l = 0; l < m; l++) { var r = dl[l] - D[d] - a * P[g * m + l]; c2 += w[l] * r * r; }
      if (c2 < best) { best = c2; bg = g; ba = a; }
    }
    prof[d] = best; gh[d] = bg; ah[d] = ba;
  }
  var dh = 0; for (d = 1; d < nD; d++) if (prof[d] < prof[dh]) dh = d;
  var lim = prof[dh] + G.dchi2, lo = -1, hi = -1, gEdge = -1;
  for (d = 0; d < nD; d++) if (prof[d] <= lim) { lo = lo < 0 ? d : lo; hi = d; gEdge = gEdge < 0 && (gh[d] === 0 || gh[d] === nG - 1) ? d : gEdge; }
  var diag = { dinf: D[dh], dinf_set: [D[lo], D[hi]], gamma_hat: Gm[gh[dh]], a: ah[dh], chi2_min: prof[dh], sizes: Ls.slice() };
  if (lo === 0 || hi === nD - 1) return Object.assign(edge('dinf', lo === 0 ? D[0] : D[nD - 1]), diag);
  if (gEdge >= 0) return Object.assign(edge('gamma', Gm[gh[gEdge]]), diag, { at_dinf: D[gEdge] });
  var v = 1 - D[dh], sLo = 1 - D[hi], sHi = 1 - D[lo];
  return Object.assign({ kind: 'value', v: v, lo: sLo, hi: sHi, se: (sHi - sLo) / (2 * PARAMS.z95.v), method: 'profile-dchi2', n: m }, diag);
}

/* ================================================================ G5's time series and the hysteresis statistic (§1.4 F, §1.9) */

/* G5: overdamped Langevin in the first-order Landau free energy, dm = -f'(m) dt + s dW, f'(m) = m (a - m + m^2), a = T - 1, by
 * Euler-Maruyama at PARAMS.g5.dt, T ramped linearly from T0 to T1 over n steps, started at the ordered minimum of T0. */
function landauLangevin(rng) {
  var P = PARAMS.g5.v, n = P.n_steps, sq = Math.sqrt(P.dt), m = landauOrdered(P.T0 - 1), Ts = new Float64Array(n), ms = new Float64Array(n);
  for (var k = 0; k < n; k++) {
    var T = P.T0 + (P.T1 - P.T0) * k / (n - 1), a = T - 1;
    Ts[k] = T; ms[k] = m;
    m = m - m * (a - m + m * m) * P.dt + P.s * sq * gauss(rng);
  }
  return { kind: 'curve', x: Array.from(Ts), y: Array.from(ms), lo: [], hi: [], T_op: P.T_op };
}
/* A mean over independent repetitions with its t interval (method 't-reps'): v +- t_{0.975, n-1} se, se = sd/sqrt(n), t from
 * the declared table PARAMS.t975 (df 1..19, so n = 2..20). PARAMS.t975.v[k] holds df k + 1, so n repetitions read v[n - 2]
 * (Ruling A10: the index was v[n - 1], i.e. df n, until P3b). */
function tValue(list) {
  var n = list.length;
  if (n < 2) return notEval('fewer than two repetitions: the spread is undefined');
  var t = PARAMS.t975.v[n - 2];
  if (t === undefined) return notEval('no declared t quantile at ' + (n - 1) + ' degrees of freedom');
  var m = meanOf(list), ss = 0; for (var i = 0; i < n; i++) ss += (list[i] - m) * (list[i] - m);
  var se = Math.sqrt(ss / (n - 1) / n);
  return { kind: 'value', v: m, lo: m - t * se, hi: m + t * se, se: se, method: 't-reps', n: n, reps: list.slice() };
}
/* The hysteresis statistic of a sweep channel (§1.9): per repetition the signed loop area A_h = sum_T (<|m|>_up - <|m|>_down) dT
 * and the peak distance d = |T_op - argmax_T chi(T)|, chi the up-and-down average; each over the repetitions with its t
 * interval. A table: rows A_h and d, beside it Ah and d themselves. */
function hysteresisOf(reps, Top) {
  if (reps.length < 2) return notEval('fewer than two sweep repetitions: the spread of A_h and d is undefined');
  var Ah = [], dd = [];
  reps.forEach(function (r) {
    var A = 0, b = 0, best = -Infinity, k, dT = r.T.length > 1 ? r.T[1] - r.T[0] : 0;
    for (k = 0; k < r.T.length; k++) { A += (r.up.absm[k] - r.down.absm[k]) * dT; var c = (r.up.chi[k] + r.down.chi[k]) / 2; if (c > best) { best = c; b = k; } }
    Ah.push(A); dd.push(Math.abs(Top - r.T[b]));
  });
  var a = tValue(Ah), d = tValue(dd);
  return { kind: 'table', rows: [{ model: 'loop area A_h', params: a }, { model: 'peak distance d', params: d }], Ah: a, d: d, T_op: Top };
}
/* G5's sweep channel is the exact Landau loop over T in [1, 1.25]: A_h = 5/24 and d = |T_op - argmax chi_eq|, argmax chi_eq =
 * 1 + a_coex = 11/9 (the cusp, landauChiEq), both exact (lo = hi). */
function landauHysteresis(Top) {
  var A = landauLoopArea(), d = exact(Math.abs(Top - (1 + LANDAU.a_coex)), 1);
  return { kind: 'table', rows: [{ model: 'loop area A_h', params: A }, { model: 'peak distance d', params: d }], Ah: A, d: d, T_op: Top };
}

/* ================================================================ G7 / G8: the Ising channels (precomputed) */

/* m_t per Metropolis sweep (CC.toy's sweep) of an L x L lattice at T, after the Wolff equilibration rule: n values of M/N. */
function isingSweepSeries(L, T, n, rng) {
  var lat = isingLattice('square', L, T, rng), M = CC.toy.models.ising, P = { T: T, h: 0 }, out = new Float64Array(n), s = lat.s, N = lat.N;
  wolffFlips(lat, PARAMS.wolff_flips.v, rng);
  for (var k = 0; k < n; k++) { M.sweep(s, lat.nb, N, P, rng); var m = 0; for (var i = 0; i < N; i++) m += s[i]; out[k] = m / N; }
  return out;
}
/* One sweep repetition (§1.9 G7): T on PARAMS.ising_cap.sweep_T up, then down, continuing from the previous state, each point
 * PARAMS.ising_cap.per_T Metropolis sweeps of which the first `discard` are dropped; <|m|> and chi = (N/T)(<m^2> - <|m|>^2)
 * recorded per point. The lattice starts hot and is equilibrated at the first T by the Wolff rule. */
function isingSweepRep(L, rng) {
  var C = PARAMS.ising_cap.v, Ts = Array.from(gridOf(C.sweep_T)), lat = isingLattice('square', L, Ts[0], rng), M = CC.toy.models.ising, s = lat.s, N = lat.N;
  wolffFlips(lat, PARAMS.wolff_flips.v, rng);
  var leg = function (order) {
    var absm = new Array(Ts.length), chi = new Array(Ts.length);
    order.forEach(function (k) {
      var T = Ts[k], P = { T: T, h: 0 }, a1 = 0, a2 = 0, cnt = 0;
      for (var q = 0; q < C.per_T; q++) {
        M.sweep(s, lat.nb, N, P, rng);
        if (q >= C.discard) { var m = 0; for (var i = 0; i < N; i++) m += s[i]; m = Math.abs(m) / N; a1 += m; a2 += m * m; cnt++; }
      }
      absm[k] = a1 / cnt; chi[k] = N / T * (a2 / cnt - (a1 / cnt) * (a1 / cnt));
    });
    return { absm: absm, chi: chi };
  };
  var idx = Ts.map(function (_, k) { return k; }), up = leg(idx), down = leg(idx.slice().reverse());
  return { T: Ts, up: up, down: down };
}
/* The sizes channel (as the FSS one-shot): the Binder cumulant at T on each L of PARAMS.fss_L by Wolff (PARAMS.fss_clusters),
 * and Delta U = U(L_max) - U(L_min) with se sqrt(se_max^2 + se_min^2) (method 'blocking', the two runs independent). */
function isingSizes(T, rng) {
  var Cl = PARAMS.fss_clusters.v, Ls = PARAMS.fss_L.v, rows = Ls.map(function (L) { return { L: L, U: isingMomentsOf(wolffSeries('square', L, T, Cl.burn, Cl.measure, rng), L * L, T) }; });
  var a = rows[0].U, b = rows[rows.length - 1].U, z = PARAMS.z95.v;
  var dU = a.kind === 'value' && b.kind === 'value'
    ? (function () { var v = b.v - a.v, se = Math.sqrt(a.se * a.se + b.se * b.se); return { kind: 'value', v: v, lo: v - z * se, hi: v + z * se, se: se, method: 'blocking', n: 2 }; })()
    : notEval('U undefined at an end size');
  return { kind: 'table', rows: rows.map(function (r) { return { model: 'L = ' + r.L, L: r.L, params: r.U }; }), dU: dU, T: T };
}
/* The field channel for G7/G8: 60 Wolff snapshots at each L of PARAMS.ising_cap.field_L (spacing snap_flips), and the P1 frames:
 * PARAMS.ising_cap.p1_sweeps Metropolis sweeps at L = PARAMS.ising_cap.L. */
function isingBundle(T, rng) {
  var C = PARAMS.ising_cap.v, reps = [];
  var At = isingSweepSeries(C.L, T, C.n_steps, rng);
  for (var r = 0; r < PARAMS.sweep_reps.v; r++) reps.push(isingSweepRep(C.L, rng));
  var sizes = isingSizes(T, rng);
  var field = C.field_L.map(function (L) { return { L: L, snaps: wolffSnapshots(L, T, PARAMS.cavagna.v.snaps, rng) }; });
  var p1frames = metropolisFrames(C.L, T, C.p1_sweeps, rng);
  return { T_op: T, At: At, sweep: { reps: reps }, sizes: { kind: 'ising', table: sizes }, field: { sets: field, p1frames: p1frames, alphabet: 'pm1', p1_L: C.L } };
}
/* G9's bundle (and the extrapolation panel's dissipative series at eps): a btwRun at every L of PARAMS.btw.L; F1, F3 and F8 read
 * the single-size channels at PARAMS.btw.single_L, F2 and F5 the four sizes, F4 kappa over the four and P1 at single_L. */
function btwBundle(eps, rng) {
  var B = PARAMS.btw.v, runs = B.L.map(function (L) { return btwRun(L, eps, rng); }), one = runs[B.L.indexOf(B.single_L)];
  return { eps: eps, runs: runs, events: one.events, At: one.At,
    At_sizes: runs.map(function (r) { return { L: r.L, At: r.At }; }),
    sizes: { kind: 'events', sets: runs.map(function (r) { return { L: r.L, events: r.events }; }) },
    field: { sets: runs.map(function (r) { return { L: r.L, snaps: r.snaps }; }), p1frames: one.p1frames, alphabet: 'height', p1_L: B.single_L } };
}

/* ================================================================ the capstone (§1.9): generators, witnesses, the rule, the rubric */

var NULLS = ['subcritical', 'log-normal', 'latent variable', 'first-order', 'driver drift', 'far from critical'];
var WITNESSES = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8'];
var OUTCOMES = ['TO', 'AMB', 'AWAY', 'N/A'];
/* What a TO on each witness rules out (§1.9's mapping); F7 and F8 never return TO. */
var DISCRIMINATES = {
  F1: ['subcritical', 'log-normal'], F2: ['subcritical', 'latent variable', 'far from critical'], F3: ['far from critical', 'driver drift'],
  F4: ['latent variable', 'far from critical'], F5: ['subcritical', 'far from critical', 'first-order'], F6: ['first-order', 'far from critical'], F7: [], F8: []
};
/* What each witness asks (§1.9: "F3 tests approach, not state"): whether a system sits at its edge, or whether it is approaching
 * one. Ruling A16: an AWAY counts against a conviction only from a witness that asks about the state and can answer TO; AGAINST
 * is derived from ASKS and the rule rows below, never set by hand. */
var ASKS = { F1: 'state', F2: 'state', F3: 'approach', F4: 'state', F5: 'state', F6: 'state', F7: 'state', F8: 'state' };
var GENERATORS = {
  G1: { truth: 'poised-or-SOC', own_null: null, live: false, knob: 'poised: held near sigma = 1 (set to 0.99)' },
  G2: { truth: 'not', own_null: 'subcritical', live: false },
  G3: { truth: 'not', own_null: 'log-normal', live: false },
  G4: { truth: 'not', own_null: 'latent variable', live: false },
  G5: { truth: 'not', own_null: 'first-order', live: false },
  G6: { truth: 'not', own_null: 'driver drift', live: false },
  G7: { truth: 'poised-or-SOC', own_null: null, live: false, knob: 'poised: T set to T_c' },
  G8: { truth: 'not', own_null: 'far from critical', live: false },
  G9: { truth: 'poised-or-SOC', own_null: null, live: false, knob: 'self-organised: no knob was set' }
};
/* The bundle of channels a generator emits (§1.9's table); a channel it does not emit is absent, and its witness is N/A. */
function generate(id, rng) {
  var C = PARAMS.capstone.v, A = PARAMS.gw_n.v;
  var make = {
    G1: function () { return { At: activity(C.sigma_G1, C.h, C.n_steps, C.burn, rng), events: gwSample(C.sigma_G1, A, rng) }; },
    G2: function () { return { At: activity(C.sigma_G2, C.h, C.n_steps, C.burn, rng), events: gwSample(C.sigma_G2, A, rng) }; },
    G3: function () { return { events: lognormalSample(A, rng) }; },
    G4: function () { var x = snmSample(PARAMS.snm.v.s_broad, PARAMS.snm.v.n, rng); return { patterns: x, At: snmActivity(x) }; },
    G5: function () { var c = landauLangevin(rng); return { At: Float64Array.from(c.y), sweep: { exact: 'landau' }, T_op: c.T_op }; },
    G6: function () { return { At: Float64Array.from(modelC('ou', {}, rng).y) }; },
    G7: function () { return isingBundle(ISING_TC, rng); },
    G8: function () { return isingBundle(C.hot * ISING_TC, rng); },
    G9: function () { return btwBundle(0, rng); }
  };
  return Object.assign({ id: id }, make[id]());
}
var NA = { kind: 'not-applicable' };
/* The witnesses' inputs (the estimates the rule reads), each from its declared channel; a missing channel is not-applicable. */
var WITNESS_INPUTS = {
  F1: function (b) {
    if (!b.events) return NA;
    var f = fitAvalanches(b.events);
    return f.kind === 'table' ? { tau: f.tau, ln: f.rows[1].params.kind === 'edge' ? f.rows[1].params : f.rows[1], geo: f.rows[2], fit: f } : { tau: f };
  },
  F2: function (b, rng) {
    if (b.At_sizes) {
      var rows = b.At_sizes.map(function (s) { return { L: s.L, sigma: mr(s.At, rng) }; });
      return { sigma_inf: extrapolateSigma(rows), per_L: rows };
    }
    return b.At ? { sigma: mr(b.At, rng) } : NA;
  },
  F3: function (b, rng) {
    if (!b.At) return NA;
    var t = ewsTrends(b.At, rng);
    return t.kind === 'table' ? { p_ar1: t.rows[0].p, p_var: t.rows[1].p, trends: t } : { p_ar1: t, p_var: t };
  },
  F4: function (b) {
    if (!b.field) return NA;
    var rows = b.field.sets.map(function (s) { return { L: s.L, r0: r0Of(s.snaps, s.L) }; });
    return { kappa: kappaOf(rows), p1: p1Of(b.field.p1frames), r0: rows };
  },
  F5: function (b, rng) {
    if (!b.sizes) return NA;
    if (b.sizes.kind === 'ising') return { dU: b.sizes.table.dU, U: b.sizes.table };
    var rows = b.sizes.sets.map(function (s) { return { L: s.L, sc: scOf(s.events, PARAMS.boot_events_B.v, rng) }; });
    return { Ds: dsOf(rows), sc: rows };
  },
  F6: function (b) {
    if (!b.sweep) return NA;
    var H = b.sweep.exact === 'landau' ? landauHysteresis(b.T_op) : hysteresisOf(b.sweep.reps, b.T_op);
    return { Ah: H.Ah, d: H.d };
  },
  F7: function (b, rng) {
    var B = PARAMS.zipf_B.v.node;
    if (b.patterns) return { slope: zipfSlope(b.patterns, B, rng) };
    return b.field ? { slope: zipfSlope(fieldPatterns(b.field.sets, b.field.alphabet), B, rng) } : NA;
  },
  F8: function (b) { return b.At ? { spec: welchSpectrum(b.At), dfa: dfa(b.At) } : NA; }
};
function witness(F, bundle, rng) { return WITNESS_INPUTS[F](bundle, rng); }

/* The classification rule (§1.9): each witness row is an ordered first-match list ending in `otherwise`, applied to the
 * estimates' INTERVALS [lo, hi], with the cuts in CUTS. Interval predicates (a non-value kind satisfies none of them): */
function isV(o) { return !!o && o.kind === 'value'; }
function inside(o, c) { return isV(o) && c.lo <= o.lo && o.hi <= c.hi; }              /* [lo, hi] within the closed [c.lo, c.hi] */
function insideOpen(o, c) { return isV(o) && c.lo < o.lo && o.hi < c.hi; }            /* within the open (c.lo, c.hi) */
function meets(o, c) { return isV(o) && o.hi >= c.lo && o.lo <= c.hi; }               /* intersects the closed window */
function apart(o, c) { return isV(o) && (o.hi < c.lo || o.lo > c.hi); }               /* disjoint from the closed window */
function outsideOpen(o, c) { return isV(o) && (o.hi <= c.lo || o.lo >= c.hi); }       /* entirely outside the open (c.lo, c.hi) */
function below(o, x) { return isV(o) && o.hi < x; }
function above(o, x) { return isV(o) && o.lo > x; }
function favours(row, sign) { return !!row && typeof row.R === 'number' && sign * row.R > 0 && row.p < CUTS.F1_vuong_p.hi; }
var K = CUTS;
/* Each row: the witness's input slots and the first-match list. F2 and F5 have two forms, chosen by the channel. */
var RULES = {
  F1: { slots: ['tau', 'ln', 'geo'], list: [
    { id: '(1)', when: function (x) { return !!x.ln && x.ln.kind === 'edge'; }, then: 'AMB' },
    { id: '(2)', when: function (x) { return inside(x.tau, K.F1_tau) && favours(x.ln, 1) && favours(x.geo, 1); }, then: 'TO' },
    { id: '(3)', when: function (x) { return favours(x.ln, -1) || favours(x.geo, -1); }, then: 'AWAY' },
    { id: '(4)', when: function (x) { return apart(x.tau, K.F1_tau); }, then: 'AWAY' },
    { id: '(5)', when: 'otherwise', then: 'AMB' }] },
  F2_single: { slots: ['sigma'], list: [
    { id: '(1)', when: function (x) { return isV(x.sigma) && x.sigma.hi - x.sigma.lo >= K.F2_width.hi; }, then: 'AMB' },
    { id: '(2)', when: function (x) { return meets(x.sigma, K.F2_window); }, then: 'TO' },
    { id: '(3)', when: 'otherwise', then: 'AWAY' }] },
  F2_four: { slots: ['sigma_inf'], list: [
    { id: '(1)', when: function (x) { return !!x.sigma_inf && x.sigma_inf.kind === 'edge'; }, then: 'AMB' },
    { id: '(2)', when: function (x) { return inside(x.sigma_inf, K.F2_window); }, then: 'TO' },
    { id: '(3)', when: function (x) { return apart(x.sigma_inf, K.F2_window); }, then: 'AWAY' },
    { id: '(4)', when: 'otherwise', then: 'AMB' }] },
  F3: { slots: ['p_ar1', 'p_var'], list: [
    { id: '(1)', when: function (x) { return below(x.p_ar1, K.F3_p.hi) && below(x.p_var, K.F3_p.hi); }, then: 'TO' },
    { id: '(2)', when: function (x) { return below(x.p_ar1, K.F3_p.hi) !== below(x.p_var, K.F3_p.hi); }, then: 'AMB' },
    { id: '(3)', when: 'otherwise', then: 'AWAY' }] },
  F4: { slots: ['kappa', 'p1'], list: [
    { id: '(1)', when: function (x) { return below(x.kappa, K.F4_kappa.lo); }, then: 'AWAY' },
    { id: '(2)', when: function (x) { return isV(x.p1) && x.p1.lo <= 0; }, then: 'AWAY' },
    { id: '(3)', when: function (x) { return inside(x.kappa, K.F4_kappa) && above(x.p1, 0); }, then: 'TO' },
    { id: '(4)', when: 'otherwise', then: 'AMB' }] },
  F5_ising: { slots: ['dU'], list: [
    { id: '(1)', when: function (x) { return insideOpen(x.dU, K.F5_dU_in); }, then: 'TO' },
    { id: '(2)', when: function (x) { return outsideOpen(x.dU, K.F5_dU_out); }, then: 'AWAY' },
    { id: '(3)', when: 'otherwise', then: 'AMB' }] },
  F5_event: { slots: ['Ds'], list: [
    { id: '(1)', when: function (x) { return inside(x.Ds, K.F5_Ds); }, then: 'TO' },
    { id: '(2)', when: function (x) { return below(x.Ds, K.F5_Ds.lo); }, then: 'AWAY' },
    { id: '(3)', when: 'otherwise', then: 'AMB' }] },
  F6: { slots: ['Ah', 'd'], list: [
    { id: '(1)', when: function (x) { return above(x.Ah, K.F6_Ah.hi); }, then: 'AWAY' },
    { id: '(2)', when: function (x) { return above(x.d, K.F6_d.hi); }, then: 'AWAY' },
    { id: '(3)', when: function (x) { return inside(x.Ah, K.F6_Ah) && inside(x.d, K.F6_d); }, then: 'TO' },
    { id: '(4)', when: 'otherwise', then: 'AMB' }] },
  F7: { slots: ['slope'], list: [
    { id: '(1)', when: function (x) { return inside(x.slope, K.F7_slope); }, then: 'AMB' },
    { id: '(2)', when: 'otherwise', then: 'AWAY' }] },
  F8: { slots: ['spec', 'dfa'], list: [
    { id: '(1)', when: function (x) { return inside(x.spec, K.F8_spec) && inside(x.dfa, K.F8_dfa); }, then: 'AMB' },
    { id: '(2)', when: 'otherwise', then: 'AWAY' }] }
};
/* The row a witness's inputs are read by: F2 by the extrapolated limit when its channel came at four sizes, F5 by its type. */
function ruleOf(F, x) {
  return F === 'F2' ? (x && 'sigma_inf' in x ? 'F2_four' : 'F2_single') : F === 'F5' ? (x && 'Ds' in x ? 'F5_event' : 'F5_ising') : F;
}
/* Clause (0), common to every row and written once: a missing channel (the input, or one of its slots, not-applicable) -> N/A;
 * a slot of kind not-evaluated or edge -> AMB (the witness could not be resolved). Then the row's first match. */
function classifyRow(row, x) {
  var R = RULES[row], slots = R.slots.map(function (s) { return x[s]; });
  if (x.kind === 'not-applicable' || slots.some(function (o) { return !!o && o.kind === 'not-applicable'; })) return { outcome: 'N/A', by: '(0)' };
  if (slots.some(function (o) { return !!o && (o.kind === 'not-evaluated' || o.kind === 'edge'); })) return { outcome: 'AMB', by: '(0)' };
  var hit = R.list.find(function (e) { return e.when === 'otherwise' || e.when(x); });
  return hit ? { outcome: hit.then, by: hit.id } : { outcome: undefined, by: 'no entry matched' };
}
function classify(F, x) { var row = ruleOf(F, x); return Object.assign({ row: row }, classifyRow(row, x)); }
/* AGAINST[F]: F asks about the state and some row of F (F itself, or F_<form>) has an entry that returns TO. */
var AGAINST = {};
WITNESSES.forEach(function (F) {
  AGAINST[F] = ASKS[F] === 'state' && Object.keys(RULES).some(function (row) {
    return (row === F || row.indexOf(F + '_') === 0) && RULES[row].list.some(function (e) { return e.then === 'TO'; });
  });
});

/* Evidence over the reader's ordered witnesses W (a list of {F, outcome}): n_TO, n_AMB, n_AWAY, discriminated(W) = the union of
 * the TO witnesses' null sets, n_against = the AWAY outcomes of the witnesses that count against (AGAINST), w = n_TO - n_against
 * (ruling A16). */
function evidence(W) {
  var e = { n_TO: 0, n_AMB: 0, n_AWAY: 0, n_against: 0, discriminated: [] };
  var key = { TO: 'n_TO', AMB: 'n_AMB', AWAY: 'n_AWAY', 'N/A': 'n_NA' };
  e.n_NA = 0;
  W.forEach(function (o) {
    e[key[o.outcome]]++;
    e.n_against += Number(o.outcome === 'AWAY' && AGAINST[o.F]);
    if (o.outcome === 'TO') DISCRIMINATES[o.F].forEach(function (n) { if (e.discriminated.indexOf(n) < 0) e.discriminated.push(n); });
  });
  e.w = e.n_TO - e.n_against;
  return e;
}
/* The rubric (§1.9), total: the rows are mutually exclusive and together cover every (verdict, truth, condition). */
var RUBRIC = [
  { verdict: 'convict', truth: 'poised-or-SOC', cond: 'n_TO >= 2 and w >= 1 and nu in discriminated(W), where w = n_TO − n_against', when: function (e, nu) { return e.n_TO >= 2 && e.w >= 1 && e.discriminated.indexOf(nu) >= 0; }, outcome: 'HIT', points: 1 },
  { verdict: 'convict', truth: 'poised-or-SOC', cond: 'otherwise (n_TO <= 1, or w <= 0, or nu not in discriminated(W)), where w = n_TO − n_against', when: function (e, nu) { return !(e.n_TO >= 2 && e.w >= 1 && e.discriminated.indexOf(nu) >= 0); }, outcome: 'LUCKY', points: 0 },
  { verdict: 'convict', truth: 'not', cond: 'any', when: function () { return true; }, outcome: 'FALSE CONVICTION', points: 0 },
  { verdict: 'acquit', truth: 'not', cond: 'nu = the generator’s own null', when: function (e, nu, own) { return nu === own; }, outcome: 'HIT', points: 1 },
  { verdict: 'acquit', truth: 'not', cond: 'nu != the generator’s own null', when: function (e, nu, own) { return nu !== own; }, outcome: 'RIGHT, WRONG REASON', points: 0.5 },
  { verdict: 'acquit', truth: 'poised-or-SOC', cond: 'n_TO <= 1 over W', when: function (e) { return e.n_TO <= 1; }, outcome: 'DEFENSIBLE', points: 0.5 },
  { verdict: 'acquit', truth: 'poised-or-SOC', cond: 'n_TO >= 2 over W', when: function (e) { return e.n_TO >= 2; }, outcome: 'MISS', points: 0 }
];
function rubricRows(verdict, truth, e, nu, own) {
  return RUBRIC.filter(function (r) { return r.verdict === verdict && r.truth === truth && r.when(e, nu, own); });
}
/* Score one case: the reader's verdict, the ordered witnesses W with their table outcomes, the null choice nu. */
function score(id, verdict, W, nu) {
  var G = GENERATORS[id], e = evidence(W), rows = rubricRows(verdict, G.truth, e, nu, G.own_null);
  return rows.length === 1 ? Object.assign({ evidence: e, generator: id, truth: G.truth, own_null: G.own_null, knob: G.knob }, rows[0]) : notEval('the rubric matched ' + rows.length + ' rows');
}
/* The capstone game (§1.9, phase P6): the case draw, the budget and the reveal. Every case is a shipped record at table seed 0
 * (ruling A12 rev 2, M4 (b)): nothing is computed at case time, so no case can be told from another by a pause. The outcome a
 * witness contributes to W is its TABLE outcome (the plurality over 20 seeds), as §1.9's rubric reads it; the record's own
 * reading is shown beside it. These are rules of the game, not estimator numerals. */
var PLAY = {
  easy: { pool: ['G1', 'G3', 'G6', 'G7', 'G9'], n: 3, budget: 3 },
  deep: { pool: ['G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8', 'G9'], n: 9, budget: 4 },
  salt: 'cd-capstone-draw-',
  why: '§1.9: the easy level draws 3 cases from {G1, G3, G6, G7, G9}, 3 witnesses each; the deep level plays all nine, budget 4; draw k is CC.core.shuffle of the pool under seedFor(salt + level, k), so a draw is reproducible and Reset returns to draw 0'
};
function drawCases(level, k) { var P = PLAY[level]; return CC.core.shuffle(P.pool, CC.core.mulberry32(CC.core.seedFor(PLAY.salt + level, k))).slice(0, P.n); }
/* What each generator is, in words, for the reveal (§1.9's generator table). */
var ABOUT = {
  G1: 'a branching process held at σ = 0.99 (each event sets off 0.99 more on average), recorded as 10⁵ steps of activity and 10⁴ avalanches',
  G2: 'a branching process at σ = 0.90, well below the critical value 1, recorded as 10⁵ steps of activity and 10⁴ avalanches',
  G3: 'independent sizes drawn from a wide log-normal distribution, with no process and no edge behind them: 10⁴ sizes and nothing else',
  G4: 'sixteen units that never interact but share one broadly varying hidden input (the latent model of Schwab, Nemenman and Mehta), recorded as patterns and their summed activity',
  G5: 'a system with an abrupt, first-order transition: a Landau model in its ordered well, its temperature ramped from 0.8 to 1.2 toward the jump',
  G6: 'an ordinary relaxing process (Ornstein–Uhlenbeck, dx = −x dt + s dW) whose noise s drifts from 0.05 to 0.20 over the run, with nothing near an edge',
  G7: 'the 2D Ising magnet at its critical temperature T_c (Onsager’s exact value), on a 32 × 32 grid, with its fields at L = 16, 32 and 64 and a sweep in T',
  G8: 'the 2D Ising magnet at 1.3 T_c, well above its critical temperature, otherwise as the magnet at T_c',
  G9: 'the Bak–Tang–Wiesenfeld sandpile, fed one grain at a time and toppling at 4, at box sides L = 16, 32, 64 and 128'
};
/* What each null is: the ordinary system a not-critical generator is. */
var NULL_ABOUT = {
  subcritical: 'a process below its critical point: its dial reads below 1 and its avalanches die out at a typical size',
  'log-normal': 'a wide log-normal spread of sizes, nearly straight on log-log axes with no process behind it',
  'latent variable': 'a hidden input shared by units that never interact, which paints Zipf laws and correlations with no edge anywhere',
  'first-order': 'an abrupt jump, which slows down before it tips, as an edge does, and leaves a hysteresis loop, as an edge does not',
  'driver drift': 'a slowly changing driver, which raises the variance with nothing approaching an edge',
  'far from critical': 'a system far from its critical point, with short correlations and a quick return to rest'
};
var WORD = { TO: 'TO, toward a critical point', AWAY: 'AWAY, away from one', AMB: 'AMB, ambiguous', 'N/A': 'N/A, cannot be called' };
var POINTED = { TO: 'pointed toward a critical point', AMB: 'was ambiguous', AWAY: 'pointed away from a critical point' };
function splitText(c) { return Object.keys(c.split).map(function (o) { return o + ' ' + c.split[o]; }).join(', '); }
/* The reveal (§1.9): the rubric's row, then the generator; for a critical truth whether it is self-organised or poised by a
 * knob, naming the knob; for a not-critical truth the generator's own null; always the null the reader named; and every
 * witness whose shipped reading differs from its table cell, said of "this case" with the split (ruling A10 rev 2 m6). */
function reveal(id, verdict, W, nu, rec) {
  var G = GENERATORS[id], s = score(id, verdict, W, nu);
  if (s.kind === 'not-evaluated') return s;
  var e = s.evidence, crit = G.truth === 'poised-or-SOC', lines = [];
  var toW = W.filter(function (o) { return o.outcome === 'TO'; }).map(function (o) { return o.F; });
  var tellers = WITNESSES.filter(function (F) { return DISCRIMINATES[F].indexOf(nu) >= 0; });
  var ruled = toW.filter(function (F) { return DISCRIMINATES[F].indexOf(nu) >= 0; });
  var why = {
    HIT: crit ? 'the case is critical; ' + e.n_TO + ' of your witnesses pointed toward a critical point, more than counted against it, and one of them rules out the null you named.'
      : 'the case is not critical, and you named the ordinary system that made it.',
    LUCKY: 'the case is critical, but the verdict was luck: ' + [e.n_TO <= 1 ? 'one witness convicts nobody' : null, e.w <= 0 ? 'as many witnesses counted against it as pointed toward' : null,
      e.discriminated.indexOf(nu) < 0 ? 'you never ruled out ' + nu : null].filter(Boolean).join('; ') + '.',
    'FALSE CONVICTION': 'the case is not critical; its own null, ' + G.own_null + ', made the signature.',
    'RIGHT, WRONG REASON': 'the case is not critical, but its own null is ' + G.own_null + ', not ' + nu + '.',
    DEFENSIBLE: 'the case is critical, but with at most one witness pointing toward a critical point you could not have known.',
    MISS: 'the case is critical, and ' + e.n_TO + ' of your witnesses pointed toward a critical point: the evidence was there.'
  };
  lines.push({ k: 'outcome', text: s.outcome + ' (' + s.points + (s.points === 1 ? ' point' : ' points') + '): ' + why[s.outcome] });
  var neutral = W.filter(function (o) { return o.outcome === 'AWAY' && !AGAINST[o.F]; }).map(function (o) { return o.F; });
  if (neutral.length) lines.push({ k: 'neutral', text: 'Pointed away, but not counted against a conviction: ' + neutral.join(', ') + '. Slowing down (F3) asks whether a system is approaching its edge, not whether it sits there. Fingerprints (F7) and dynamical readouts (F8) have no reading that points toward a critical point, so their pointing away is not held against one.' });
  lines.push({ k: 'generator', text: 'This case was ' + id + ': ' + ABOUT[id] + '.' });
  if (id === 'G9') {
    var f2 = rec.witnesses.F2.x;
    lines.push({ k: 'kind', text: 'Self-organised: no knob was set. The dial read below 1 at every finite size, interval and all (σ̂(L) = ' + f2.per_L.map(function (o) { return fx(o.sigma.v, 3) + ' [' + fx(o.sigma.lo, 3) + ', ' + fx(o.sigma.hi, 3) + '] at L = ' + o.L; }).join(', ') +
      '); the evidence was where its climb was heading: the extrapolated limit σ∞ = ' + sayOut(f2.sigma_inf, 3) + ', inside the window ' + fx(CUTS.F2_window.lo, 2) + ' to ' + fx(CUTS.F2_window.hi, 2) + '.' });
  } else if (id === 'G1') {
    var f1 = rec.witnesses.F1, c1 = rec.table.F1;
    lines.push({ k: 'kind', text: 'Poised, by a knob: held near σ = 1, set to ' + fx(PARAMS.capstone.v.sigma_G1, 2) + '. That is inside the dial’s critical window, ' + fx(CUTS.F2_window.lo, 2) + ' to ' + fx(CUTS.F2_window.hi, 2) +
      ', though this record’s own interval, ' + fx(rec.witnesses.F2.x.sigma.lo, 3) + ' to ' + fx(rec.witnesses.F2.x.sigma.hi, 3) + ', stops just short of 1.' });
    lines.push({ k: 'note', text: 'Event statistics are a knife edge for this generator: across the ' + c1.of + ' seeds of the table, F1 read TO in ' + c1.split.TO + ' and AWAY in ' + c1.split.AWAY +
      '. This case read ' + f1.outcome + ' at x_min = ' + f1.x.xmin + '. Event statistics alone are weak evidence; the dial, F2, read TO in ' + rec.table.F2.count + ' of ' + rec.table.F2.of + '.' });
  } else if (crit) {
    lines.push({ k: 'kind', text: 'Poised, by a knob: ' + G.knob.replace(/^poised: /, '') + '.' });
  } else {
    lines.push({ k: 'kind', text: 'Not critical. Its own null is ' + G.own_null + ': ' + NULL_ABOUT[G.own_null] + '.' });
  }
  lines.push({ k: 'null', text: 'The null you named, ' + nu + ': ' + (crit
    ? (ruled.length ? 'ruled out by ' + ruled.join(', ') + ', which pointed toward a critical point.' : 'not ruled out; none of the witnesses that pointed toward a critical point can tell it apart (those that can: ' + (tellers.length ? tellers.join(', ') : 'none') + ').')
    : (nu === G.own_null ? 'the one that made this case.' : 'not the one that made this case; ' + G.own_null + ' was.')) });
  var called = W.map(function (o) { return o.F; }), uncalled = WITNESSES.filter(function (F) { return rec.table[F].outcome === 'TO' && called.indexOf(F) < 0; });
  var cellText = function (F) { return F + ' (' + rec.table[F].outcome + ' in ' + rec.table[F].count + ' of ' + rec.table[F].of + ' seeds)'; };
  if (s.outcome === 'DEFENSIBLE' || (s.outcome === 'LUCKY' && (e.n_TO <= 1 || e.w <= 0)))
    lines.push({ k: 'would', text: 'What would have shown it: ' + (uncalled.length ? uncalled.map(cellText).join(', ') : 'no other witness in the table points toward a critical point for this case') + '.' });
  if (s.outcome === 'LUCKY' && e.discriminated.indexOf(nu) < 0) {
    var can = WITNESSES.filter(function (F) { return rec.table[F].outcome === 'TO' && DISCRIMINATES[F].indexOf(nu) >= 0; });
    lines.push({ k: 'would', text: can.length ? 'What would have ruled out ' + nu + ': ' + can.map(cellText).join(', ') + '.'
      : 'No witness that points toward a critical point on this case can tell ' + nu + ' apart, so a conviction against that null cannot be earned here; name a null the evidence can rule out.' });
  }
  if (id === 'G4') {
    var z = rec.witnesses.F7.x.slope, m = rec.witnesses.F2.x.sigma;
    lines.push({ k: 'note', text: 'Two of this case’s intervals look odd and are real. The Zipf slope ' + fx(z.v, 3) + ' lies outside its own interval ' + fx(z.lo, 3) + ' to ' + fx(z.hi, 3) +
      ': as the fingerprints section of the expert page says, a percentile interval of a fitted rank statistic need not contain its own point estimate. And the dial σ̂ = ' + fx(m.v, 3) + ' sits on the floor of its grid, ' + fx(PARAMS.mr_grid.v.lo, 3) + ': activity that is independent from step to step has no branching to fit, and its interval runs to ' + fx(m.hi, 3) + '.' });
  }
  WITNESSES.forEach(function (F) {
    var w = rec.witnesses[F], c = rec.table[F];
    if (w.outcome !== c.outcome) lines.push({ k: 'record', text: 'Witness ' + F + ': over ' + c.of + ' separate runs of this kind of system it ' +
      Object.keys(POINTED).filter(function (o) { return c.split[o]; }).map(function (o) { return POINTED[o] + ' in ' + c.split[o]; }).join(', ') +
      '. The one run stored for this case is among the ' + c.split[w.outcome] + ' in which it ' + POINTED[w.outcome] + '. The score counts the majority, ' + c.count + ' of ' + c.of + ', so that no one run stands for the case.' });
  });
  lines.push({ k: 'seed', text: 'What you saw is one stored run of this case (run ' + rec.seed.k + '); each witness’s outcome above is its majority over ' + WITNESS_TABLE.seeds + ' stored runs.' });
  return { kind: 'reveal', generator: id, verdict: verdict, nu: nu, outcome: s.outcome, points: s.points, truth: G.truth, own_null: G.own_null, knob: G.knob || null, evidence: e, lines: lines };
}
/* The generated witness table: written by scripts/cd-precompute.mjs between the markers below (20 seeds per generator, the
 * majority outcome, its seed count and the split); derived data, never hand-set. */
/* BEGIN GENERATED WITNESS TABLE */
/* generated by scripts/cd-precompute.mjs: 20 seeds per generator; do not edit by hand */
var WITNESS_TABLE = { seeds: 20, salt: "cd-capstone-", rule: "plurality over the seeds; a tie is AMB with its split", cells: {
  G1: {
    F1: {outcome: "TO",count: 12,of: 20,split: {TO: 12,AWAY: 8}},
    F2: {outcome: "TO",count: 20,of: 20,split: {TO: 20}},
    F3: {outcome: "AWAY",count: 18,of: 20,split: {TO: 1,AMB: 1,AWAY: 18}},
    F4: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F5: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F6: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F7: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F8: {outcome: "AWAY",count: 20,of: 20,split: {AWAY: 20}}
  },
  G2: {
    F1: {outcome: "AWAY",count: 20,of: 20,split: {AWAY: 20}},
    F2: {outcome: "AWAY",count: 20,of: 20,split: {AWAY: 20}},
    F3: {outcome: "AWAY",count: 19,of: 20,split: {AMB: 1,AWAY: 19}},
    F4: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F5: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F6: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F7: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F8: {outcome: "AWAY",count: 20,of: 20,split: {AWAY: 20}}
  },
  G3: {
    F1: {outcome: "AWAY",count: 20,of: 20,split: {AWAY: 20}},
    F2: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F3: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F4: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F5: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F6: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F7: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F8: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}}
  },
  G4: {
    F1: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F2: {outcome: "AMB",count: 20,of: 20,split: {AMB: 20}},
    F3: {outcome: "AWAY",count: 18,of: 20,split: {AMB: 2,AWAY: 18}},
    F4: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F5: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F6: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F7: {outcome: "AMB",count: 20,of: 20,split: {AMB: 20}},
    F8: {outcome: "AWAY",count: 20,of: 20,split: {AWAY: 20}}
  },
  G5: {
    F1: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F2: {outcome: "TO",count: 20,of: 20,split: {TO: 20}},
    F3: {outcome: "TO",count: 20,of: 20,split: {TO: 20}},
    F4: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F5: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F6: {outcome: "AWAY",count: 20,of: 20,split: {AWAY: 20}},
    F7: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F8: {outcome: "AWAY",count: 20,of: 20,split: {AWAY: 20}}
  },
  G6: {
    F1: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F2: {outcome: "TO",count: 20,of: 20,split: {TO: 20}},
    F3: {outcome: "AMB",count: 20,of: 20,split: {AMB: 20}},
    F4: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F5: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F6: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F7: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F8: {outcome: "AWAY",count: 20,of: 20,split: {AWAY: 20}}
  },
  G7: {
    F1: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F2: {outcome: "TO",count: 20,of: 20,split: {TO: 20}},
    F3: {outcome: "AWAY",count: 17,of: 20,split: {TO: 3,AWAY: 17}},
    F4: {outcome: "TO",count: 19,of: 20,split: {TO: 19,AMB: 1}},
    F5: {outcome: "TO",count: 20,of: 20,split: {TO: 20}},
    F6: {outcome: "AMB",count: 17,of: 20,split: {TO: 1,AMB: 17,AWAY: 2}},
    F7: {outcome: "AMB",count: 20,of: 20,split: {AMB: 20}},
    F8: {outcome: "AWAY",count: 20,of: 20,split: {AWAY: 20}}
  },
  G8: {
    F1: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F2: {outcome: "AWAY",count: 19,of: 20,split: {TO: 1,AWAY: 19}},
    F3: {outcome: "AWAY",count: 18,of: 20,split: {TO: 2,AWAY: 18}},
    F4: {outcome: "AWAY",count: 20,of: 20,split: {AWAY: 20}},
    F5: {outcome: "AWAY",count: 12,of: 20,split: {AMB: 8,AWAY: 12}},
    F6: {outcome: "AWAY",count: 20,of: 20,split: {AWAY: 20}},
    F7: {outcome: "AWAY",count: 20,of: 20,split: {AWAY: 20}},
    F8: {outcome: "AWAY",count: 20,of: 20,split: {AWAY: 20}}
  },
  G9: {
    F1: {outcome: "AWAY",count: 20,of: 20,split: {AWAY: 20}},
    F2: {outcome: "TO",count: 20,of: 20,split: {TO: 20}},
    F3: {outcome: "AWAY",count: 16,of: 20,split: {TO: 3,AMB: 1,AWAY: 16}},
    F4: {outcome: "AWAY",count: 20,of: 20,split: {AWAY: 20}},
    F5: {outcome: "TO",count: 20,of: 20,split: {TO: 20}},
    F6: {outcome: "N/A",count: 20,of: 20,split: {"N/A":20}},
    F7: {outcome: "AWAY",count: 20,of: 20,split: {AWAY: 20}},
    F8: {outcome: "AWAY",count: 20,of: 20,split: {AWAY: 20}}
  }
} };
/* END GENERATED WITNESS TABLE */
function tableCell(id, F) { return WITNESS_TABLE && WITNESS_TABLE.cells[id] ? WITNESS_TABLE.cells[id][F] : notEval('the witness table has not been generated'); }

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
  activity: activity, subsample: subsample, naive: naive, mr: mr, blockLength: blockLength, bartlettVarR1: bartlettVarR1,
  modelC: modelC, variance: variance, ac1: ac1, skewness: skewness, kendall: kendall, detrend: detrend, rolling: rolling, ewsTrends: ewsTrends,
  rbnNetwork: rbnNetwork, rbnPair: rbnPair, rbnEnsemble: rbnEnsemble, rbnLambda: rbnLambda, rbnAnnealed: rbnAnnealed, rbnOneStep: rbnOneStep,
  rbnActivity: rbnActivity, welchSpectrum: welchSpectrum, dfa: dfa, dfaPoints: dfaPoints, derridaCurve: derridaCurve, hNull: hNull, hNullThetas: hNullThetas,
  ISING_TC: ISING_TC, isingLattice: isingLattice, wolffStep: wolffStep, wolffFlips: wolffFlips, wolffSeries: wolffSeries, isingMomentsOf: isingMomentsOf,
  isingChainExact: isingChainExact, fssSweep: fssSweep, fssSize: fssSize, blockedMean: blockedMean,
  corrFunc: corrFunc, r0Snapshot: r0Snapshot, r0Of: r0Of, moranSnapshot: moranSnapshot, moranOf: moranOf, kappaOf: kappaOf,
  wolffSnapshots: wolffSnapshots, metropolisFrames: metropolisFrames, dNullField: dNullField, dNullFrames: dNullFrames, p1Of: p1Of, cavagnaPanel: cavagnaPanel,
  curieWeiss: curieWeiss, landauChiEq: landauChiEq, landauLoop: landauLoop, landauLoopArea: landauLoopArea,
  kcResponse: kcResponse, kcDelta: kcDelta, kcDynamicRange: kcDynamicRange, fisherCW: fisherCW, fisherCurve: fisherCurve,
  snmSample: snmSample, snmActivity: snmActivity, patternFreqs: patternFreqs, zipfSlope: zipfSlope, specificHeat: specificHeat, fieldPatterns: fieldPatterns,
  btwLattice: btwLattice, btwAdd: btwAdd, btwRun: btwRun, btwMeanSize: btwMeanSize, dharMeanSize: dharMeanSize, scOf: scOf, dsOf: dsOf,
  extrapolateSigma: extrapolateSigma, landauLangevin: landauLangevin, tValue: tValue, hysteresisOf: hysteresisOf, landauHysteresis: landauHysteresis,
  isingSweepSeries: isingSweepSeries, isingSweepRep: isingSweepRep, isingSizes: isingSizes, isingBundle: isingBundle, btwBundle: btwBundle
};
/* The capstone (§1.9): generators, witnesses, the rule, the rubric, the generated table; and the game (draw, budget, reveal) the capstone mount plays. */
CD.capstone = {
  NULLS: NULLS, WITNESSES: WITNESSES, OUTCOMES: OUTCOMES, DISCRIMINATES: DISCRIMINATES, ASKS: ASKS, AGAINST: AGAINST, GENERATORS: GENERATORS, RULES: RULES, RUBRIC: RUBRIC,
  generate: generate, witness: witness, ruleOf: ruleOf, classifyRow: classifyRow, classify: classify, evidence: evidence, rubricRows: rubricRows, score: score,
  table: function () { return WITNESS_TABLE; }, tableCell: tableCell,
  PLAY: PLAY, drawCases: drawCases, reveal: reveal, ABOUT: ABOUT, NULL_ABOUT: NULL_ABOUT,
  data: function () { return root.CD_CAPSTONE || notEval('capstone-data.js is not loaded'); }
};
/* ================================================================ DOM mounts (plan 1566 §1.3; families 1-4 in P3a, 5-8 and M in P3b)
 * CD.mount(el) reads el's data-cd-mount ('f1' ... 'f8', 'M') and data-level ('easy' | 'deep') and builds one interactive in it.
 * The contract every mount keeps (§1.3): seeded by CC.core.mulberry32 through seedFor, so Reset returns to the seed; paused by
 * default (MOUNT_DEFAULTS.autoplay); a Play/Pause button; sliders with a visible label, a value readout and aria-valuetext;
 * charts as SVG or canvas with role="img" and an aria-label; an aria-live line that states the readout with its interval;
 * a Null model selector that swaps in the named null and keeps the readouts; every animation frame (its steps, chunked to at
 * most UI.chunk_ms, plus its render) timed into window.__cdPerf[id], and every one-shot into window.__cdPerf[id + '/' + name].
 * A one-shot shows a progress line and disables the controls while it runs. The numerals below are presentation (pixels,
 * slider ranges, animation pacing): every estimator numeral stays in BOUNDS, PARAMS and CUTS. */
var UI = {
  chunk_ms: 8, settle_ms: 30, debounce_ms: 200, refresh_frames: 30,
  W: 480, H: 250, M: { l: 58, r: 12, t: 12, b: 44 },
  f1: { sigma: [0.6, 1.2, 0.01, 1], first: 500, sub_sigma: 0.9, per_frame: 100 },
  f2: { p_steps: 19, p_step: 0.05, window: 200, per_frame: 10 },
  f3: { s: [0.02, 0.3, 0.01, 0.05], per_frame: 40, draw_stride: 20 },
  f4: { T: [1.5, 3.5, 0.01, 2.27], L: [16, 32, 64], L0: 32, ring: 21, per_frame: 1, px: 256 },
  /* family 5: the reference marks are literature values drawn on the chart, not estimator inputs: U* = 0.6107, the 2D Ising
   * square-lattice Binder crossing (Kamieniarz and Blöte 1993), and the exact exponents beta/nu = 1/8, 1/nu = 1 */
  f5: { T: [1.5, 3.5, 0.01, 2.27], k0: 2, chain_L: [16, 32, 64], chain_T: [0.25, 4, 0.05], px: 256, per_frame: 1,
    bnu: [0, 0.5, 0.005, 0.25], inu: [0.2, 2, 0.01, 0.6], ref: { U_star: 0.6107, beta_nu: 1 / 8, inv_nu: 1 } },
  f6: { sigma: [0, 2, 0.01, 1], T: [0.5, 2], T_loop: [0.8, 1.5, 0.005], chi_y: [0.01, 1e6], per_frame: 1 },
  f7: { s: [PARAMS.snm.v.s_narrow, PARAMS.snm.v.s_broad, 0.01, PARAMS.snm.v.s_narrow], first: 2000, chunk: 500, per_frame: 2, zipf_ref: -1 },
  f8: { K: [1, 4, 1, 2], K_fine: 0.05, px: 256, per_frame: 1, H_y: [0.1, PARAMS.rbn.v.N] },
  cap: { F0: 'F2', window: 400, per_frame: 2,
    names: { F1: 'event statistics', F2: 'branching dial', F3: 'slowing down', F4: 'spatial correlations', F5: 'finite-size scaling', F6: 'response peaks', F7: 'fingerprints', F8: 'dynamical readouts' } }
};
var SVGNS = 'http://www.w3.org/2000/svg';
function doc() { return root.document; }
function now() { return root.performance.now(); }
function perfLog(key, ms) { var P = root.__cdPerf = root.__cdPerf || {}; (P[key] = P[key] || []).push(ms); }
function mk(tag, attrs, kids) {
  var e = doc().createElement(tag);
  Object.keys(attrs || {}).forEach(function (k) {
    if (k === 'text') e.textContent = attrs[k];
    else if (k === 'on') Object.keys(attrs.on).forEach(function (ev) { e.addEventListener(ev, attrs.on[ev]); });
    else if (attrs[k] !== null && attrs[k] !== undefined) e.setAttribute(k, attrs[k]);
  });
  (kids || []).forEach(function (c) { e.appendChild(typeof c === 'string' ? doc().createTextNode(c) : c); });
  return e;
}
function sv(tag, attrs, text) {
  var e = doc().createElementNS(SVGNS, tag);
  Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
  if (text !== undefined) e.textContent = text;
  return e;
}
/* Numbers for prose: a true minus sign, fixed digits. */
function fx(x, d) { var s = Math.abs(x).toFixed(d); return (x < 0 && Number(s) !== 0 ? '−' : '') + s; }
function pct(x, d) { return fx(100 * x, d) + ' %'; }
/* Every union kind a readout can meet, in words (a total table on kind). */
function say(o, d) {
  switch (o.kind) {
    case 'value': return o.lo === o.hi ? fx(o.v, d) + ' (exact)' : fx(o.v, d) + ', 95 % interval ' + fx(o.lo, d) + ' to ' + fx(o.hi, d);
    case 'censored': return 'at least ' + fx(o.size_ge, d) + ' (no zero inside the box: cut off at the boundary)';
    case 'edge': return 'on the edge of its grid (' + o.param + ' = ' + fx(o.at, 2) + '): the fit cannot place it';
    case 'not-evaluated': return 'not evaluated (' + o.why + ')';
    case 'not-applicable': return 'not applicable';
    default: return o.kind;
  }
}
function sayOut(o, d) { if (o.kind !== 'value' || o.lo === o.hi) return say(o, d); var q = Math.pow(10, d); return fx(o.v, d) + ', 95 % interval ' + fx(Math.floor(o.lo * q + 1e-9) / q, d) + ' to ' + fx(Math.ceil(o.hi * q - 1e-9) / q, d); }
/* A share k/n with the Wilson score interval (Wilson 1927), which lies inside [0, 1] for every k and n >= 1 by construction. */
function share(k, n) {
  var z = PARAMS.z95.v, p = k / n, z2 = z * z, den = 1 + z2 / n, c = (p + z2 / (2 * n)) / den;
  var h = z * Math.sqrt(p * (1 - p) / n + z2 / (4 * n * n)) / den;
  return { kind: 'value', v: p, lo: c - h, hi: c + h, se: h / z, method: 'wilson', n: n };
}
function sayPct(o, d) { return pct(o.v, d) + ', 95 % interval ' + pct(o.lo, d) + ' to ' + pct(o.hi, d); }

/* ---------------------------------------------------------------- SVG charts with labelled axes */
var SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
function decade(k) { return k >= 0 && k <= 3 ? thousands(Math.pow(10, k)) : '10' + String(k).split('').map(function (c) { return SUP[c]; }).join(''); }
function niceTicks(a, b) {
  var span = b - a, step = Math.pow(10, Math.floor(Math.log10(span / 4))), out = [];
  [1, 2, 5, 10].some(function (m) { if (span / (m * step) <= 6) { step *= m; return true; } return false; });
  for (var t = Math.ceil(a / step) * step; t <= b + step * 1e-9; t += step) out.push(Number(t.toPrecision(12)));
  return { ticks: out, d: Math.max(0, -Math.floor(Math.log10(step) + 1e-9)) };
}
/* chart(svg, {x:[a, b], y:[a, b], xlog, ylog, xlab, xtip, ylab, ytip}) clears svg and draws the frame; returns the maps. */
function chart(svg, o) {
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  var W = UI.W, H = UI.H, M = UI.M, pw = W - M.l - M.r, ph = H - M.t - M.b;
  var tx = o.xlog ? function (v) { return Math.log10(v); } : function (v) { return v; };
  var ty = o.ylog ? function (v) { return Math.log10(v); } : function (v) { return v; };
  var x0 = tx(o.x[0]), x1 = tx(o.x[1]), y0 = ty(o.y[0]), y1 = ty(o.y[1]);
  var X = function (v) { return M.l + (tx(v) - x0) / (x1 - x0) * pw; }, Y = function (v) { return M.t + ph - (ty(v) - y0) / (y1 - y0) * ph; };
  var g = sv('g', { 'class': 'cd-axes' });
  g.appendChild(sv('rect', { x: M.l, y: M.t, width: pw, height: ph, 'class': 'cd-frame' }));
  var ticks = function (log, lo, hi) {
    if (log) { var out = []; for (var k = Math.ceil(lo - 1e-9); k <= hi + 1e-9; k++) out.push({ v: Math.pow(10, k), s: decade(k) }); return out; }
    var T = niceTicks(lo, hi); return T.ticks.map(function (t) { return { v: t, s: fx(t, T.d) }; });
  };
  ticks(o.xlog, x0, x1).forEach(function (t) {
    var x = X(t.v);
    g.appendChild(sv('line', { x1: x, x2: x, y1: M.t + ph, y2: M.t + ph + 4, 'class': 'cd-tick' }));
    g.appendChild(sv('text', { x: x, y: M.t + ph + 16, 'text-anchor': 'middle', 'class': 'cd-ticklab' }, t.s));
  });
  ticks(o.ylog, y0, y1).forEach(function (t) {
    var y = Y(t.v);
    g.appendChild(sv('line', { x1: M.l - 4, x2: M.l, y1: y, y2: y, 'class': 'cd-tick' }));
    g.appendChild(sv('text', { x: M.l - 6, y: y + 4, 'text-anchor': 'end', 'class': 'cd-ticklab' }, t.s));
  });
  var xl = sv('text', { x: M.l + pw / 2, y: H - 6, 'text-anchor': 'middle', 'class': 'cd-axlab', tabindex: '0' }, o.xlab);
  xl.appendChild(sv('title', {}, o.xtip));
  var yl = sv('text', { x: 14, y: M.t + ph / 2, 'text-anchor': 'middle', 'class': 'cd-axlab', tabindex: '0', transform: 'rotate(-90 14 ' + (M.t + ph / 2) + ')' }, o.ylab);
  yl.appendChild(sv('title', {}, o.ytip));
  g.appendChild(xl); g.appendChild(yl);
  svg.appendChild(g);
  var plot = sv('g', { 'class': 'cd-plot' });
  svg.appendChild(plot);
  var inX = function (v) { var t = tx(v); return t >= Math.min(x0, x1) && t <= Math.max(x0, x1); };
  return {
    X: X, Y: Y, g: plot, inX: inX,
    line: function (xs, ys, cls) {
      var d = '', on = false;
      for (var i = 0; i < xs.length; i++) {
        var ok = inX(xs[i]) && isFinite(Y(ys[i]));
        if (ok) { d += (on ? 'L' : 'M') + X(xs[i]).toFixed(1) + ' ' + Y(ys[i]).toFixed(1); on = true; } else on = false;
      }
      plot.appendChild(sv('path', { d: d, 'class': cls }));
    },
    dot: function (x, y, cls) { plot.appendChild(sv('circle', { cx: X(x), cy: Y(y), r: 3, 'class': cls })); },
    bar: function (x, y, cls) { plot.appendChild(sv('line', { x1: X(x), x2: X(x), y1: Y(y[0]), y2: Y(y[1]), 'class': cls })); },
    text: function (x, y, s, cls, anchor) { plot.appendChild(sv('text', { x: X(x), y: Y(y), 'class': cls || 'cd-note', 'text-anchor': anchor || 'start' }, s)); }
  };
}
function svgBox(label) { return sv('svg', { viewBox: '0 0 ' + UI.W + ' ' + UI.H, role: 'img', 'aria-label': label, 'class': 'cd-chart' }); }

/* ---------------------------------------------------------------- the shared mount kit */
function kit(el, id, spec) {
  var deep = el.getAttribute('data-level') === 'deep', running = false, raf = 0, busy = 0, frames = 0, queue = [];
  el.classList.add('cd-mount');
  el.setAttribute('data-cd-id', id);
  el.innerHTML = '';
  var head = mk('p', { 'class': 'cd-title', text: spec.title });
  var figs = mk('div', { 'class': 'cd-figs' });
  var ctl = mk('div', { 'class': 'cd-ctl' });
  var progress = mk('p', { 'class': 'cd-progress', role: 'status', text: '' });
  var stats = mk('p', { 'class': 'cd-stats', 'aria-hidden': 'true' });
  var live = mk('p', { 'class': 'cd-readout', 'aria-live': 'polite' });
  var extra = mk('div', { 'class': 'cd-extra' });
  [head, figs, ctl, progress, live, stats, extra].forEach(function (c) { el.appendChild(c); });
  var K = { el: el, id: id, deep: deep, figs: figs, ctl: ctl, extra: extra, controls: [] };
  /* read-only hooks for the probe (Ruling A9): a mount's debug record, and its count of spec.step calls (0 until Play) */
  K.debug = (root.__cdDebug = root.__cdDebug || {})[id] = {};
  var steps = root.__cdSteps = root.__cdSteps || {}; steps[id] = 0;
  var playB = mk('button', { type: 'button', 'class': 'cd-btn', 'data-cd-play': '', 'aria-pressed': 'false', text: 'Play' });
  var resetB = mk('button', { type: 'button', 'class': 'cd-btn', 'data-cd-reset': '', text: 'Reset' });
  ctl.appendChild(playB); ctl.appendChild(resetB);
  K.controls.push(playB, resetB);
  K.say = function () { live.textContent = spec.readout(); };
  K.stats = function (s) { stats.textContent = s; };
  var frame = function () {
    raf = 0;
    if (!running) return;
    var t0 = now(), more = true, n = 0;
    do { more = spec.step(); n++; steps[id]++; } while (more && n < spec.perFrame && now() - t0 < UI.chunk_ms);
    spec.render(++frames % UI.refresh_frames === 0);
    perfLog(id, now() - t0);
    if (!more) { K.pause(); return; }
    raf = root.requestAnimationFrame(frame);
  };
  K.play = function () {
    if (running || busy) return;
    running = true; playB.textContent = 'Pause'; playB.setAttribute('aria-pressed', 'true');
    raf = root.requestAnimationFrame(frame);
  };
  K.pause = function () {
    var was = running;
    running = false; playB.textContent = 'Play'; playB.setAttribute('aria-pressed', 'false');
    if (raf) { root.cancelAnimationFrame(raf); raf = 0; }
    if (was) { spec.render(true); K.say(); }
  };
  playB.addEventListener('click', function () { if (running) K.pause(); else K.play(); });
  K.redo = function () { K.pause(); var t0 = now(); spec.reset(); spec.render(true); K.say(); perfLog(id + '/setup', now() - t0); };
  resetB.addEventListener('click', function () { K.redo(); });
  var setBusy = function (on, msg) {
    busy += on ? 1 : -1;
    K.controls.forEach(function (c) { c.disabled = busy > 0 || c.hasAttribute('data-cd-locked'); });
    if (busy > 0) el.setAttribute('data-cd-busy', '1'); else el.removeAttribute('data-cd-busy');
    progress.textContent = msg;
  };
  /* A one-shot: progress line and disabled controls first, the work after the browser has painted them. Requests made while
   * one runs wait in a queue of one (the latest request wins). With opts.quiet the kit renders after the work but does not
   * announce (family 5's first two size tasks: the readout changes once, when the sweep lands). */
  K.oneShot = function (name, label, work, opts) {
    if (busy) { queue = queue.filter(function (q) { return q[0] !== name; }); queue.push([name, label, work, opts]); return; }
    K.pause();
    setBusy(true, label + ' …');
    root.setTimeout(function () {
      var t0 = now();
      work();
      perfLog(id + '/' + name, now() - t0);
      spec.render(true); if (!(opts && opts.quiet)) K.say();
      setBusy(false, '');
      if (queue.length) { var q = queue.shift(); K.oneShot(q[0], q[1], q[2], q[3]); }
      else if (K.wantPlay) { K.wantPlay = false; K.play(); }
    }, UI.settle_ms);
  };
  /* a control the current null does not use is locked (disabled, and kept so across one-shots) */
  K.lock = function (c, on) { if (on) c.setAttribute('data-cd-locked', ''); else c.removeAttribute('data-cd-locked'); c.disabled = on || busy > 0; };
  /* r = [min, max, step, initial] in the slider's own units; map (optional) sends a slider position to the dial's value, so a
   * dial that runs downward (family 2's p, 1.0 -> 0.05) moves right as it falls */
  K.slider = function (key, label, sym, r, onSet, map) {
    map = map || function (v) { return v; };
    var out = mk('output', { text: fx(map(r[3]), 2) });
    var inp = mk('input', { type: 'range', min: r[0], max: r[1], step: r[2], value: r[3], 'aria-valuetext': sym + ' = ' + fx(map(r[3]), 2), 'data-cd-slider': key });
    var timer = 0;
    inp.addEventListener('input', function () {
      var v = map(Number(inp.value));
      out.textContent = fx(v, 2); inp.setAttribute('aria-valuetext', sym + ' = ' + fx(v, 2));
      root.clearTimeout(timer);
      timer = root.setTimeout(function () { onSet(v); }, UI.debounce_ms);
    });
    var lab = mk('label', { 'class': 'cd-slider' }, [label + ' ', inp, ' ', out]);
    ctl.appendChild(lab); K.controls.push(inp);
    return inp;
  };
  K.select = function (key, label, opts, onSet, attr) {
    var s = mk('select', attr || {});
    opts.forEach(function (o) { s.appendChild(mk('option', { value: o[0], text: o[1] })); });
    s.addEventListener('change', function () { onSet(s.value); });
    ctl.appendChild(mk('label', { 'class': 'cd-select' }, [label + ' ', s])); K.controls.push(s);
    return s;
  };
  K.nullSelect = function (opts, onSet) { return K.select('null', 'Null model:', [['off', 'off (the model itself)']].concat(opts), onSet, { 'data-cd-null': '' }); };
  K.button = function (name, text, fn) {
    var b = mk('button', { type: 'button', 'class': 'cd-btn', 'data-cd-oneshot': name, text: text, on: { click: fn } });
    ctl.appendChild(b); K.controls.push(b);
    return b;
  };
  return K;
}

/* ---------------------------------------------------------------- family 1: avalanches (model A) */
function mountF1(el, K) {
  var U = UI.f1, n = PARAMS.gw_n.v, NC = BOUNDS.N_CENS.v, S = { sigma: U.sigma[3], nul: 'off', ev: [], rng: null, fit: null };
  var svg = svgBox('Avalanche sizes on log-log axes: the share of avalanches per unit size against size, with the cut-off bar at the right');
  K.figs.appendChild(svg);
  var sig = function () { return S.nul === 'sub' ? U.sub_sigma : S.sigma; };
  var draw1 = function () { return S.nul === 'ln' ? lognormalSample(1, S.rng)[0] : gwAvalanche(sig(), S.rng); };
  var spec = K.spec;
  spec.reset = function () {
    S.rng = CD.rng(CD.seedFor('cd-f1-' + S.nul + '-' + fx(sig(), 2), 0)); S.ev = []; S.fit = null;
    for (var i = 0; i < U.first; i++) S.ev.push(draw1());
  };
  spec.step = function () { if (S.ev.length >= n) return false; S.ev.push(draw1()); return S.ev.length < n; };
  spec.perFrame = U.per_frame;
  spec.render = function (full) {
    var H = logHist(S.ev), N = S.ev.length, ys = H.bins.map(function (b) { return b.count / (N * b.width); });
    var ymin = Math.pow(10, Math.floor(Math.log10(Math.min.apply(null, ys.concat([1 / (N * NC)]))))), C = chart(svg, {
      x: [1, NC * 10], y: [ymin, 1], xlog: true, ylog: true,
      xlab: 'S, avalanche size', xtip: 'S: avalanche size; the number of events one avalanche sets off in all, starting from one',
      ylab: 'P(S), share per unit size', ytip: 'P(S): the share of avalanches whose size falls in a bin, divided by the bin width; a probability per unit size'
    });
    H.bins.forEach(function (b, i) { C.bar(b.x, [ymin, ys[i]], 'cd-hbar'); });
    if (H.censored) {
      var yc = H.censored / N;
      C.bar(NC * 3, [ymin, yc], 'cd-cbar');
      C.text(NC * 10, yc * 3, censoredLabel(sig()), 'cd-note cd-small', 'end');
    }
    if (S.fit && S.fit.kind === 'table') {
      var t = S.fit.tau, z = hurwitz(t.v, t.xmin), w = t.n / N, xs = [], fy = [];
      for (var k = Math.log10(t.xmin); k <= Math.log10(NC); k += 0.05) { var s = Math.pow(10, k); xs.push(s); fy.push(w * Math.pow(s, -t.v) / z); }
      C.line(xs, fy, 'cd-fit');
    }
    K.stats(thousands(N) + ' avalanches drawn');
  };
  spec.readout = function () {
    var N = S.ev.length, c = S.ev.filter(function (e) { return e.kind === 'censored'; }).length;
    var who = S.nul === 'off' ? 'σ = ' + fx(S.sigma, 2) : S.nul === 'sub' ? 'Null (a): subcritical, σ = ' + fx(U.sub_sigma, 2) : 'Null (b): i.i.d. log-normal sizes';
    var out = who + '. ' + thousands(N) + ' of ' + thousands(n) + ' avalanches drawn; ';
    out += S.nul === 'ln' ? 'share of size 1: ' + sayPct(share(S.ev.filter(function (e) { return e.S === 1; }).length, N), 1) + '.'
      : 'share ' + censoredLabel(sig()) + ': ' + sayPct(share(c, N), 2) + '.';
    if (!S.fit) return out;
    if (S.fit.kind !== 'table') return out + ' Power-law fit: ' + say(S.fit, 2) + '.';
    var t = S.fit.tau, rows = S.fit.rows;
    out += ' Power-law fit: τ̂ = ' + say(t, 3) + ', from x_min = ' + S.fit.xmin + '.';
    rows.slice(1).forEach(function (r) {
      out += r.R === undefined ? ' Against the ' + r.model + ': ' + say(r.params, 2) + '.'
        : ' Against the ' + r.model + ': log-likelihood ratio R = ' + fx(r.R, 1) + ', Vuong p = ' + fx(r.p, 3) + ' (R > 0 leans power law, R < 0 leans ' + r.model + ').';
    });
    if (K.deep) out += ' KS distance ' + fx(S.fit.ks, 4) + '; Clauset se ' + fx(t.se_clauset, 3) + ' (± ' + fx(PARAMS.z95.v * t.se_clauset, 3) + ' at 95 %).';
    return out;
  };
  var table = mk('div', { 'class': 'cd-tablewrap' });
  K.extra.appendChild(table);
  var renderTable = function () {
    table.innerHTML = '';
    if (!S.fit || S.fit.kind !== 'table') return;
    var tb = mk('table', { 'class': 'cd-table' }, [mk('caption', { text: 'Log-likelihood table at x_min = ' + S.fit.xmin + ' (a table, not a verdict)' }),
      mk('tr', {}, ['model', 'log-likelihood', 'parameters', 'R', 'p'].map(function (h) { return mk('th', { scope: 'col', text: h }); }))]);
    S.fit.rows.forEach(function (r) {
      var p = r.params, ps = p.kind === 'edge' ? say(p, 2) : Object.keys(p).filter(function (k) { return typeof p[k] === 'number'; }).map(function (k) { return k + ' = ' + fx(p[k], 3); }).join(', ');
      tb.appendChild(mk('tr', {}, [r.model, r.loglik === undefined ? '—' : fx(r.loglik, 1), ps, r.R === undefined ? '—' : fx(r.R, 1), r.p === undefined ? '—' : fx(r.p, 3)].map(function (c) { return mk('td', { text: c }); })));
    });
    table.appendChild(tb);
  };
  var baseRender = spec.render;
  spec.render = function (full) { baseRender(full); if (full) renderTable(); };
  var sl = K.slider('sigma', 'Branching ratio σ', 'σ', U.sigma, function (v) { S.sigma = v; K.redo(); });
  K.nullSelect([['sub', '(a) subcritical, σ = ' + fx(U.sub_sigma, 1)], ['ln', '(b) i.i.d. log-normal sizes']], function (v) { S.nul = v; K.lock(sl, v !== 'off'); K.redo(); });
  K.button('fit', 'Fit a power law', function () {
    K.oneShot('fit', 'Drawing the full sample and fitting', function () {
      while (S.ev.length < n) S.ev.push(draw1());
      S.fit = fitAvalanches(S.ev);
    });
  });
}

/* ---------------------------------------------------------------- family 2: branching ratio under subsampling (model B) */
function mountF2(el, K) {
  var U = UI.f2, B = PARAMS.modelB.v, S = { p: 1, nul: 'off', A: null, a: null, est: null, cur: U.window };
  var svg = svgBox('Activity against time: the full activity A and the subsampled count a over a moving window');
  K.figs.appendChild(svg);
  var svgR = null, svgP = null;
  if (K.deep) {
    svgR = svgBox('Autocorrelation r_k of the subsampled count against lag k, with the fitted b sigma^k');
    svgP = svgBox('The residual sum of squares of the MR fit against sigma on the grid');
    K.figs.appendChild(svgR); K.figs.appendChild(svgP);
  }
  var gen = function () {
    var sg = S.nul === 'iid' ? PARAMS.iid_null.v.sigma : B.sigma, hh = S.nul === 'iid' ? PARAMS.iid_null.v.h : B.h;
    S.A = activity(sg, hh, B.n_mount, B.burn, CD.rng(CD.seedFor('cd-f2-A-' + S.nul, 0)));
    S.a = subsample(S.A, S.p, CD.rng(CD.seedFor('cd-f2-S-' + S.nul + '-' + fx(S.p, 2), 0)));
    S.est = mr(S.a, CD.rng(CD.seedFor('cd-f2-B-' + S.nul + '-' + fx(S.p, 2), 0)));
  };
  var spec = K.spec;
  spec.reset = function () { S.cur = U.window; };
  spec.step = function () { S.cur = S.cur + 1 < S.A.length ? S.cur + 1 : U.window; return true; };
  spec.perFrame = U.per_frame;
  spec.render = function (full) {
    var lo = S.cur - U.window, xs = [], ya = [], yb = [], mx = 1;
    for (var t = lo; t < S.cur; t++) { xs.push(t); ya.push(S.A[t]); yb.push(S.a[t]); mx = Math.max(mx, S.A[t]); }
    var C = chart(svg, { x: [lo, S.cur], y: [0, mx * 1.05],
      xlab: 't, time step', xtip: 't: time step; one generation of the driven process',
      ylab: 'activity', ytip: 'A: events in one step (light); a: the events a partial recording sees (dark), each kept with probability p' });
    C.line(xs, ya, 'cd-lineA'); C.line(xs, yb, 'cd-lineB');
    if (full && K.deep && S.est && S.est.kind === 'value') {
      var r = S.est.rk, ks = r.map(function (_, i) { return i + 1; }), fy = ks.map(function (k) { return S.est.b.v * Math.pow(S.est.v, k); });
      var R = chart(svgR, { x: [0, ks.length + 1], y: [Math.min(0, Math.min.apply(null, r)), Math.max(0.05, Math.max.apply(null, r)) * 1.1],
        xlab: 'k, lag', xtip: 'k: lag in time steps between the two counts compared',
        ylab: 'r_k', ytip: 'r_k: the autocorrelation of the recorded count at lag k; MR fits b σ^k to it' });
      ks.forEach(function (k, i) { R.dot(k, r[i], 'cd-pt'); }); R.line(ks, fy, 'cd-fit');
      var pr = S.est.profile, Pc = chart(svgP, { x: [pr.x[0], pr.x[pr.x.length - 1]], y: [0, Math.max.apply(null, pr.y)],
        xlab: 'σ on the grid', xtip: 'σ: the branching ratio tried by the profile; the grid is open at 0',
        ylab: 'RSS(σ)', ytip: 'RSS: the residual sum of squares of r_k against b(σ) σ^k; MR takes its minimum' });
      Pc.line(pr.x, pr.y, 'cd-fit');
    }
  };
  spec.readout = function () {
    var e = S.est, who = S.nul === 'iid' ? 'Null: i.i.d. Poisson activity (σ = 0, h = ' + PARAMS.iid_null.v.h + ')' : 'Driven activity at σ = ' + fx(B.sigma, 2);
    var out = who + ', recorded with p = ' + fx(S.p, 2) + '. ';
    if (e.kind !== 'value') return out + 'MR: ' + say(e, 3) + '.';
    out += 'Naive dial ' + say(e.naive, 3) + '; MR dial σ̂ = ' + say(e, 3) + '.';
    if (K.deep) out += ' b̂ = ' + say(e.b, 3) + '; bootstrap blocks of ' + e.boot_len + ' steps (' + e.dependence + ').';
    return out;
  };
  var est = function () { K.oneShot('estimate', 'Estimating the dial with block-bootstrap intervals', gen); };
  K.slider('p', 'Recorded fraction p (right = less recorded)', 'p', [0, U.p_steps, 1, 0], function (v) { S.p = v; est(); }, function (k) { return Number((1 - U.p_step * k).toFixed(2)); });
  K.nullSelect([['iid', 'i.i.d. Poisson activity (σ = 0)']], function (v) { S.nul = v; est(); });
  K.init = est;
}

/* ---------------------------------------------------------------- family 3: critical slowing down (model C) */
function mountF3(el, K) {
  var U = UI.f3, MC = PARAMS.modelC.v, S = { s: U.s[3], nul: 'off', A: null, B: null, cur: 0 };
  var mkPanel = function (label) { var s = svgBox(label); K.figs.appendChild(s); return s; };
  var svgA = mkPanel('Panel A: the state x against time, driven toward a fold (or the null)');
  var svgB = mkPanel('Panel B: the state x against time, driven through a pitchfork');
  var svgI = K.deep ? mkPanel('Rolling lag-one autocorrelation of each detrended series against time') : null;
  var series = function (which, tag) {
    var o = modelC(which, which === 'ou' ? {} : { s: S.s }, CD.rng(CD.seedFor('cd-f3-' + tag + '-' + fx(S.s, 2), 0)));
    var tr = ewsTrends(o.y, CD.rng(CD.seedFor('cd-f3-sur-' + tag + '-' + fx(S.s, 2), 0)));
    return { o: o, tr: tr, which: which, n: o.y.length };
  };
  var spec = K.spec;
  var total = function () { return Math.max(S.A ? S.A.n : 0, S.B ? S.B.n : 0); };
  spec.reset = function () { S.cur = total(); };
  spec.step = function () { S.cur = S.cur < total() ? S.cur + 1 : 1; return true; };
  spec.perFrame = U.per_frame;
  var lam = function (P, k) {
    var m = P.o.kind === 'tipped' ? P.o.mus[k] : P.o.mu[k];
    if (P.which === 'ou') return { v: -1, m: m, s: MC.ou.s0 + (MC.ou.s1 - MC.ou.s0) * k / (P.n - 1) };
    if (P.which === 'fold') return m > 0 ? { v: -2 * Math.sqrt(m), m: m } : { none: true, m: m };
    return m < 0 ? { v: m, m: m } : m > 0 ? { v: -2 * m, m: m } : { none: true, m: m };
  };
  var drawPanel = function (svg, P, title) {
    if (!P) { while (svg.firstChild) svg.removeChild(svg.firstChild); svg.setAttribute('aria-label', 'Panel B is not used by the null'); return; }
    var o = P.o, dt = MC.dt, k = Math.min(S.cur, P.n), xs = [], ys = [], lo = Infinity, hi = -Infinity;
    for (var i = 0; i < P.n; i++) { lo = Math.min(lo, o.y[i]); hi = Math.max(hi, o.y[i]); }
    for (i = 0; i < k; i += U.draw_stride) { xs.push(i * dt); ys.push(o.y[i]); }
    if (k > 0) { xs.push((k - 1) * dt); ys.push(o.y[k - 1]); }
    var C = chart(svg, { x: [0, MC.n_steps * dt], y: [Math.min(lo, BOUNDS.X_ABS.v * (P.which === 'fold' ? 1 : 0)), hi + (hi - lo) * 0.1 + 1e-9],
      xlab: 't, time', xtip: 't: time in model units; the control parameter μ is ramped slowly along it',
      ylab: 'x, state', ytip: 'x: the system’s state; a ball rolling in a bowl that flattens as μ is ramped' });
    C.line(xs, ys, 'cd-lineB');
    C.text(MC.n_steps * dt * 0.02, hi + (hi - lo) * 0.05, title + (o.kind === 'tipped' ? ' · tipped at t = ' + fx(o.t, 1) : ''), 'cd-note');
  };
  spec.render = function (full) {
    if (S.nul === 'ou') { drawPanel(svgA, S.A, 'OU null, noise rising'); drawPanel(svgB, null); }
    else { drawPanel(svgA, S.A, 'A: fold'); drawPanel(svgB, S.B, 'B: pitchfork'); }
    if (full && svgI) {
      var rows = [S.A, S.B].filter(Boolean).map(function (P) { return P.tr.kind === 'table' ? P.tr.rows[0].curve : null; }).filter(Boolean);
      var ys = [].concat.apply([], rows.map(function (c) { return c.y; }));
      var I = chart(svgI, { x: [0, MC.n_steps * MC.dt], y: [ys.length ? Math.min.apply(null, ys) : 0, 1],
        xlab: 't, time (window end)', xtip: 't: the end of each rolling window, in model units',
        ylab: 'AR(1)', ytip: 'AR(1): the lag-one autocorrelation of the detrended state inside the window; it rises toward 1 as recovery slows' });
      rows.forEach(function (c, j) { I.line(c.x.map(function (t) { return t * MC.dt; }), c.y, j ? 'cd-lineA' : 'cd-lineB'); });
    }
    if (K.deep && S.A) {
      var parts = [S.A, S.B].filter(Boolean).map(function (P) {
        var k = Math.max(0, Math.min(S.cur, P.n) - 1), L = lam(P, k);
        return P.which + ' at μ = ' + fx(L.m, 3) + ': ' + (L.none ? 'no stable state' : 'λ = ' + fx(L.v, 3) + ', AR(1) = e^(λΔt) = ' + fx(Math.exp(L.v * MC.dt), 4) + ', variance s²/(2|λ|) = ' + fx((L.s === undefined ? S.s : L.s) * (L.s === undefined ? S.s : L.s) / (2 * Math.abs(L.v)), 5));
      });
      K.stats(parts.join(' · '));
    }
  };
  var sayP = function (P) {
    var o = P.o, name = P.which === 'fold' ? 'Fold' : P.which === 'pitchfork' ? 'Pitchfork' : 'OU null';
    var head = name + (o.kind === 'tipped' ? ' (tipped at t = ' + fx(o.t, 1) + ')' : P.which === 'fold' ? ' (did not tip within the run)' : '') + ': ';
    if (P.tr.kind !== 'table') return head + say(P.tr, 3) + '.';
    return head + P.tr.rows.map(function (r) {
      var lab = r.model === 'ar1' ? 'AR(1)' : r.model;
      if (r.tau.kind !== 'value' || r.p.kind !== 'value') return lab + ' trend ' + say(r.tau.kind !== 'value' ? r.tau : r.p, 3);
      return lab + ' trend τ_K = ' + fx(r.tau.v, 2) + ', surrogate p = ' + fx(r.p.v, 3) + ' ± ' + fx(PARAMS.z95.v * r.p.se, 3);
    }).join('; ') + '.';
  };
  spec.readout = function () {
    var head = S.nul === 'ou' ? 'Null: stationary OU, noise rising ' + fx(MC.ou.s0, 2) + ' to ' + fx(MC.ou.s1, 2) + '. ' : 'Noise s = ' + fx(S.s, 2) + '. ';
    return head + [S.A, S.B].filter(Boolean).map(sayP).join(' ');
  };
  var sl;
  var run = function () {
    if (sl) K.lock(sl, S.nul === 'ou');
    K.oneShot('trends-A', 'Panel A: indicators and ' + PARAMS.surrogates.v + ' surrogates', function () { S.A = series(S.nul === 'ou' ? 'ou' : 'fold', S.nul === 'ou' ? 'ou' : 'fold'); S.B = null; S.cur = S.A.n; });
    if (S.nul !== 'ou') K.oneShot('trends-B', 'Panel B: indicators and ' + PARAMS.surrogates.v + ' surrogates', function () { S.B = series('pitchfork', 'pitch'); S.cur = total(); });
  };
  /* the second request queues behind the first (a queue of one), so the two panels run as two one-shots */
  sl = K.slider('s', 'Noise s', 's', U.s, function (v) { S.s = v; run(); });
  K.nullSelect([['ou', 'stationary OU with rising noise']], function (v) { S.nul = v; run(); });
  K.init = run;
}

/* ---------------------------------------------------------------- family 4: spatial correlations (model D) */
function mountF4(el, K) {
  var U = UI.f4, S = { T: U.T[3], L: U.L0, nul: 'off', lat: null, ring: [], rng: null, cav: null, agg: null };
  var cv = mk('canvas', { 'class': 'cd-field', role: 'img', width: U.px, height: U.px, 'aria-label': 'The spin field: each square one site, two colours for up and down' });
  var svg = svgBox('Connected correlation C of the current snapshot against distance r');
  var svgC = svgBox('Cavagna panel: r0 against box size L on log-log axes, with its 95 % intervals');
  K.figs.appendChild(cv); K.figs.appendChild(svg); K.figs.appendChild(svgC);
  var ctx = cv.getContext('2d');
  var off = doc().createElement('canvas'), octx = null, img = null;
  var spec = K.spec;
  var push = function (f) { S.ring.push(f); if (S.ring.length > U.ring) S.ring.shift(); };
  var stepOnce = function () {
    if (S.nul === 'dnull') { push(dNullField(S.L, S.rng, S.K)); return; }
    CC.toy.models.ising.sweep(S.lat.s, S.lat.nb, S.lat.N, { T: S.T, h: 0 }, S.rng); push(Int8Array.from(S.lat.s));
  };
  spec.reset = function () {
    S.rng = CD.rng(CD.seedFor('cd-f4-' + S.nul + '-' + S.L + '-' + fx(S.T, 2), 0)); S.ring = []; S.cav = null;
    off.width = S.L; off.height = S.L; octx = off.getContext('2d'); img = octx.createImageData(S.L, S.L);
    if (S.nul === 'dnull') S.K = dNullKernel(S.L);
    else {
      S.lat = isingLattice('square', S.L, S.T, S.rng);
      wolffFlips(S.lat, PARAMS.wolff_flips.v, S.rng);
      push(Int8Array.from(S.lat.s));
    }
    while (S.ring.length < U.ring) stepOnce();
    aggregate();
  };
  var aggregate = function () {
    var vs = new Float64Array(S.ring.length), sk = new Float64Array(S.ring.length);
    S.ring.forEach(function (f, i) { var v = variance(f), q = skewness(f); vs[i] = v.kind === 'value' ? v.v : NaN; sk[i] = q.kind === 'value' ? q.v : NaN; });
    S.agg = { r0: r0Of(S.ring, S.L), moran: moranOf(S.ring, S.L), p1: p1Of(S.ring), vari: blockedMean(vs), skew: blockedMean(sk) };
  };
  spec.step = function () { stepOnce(); return true; };
  spec.perFrame = U.per_frame;
  spec.render = function (full) {
    var f = S.ring[S.ring.length - 1], d = img.data, dn = S.nul === 'dnull';
    for (var i = 0; i < f.length; i++) {
      var u = dn ? 1 / (1 + Math.exp(-f[i])) : (f[i] + 1) / 2;   /* the logistic map sends the real line into (0, 1) */
      d[4 * i] = 59 + (245 - 59) * u; d[4 * i + 1] = 130 + (158 - 130) * u; d[4 * i + 2] = 246 + (11 - 246) * u; d[4 * i + 3] = 255;
    }
    octx.putImageData(img, 0, 0); ctx.imageSmoothingEnabled = false; ctx.drawImage(off, 0, 0, cv.width, cv.height);
    var C = corrFunc(f, S.L), y = C.y, lo = Math.min.apply(null, y), hi = Math.max.apply(null, y);
    var raw = y.map(function (c) { return c + C.mean * C.mean; });
    if (K.deep) hi = Math.max(hi, Math.max.apply(null, raw));
    var G = chart(svg, { x: [0, C.x[C.x.length - 1]], y: [Math.min(lo, 0), hi * 1.05 + 1e-9],
      xlab: 'r, distance in sites', xtip: 'r: lattice distance along the axes, in sites, up to half the box',
      ylab: 'C(r)', ytip: 'C(r): the connected correlation, how much two sites r apart move together once the snapshot mean is taken off' });
    G.line([0, C.x[C.x.length - 1]], [0, 0], 'cd-zero');
    G.line(C.x, y, 'cd-lineB');
    if (K.deep) G.line(C.x, raw, 'cd-lineA');
    if (full) aggregate();
    var a = S.agg;
    K.stats('last ' + S.ring.length + ' frames: r₀ ' + (a.r0.kind === 'value' ? fx(a.r0.v, 2) : a.r0.kind) + ', P₁ ' + (a.p1.kind === 'value' ? fx(a.p1.v, 3) : a.p1.kind) + (K.deep ? ', Moran I ' + (a.moran.kind === 'value' ? fx(a.moran.v, 3) : a.moran.kind) : '') + (K.deep ? ' · light line: raw correlation (mean not removed)' : ''));
    if (full) drawCav();
  };
  var drawCav = function () {
    var rows = S.cav ? S.cav.rows.filter(function (r) { return r.r0.kind === 'value'; }) : [];
    var C = chart(svgC, { x: [10, 100], y: [1, 100], xlog: true, ylog: true,   /* r0 < L/2 <= 32 and r0 >= 1 site for every L in {16, 32, 64} */
      xlab: 'L, box size', xtip: 'L: the side of the square box, in sites',
      ylab: 'r₀, first zero of C(r)', ytip: 'r₀: the distance at which the connected correlation first reaches zero; a patch-size proxy (Cavagna et al. 2010)' });
    rows.forEach(function (r) { C.bar(r.L, [r.r0.lo, r.r0.hi], 'cd-ebar'); C.dot(r.L, r.r0.v, 'cd-pt'); });
    if (!S.cav) C.text(12, 50, 'press “Measure r₀ against box size”', 'cd-note');
  };
  spec.readout = function () {
    var a = S.agg, who = S.nul === 'dnull' ? 'Null: noise plus a smooth field of width L/4, redrawn every step' : 'Ising field at T = ' + fx(S.T, 2) + ' (T_c = ' + fx(ISING_TC, 3) + ')';
    var out = who + ', L = ' + S.L + '. Over the last ' + S.ring.length + ' frames: r₀ = ' + say(a.r0, 2);
    if (a.r0.kind === 'value' && a.r0.censored) out += ' (' + a.r0.censored + ' of ' + a.r0.n_snap + ' snapshots had no zero inside L/2 and count as L/2, so this is a lower bound)';
    out += '; one-sweep persistence P₁ = ' + say(a.p1, 3) + '.';
    if (K.deep) out += ' Moran I = ' + say(a.moran, 3) + '; spatial variance ' + say(a.vari, 3) + '; spatial skewness ' + say(a.skew, 3) + '.';
    if (S.cav) out += ' Measured afresh on ' + PARAMS.cavagna.v.snaps + ' independent snapshots per box size (not the live frames, so its r₀ need not match the one above): ' + S.cav.rows.map(function (r) { return 'r₀(' + r.L + ') = ' + say(r.r0, 2); }).join('; ') + '; κ = ' + say(S.cav.kappa, 2) + '.';
    return out;
  };
  var tS = K.slider('T', 'Temperature T', 'T', U.T, function (v) { S.T = v; K.redo(); });
  K.select('L', 'Box L:', U.L.map(function (L) { return [String(L), L + ' × ' + L]; }), function (v) { S.L = Number(v); K.redo(); }, { 'data-cd-size': '' }).value = String(U.L0);
  K.nullSelect([['dnull', 'smooth common driver (D-null)']], function (v) { S.nul = v; K.lock(tS, v !== 'off'); K.redo(); });
  K.button('cavagna', 'Measure r₀ against box size', function () {
    K.oneShot('cavagna', 'Measuring r₀ at L = ' + PARAMS.cavagna.v.L.join(', ') + ' (' + PARAMS.cavagna.v.snaps + ' snapshots each)', function () {
      S.cav = cavagnaPanel(S.nul === 'dnull' ? { model: 'dnull' } : { model: 'ising', T: S.T }, CD.rng(CD.seedFor('cd-f4-cav-' + S.nul + '-' + fx(S.T, 2), 0)));
    });
  });
}

/* ---------------------------------------------------------------- family 5: finite-size scaling (model E) */
/* Where U_2L - U_L changes sign on a temperature grid, read from the curves' central values: every bracket [T_i, T_i+1]
 * over which the difference changes sign or touches zero. A pair with no bracket kept one sign on the whole grid. */
function signBrackets(a, b) {
  var out = [], d = a.y.map(function (y, i) { return b.y[i] - y; });
  for (var i = 0; i + 1 < d.length; i++) if (d[i] * d[i + 1] <= 0) out.push([a.x[i], a.x[i + 1]]);
  return { brackets: out, sign: d[0] < 0 ? 'negative' : 'positive' };
}
function mountF5(el, K) {
  var U = UI.f5, Ls = PARAMS.fss_L.v, S = { T: U.T[3], k: U.k0, nul: 'off', q: 'U', bnu: U.bnu[3], inu: U.inu[3], lat: null, rng: null, fss: null, chain: null };
  var cv = mk('canvas', { 'class': 'cd-field', role: 'img', width: U.px, height: U.px, 'aria-label': 'The live lattice: each square one spin, two colours for up and down' });
  var svg = svgBox('Finite-size scaling: the chosen quantity against temperature T, one curve per box size, with 95 % intervals and the live T marked');
  var svgC = K.deep ? svgBox('Data collapse: the mean absolute magnetisation times L to the power beta over nu, against T minus T_c times L to the power 1 over nu, one curve per box size') : null;
  K.figs.appendChild(cv); K.figs.appendChild(svg); if (svgC) K.figs.appendChild(svgC);
  var ctx = cv.getContext('2d'), off = doc().createElement('canvas'), octx = null, img = null;
  var chainMode = function () { return S.nul === 'chain'; };
  var sizes = function () { return chainMode() ? U.chain_L : Ls; };
  var Q = {
    U: { lab: 'U_L, Binder cumulant', tip: 'U_L = 1 − ⟨m⁴⟩/(3⟨m²⟩²): the Binder cumulant of the magnetisation m at box size L; curves for different L cross at a transition' },
    chi: { lab: 'χ, susceptibility', tip: 'χ = (N/T)(⟨m²⟩ − ⟨|m|⟩²): how strongly the magnetisation fluctuates; its peak sharpens as L grows' },
    absm: { lab: '⟨|m|⟩, magnetisation', tip: '⟨|m|⟩: the mean absolute magnetisation per spin m = M/N; order sets in below T_c' }
  };
  var chainCurves = function () {
    var Ts = Array.from(gridOf(U.chain_T));
    return { rows: U.chain_L.map(function (L) {
      var y = Ts.map(function (T) { return isingChainExact(L, T).v; });
      return { L: L, U: { kind: 'curve', x: Ts, y: y, lo: y.slice(), hi: y.slice() } };
    }) };
  };
  var spec = K.spec;
  spec.reset = function () {
    var L = sizes()[S.k];
    S.rng = CD.rng(CD.seedFor('cd-f5-' + S.nul + '-' + L + '-' + fx(S.T, 2), 0));
    S.lat = isingLattice(chainMode() ? 'chain' : 'square', L, S.T, S.rng);
    wolffFlips(S.lat, PARAMS.wolff_flips.v, S.rng);
    off.width = L; off.height = chainMode() ? 1 : L; octx = off.getContext('2d'); img = octx.createImageData(off.width, off.height);
    if (chainMode() && !S.chain) S.chain = chainCurves();
  };
  /* the square lattice moves by the toy Metropolis sweep (as family 4); the chain by one Wolff sweep-equivalent (the toy sweep
   * is written for four neighbours) */
  spec.step = function () {
    if (chainMode()) wolffFlips(S.lat, 1, S.rng);
    else CC.toy.models.ising.sweep(S.lat.s, S.lat.nb, S.lat.N, { T: S.T, h: 0 }, S.rng);
    return true;
  };
  spec.perFrame = U.per_frame;
  var lineOf = function (i) { return 'cd-l' + i; };
  var drawCurves = function () {
    var rows = chainMode() ? S.chain.rows : S.fss.rows, q = chainMode() ? 'U' : S.q, grid = chainMode() ? U.chain_T : PARAMS.fss_T_grid.v;
    var lo = Infinity, hi = -Infinity;
    rows.forEach(function (r) { r[q].lo.forEach(function (v) { lo = Math.min(lo, v); }); r[q].hi.forEach(function (v) { hi = Math.max(hi, v); }); });
    if (q === 'U') { lo = Math.min(lo, 0); hi = Math.max(hi, U.ref.U_star); }
    var C = chart(svg, { x: [grid[0], grid[1]], y: [Math.min(lo, 0), hi + (hi - lo) * 0.08],
      xlab: 'T, temperature', xtip: 'T: temperature in units of the coupling (J = k_B = 1)', ylab: Q[q].lab, ytip: Q[q].tip });
    rows.forEach(function (r, i) {
      var c = r[q];
      if (!chainMode()) c.x.forEach(function (x, j) { C.bar(x, [c.lo[j], c.hi[j]], 'cd-ebar'); });
      C.line(c.x, c.y, lineOf(i));
      C.text(c.x[c.x.length - 1], c.y[c.y.length - 1], 'L = ' + r.L, 'cd-note cd-small', 'end');
    });
    if (K.deep && q === 'U' && !chainMode()) { C.line([grid[0], grid[1]], [U.ref.U_star, U.ref.U_star], 'cd-mark'); C.text(grid[0], U.ref.U_star, ' U* ≈ ' + fx(U.ref.U_star, 3), 'cd-note cd-small'); }
    if (C.inX(S.T)) C.line([S.T, S.T], [Math.min(lo, 0), hi], 'cd-zero');
    if (chainMode()) C.text(grid[1], hi, 'exact, T = ' + fx(grid[0], 2) + ' to ' + fx(grid[1], 2) + ' ', 'cd-note cd-small', 'end');
  };
  var drawCollapse = function () {
    if (chainMode()) { while (svgC.firstChild) svgC.removeChild(svgC.firstChild); svgC.setAttribute('aria-label', 'Data collapse: not drawn for the chain, which has no transition at any T above zero'); return; }
    svgC.setAttribute('aria-label', 'Data collapse: the mean absolute magnetisation times L to the power beta over nu, against T minus T_c times L to the power 1 over nu, one curve per box size');
    var pts = S.fss.rows.map(function (r) {
      return { L: r.L, x: r.absm.x.map(function (T) { return (T - ISING_TC) * Math.pow(r.L, S.inu); }), y: r.absm.y.map(function (m) { return m * Math.pow(r.L, S.bnu); }) };
    });
    var xs = [].concat.apply([], pts.map(function (p) { return p.x; })), ys = [].concat.apply([], pts.map(function (p) { return p.y; }));
    var C = chart(svgC, { x: [Math.min.apply(null, xs), Math.max.apply(null, xs)], y: [0, Math.max.apply(null, ys) * 1.05],
      xlab: '(T − T_c) L^(1/ν)', xtip: 'the distance from the exact Onsager T_c = 2.269, stretched by L^(1/ν); ν is the correlation-length exponent (exact 2D Ising: 1/ν = 1)',
      ylab: '⟨|m|⟩ L^(β/ν)', ytip: 'the mean absolute magnetisation, rescaled by L^(β/ν); β is the order-parameter exponent (exact 2D Ising: β/ν = 1/8)' });
    pts.forEach(function (p, i) { C.line(p.x, p.y, lineOf(i)); p.x.forEach(function (x, j) { C.dot(x, p.y[j], 'cd-d' + i); }); });
  };
  spec.render = function (full) {
    var s = S.lat.s, d = img.data, m = 0;
    for (var i = 0; i < s.length; i++) {
      var u = (s[i] + 1) / 2; m += s[i];
      d[4 * i] = 59 + (245 - 59) * u; d[4 * i + 1] = 130 + (158 - 130) * u; d[4 * i + 2] = 246 + (11 - 246) * u; d[4 * i + 3] = 255;
    }
    octx.putImageData(img, 0, 0); ctx.imageSmoothingEnabled = false; ctx.drawImage(off, 0, 0, cv.width, cv.height);
    K.stats('live ' + (chainMode() ? 'chain of ' + S.lat.N + ' spins' : S.lat.L + ' × ' + S.lat.L + ' lattice') + ' at T = ' + fx(S.T, 2) + ': m = ' + fx(m / s.length, 3));
    if (full) { drawCurves(); if (svgC) drawCollapse(); }
  };
  var crossWords = function (rows, grid) {
    return rows.slice(1).map(function (r, i) {
      var a = rows[i], B = signBrackets(a.U, r.U), name = 'U_' + r.L + ' − U_' + a.L;
      if (!B.brackets.length) return name + ' keeps one sign (' + B.sign + ') on the whole grid T = ' + fx(grid[0], 2) + ' to ' + fx(grid[1], 2);
      return name + ' changes sign in ' + B.brackets.map(function (b) { return 'the grid bracket T = ' + fx(b[0], 2) + ' to ' + fx(b[1], 2); }).join(' and in ');
    }).join('; ') + '.';
  };
  spec.readout = function () {
    var L = sizes()[S.k], out = (chainMode() ? 'Null: the 1D Ising chain at L = ' + U.chain_L.join(', ') + ', exact. ' : '2D Ising, T_c = ' + fx(ISING_TC, 3) + ' (Onsager), Wolff runs at L = ' + Ls.join(', ') + '. ');
    out += 'Live ' + (chainMode() ? 'chain of ' + L : L + ' × ' + L) + ' at T = ' + fx(S.T, 2) + '. ';
    if (chainMode()) return out + crossWords(S.chain.rows, U.chain_T) + ' The curves meet only as T → 0.';
    var rows = S.fss.rows, j = 0;
    rows[0].U.x.forEach(function (T, i) { if (Math.abs(T - ISING_TC) < Math.abs(rows[0].U.x[j] - ISING_TC)) j = i; });
    out += crossWords(rows, PARAMS.fss_T_grid.v);
    out += ' At the grid point nearest T_c (T = ' + fx(rows[0].U.x[j], 2) + '): ' + rows.map(function (r) {
      return 'U_' + r.L + ' = ' + say({ kind: 'value', v: r.U.y[j], lo: r.U.lo[j], hi: r.U.hi[j] }, 3);
    }).join('; ') + '.';
    if (K.deep) out += ' U* ≈ ' + fx(U.ref.U_star, 4) + ' marked (Kamieniarz and Blöte 1993); collapse drawn at β/ν = ' + fx(S.bnu, 3) + ' (exact 1/8) and 1/ν = ' + fx(S.inu, 2) + ' (exact 1).';
    return out;
  };
  K.slider('T', 'Temperature T', 'T', U.T, function (v) { S.T = v; K.redo(); });
  var sizeSel = K.select('L', 'Box:', [0, 1, 2].map(function (k) { return [String(k), '']; }), function (v) { S.k = Number(v); K.redo(); }, { 'data-cd-size': '' });
  var sizeText = function () { Array.prototype.forEach.call(sizeSel.options, function (o, k) { var L = sizes()[k]; o.textContent = chainMode() ? 'chain of ' + L : L + ' × ' + L; }); };
  sizeText(); sizeSel.value = String(U.k0);
  var qSel = K.select('q', 'Show:', [['absm', '⟨|m|⟩, the magnet’s pull'], ['chi', 'χ, its touchiness'], ['U', 'U_L, the Binder ratio']], function (v) { S.q = v; spec.render(true); K.say(); });
  qSel.value = S.q;
  var collapse = K.deep ? [
    K.slider('bnu', 'β/ν', 'β/ν', U.bnu, function (v) { S.bnu = v; drawCollapse(); K.say(); }),
    K.slider('inu', '1/ν', '1/ν', U.inu, function (v) { S.inu = v; drawCollapse(); K.say(); })] : [];
  K.nullSelect([['chain', '1D Ising chain (no transition at T > 0)']], function (v) { S.nul = v; sizeText(); [qSel].concat(collapse).forEach(function (c) { K.lock(c, v !== 'off'); }); K.redo(); });
  /* the sweep, one size per task (Ruling A9): the rng is a local of K.init, created once and passed to the three tasks; it is
   * never stored on S, and spec.reset and the live strip never read it, so the table is bit-identical to fssSweep's at this
   * seed. L = 8 and 16 land quietly (drawn, not announced); the readout changes once, when L = 32 lands. The total is the sum of
   * the three sizes' own work (Ruling A10), judged against 2000 ms; the wall-clock span, which on a page of many mounts also
   * holds the other mounts' one-shots, is information only (__cdInfo), deliberately unbounded. */
  K.init = function () {
    var rng = CD.rng(CD.seedFor('cd-f5-fss', 0)), Ts = Array.from(gridOf(PARAMS.fss_T_grid.v)), Cl = PARAMS.fss_clusters.v, t0 = 0, acc = 0, nT = Ts.length;
    S.fss = { kind: 'table', rows: [] };
    spec.reset();
    Ls.forEach(function (L, i) {
      var done = Ls.slice(0, i), todo = Ls.slice(i);
      var label = (done.length ? 'L = ' + done.join(' and ') + ' measured; computing L = ' + L : 'Computing L = ' + L) + ' (' + todo.join(' and ') + ' to come): U_L, χ and ⟨|m|⟩ on ' + nT + ' temperatures (Wolff)';
      K.oneShot('fss/L' + L, label, function () {
        var tS = now();
        if (i === 0) t0 = tS;
        S.fss.rows.push(fssSize(L, Ts, Cl, rng));
        acc += now() - tS;
        if (i === Ls.length - 1) {
          K.debug.fss = S.fss;
          perfLog('f5/fss/total', acc);
          (root.__cdInfo = root.__cdInfo || {})['f5/fss/span'] = now() - t0;
        }
      }, { quiet: i < Ls.length - 1 });
    });
  };
}

/* ---------------------------------------------------------------- family 6: response peaks (model F) */
function mountF6(el, K) {
  var U = UI.f6, S = { sigma: U.sigma[3], nul: 'off', i: 0, cw: null, loop: null, kc: null, kcd: null, fis: null };
  var svgX = svgBox('Susceptibility χ against temperature T on a log axis: the mean-field model and the first-order model, the selected one bright');
  var svgM = svgBox('Order parameter m against temperature T, swept up and then down, with the current point of the sweep marked');
  var svgD = svgBox('Dynamic range Δ in decibels against the branching ratio σ (Kinouchi and Copelli), with the slider’s σ marked');
  var svgF = K.deep ? svgBox('Fisher information with respect to T of the finite Curie–Weiss model, N = ' + PARAMS.fisher.v.N + ': C_V over T squared, a rounded jump whose height per spin does not grow with N') : null;
  [svgX, svgM, svgD, svgF].forEach(function (s) { if (s) K.figs.appendChild(s); });
  var first = function () { return S.nul === 'landau'; };
  var spec = K.spec;
  spec.reset = function () {
    S.cw = curieWeiss();
    var Ts = Array.from(gridOf(U.T_loop)), L = Ts.map(landauLoop), X = Ts.map(landauChiEq);
    S.loop = { T: Ts, up: L.map(function (o) { return o.m_up; }), down: L.map(function (o) { return o.m_down; }), chi: X.map(function (o) { return o.v; }) };
    S.kc = kcDynamicRange(); S.kcd = kcDelta(S.sigma);
    if (K.deep) S.fis = fisherCurve(PARAMS.fisher.v.N);
    S.i = 0;
  };
  /* the sweep path: up the T axis, then back down; the mean-field model has one branch, so its two legs are one curve */
  var path = function () {
    if (first()) { var n = S.loop.T.length; return { n: 2 * n, at: function (i) { return i < n ? { T: S.loop.T[i], m: S.loop.up[i], dir: 'up' } : { T: S.loop.T[2 * n - 1 - i], m: S.loop.down[2 * n - 1 - i], dir: 'down' }; } }; }
    var c = S.cw, k = c.x.length;
    return { n: 2 * k, at: function (i) { return i < k ? { T: c.x[i], m: c.m[i], dir: 'up' } : { T: c.x[2 * k - 1 - i], m: c.m[2 * k - 1 - i], dir: 'down' }; } };
  };
  spec.step = function () { S.i = (S.i + 1) % path().n; return true; };
  spec.perFrame = U.per_frame;
  var drawX = function () {
    var C = chart(svgX, { x: U.T, y: U.chi_y, ylog: true,
      xlab: 'T, temperature', xtip: 'T: temperature in units of the coupling; the mean-field transition is at T = 1',
      ylab: 'χ, susceptibility', ytip: 'χ: the response of the order parameter to a small field; on a log axis, ticked in decades' });
    C.line(S.cw.x, S.cw.y, first() ? 'cd-lineA' : 'cd-lineB');
    C.line(S.loop.T, S.loop.chi, first() ? 'cd-lineB' : 'cd-lineA');
    var Tc = 1 + LANDAU.a_coex;
    C.text(Tc, landauChiEq(Tc).v * 3, 'first-order cusp', 'cd-note cd-small', 'middle');
  };
  var drawM = function () {
    var C = chart(svgM, { x: U.T, y: [0, Math.max(1, Math.max.apply(null, S.loop.up)) * 1.05],   /* the Landau ordered root exceeds 1 below T = 1 */
      xlab: 'T, temperature', xtip: 'T: temperature, swept up and then back down',
      ylab: 'm, order parameter', ytip: 'm: the magnetisation per spin at the local minimum the sweep is following' });
    if (first()) { C.line(S.loop.T, S.loop.up, 'cd-l0'); C.line(S.loop.T, S.loop.down, 'cd-l2'); }
    else C.line(S.cw.x, S.cw.m, 'cd-lineB');
    var p = path().at(S.i);
    if (C.inX(p.T)) C.dot(p.T, p.m, 'cd-pt');
    K.stats('sweep ' + p.dir + ': T = ' + fx(p.T, 3) + ', m = ' + fx(p.m, 3));
  };
  var drawD = function () {
    var k = S.kc, lo = Math.min.apply(null, k.y), hi = Math.max.apply(null, k.y);
    var C = chart(svgD, { x: [k.x[0], k.x[k.x.length - 1]], y: [Math.floor(lo), Math.ceil(hi)],
      xlab: 'σ, branching ratio', xtip: 'σ: the mean number of units one active unit excites (Kinouchi and Copelli 2006)',
      ylab: 'Δ, dynamic range (dB)', ytip: 'Δ = 10 log₁₀(r₀.₉/r₀.₁): the span of stimulus rates the response can tell apart, in decibels' });
    C.line(k.x, k.y, 'cd-lineB');
    C.dot(S.sigma, S.kcd.v, 'cd-pt');
  };
  var drawF = function () {
    var f = S.fis, C = chart(svgF, { x: [f.x[0], f.x[f.x.length - 1]], y: [0, Math.max.apply(null, f.y) * 1.08],
      xlab: 'T, temperature', xtip: 'T: temperature of the finite Curie–Weiss model',
      ylab: 'I(T), Fisher information of all N spins', ytip: 'I(T): the Fisher information of the magnetisation distribution with respect to T; for this model it equals C_V/T²' });
    C.line(f.x, f.y, 'cd-lineB');
  };
  spec.render = function (full) { drawM(); if (full) { drawX(); drawD(); if (svgF) drawF(); } };
  spec.readout = function () {
    var out;
    if (first()) {
      var Tc = 1 + LANDAU.a_coex, Ts = 1 + LANDAU.a_spin;
      out = 'Null: the first-order Landau model. The response within each phase, χ = 1/f″, stays finite: its cusp is ' + fx(landauChiEq(Tc).v, 2) + ' at T = ' + fx(Tc, 3) + ' (11/9, exact), where m jumps from ' + fx(landauOrdered(LANDAU.a_coex), 3) + ' to 0. The up and down sweeps part between T = 1.000 and ' + fx(Ts, 3) + ' (the spinodals): loop area A_h = ' + say(landauLoopArea(), 4) + ' = 5/24. A peak alone does not tell the two apart; the loop does.';
    } else {
      out = 'Mean field (Curie–Weiss): χ = 1/(T − 1) above T_c = 1 and grows without bound as T → 1; m(T) is one curve swept up or down, so the loop area A_h = 0 (exact: one branch).';
    }
    out += ' Kinouchi–Copelli at σ = ' + fx(S.sigma, 2) + ': Δ = ' + fx(S.kcd.v, 2) + ' dB (exact); Δ is largest at σ = ' + fx(S.kc.argmax.v, 2) + ' ± ' + fx(S.kc.argmax.hi - S.kc.argmax.v, 2) + ' (the grid step).';
    if (K.deep) out += ' Fisher information (N = ' + PARAMS.fisher.v.N + '): largest at T = ' + fx(S.fis.argmax.v, 2) + ' ± ' + fx(S.fis.argmax.hi - S.fis.argmax.v, 2) + ' (the grid step), height ' + fx(Math.max.apply(null, S.fis.y), 1) + ' for the ' + PARAMS.fisher.v.N + ' spins together, ' + fx(Math.max.apply(null, S.fis.y) / PARAMS.fisher.v.N, 2) + ' per spin; it is C_V/T², a rounded jump whose height per spin does not grow with N.';
    return out;
  };
  K.slider('sigma', 'Branching ratio σ (third chart)', 'σ', U.sigma, function (v) { S.sigma = v; S.kcd = kcDelta(v); spec.render(true); K.say(); });
  K.nullSelect([['landau', 'first-order transition (Landau)']], function (v) { S.nul = v; S.i = 0; spec.render(true); K.say(); });
}

/* ---------------------------------------------------------------- family 7: max-ent fingerprints (model G) */
function mountF7(el, K) {
  var U = UI.f7, P = PARAMS.snm.v, S = { s: U.s[3], nul: 'off', codes: null, n: 0, rng: null, runs: [], fit: null, ch: null };
  var svgR = svgBox('Rank–frequency of the sampled patterns on log-log axes: how often each pattern occurs against its rank, with a slope −1 reference');
  var svgH = K.deep ? svgBox('The empirical distribution’s specific heat c against the fictitious temperature T_f (Mora and Bialek)') : null;
  K.figs.appendChild(svgR); if (svgH) K.figs.appendChild(svgH);
  var sh = function () { return S.nul === 'still' ? 0 : S.s; };
  var grow = function () { S.codes.set(snmSample(sh(), U.chunk, S.rng), S.n); S.n += U.chunk; };
  var count = function () { S.runs = patternFreqs(S.codes.subarray(0, S.n), Infinity); };
  var spec = K.spec;
  spec.reset = function () {
    S.rng = CD.rng(CD.seedFor('cd-f7-' + S.nul + '-' + fx(sh(), 2), 0)); S.codes = new Int32Array(P.n); S.n = 0; S.fit = null; S.ch = null;
    while (S.n < U.first) grow();
    count();
  };
  spec.step = function () { if (S.n >= P.n) return false; grow(); return S.n < P.n; };
  spec.perFrame = U.per_frame;
  spec.render = function (full) {
    if (full) {
      count();
      var f = S.runs.slice(0, P.ranks), ranks = f.map(function (_, r) { return r + 1; });
      var C = chart(svgR, { x: [1, Math.pow(10, Math.ceil(Math.log10(P.ranks)))], y: [1, Math.pow(10, Math.ceil(Math.log10(P.n)))], xlog: true, ylog: true,
        xlab: 'rank of the pattern', xtip: 'rank: 1 for the most frequent of the 2^16 possible on/off patterns, 2 for the next, and so on',
        ylab: 'count', ytip: 'count: how many of the samples drawn so far show that pattern; every point is at least 1' });
      ranks.forEach(function (r, i) { C.dot(r, f[i], 'cd-pt'); });
      C.line([1, P.ranks], [f[0], f[0] * Math.pow(P.ranks, U.zipf_ref)], 'cd-mark');
      if (svgH && S.ch && S.ch.kind === 'curve') {
        var H = chart(svgH, { x: [S.ch.x[0], S.ch.x[S.ch.x.length - 1]], y: [0, Math.max.apply(null, S.ch.y) * 1.08],
          xlab: 'T_f, fictitious temperature', xtip: 'T_f: the empirical distribution raised to the power 1/T_f; T_f = 1 is the data as sampled',
          ylab: 'c(T_f), specific heat', ytip: 'c(T_f) = Var(E)/T_f² with E = −ln p̂: a peak near T_f = 1 is the claimed signature (Mora and Bialek 2011)' });
        H.line(S.ch.x, S.ch.y, 'cd-lineB');
      }
    }
    K.stats(thousands(S.n) + ' of ' + thousands(P.n) + ' samples drawn');
  };
  spec.readout = function () {
    var who = S.nul === 'still' ? 'Null: the hidden dial held still (latent spread 0): ' + P.N + ' independent fair units.' : 'Latent model (Schwab, Nemenman and Mehta): ' + P.N + ' units sharing one hidden dial of spread s_h = ' + fx(S.s, 2) + '; no interaction, no transition.';
    var out = who + ' ' + thousands(S.n) + ' of ' + thousands(P.n) + ' samples, ' + thousands(S.runs.length) + ' distinct patterns; the most frequent holds ' + sayPct(share(S.runs[0], S.n), 2) + '.';
    if (S.fit) out += ' Zipf slope over ranks 1–' + (S.fit.ranks || P.ranks) + ': ' + (S.fit.kind === 'value' ? fx(S.fit.v, 3) + ', against ' + fx(U.zipf_ref, 0) + ' for a Zipf law (the dashed line). The ' + S.fit.B + ' bootstrap resamples gave slopes from ' + fx(S.fit.lo, 3) + ' to ' + fx(S.fit.hi, 3) + ' (their 95 % range); a resample recounts the rare patterns, so that range can sit to one side of the estimate' : say(S.fit, 3)) + '.';
    if (K.deep && S.ch) out += S.ch.kind === 'curve' ? ' c(T_f) is largest at T_f = ' + fx(S.ch.argmax.v, 2) + ' ± ' + fx(S.ch.argmax.hi - S.ch.argmax.v, 2) + ' (the grid step; the grid runs from ' + fx(S.ch.x[0], 2) + ' to ' + fx(S.ch.x[S.ch.x.length - 1], 2) + ', and a largest value on its first or last point is an edge, not a peak).' : ' c(T_f): ' + say(S.ch, 3) + '.';
    return out;
  };
  var sl = K.slider('s', 'Latent spread s_h', 's_h', U.s, function (v) { S.s = v; K.redo(); });
  K.nullSelect([['still', 'latent spread 0: the hidden dial held still']], function (v) { S.nul = v; K.lock(sl, v !== 'off'); K.redo(); });
  K.button('fit', 'Fit the Zipf slope', function () {
    K.oneShot('fit', 'Drawing all ' + thousands(P.n) + ' samples and bootstrapping the slope (' + PARAMS.zipf_B.v.mount + ' resamples)', function () {
      while (S.n < P.n) grow();
      count();
      var c = S.codes, r = CD.rng(CD.seedFor('cd-f7-fit-' + S.nul + '-' + fx(sh(), 2), 0));
      S.fit = zipfSlope(c, PARAMS.zipf_B.v.mount, r);
      if (K.deep) S.ch = specificHeat(c);
    });
  });
}

/* ---------------------------------------------------------------- family 8: dynamical readouts (model H) */
/* lambda-hat in words: its union is a value, or 'absorbed' (the all-pairs mean reached 0 at t0, so the fit stops there), or
 * not-evaluated. */
function sayLambda(o) {
  switch (o.kind) {
    case 'absorbed': return fx(o.v, 3) + ', 95 % interval ' + fx(o.lo, 3) + ' to ' + fx(o.hi, 3) + ' (fitted before the all-pairs mean reached 0 at t = ' + o.t + ')';
    default: return say(o, 3);
  }
}
function mountF8(el, K) {
  var U = UI.f8, R = PARAMS.rbn.v, side = Math.sqrt(R.N), S = { K: U.K[3], nul: 'off', ens: {}, lam: {}, net: null, a: null, b: null, a2: null, b2: null, H: [], last: '', rng: null, sp: null };
  var cv = mk('canvas', { 'class': 'cd-field', role: 'img', width: U.px, height: U.px, 'aria-label': 'The network state: one square per node, bright when on; squares where the perturbed copy differs are marked in amber' });
  var svgH = svgBox('Hamming distance H between perturbed pairs against step t, log axis: the all-pairs mean, the live pair, the line (K/2)^t and the one-step mark K/2');
  var svgL = svgBox('Lambda-hat against in-degree K with 95 % intervals, beside the annealed line ln(K/2)');
  var svgS = svgBox('Welch power spectrum of the summed activity on log-log axes, with its fitted slope; the null swaps in superposed relaxations');
  var svgD = svgBox('The Derrida map: the distance one step later, h1, against the start distance h0 between two copies, with 95 % intervals over networks, the exact annealed curve and the diagonal h1 = h0');
  var svgF = svgBox('Detrended fluctuation analysis: log10 F(s) against log10 of the box size s for the measured series, with its fitted slope alpha');
  [cv, svgH, svgL, svgD, svgS, svgF].forEach(function (s) { K.figs.appendChild(s); });
  var DR = PARAMS.derrida.v, S_der = {};
  /* the exact annealed one-step map (Derrida and Pomeau 1986) */
  var annealedMap = function (h, k) { return 0.5 * (1 - Math.pow(1 - h, k)); };
  var ctx = cv.getContext('2d'), off = doc().createElement('canvas'); off.width = side; off.height = side;
  var octx = off.getContext('2d'), img = octx.createImageData(side, side);
  var Ks = []; for (var q = U.K[0]; q <= U.K[1]; q += U.K[2]) Ks.push(q);
  var newPair = function () {
    S.a = randomState(R.N, S.rng); S.b = Uint8Array.from(S.a); S.b[Math.floor(S.rng() * R.N)] ^= 1; S.H = [1];
  };
  var spec = K.spec;
  spec.reset = function () {
    S.rng = CD.rng(CD.seedFor('cd-f8-live-' + S.K, 0)); S.net = rbnNetwork(S.K, S.rng);
    S.a2 = new Uint8Array(R.N); S.b2 = new Uint8Array(R.N); S.last = ''; newPair();
  };
  spec.step = function () {
    rbnStep(S.net, S.a, S.a2); rbnStep(S.net, S.b, S.b2);
    var t = S.a; S.a = S.a2; S.a2 = t; t = S.b; S.b = S.b2; S.b2 = t;
    var h = 0; for (var i = 0; i < R.N; i++) h += S.a[i] ^ S.b[i];
    if (h === 0) { S.last = 'last pair absorbed at t = ' + S.H.length; newPair(); }
    else if (S.H.length > R.steps) { S.last = 'last pair still apart at t = ' + R.steps + ' (H = ' + h + ')'; newPair(); }
    else S.H.push(h);
    return true;
  };
  spec.perFrame = U.per_frame;
  var meanCurve = function (ens) {
    var xs = [], ys = [], n = 0, g;
    for (g = 0; g < ens.length; g++) n += ens[g].length;
    for (var t = 0; t <= R.fit_steps; t++) {
      var s = 0; for (g = 0; g < ens.length; g++) ens[g].forEach(function (o) { s += t < o.H.length ? o.H[t] : 0; });
      if (s === 0) break;   /* t0: the all-pairs mean is 0 from here on (as rbnLambda's fit) */
      xs.push(t); ys.push(s / n);
    }
    return { x: xs, y: ys };
  };
  var drawH = function () {
    var C = chart(svgH, { x: [0, R.steps], y: U.H_y, ylog: true,
      xlab: 't, step', xtip: 't: synchronous update steps since one bit was flipped',
      ylab: 'H, Hamming distance', ytip: 'H: the number of nodes on which the two copies differ; log axis, ticked in decades' });
    var m = meanCurve(S.ens[S.K]), ts = []; for (var t = 0; t <= R.fit_steps; t++) ts.push(t);
    C.line(ts, ts.map(function (u) { return Math.pow(S.K / 2, u); }), 'cd-mark');
    C.line(m.x, m.y, 'cd-lineB'); m.x.forEach(function (x, i) { C.dot(x, m.y[i], 'cd-pt'); });
    C.line(S.H.map(function (_, i) { return i; }), S.H, 'cd-lineA');
    C.dot(1, rbnOneStep(S.K).v, 'cd-d0');
  };
  var drawL = function () {
    var vals = Ks.map(function (k) { return S.lam[k]; }), fine = Array.from(gridOf([U.K[0], U.K[1], U.K_fine]));
    var ann = fine.map(function (k) { return rbnAnnealed(k).v; }), lo = Math.min.apply(null, ann), hi = Math.max.apply(null, ann);
    vals.forEach(function (v) { if (v.kind === 'value' || v.kind === 'absorbed') { lo = Math.min(lo, v.lo); hi = Math.max(hi, v.hi); } });
    var C = chart(svgL, { x: [U.K[0] - 0.5, U.K[1] + 0.5], y: [lo - 0.1, hi + 0.1],
      xlab: 'K, inputs per node', xtip: 'K: the in-degree; every node reads K randomly chosen nodes through a random Boolean function',
      ylab: 'λ̂, growth rate per step', ytip: 'λ̂: the slope of ln(mean Hamming distance) over steps 1 to ' + R.fit_steps + '; λ = 0 is the edge between order and chaos' });
    C.line([U.K[0] - 0.5, U.K[1] + 0.5], [0, 0], 'cd-zero');
    C.line(fine, ann, 'cd-mark');
    Ks.forEach(function (k, i) { var v = vals[i]; if (v.kind === 'value' || v.kind === 'absorbed') { C.bar(k, [v.lo, v.hi], 'cd-ebar'); C.dot(k, v.v, k === S.K ? 'cd-pt' : 'cd-d0'); } });
  };
  var drawS = function () {
    if (!S.sp || S.sp.w.kind !== 'value') { while (svgS.firstChild) svgS.removeChild(svgS.firstChild); return; }
    var sp = S.sp.w.spectrum, W = PARAMS.welch.v, ylo = Math.floor(Math.log10(Math.min.apply(null, sp.y))), yhi = Math.ceil(Math.log10(Math.max.apply(null, sp.y)));
    var C = chart(svgS, { x: [Math.pow(10, Math.floor(Math.log10(W.f_lo))), Math.pow(10, Math.ceil(Math.log10(W.f_hi)))], y: [Math.pow(10, ylo), Math.pow(10, yhi)], xlog: true, ylog: true,
      xlab: 'f, cycles per step', xtip: 'f: frequency in cycles per update step, over the fitted band',
      ylab: 'P(f), power', ytip: 'P(f): the Welch-averaged power of the summed activity at frequency f; 1/f would be a slope of −1' });
    sp.x.forEach(function (x, i) { C.dot(x, sp.y[i], 'cd-d1'); });
    C.line([W.f_lo, W.f_hi], [Math.pow(10, S.sp.w.intercept) * Math.pow(W.f_lo, S.sp.w.v), Math.pow(10, S.sp.w.intercept) * Math.pow(W.f_hi, S.sp.w.v)], 'cd-fit');
  };
  /* the panel draws the measured points beside the exact curve; the slope K/2 at the origin rests on selftest 11a (the one-bit
   * law), so no ratio h1/h0 at the smallest point is printed as a slope */
  var drawD = function () {
    var D = S_der[S.K];
    if (!D) { while (svgD.firstChild) svgD.removeChild(svgD.firstChild); return; }
    var C = chart(svgD, { x: [0, 0.5], y: [0, 0.5],
      xlab: 'h₀, start distance', xtip: 'h₀ = d/N: the share of the N nodes on which the two copies differ before the step (d bits flipped)',
      ylab: 'h₁, distance after one step', ytip: 'h₁: the share of nodes on which the two copies differ after one synchronous update, averaged over networks and pairs' });
    var fine = []; for (var h = 0; h <= 0.5 + 1e-9; h += 0.01) fine.push(h);
    C.line([0, 0.5], [0, 0.5], 'cd-zero');
    C.line(fine, fine.map(function (v) { return annealedMap(v, S.K); }), 'cd-mark');
    D.x.forEach(function (x, i) { if (D.lo.kind === undefined) C.bar(x, [D.lo[i], D.hi[i]], 'cd-ebar'); C.dot(x, D.y[i], 'cd-pt'); });
  };
  var drawF = function () {
    if (!S.sp || S.sp.p.kind !== 'curve') { while (svgF.firstChild) svgF.removeChild(svgF.firstChild); return; }
    var p = S.sp.p, lo = Math.min.apply(null, p.y), hi = Math.max.apply(null, p.y);
    var C = chart(svgF, { x: [Math.floor(p.x[0]), Math.ceil(p.x[p.x.length - 1])], y: [Math.floor(lo), Math.ceil(hi)],
      xlab: 'log₁₀ s, box size', xtip: 's: the box length in steps; the series is cut into boxes of s steps after its running sum is taken',
      ylab: 'log₁₀ F(s)', ytip: 'F(s): the root-mean-square deviation of the running sum from a straight line in each box; its slope α_DFA is 0.5 for noise without memory and 1 for 1/f' });
    p.x.forEach(function (x, i) { C.dot(x, p.y[i], 'cd-d1'); });
    if (S.sp.d.kind === 'value') C.line([p.x[0], p.x[p.x.length - 1]], [S.sp.d.intercept + S.sp.d.v * p.x[0], S.sp.d.intercept + S.sp.d.v * p.x[p.x.length - 1]], 'cd-fit');
  };
  spec.render = function (full) {
    var d = img.data;
    for (var i = 0; i < R.N; i++) {
      var on = S.a[i], diff = S.a[i] ^ S.b[i];
      d[4 * i] = diff ? 245 : 30 + 160 * on; d[4 * i + 1] = diff ? 158 : 41 + 150 * on; d[4 * i + 2] = diff ? 11 : 59 + 187 * on; d[4 * i + 3] = 255;
    }
    octx.putImageData(img, 0, 0); ctx.imageSmoothingEnabled = false; ctx.drawImage(off, 0, 0, cv.width, cv.height);
    drawH();
    K.stats('live pair: t = ' + (S.H.length - 1) + ', H = ' + S.H[S.H.length - 1] + (S.last ? ' · ' + S.last : ''));
    if (full) { drawL(); drawD(); drawS(); drawF(); }
  };
  spec.readout = function () {
    var l = S.lam[S.K], out = 'Random Boolean network, N = ' + R.N + ', K = ' + S.K + ' (' + R.networks + ' networks × ' + R.pairs + ' perturbed pairs, ' + R.steps + ' steps). ';
    out += 'λ̂ = ' + sayLambda(l) + (l.absorbed_frac !== undefined ? '; ' + pct(l.absorbed_frac, 1) + ' of pairs absorbed by step ' + R.fit_steps : '') + '. ';
    out += 'One-step law E[H₁] = K/2 = ' + fx(rbnOneStep(S.K).v, 2) + '; annealed λ = ln(K/2) = ' + fx(rbnAnnealed(S.K).v, 3) + ' (exact), 0 at K = 2: for a map such as this network the spectral radius → 1, so its logarithm λ → 0.';
    if (S.sp) {
      out += (S.nul === 'hnull' ? ' Null: superposed relaxations (' + PARAMS.h_null.v.count + ' AR(1) processes, timescales 10^' + PARAMS.h_null.v.log10_theta[0] + ' to 10^' + PARAMS.h_null.v.log10_theta[1] + ' steps), a sum with no critical point'
        : ' Summed activity of one K = ' + S.sp.K + ' network, shown as measured') + ': spectrum slope ' + say(S.sp.w, 2) + '; α_DFA ' + say(S.sp.d, 2) + '.';
    }
    var D = S_der[S.K];
    if (D) {
      var g = D.x.length - 1;
      out += ' Derrida map at K = ' + S.K + ' (' + D.nets + ' networks × ' + D.pairs + ' pairs per point): at h₀ = ' + fx(D.x[g], 3) + ', h₁ = ' +
        say({ kind: 'value', v: D.y[g], lo: D.lo[g], hi: D.hi[g] }, 3) + ' against the exact annealed ½[1 − (1 − h₀)^K] = ' + fx(annealedMap(D.x[g], S.K), 3) + '; the exact map’s slope as h₀ → 0 is K/2 = ' + fx(S.K / 2, 1) + '.';
    }
    if (K.deep && l.B) out += ' λ̂ interval: ' + l.B + ' bootstrap resamples of whole networks.';
    return out;
  };
  var spectrum = function () {
    K.oneShot('spectrum', S.nul === 'hnull' ? 'Superposed relaxations: Welch spectrum and DFA' : 'Summed activity of one network: Welch spectrum and DFA', function () {
      var r = CD.rng(CD.seedFor('cd-f8-sp-' + S.nul + '-' + S.K, 0));
      var x = S.nul === 'hnull' ? hNull(PARAMS.h_null.v.n, r) : rbnActivity(rbnNetwork(S.K, r), R.activity_steps, r);
      S.sp = { w: welchSpectrum(x), d: dfa(x), p: dfaPoints(x), K: S.K };
    });
  };
  K.slider('K', 'Inputs per node K', 'K', U.K, function (v) { S.K = v; K.redo(); spectrum(); });
  K.nullSelect([['hnull', 'superposed relaxations (H-null)']], function (v) { S.nul = v; spectrum(); });
  K.init = function () {
    K.oneShot('ensembles', 'Following ' + R.networks + ' × ' + R.pairs + ' perturbed pairs at K = ' + Ks.join(', '), function () {
      Ks.forEach(function (k) { S.ens[k] = rbnEnsemble(k, CD.rng(CD.seedFor('cd-f8-ens-' + k, 0))); S.lam[k] = rbnLambda(S.ens[k]); });
      spec.reset();
    });
    K.oneShot('derrida', 'The Derrida map: one step from ' + DR.h0.length + ' start distances, ' + DR.nets + ' networks × ' + DR.pairs + ' pairs, at K = ' + Ks.join(', '), function () {
      Ks.forEach(function (k) { S_der[k] = derridaCurve(k, DR.h0, DR.nets, DR.pairs, CD.rng(CD.seedFor('cd-f8-derrida-' + k, 0))); });
    });
    spectrum();
  };
}

/* ---------------------------------------------------------------- the capstone (§1.9: the shipped G1-G9 records) */
/* A witness's typed output in words. Its slots are a total table over the keys the shipped records carry (SLOT); a slot value
 * is a typed value, a per-L list of them, a likelihood-ratio record {R, z, p}, or a count. */
var SLOT = { tau: 'τ', ln: 'against the log-normal', geo: 'against the geometric', xmin: 'x_min', n_tail: 'tail events', sigma: 'σ̂', sigma_inf: 'σ∞',
  per_L: 'σ̂(L)', p_ar1: 'AR(1) trend surrogate p', p_var: 'variance trend surrogate p', tau_ar1: 'AR(1) trend τ_K', tau_var: 'variance trend τ_K',
  kappa: 'κ', p1: 'P₁', r0: 'r₀(L)', dU: 'ΔU', U: 'U(L)', Ds: 'D_s', sc: 's_c(L)', Ah: 'A_h', d: 'd', slope: 'Zipf slope', spec: 'spectrum slope', dfa: 'α_DFA' };
function sayTyped(v) {
  if (Array.isArray(v)) return v.map(function (o) { var k = Object.keys(o).filter(function (q) { return q !== 'L'; })[0]; return 'L = ' + o.L + ': ' + sayTyped(o[k]); }).join('; ');
  if (typeof v === 'number') return Number.isInteger(v) ? thousands(v) : fx(v, 3);
  if (v.kind === undefined) return 'R = ' + fx(v.R, 1) + ', Vuong p = ' + v.p.toPrecision(2);
  if (v.kind === 'value' && v.method === 'ar1-surrogate-p') return fx(v.v, 3) + ' ± ' + fx(PARAMS.z95.v * v.se, 3);
  if (v.kind === 'value' && v.method === 'profile-dchi2') return sayOut(v, 3);
  return say(v, 3);
}
function sayWitness(x) { return x.kind ? say(x, 3) : Object.keys(x).map(function (k) { return SLOT[k] + ' ' + sayTyped(x[k]); }).join(', '); }
/* What the easy level says in words instead of a witness's numbers: F3's surrogate test. The deep level shows the p with its
 * interval; the easy level shows the same result as a count (§1.9; ruling A13 rev 3). */
var EASY_WORDS = { F3: { p_ar1: 'AR(1) trend:', p_var: 'variance trend:' } };
/* The count read back from a stored surrogate p by its definition p = (k + 1)/(n + 1) (surrogateP): an exact inversion of the
 * record's own fields, not a recompute; Math.round only removes float error. Any other kind is said by say() as now. */
function sayCount(v) {
  if (v.kind !== 'value' || v.method !== 'ar1-surrogate-p') return sayTyped(v);
  return (Math.round(v.v * (v.n + 1)) - 1) + ' of ' + v.n + ' no-trend surrogate series had a trend at least this steep';
}
function sayWitnessAt(F, x, deep) {
  if (deep || x.kind || !EASY_WORDS[F]) return sayWitness(x);
  var W = EASY_WORDS[F];
  return Object.keys(x).map(function (k) { return W[k] ? W[k] + ' ' + sayCount(x[k]) : SLOT[k] + ' ' + sayTyped(x[k]); }).join(', ');
}
/* The capstone (§1.9, P6). Every case is a shipped record (ruling A12 rev 2): a witness call reads the record and its table
 * cell, synchronously, so no case is told from another by a pause. Cases are labelled by their place in the draw only; the
 * generator is named by the reveal and nowhere before it. A record with no activity excerpt (G3) has no activity channel:
 * the chart says so and Play has nothing to step, and the witnesses that read that channel are N/A in its record. */
function mountM(el, K) {
  var U = UI.cap, Cap = CD.capstone, level = K.deep ? 'deep' : 'easy', P = Cap.PLAY[level];
  var S = { draw: 0, next: 0, i: 0, cases: [], data: null, cur: U.window, F: U.F0 };
  var svg = svgBox('The case’s activity channel against time step: a moving window over the shipped excerpt');
  K.figs.appendChild(svg);
  var board = mk('div', { 'class': 'cd-reveal', 'aria-live': 'polite' }), tally = mk('p', { 'class': 'cd-tally' });
  K.extra.appendChild(board); K.extra.appendChild(tally);
  var cs = function () { return S.cases[S.i]; };
  var rec = function () { return S.data.generators[cs().g]; };
  var series = function () { var d = rec().display; return d.At_excerpt || null; };
  var store = function (c, j) {
    var o = {}; o['d' + S.draw + '-' + j] = { g: c.g, outcome: c.done.outcome, points: c.done.points };
    CC.store.set(CC.page || (K.deep ? 'cd' : 'cd-easy'), { capstone: { level: level, cases: o } });
  };
  var showTally = function () {
    var done = S.cases.filter(function (c) { return c.done && c.done.kind === 'reveal'; });
    var pts = done.reduce(function (a, c) { return a + c.done.points; }, 0);
    tally.textContent = 'This draw: ' + done.length + ' of ' + S.cases.length + ' verdicts given, ' + fx(pts, 1) + ' of ' + done.length + (done.length === 1 ? ' point.' : ' points.');
  };
  var showBoard = function () {
    while (board.firstChild) board.removeChild(board.firstChild);
    var c = cs();
    if (!c || !c.done) { board.removeAttribute('data-cd-gen'); return; }
    if (c.done.kind !== 'reveal') { board.appendChild(mk('p', { text: 'The rubric: ' + say(c.done, 3) + '.' })); return; }
    board.appendChild(mk('p', { 'class': 'cd-rv-head', text: 'Verdict on case ' + (S.i + 1) + ': ' + c.done.verdict + '.' }));
    c.done.lines.forEach(function (l) { board.appendChild(mk('p', { 'class': 'cd-rv-' + l.k, text: l.text })); });
    board.setAttribute('data-cd-gen', c.done.generator);
  };
  var MARK = { free: '', blind: ' (cannot read this case)', called: ' (called)' };
  var sync = function () {
    var c = cs(), off = !c || !!c.done;
    caseSel.value = String(S.i);
    var state = function (F) { return !c ? 'free' : rec().table[F].outcome === 'N/A' ? 'blind' : c.book.some(function (b) { return b.F === F; }) ? 'called' : 'free'; };
    var free = Cap.WITNESSES.filter(function (F) { return state(F) === 'free'; });
    var left = off ? 0 : Math.min(P.budget - c.W.length, free.length);
    var wait = !off && !c.nu;
    Array.prototype.forEach.call(wSel.options, function (o) { var st = state(o.value); o.disabled = st !== 'free'; o.textContent = o.value + ' · ' + U.names[o.value] + MARK[st]; });
    S.F = free.indexOf(S.F) >= 0 ? S.F : free.concat([S.F])[0]; wSel.value = S.F;
    callB.textContent = 'Call this witness (' + left + (left === 1 ? ' call' : ' calls') + ' left)';
    verB.textContent = wait ? 'Give the verdict (name who else first)' : 'Give the verdict';
    nulSel.value = c ? c.nu : ''; verSel.value = c ? c.verdict : 'convict';
    var tells = function (n) { return Cap.WITNESSES.filter(function (F) { return Cap.DISCRIMINATES[F].indexOf(n) >= 0 && state(F) !== 'blind'; }); };
    Cap.NULLS.forEach(function (n, j) { var t = tells(n); nulSel.options[j + 1].textContent = n + ' · tested by ' + (t.length ? t.join(', ') : 'no witness on this case'); });
    [wSel, nulSel, verSel].forEach(function (x) { K.lock(x, off); });
    K.lock(callB, left === 0);
    K.lock(verB, off || wait);
    showBoard(); showTally();
  };
  var call = function (F) {
    var c = cs();
    if (!c || c.done || c.W.length >= P.budget || c.book.some(function (b) { return b.F === F; })) return;
    var cell = rec().table[F];
    c.last = F;
    if (cell.outcome !== 'N/A') { c.book.push({ F: F, w: rec().witnesses[F], cell: cell }); c.W.push({ F: F, outcome: cell.outcome }); }
  };
  var spec = K.spec;
  spec.reset = function () {
    S.data = Cap.data(); S.draw = S.next; S.next = 0; S.i = 0; S.cur = U.window;
    S.cases = S.data.generators ? Cap.drawCases(level, S.draw).map(function (g) { return { g: g, W: [], book: [], nu: '', verdict: 'convict', done: null, last: null }; }) : [];
    while (caseSel.firstChild) caseSel.removeChild(caseSel.firstChild);
    S.cases.forEach(function (c, j) { caseSel.appendChild(mk('option', { value: String(j), text: 'Case ' + (j + 1) + ' of ' + S.cases.length })); });
    sync();
  };
  spec.step = function () { var A = S.cases.length ? series() : null; if (!A) return false; S.cur = S.cur + 1 < A.length ? S.cur + 1 : U.window; return true; };
  spec.perFrame = U.per_frame;
  spec.render = function () {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    if (!S.cases.length) return;
    var A = series();
    if (!A) {
      svg.setAttribute('aria-label', 'This case has no activity channel: its record holds event sizes only');
      K.stats('Case ' + (S.i + 1) + ' · no activity channel: this record holds event sizes only');
      return;
    }
    svg.setAttribute('aria-label', 'The case’s activity channel against time step: a moving window over the shipped excerpt');
    var lo = S.cur - U.window, xs = [], ys = [], mn = Infinity, mx = -Infinity;
    for (var i = 0; i < A.length; i++) { mn = Math.min(mn, A[i]); mx = Math.max(mx, A[i]); }
    for (var t = lo; t < S.cur; t++) { xs.push(t); ys.push(A[t]); }
    var C = chart(svg, { x: [lo, S.cur], y: [mn, mx + (mx - mn) * 0.05 + 1e-9],
      xlab: 't, step', xtip: 't: the step of the shipped record (the first ' + thousands(A.length) + ' steps)',
      ylab: 'A_t, activity', ytip: 'A_t: the case’s activity channel, the series the time-series witnesses read' });
    C.line(xs, ys, 'cd-lineB');
    K.stats('Case ' + (S.i + 1) + ' · steps ' + lo + ' to ' + S.cur + ' of the excerpt');
  };
  spec.readout = function () {
    if (!S.data.generators) return 'Capstone data: ' + say(S.data, 3) + '.';
    var c = cs(), T = Cap.table().seeds;
    var out = 'Case ' + (S.i + 1) + ' of ' + S.cases.length + ': ' + c.W.length + ' of ' + P.budget + ' witnesses called.';
    c.book.forEach(function (b) {
      out += ' ' + b.F + ' (' + U.names[b.F] + ') reads ' + (K.deep ? b.cell.outcome : WORD[b.cell.outcome]) + ' across the ' + T + ' seeds of the table (' + (K.deep ? splitText(b.cell) : b.cell.count + ' of ' + b.cell.of) + ')' +
        (b.w.outcome !== b.cell.outcome ? '; this case’s own record reads ' + (K.deep ? b.w.outcome : WORD[b.w.outcome]) : '') + '. Its numbers here: ' + sayWitnessAt(b.F, b.w.x, K.deep) +
        (K.deep ? '; rule ' + b.w.by + ' of ' + b.w.row : '') + '.';
    });
    if (c.last && rec().table[c.last].outcome === 'N/A') out += ' ' + c.last + ' (' + U.names[c.last] + '): this witness cannot be called; the case has no channel it reads, and the call cost nothing.';
    if (c.nu) {
      var who = Cap.WITNESSES.filter(function (F) { return Cap.DISCRIMINATES[F].indexOf(c.nu) >= 0 && rec().table[F].outcome !== 'N/A'; });
      var asked = c.book.filter(function (b) { return who.indexOf(b.F) >= 0; });
      out += ' Who else could have done it: ' + c.nu + '. Witnesses that can tell it apart on this case: ' + (who.length ? who.join(', ') : 'none') + '; called among them: ' + (asked.length ? asked.map(function (b) { return b.F + ' (' + (K.deep ? b.cell.outcome : WORD[b.cell.outcome]) + ')'; }).join(', ') : 'none') + '. A conviction stands only if one of them points toward a critical point.';
    }
    if (c.done && c.done.kind === 'reveal') out += ' Verdict given: ' + c.done.verdict + ', scored ' + c.done.outcome + '.';
    return out;
  };
  var caseSel = K.select('case', 'Case:', [], function (v) { S.i = +v; S.cur = U.window; sync(); spec.render(true); K.say(); }, { 'data-cd-case': '' });
  var wSel = K.select('witness', 'Witness:', Cap.WITNESSES.map(function (F) { return [F, F + ' · ' + U.names[F]]; }), function (v) { S.F = v; }, { 'data-cd-witness': '' });
  wSel.value = U.F0;
  var callB = K.button('call', 'Call this witness', function () { call(S.F); sync(); K.say(); });
  var nulSel = K.select('null', 'Who else could have done it (your null):', [['', 'name a null']].concat(Cap.NULLS.map(function (n) { return [n, n]; })), function (v) { cs().nu = v; sync(); K.say(); }, { 'data-cd-null': '' });
  var verSel = K.select('verdict', 'Verdict:', [['convict', 'convict: critical, or held near it'], ['acquit', 'acquit: an ordinary system made it']], function (v) { cs().verdict = v; }, { 'data-cd-verdict': '' });
  var verB = K.button('verdict', 'Give the verdict', function () {
    var c = cs(); if (!c || c.done || !c.nu) return;
    c.done = Cap.reveal(c.g, c.verdict, c.W, c.nu, rec());
    if (c.done.kind === 'reveal') store(c, S.i);
    sync(); K.say();
  });
  K.button('next', 'New cases', function () { S.next = S.draw + 1; K.redo(); });
}

var MOUNTS = {
  f1: { title: 'Family 1 · event statistics: avalanches from a branching process', build: mountF1 },
  f2: { title: 'Family 2 · the branching dial, seen through a partial recording', build: mountF2 },
  f3: { title: 'Family 3 · slowing down before a transition', build: mountF3 },
  f4: { title: 'Family 4 · spatial correlations in a field', build: mountF4 },
  f5: { title: 'Family 5 · finite-size scaling: grow the box and see whether the picture holds', build: mountF5 },
  f6: { title: 'Family 6 · response peaks: a touchy system, or a cliff?', build: mountF6 },
  f7: { title: 'Family 7 · fingerprints: pattern counts from a hidden dial', build: mountF7 },
  f8: { title: 'Family 8 · the butterfly test: a random Boolean network', build: mountF8 },
  M: { title: 'Capstone · convict or acquit', build: mountM }
};
/* Build the mount named by el's data-cd-mount. A one-shot setup (family 2's estimate, family 3's indicators, family 5's FSS
 * sweep, family 8's ensembles and spectrum) runs once,
 * behind its progress line; everything else is drawn at once. Paused until Play unless MOUNT_DEFAULTS.autoplay. */
function mount(el) {
  var id = el.getAttribute('data-cd-mount'), M = MOUNTS[id];
  if (!M) return notEval('no mount is named ' + id);
  var spec = { title: M.title };
  var K = kit(el, id, spec);
  K.spec = spec;
  M.build(el, K);
  if (K.init) { spec.reset = spec.reset || function () {}; K.init(); }
  else {
    var t0 = now();
    spec.reset(); spec.render(true); K.say();
    perfLog(id + '/setup', now() - t0);
  }
  /* autoplay, were it ever declared on, still yields to the reader's reduced-motion setting (CC.reducedMotion) */
  if (MOUNT_DEFAULTS.autoplay && !CC.reducedMotion()) { if (K.init) K.wantPlay = true; else K.play(); }
  return { kind: 'mount', id: id, play: K.play, pause: K.pause, reset: K.redo };
}
CD.mount = mount;
CD.MOUNTS = Object.keys(MOUNTS);

return CD;
});
