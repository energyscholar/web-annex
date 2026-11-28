/* bank.js: the question bank of the expert criticality-detection page (plan 1566; P5a wrote families 1-4,
 * P5b families 5-8 and the meta-rule, P5c the final's pool). Eight items per section: the first three are the
 * section's Check yourself, the other five the final test's pool. Each has a tier and a cite that is a footnote id on the page. */
window.CC_BANKS = window.CC_BANKS || {};
window.CC_BANKS.cd = {
 "page": "cd",
 "title": "Detecting Criticality",
 "quizN": 3,
 "sections": [
  "f1",
  "f2",
  "f3",
  "f4",
  "f5",
  "f6",
  "f7",
  "f8",
  "meta"
 ],
 "items": [
  {
   "id": "cd-f1-01",
   "section": "f1",
   "tier": "name",
   "type": "mc",
   "prompt": "In P(S) ∼ S^(−τ), what is the number τ called?",
   "options": [
    "a critical exponent",
    "a branching ratio",
    "a correlation length",
    "a lower cutoff"
   ],
   "answer": 0,
   "explain": "A critical exponent: τ = 3/2 in the mean-field branching class.",
   "cite": "src-5"
  },
  {
   "id": "cd-f1-02",
   "section": "f1",
   "tier": "concept",
   "type": "mc",
   "prompt": "At σ = 1 with n = 10^4 avalanches, the Vuong test against a log-normal gives R = +4 with p = 0.3. What does that say?",
   "options": [
    "The log-normal is the better fit to these sizes",
    "The sample is shown to be critical at this n",
    "It leans to the power law, but the test cannot decide",
    "The power law is rejected in favour of the log-normal"
   ],
   "answer": 2,
   "explain": "R > 0 leans toward the power law, but p = 0.3 is what chance gives: undecided. Even a decided power law would be weak evidence of a critical point.",
   "cite": "src-1"
  },
  {
   "id": "cd-f1-03",
   "section": "f1",
   "tier": "equation",
   "type": "mc",
   "prompt": "At σ = 1 the size law is P(S = s) = e^(−s) s^(s−1)/s!. What share of avalanches have size 1?",
   "options": [
    "about 0.0025",
    "about 0.50",
    "about 0.14",
    "about 0.37"
   ],
   "answer": 3,
   "explain": "e^(−1) × 1^0/1! = e^(−1) ≈ 0.368.",
   "cite": "src-5"
  },
  {
   "id": "cd-f1-04",
   "section": "f1",
   "tier": "name",
   "type": "mc",
   "prompt": "The lowest size above which a power law is fitted, chosen to minimise the Kolmogorov–Smirnov distance between the data and the fitted law, is called what?",
   "options": [
    "the lower cutoff x_min",
    "the exponential cutoff s_c",
    "the branching ratio",
    "the Hurwitz zeta function"
   ],
   "answer": 0,
   "explain": "The lower cutoff x_min. The cutoff s_c is a different thing: the size at which the power law of a process off the edge bends away.",
   "cite": "src-3"
  },
  {
   "id": "cd-f1-05",
   "section": "f1",
   "tier": "name",
   "type": "mc",
   "prompt": "Which test compares the log-likelihoods of two non-nested fitted shapes through z = R/(sd √n), read against a normal null?",
   "options": [
    "the Kolmogorov–Smirnov test",
    "the Vuong test",
    "Kendall's τ_K trend test",
    "Bartlett's formula"
   ],
   "answer": 1,
   "explain": "The Vuong test: R sums the pointwise log-likelihood ratios, and only a large |z| says which shape the data prefer.",
   "cite": "src-2"
  },
  {
   "id": "cd-f1-06",
   "section": "f1",
   "tier": "concept",
   "type": "mc",
   "prompt": "Why is a high R² for a straight line on a log-log histogram not a test of a power law?",
   "options": [
    "R² cannot be computed at all on data that have been binned",
    "It ignores the cutoff, so it always rejects the power law",
    "Log-log least squares is biased and finds power laws too often",
    "It is a valid test, but only for samples of more than 10^6 points"
   ],
   "answer": 2,
   "explain": "Clauset et al. (2009, section 1): how tightly a log-log histogram hugs a ruled line is not a test. Fit τ by maximum likelihood above x_min and compare rival shapes by likelihood ratio.",
   "cite": "src-1"
  },
  {
   "id": "cd-f1-07",
   "section": "f1",
   "tier": "concept",
   "type": "mc",
   "prompt": "At σ = 0.99 with n = 10^4 avalanches, samples whose Kolmogorov–Smirnov x_min is 2 or more favour the log-normal, with R between −14 and −30. Why?",
   "options": [
    "The Vuong test always favours the log-normal at this sample size",
    "Censoring at 10^5 events removes the whole tail of the distribution",
    "Subsampling of the recording has biased the sizes toward zero",
    "The cutoff s_c ≈ 2 × 10^4 is inside the sample, so the tail bends"
   ],
   "answer": 3,
   "explain": "Off the edge P(S = s) is a power law times an exponential cutoff at s_c = 1/(σ − 1 − ln σ) ≈ 2 × 10^4 at σ = 0.99; the likelihood-ratio test sees the bend. With x_min = 1 the head of the distribution dominates the likelihood and the power law can win instead (6 of 20 seeds).",
   "cite": "src-1"
  },
  {
   "id": "cd-f1-08",
   "section": "f1",
   "tier": "equation",
   "type": "mc",
   "prompt": "For a critical branching process P(T = g) ∼ 2/g², so α = 2, and the sizes have τ = 3/2. What is (α − 1)/(τ − 1)?",
   "options": [
    "1",
    "2",
    "1/2",
    "4/3"
   ],
   "answer": 1,
   "explain": "(2 − 1)/(3/2 − 1) = 1/(1/2) = 2, the mean-field value of the crackling-noise relation; even this relation can hold away from criticality.",
   "cite": "src-6"
  },
  {
   "id": "cd-f2-01",
   "section": "f2",
   "tier": "name",
   "type": "mc",
   "prompt": "What is it called when a recording catches only some of the units of a network, which biases the one-step estimate of σ toward zero?",
   "options": [
    "a surrogate test",
    "flickering",
    "finite-size scaling",
    "subsampling"
   ],
   "answer": 3,
   "explain": "Subsampling: the recorded fraction scales the covariance but adds its own noise to the variance.",
   "cite": "src-11"
  },
  {
   "id": "cd-f2-02",
   "section": "f2",
   "tier": "concept",
   "type": "mc",
   "prompt": "Bartlett's formula gives a standard error of 0.0066 for r_1, but the naive estimate spreads by about 0.009 to 0.010 across runs. Why?",
   "options": [
    "The runs were too short for the formula to estimate any spread at all",
    "Bartlett's formula holds only for data that have been subsampled",
    "Branching noise scales with activity, so the linear-process formula understates it",
    "The naive estimate is biased, and that bias also widens its spread"
   ],
   "answer": 2,
   "explain": "The linear-process formula does not hold for branching noise; the intervals come from a block bootstrap instead.",
   "cite": "src-13"
  },
  {
   "id": "cd-f2-03",
   "section": "f2",
   "tier": "equation",
   "type": "mc",
   "prompt": "At p = 0.1 the prefactor is b = 0.7372 and the true σ is 0.98. What does the naive one-step estimate read?",
   "options": [
    "0.98",
    "about 0.72",
    "about 0.74",
    "about 0.10"
   ],
   "answer": 1,
   "explain": "r_1 = b σ = 0.7372 × 0.98 ≈ 0.7225. MR reads σ from the decay of r_k and recovers 0.98.",
   "cite": "src-12"
  },
  {
   "id": "cd-f2-04",
   "section": "f2",
   "tier": "name",
   "type": "mc",
   "prompt": "The estimator that fits the whole autocorrelation curve r_k = b σ^k over lags k = 1 to k_max, so that subsampling enters only through b, is called what?",
   "options": [
    "multistep regression (MR)",
    "the naive one-step regression",
    "detrended fluctuation analysis",
    "the Vuong statistic"
   ],
   "answer": 0,
   "explain": "Multistep regression (Wilting and Priesemann 2018): σ is read from the rate of decay, which subsampling does not change.",
   "cite": "src-12"
  },
  {
   "id": "cd-f2-05",
   "section": "f2",
   "tier": "name",
   "type": "mc",
   "prompt": "A bootstrap that resamples runs of consecutive points, so that the dependence inside each run is kept, is called what?",
   "options": [
    "a surrogate test",
    "a jackknife",
    "a moving-block bootstrap",
    "an independent percentile bootstrap"
   ],
   "answer": 2,
   "explain": "A moving-block bootstrap (Künsch 1989); here its block length comes from the Politis–White rule.",
   "cite": "src-14"
  },
  {
   "id": "cd-f2-06",
   "section": "f2",
   "tier": "concept",
   "type": "mc",
   "prompt": "A conserving sandpile reads 0.800, 0.934, 0.979 and 0.993 at L = 16, 32, 64 and 128; a leaky one (ε = 0.01) reads 0.746, 0.856, 0.887 and 0.891. What tells them apart?",
   "options": [
    "Only the leaky pile's readings keep climbing as L grows",
    "The extrapolated limit: about 1.000 conserving, about 0.89 leaky",
    "The conserving pile already reads exactly 1 by L = 128, the largest box",
    "The steepness of the climb between L = 16 and L = 32"
   ],
   "answer": 1,
   "explain": "Both readings climb with L, so the climb is not the evidence; the limit is: 1.000 [0.998, 1.003] against 0.895 [0.884, 0.908].",
   "cite": "src-19"
  },
  {
   "id": "cd-f2-07",
   "section": "f2",
   "tier": "concept",
   "type": "mc",
   "prompt": "Why does MR recover σ under subsampling when the naive one-step estimate does not?",
   "options": [
    "MR divides the recorded counts by the recorded fraction p first",
    "MR uses lag 1 only, but needs a much longer record to do it",
    "Subsampling leaves every lag beyond the first unaffected",
    "Subsampling scales each r_k by one factor b, so r_(k+1)/r_k stays σ"
   ],
   "answer": 3,
   "explain": "Binomial thinning gives r_k = b σ^k with b < 1: the one-step ratio is biased by b, the decay is not.",
   "cite": "src-12"
  },
  {
   "id": "cd-f2-08",
   "section": "f2",
   "tier": "equation",
   "type": "mc",
   "prompt": "Dhar's exact mean avalanche size per added grain is 11.3, 40.6 and 153.0 at L = 16, 32 and 64. About what factor does it gain from L = 32 to L = 64?",
   "options": [
    "about 3.8, near 4, as for a size that grows as L²",
    "about 2, as for a size that grows as L",
    "about 1.4, as for a size that grows as √L",
    "about 8, as for a size that grows as L³"
   ],
   "answer": 0,
   "explain": "153.0/40.6 ≈ 3.77: the mean size grows with the box, close to L², so a finite pile reads below 1.",
   "cite": "src-18"
  },
  {
   "id": "cd-f3-01",
   "section": "f3",
   "tier": "name",
   "type": "mc",
   "prompt": "Close to a fold, a noisy system may hop back and forth between its two basins before it jumps. What is that called?",
   "options": [
    "flickering",
    "hysteresis",
    "subsampling",
    "a surrogate test"
   ],
   "answer": 0,
   "explain": "Flickering: when it appears, the linear picture of slowing down no longer holds.",
   "cite": "src-21"
  },
  {
   "id": "cd-f3-02",
   "section": "f3",
   "tier": "concept",
   "type": "mc",
   "prompt": "In a record the variance rises strongly but the lag-one autocorrelation does not. What is the likeliest reading?",
   "options": [
    "Critical slowing down shortly before a fold",
    "Rising noise or drift: slowing down would raise both",
    "A pitchfork bifurcation rather than a fold",
    "A continuous critical point being approached"
   ],
   "answer": 1,
   "explain": "The autocorrelation depends only on λ; rising noise raises the variance alone. This is the null model of family 3.",
   "cite": "src-25"
  },
  {
   "id": "cd-f3-03",
   "section": "f3",
   "tier": "equation",
   "type": "mc",
   "prompt": "On the fold's stable branch λ = −2√μ. With μ = 0.25 and Δt = 0.01, what is the lag-one autocorrelation e^(λΔt)?",
   "options": [
    "about 0.980",
    "about 0.995",
    "about 0.990",
    "about 0.25"
   ],
   "answer": 2,
   "explain": "λ = −2 × 0.5 = −1, so e^(−0.01) ≈ 0.990. As μ falls to 0, λ rises to 0 and the autocorrelation goes to 1.",
   "cite": "src-23"
  },
  {
   "id": "cd-f3-04",
   "section": "f3",
   "tier": "name",
   "type": "mc",
   "prompt": "A system returning from small perturbations ever more slowly as a bifurcation nears is showing what?",
   "options": [
    "flickering before a jump",
    "critical slowing down",
    "a wide hysteresis loop",
    "a subsampling bias"
   ],
   "answer": 1,
   "explain": "Critical slowing down: the dominant eigenvalue λ goes to 0, so the return time 1/|λ| grows without limit (Wissel 1984).",
   "cite": "src-20"
  },
  {
   "id": "cd-f3-05",
   "section": "f3",
   "tier": "name",
   "type": "mc",
   "prompt": "A bifurcation where a stable fixed point meets an unstable one and both vanish is called what?",
   "options": [
    "a pitchfork",
    "a crossover",
    "a fold",
    "a continuous critical point"
   ],
   "answer": 2,
   "explain": "A fold (saddle-node): a tipping point with hysteresis, not a continuous critical point, which still slows down on approach.",
   "cite": "src-23"
  },
  {
   "id": "cd-f3-06",
   "section": "f3",
   "tier": "concept",
   "type": "mc",
   "prompt": "Ramped toward their bifurcations, both the fold and the pitchfork raise the lag-one autocorrelation and the variance. Which indicator moves for the fold only?",
   "options": [
    "the skewness",
    "the variance",
    "the lag-one autocorrelation",
    "none: the three indicators move together in both"
   ],
   "answer": 0,
   "explain": "The fold's potential is lopsided about its minimum, so excursions toward the unstable state are larger; the pitchfork's is symmetric.",
   "cite": "src-21"
  },
  {
   "id": "cd-f3-07",
   "section": "f3",
   "tier": "concept",
   "type": "mc",
   "prompt": "A record ends in a jump caused by noise alone, with no slow change of the control. What do the early-warning indicators show beforehand?",
   "options": [
    "A rising autocorrelation with a flat variance",
    "A rising variance with a flat autocorrelation",
    "Both of them rising together, as before a fold",
    "No warning: there is no slow approach to track"
   ],
   "answer": 3,
   "explain": "Ditlevsen and Johnsen (2010): a noise-induced jump gives no warning.",
   "cite": "src-25"
  },
  {
   "id": "cd-f3-08",
   "section": "f3",
   "tier": "equation",
   "type": "mc",
   "prompt": "Linearised about its stable state, the system is dy = λy dt + s dW, with stationary variance s²/(2|λ|). With s = 0.05 and λ = −1, what is the variance?",
   "options": [
    "0.0025",
    "0.00125",
    "0.025",
    "0.05"
   ],
   "answer": 1,
   "explain": "0.05² / 2 = 0.0025/2 = 0.00125. As λ rises toward 0 the variance grows as 1/|λ|.",
   "cite": "src-23"
  },
  {
   "id": "cd-f4-01",
   "section": "f4",
   "tier": "name",
   "type": "mc",
   "prompt": "What is the name for the distance over which two sites still tend to agree, which diverges at a continuous critical point?",
   "options": [
    "the magnetic susceptibility",
    "the correlation length",
    "the mean order parameter",
    "the branching ratio"
   ],
   "answer": 1,
   "explain": "The correlation length ξ; in a finite box at T_c it is capped by the box, so lengths read from the correlation grow in proportion to L.",
   "cite": "src-31"
  },
  {
   "id": "cd-f4-02",
   "section": "f4",
   "tier": "concept",
   "type": "mc",
   "prompt": "A smooth field of width L/4, redrawn every step, makes r₀ grow in proportion to L, just as at T_c. What separates it from the Ising model at T_c?",
   "options": [
    "The slope κ, which reads 0 for the redrawn field at every size",
    "The Moran I statistic, which reads low for the redrawn field",
    "The value of r₀ at the smallest box, L = 16, which differs",
    "Persistence: Ising patches last between sweeps; the redrawn field's do not"
   ],
   "answer": 3,
   "explain": "P₁ is about 0.29 at T_c and about 0 for the redrawn field. A slowly drifting field would persist too, which is family 3's case.",
   "cite": "src-34"
  },
  {
   "id": "cd-f4-03",
   "section": "f4",
   "tier": "equation",
   "type": "mc",
   "prompt": "At T_c, r₀ is a fixed share of the box, measured r₀/L ≈ 0.22. About what r₀ would you expect at L = 128?",
   "options": [
    "about 28",
    "about 14",
    "about 9.5",
    "about 128"
   ],
   "answer": 0,
   "explain": "0.22 × 128 ≈ 28. The measured share drifts slightly down with L (0.231, 0.220, 0.212), which is why κ reads a little below 1.",
   "cite": "src-31"
  },
  {
   "id": "cd-f4-04",
   "section": "f4",
   "tier": "name",
   "type": "mc",
   "prompt": "The neighbour-similarity statistic used as a spatial early-warning indicator in ecology is called what?",
   "options": [
    "the Binder cumulant",
    "the Vuong statistic",
    "Kendall's τ_K statistic",
    "the Moran I statistic"
   ],
   "answer": 3,
   "explain": "The Moran I statistic (Moran 1950). In the simulation it is above 0.3 at T_c and at 1.3 T_c at L = 32, so it does not separate those two.",
   "cite": "src-35"
  },
  {
   "id": "cd-f4-05",
   "section": "f4",
   "tier": "name",
   "type": "mc",
   "prompt": "For a field u(x), the number of connected pieces of the region where the field exceeds a level u, minus the number of holes in it, is called what?",
   "options": [
    "the excursion set's Euler characteristic",
    "the correlation length of the field",
    "the persistence P₁ of the patches",
    "the susceptibility of the field"
   ],
   "answer": 0,
   "explain": "The Euler characteristic χ_E(u). For a Gaussian random field its expected curve is known in closed form, and that curve is the null.",
   "cite": "src-36"
  },
  {
   "id": "cd-f4-06",
   "section": "f4",
   "tier": "concept",
   "type": "mc",
   "prompt": "At L = 32 the Moran I statistic is above 0.3 at T_c and at 1.3 T_c. What does it tell apart there?",
   "options": [
    "Nothing: long-ranged correlations need not be critical",
    "The critical case, which reads higher than the one at 1.3 T_c",
    "The hidden field, which reads zero on this statistic",
    "The direction of the coming shift, up or down"
   ],
   "answer": 0,
   "explain": "Spatial indicators are leading indicators of a shift, not a critical-point test on their own.",
   "cite": "src-34"
  },
  {
   "id": "cd-f4-07",
   "section": "f4",
   "tier": "concept",
   "type": "mc",
   "prompt": "Measured across 200 pilot seeds, κ = 0.938 ± 0.059 at T_c and 0.510 ± 0.061 at 1.3 T_c. Why does κ fall above T_c?",
   "options": [
    "Above T_c the connected correlation function has no zero crossing at all",
    "Once the box outgrows ξ, r₀ grows only as ln L, so κ falls toward 0",
    "Wolff updates stop equilibrating the lattice above T_c",
    "Censored snapshots are dropped from the average above T_c"
   ],
   "answer": 1,
   "explain": "Above T_c, r₀ ≈ ξ ln(L²/χ) + O(ξ), so κ ≈ 2ξ/r₀ shrinks as L grows; at T_c, r₀ is a fixed share of L and κ = 1.",
   "cite": "src-31"
  },
  {
   "id": "cd-f4-08",
   "section": "f4",
   "tier": "equation",
   "type": "mc",
   "prompt": "Onsager's critical temperature of the square-lattice Ising model is T_c = 2/ln(1 + √2) ≈ 2.269. About what is 1.3 T_c?",
   "options": [
    "about 2.27",
    "about 3.27",
    "about 1.75",
    "about 2.95"
   ],
   "answer": 3,
   "explain": "1.3 × 2.269 ≈ 2.95.",
   "cite": "src-28"
  },
  {
   "id": "cd-f5-01",
   "section": "f5",
   "tier": "name",
   "type": "mc",
   "prompt": "What is the quantity U_L = 1 − ⟨m⁴⟩/(3⟨m²⟩²) called?",
   "options": [
    "the order parameter",
    "the susceptibility",
    "the Binder cumulant",
    "the dynamic range"
   ],
   "answer": 2,
   "explain": "The Binder cumulant: it has no dimension, so its curves for different box sizes cross at T_c.",
   "cite": "src-40"
  },
  {
   "id": "cd-f5-02",
   "section": "f5",
   "tier": "concept",
   "type": "mc",
   "prompt": "For the Ising chain in one dimension, U_32 lies below U_16 at every T > 0, and the curves meet only as T → 0. What does that say?",
   "options": [
    "The chain is critical where the two curves come closest",
    "There is no transition at any T > 0: only a crossover",
    "The boxes are too small to show the crossing yet",
    "The chain has a first-order transition at low T"
   ],
   "answer": 1,
   "explain": "The correlation length of the chain is finite at every T > 0, so the cumulant falls with L everywhere and the curves never cross.",
   "cite": "src-40"
  },
  {
   "id": "cd-f5-03",
   "section": "f5",
   "tier": "equation",
   "type": "mc",
   "prompt": "At T_c the moment ratio is Q = ⟨m²⟩²/⟨m⁴⟩ = 0.856. What is U* = 1 − 1/(3Q)?",
   "options": [
    "about 0.67",
    "about 0.39",
    "about 0.86",
    "about 0.61"
   ],
   "answer": 3,
   "explain": "1/(3 × 0.856) ≈ 0.389, so U* ≈ 0.611, the universal crossing value of the square-lattice model on a periodic box.",
   "cite": "src-41"
  },
  {
   "id": "cd-f5-04",
   "section": "f5",
   "tier": "name",
   "type": "mc",
   "prompt": "Curves of a rescaled quantity, for several box sizes, falling onto one curve when plotted against (T − T_c) L^(1/ν) is called what?",
   "options": [
    "a gradual crossover",
    "a hysteresis loop",
    "a scaling collapse",
    "a spinodal point"
   ],
   "answer": 2,
   "explain": "A scaling collapse: near T_c the box is the only length that matters, so A = L^(x/ν) g((T − T_c) L^(1/ν)).",
   "cite": "src-39"
  },
  {
   "id": "cd-f5-05",
   "section": "f5",
   "tier": "name",
   "type": "mc",
   "prompt": "In a relaxation time that grows as L^z at T_c, the exponent z is called what?",
   "options": [
    "the dynamic critical exponent",
    "the correlation-length exponent ν",
    "the crossing value U*",
    "the branching ratio"
   ],
   "answer": 0,
   "explain": "The dynamic exponent z (Hohenberg and Halperin 1977): the dynamics slow down with the box, which is one reason finite-size scaling is hard in experiment.",
   "cite": "src-43"
  },
  {
   "id": "cd-f5-06",
   "section": "f5",
   "tier": "concept",
   "type": "mc",
   "prompt": "Why do the Binder cumulant curves for different box sizes cross at T_c?",
   "options": [
    "The susceptibility peaks exactly at T_c at every box size L, so they cross",
    "U_L equals exactly 2/3 at T_c, whatever the size of the box",
    "U_L is dimensionless: at T_c every L gives U*, up to corrections shrinking with L",
    "The curves are fitted by hand so that they all pass through T_c"
   ],
   "answer": 2,
   "explain": "A dimensionless ratio scales as g_U((T − T_c) L^(1/ν)); at T = T_c every L gives g_U(0) = U*.",
   "cite": "src-40"
  },
  {
   "id": "cd-f5-07",
   "section": "f5",
   "tier": "concept",
   "type": "mc",
   "prompt": "At a first-order transition the specific-heat maximum grows in proportion to the volume L^d. What does a collapse with exponents read off such data return?",
   "options": [
    "the dimension d, not critical exponents",
    "the critical exponents of the nearest continuous transition",
    "U* = 0.6107",
    "the latent heat"
   ],
   "answer": 0,
   "explain": "Challa, Landau and Binder (1986): first-order size effects scale with the volume, with no critical exponent in the rate.",
   "cite": "src-44"
  },
  {
   "id": "cd-f5-08",
   "section": "f5",
   "tier": "equation",
   "type": "mc",
   "prompt": "At T_c the 2D Ising susceptibility scales as χ ∝ L^(7/4). By about what factor does χ grow when L doubles?",
   "options": [
    "2",
    "4",
    "about 1.2",
    "about 3.4"
   ],
   "answer": 3,
   "explain": "2^(7/4) = 2 × 2^(3/4) ≈ 2 × 1.68 ≈ 3.36.",
   "cite": "src-39"
  },
  {
   "id": "cd-f6-01",
   "section": "f6",
   "tier": "name",
   "type": "mc",
   "prompt": "A system swept up and then down in T follows different branches over a range of T. What is that memory called?",
   "options": [
    "universality",
    "flickering",
    "subsampling",
    "hysteresis"
   ],
   "answer": 3,
   "explain": "Hysteresis: over the range of bistability the system stays on the branch it came from. It marks a first-order transition.",
   "cite": "src-45"
  },
  {
   "id": "cd-f6-02",
   "section": "f6",
   "tier": "concept",
   "type": "mc",
   "prompt": "The first-order Landau model has a finite cusp in its single-phase χ at T = 11/9, and the mean-field χ grows without limit at T = 1. Both give a response peak. What tells them apart?",
   "options": [
    "The position of the peak along the temperature axis",
    "The height of the peak relative to its background",
    "The loop: only the first-order model shows hysteresis on a sweep",
    "Whether χ is drawn on a logarithmic or a linear axis"
   ],
   "answer": 2,
   "explain": "A first-order transition does give a response peak; the loop (A_h = 5/24 against 0) is the discriminator.",
   "cite": "src-45"
  },
  {
   "id": "cd-f6-03",
   "section": "f6",
   "tier": "equation",
   "type": "mc",
   "prompt": "In the Kinouchi–Copelli model Δ = 10 log₁₀(r₀.₉/r₀.₁). If the response reaches 90 % of its range at a stimulus rate 400 times the rate at which it reaches 10 %, what is Δ?",
   "options": [
    "about 40 dB",
    "about 26 dB",
    "about 2.6 dB",
    "about 400 dB"
   ],
   "answer": 1,
   "explain": "10 × log₁₀(400) = 10 × 2.60 ≈ 26 dB, close to the mean-field maximum of 26.36 dB at σ = 1.",
   "cite": "src-46"
  },
  {
   "id": "cd-f6-04",
   "section": "f6",
   "tier": "name",
   "type": "mc",
   "prompt": "The end of a metastable branch, where its local curvature vanishes, is called what?",
   "options": [
    "the coexistence point",
    "a spinodal",
    "a fixed point",
    "the cusp"
   ],
   "answer": 1,
   "explain": "A spinodal. Real systems nucleate the other phase before they reach one (Binder 1987).",
   "cite": "src-45"
  },
  {
   "id": "cd-f6-05",
   "section": "f6",
   "tier": "name",
   "type": "mc",
   "prompt": "The span, in decibels, of stimulus rates over which an excitable network's response goes from 10 % to 90 % of its range is called what?",
   "options": [
    "the Fisher information",
    "the susceptibility",
    "the branching ratio",
    "the dynamic range"
   ],
   "answer": 3,
   "explain": "The dynamic range Δ = 10 log₁₀(r₀.₉/r₀.₁), largest at σ = 1 in the Kinouchi–Copelli model.",
   "cite": "src-46"
  },
  {
   "id": "cd-f6-06",
   "section": "f6",
   "tier": "concept",
   "type": "mc",
   "prompt": "A measured hysteresis loop is narrower than the mean-field loop that runs from spinodal to spinodal. Why?",
   "options": [
    "Nucleation of the other phase ends each branch before its spinodal",
    "The sweep was too slow for the system to show any loop",
    "The transition is continuous after all, not first-order",
    "Noise always closes the loop completely in any real system"
   ],
   "answer": 0,
   "explain": "Binder (1987): nucleation ends a metastable branch early, so a real loop is narrower than the mean-field one.",
   "cite": "src-45"
  },
  {
   "id": "cd-f6-07",
   "section": "f6",
   "tier": "concept",
   "type": "mc",
   "prompt": "For N Curie–Weiss spins the Fisher information is I = C_V/T². Its maximum per spin is 1.88 at T ≈ 0.79 for N = 100 and 1.73 at T ≈ 0.93 for N = 1000. What does the panel show?",
   "options": [
    "A critical point at T ≈ 0.79, the temperature at which I peaks for N = 100",
    "A first-order transition, because the jump in I is rounded off at finite N",
    "Where the state changes fastest, not by itself the kind; its per-spin peak does not rise with N",
    "A transition at T = 1 for every N, whatever the two curves show"
   ],
   "answer": 2,
   "explain": "I(T) = C_V/T² is a rounded jump: it locates where the state changes fastest, and says nothing alone about the kind of transition.",
   "cite": "src-47"
  },
  {
   "id": "cd-f6-08",
   "section": "f6",
   "tier": "equation",
   "type": "mc",
   "prompt": "In the first-order Landau model, with a = T − 1, the ordered minimum exists for a < 1/4. Up to what T does a sweep up hold the ordered branch?",
   "options": [
    "T = 1",
    "T = 11/9",
    "T = 1.25",
    "T = 1.5"
   ],
   "answer": 2,
   "explain": "a < 1/4 means T < 1.25; the sweep down holds m = 0 to T = 1, so the loop spans T from 1 to 1.25.",
   "cite": "src-45"
  },
  {
   "id": "cd-f7-01",
   "section": "f7",
   "tier": "name",
   "type": "mc",
   "prompt": "An unobserved variable on which every observed unit depends is called what?",
   "options": [
    "a latent variable",
    "an order parameter",
    "a fixed point",
    "a null model"
   ],
   "answer": 0,
   "explain": "A latent variable: averaged over a broad spread of it, the mixture gives a Zipf law and a specific-heat peak with nothing tuned.",
   "cite": "src-51"
  },
  {
   "id": "cd-f7-02",
   "section": "f7",
   "tier": "concept",
   "type": "mc",
   "prompt": "Sixteen units show a Zipf law over ranks 1 to 100 and a peak of c(T_f) near T_f = 1. If the units come from the latent model, what does that show?",
   "options": [
    "The units are poised at a critical point of their couplings",
    "Nothing about criticality: a broad latent variable gives both",
    "The units are coupled in pairs at a critical strength",
    "The recording is subsampled, which makes both readings"
   ],
   "answer": 1,
   "explain": "The latent model has no transition at all, yet produces both signatures: it is the null of family 7.",
   "cite": "src-51"
  },
  {
   "id": "cd-f7-03",
   "section": "f7",
   "tier": "equation",
   "type": "mc",
   "prompt": "On a rank–frequency plot with slope −1, the most frequent pattern occurs 1200 times. About how often does the pattern of rank 4 occur?",
   "options": [
    "about 1196",
    "about 600",
    "about 75",
    "about 300"
   ],
   "answer": 3,
   "explain": "Frequency falls as rank^(−1): 1200/4 = 300.",
   "cite": "src-48"
  },
  {
   "id": "cd-f7-04",
   "section": "f7",
   "tier": "name",
   "type": "mc",
   "prompt": "A fitted distribution that is the most random one consistent with measured means and correlations of many units is called what?",
   "options": [
    "a maximum-entropy model",
    "a latent-variable model",
    "a Galton–Watson process",
    "a random Boolean network"
   ],
   "answer": 0,
   "explain": "A maximum-entropy model (Mora and Bialek 2011); its two readouts are the Zipf law and the specific heat c(T_f).",
   "cite": "src-48"
  },
  {
   "id": "cd-f7-05",
   "section": "f7",
   "tier": "name",
   "type": "mc",
   "prompt": "When a fitted distribution is raised to the power 1/T_f to draw its specific heat, T_f is called what?",
   "options": [
    "the critical temperature",
    "a fictitious temperature",
    "the latent spread",
    "the Binder cumulant"
   ],
   "answer": 1,
   "explain": "A fictitious temperature: T_f = 1 is the data as recorded, and c(T_f) = Var(E)/T_f² with E = −ln p.",
   "cite": "src-48"
  },
  {
   "id": "cd-f7-06",
   "section": "f7",
   "tier": "concept",
   "type": "mc",
   "prompt": "In the latent model of family 7, what has to hold for the pattern counts to show a Zipf law?",
   "options": [
    "The units must be coupled to each other at a critical strength",
    "The number of units must be tuned to one special value",
    "The units must be fair coins, each on half the time",
    "That the latent variable is broad enough; no unit coupling, no tuning"
   ],
   "answer": 3,
   "explain": "Schwab, Nemenman and Mehta (2014): a broad enough latent variable can be enough, with no coupling between the units and no tuned parameter.",
   "cite": "src-51"
  },
  {
   "id": "cd-f7-07",
   "section": "f7",
   "tier": "concept",
   "type": "mc",
   "prompt": "In the coarse-graining of Meshulam et al., the variance of the summed activity is followed against cluster size. What does a variance proportional to cluster size indicate?",
   "options": [
    "An approach to a fixed point",
    "Units that are independent",
    "A latent variable",
    "A first-order transition"
   ],
   "answer": 1,
   "explain": "Independent units give a variance proportional to the cluster size; a power law with an exponent away from that is the signature.",
   "cite": "src-50"
  },
  {
   "id": "cd-f7-08",
   "section": "f7",
   "tier": "equation",
   "type": "mc",
   "prompt": "Model G has N = 16 units, each on or off. How many distinct activity patterns are there?",
   "options": [
    "16",
    "256",
    "65 536",
    "4096"
   ],
   "answer": 2,
   "explain": "2^16 = 65 536. At s_h = 0 every one is equally likely and the rank–frequency plot is flat.",
   "cite": "src-51"
  },
  {
   "id": "cd-f8-01",
   "section": "f8",
   "tier": "name",
   "type": "mc",
   "prompt": "The exponent that measures how fast two nearly identical starts move apart is called what?",
   "options": [
    "the DFA scaling exponent",
    "a critical exponent",
    "the branching ratio σ",
    "the Lyapunov exponent"
   ],
   "answer": 3,
   "explain": "The largest Lyapunov exponent λ: negative when starts converge, positive when they separate, 0 at the edge of chaos.",
   "cite": "src-58"
  },
  {
   "id": "cd-f8-02",
   "section": "f8",
   "tier": "concept",
   "type": "mc",
   "prompt": "A recording has a power spectrum with slope near −1 and a DFA exponent near 1. What does that establish?",
   "options": [
    "Little: superposed relaxations give the same with nothing critical",
    "The system sits at the edge of chaos, between order and chaos",
    "The largest Lyapunov exponent of the system is exactly 0",
    "The system is self-organised critical, like a sandpile"
   ],
   "answer": 0,
   "explain": "1/f is neither necessary nor sufficient: five AR(1) processes with spread timescales give it, and a random Boolean network at its edge does not.",
   "cite": "src-61"
  },
  {
   "id": "cd-f8-03",
   "section": "f8",
   "tier": "equation",
   "type": "mc",
   "prompt": "In a random Boolean network with bias p = 1/2 the annealed exponent is λ = ln(2Kp(1 − p)) = ln(K/2). What is λ at K = 4?",
   "options": [
    "about −0.69",
    "0",
    "about 0.69",
    "about 1.39"
   ],
   "answer": 2,
   "explain": "ln(4/2) = ln 2 ≈ 0.69: chaotic. λ = 0 at K = 2, the edge.",
   "cite": "src-55"
  },
  {
   "id": "cd-f8-04",
   "section": "f8",
   "tier": "name",
   "type": "mc",
   "prompt": "The boundary between ordered dynamics, where nearby starts converge, and chaotic dynamics, where they separate, is called what?",
   "options": [
    "self-organised criticality",
    "flickering",
    "the trivial sink",
    "the edge of chaos"
   ],
   "answer": 3,
   "explain": "The edge of chaos, where the largest Lyapunov exponent is 0 (Langton 1990).",
   "cite": "src-54"
  },
  {
   "id": "cd-f8-05",
   "section": "f8",
   "tier": "name",
   "type": "mc",
   "prompt": "The method that reads a scaling exponent from the root-mean-square deviation of a running sum from straight lines fitted in boxes of s steps is called what?",
   "options": [
    "detrended fluctuation analysis",
    "Welch's averaged periodogram",
    "the multistep regression estimator",
    "the Wolf Lyapunov algorithm"
   ],
   "answer": 0,
   "explain": "Detrended fluctuation analysis: F(s) ∝ s^(α_DFA), with α_DFA = 0.5 for noise without memory and 1 for 1/f.",
   "cite": "src-60"
  },
  {
   "id": "cd-f8-06",
   "section": "f8",
   "tier": "concept",
   "type": "mc",
   "prompt": "Besides a critical state, what has been shown to produce the 1/f scaling of brain signals?",
   "options": [
    "filtering of the signals by the tissue",
    "a random Boolean network held at K = 4",
    "subsampling of the neural recording",
    "a fold bifurcation in the dynamics"
   ],
   "answer": 0,
   "explain": "Bédard, Kröger and Destexhe (2006): 1/f can come from the filtering of the tissue rather than a critical state.",
   "cite": "src-62"
  },
  {
   "id": "cd-f8-07",
   "section": "f8",
   "tier": "concept",
   "type": "mc",
   "prompt": "In the simulation λ is read from a network and perturbed copies of it. How is it estimated from a recording instead?",
   "options": [
    "From the slope of the power spectrum of the recorded signal",
    "From perturbed copies of the recorded system, as in the simulation",
    "From the mean separation rate of nearby points on a reconstructed trajectory",
    "From the DFA exponent of the recorded activity over time"
   ],
   "answer": 2,
   "explain": "A recording cannot make perturbed copies, so λ comes from nearby points of a reconstructed trajectory (Wolf et al. 1985).",
   "cite": "src-58"
  },
  {
   "id": "cd-f8-08",
   "section": "f8",
   "tier": "equation",
   "type": "mc",
   "prompt": "In the annealed map the slope at the origin is 2Kp(1 − p). With bias p = 1/2, at what in-degree K is the slope exactly 1?",
   "options": [
    "K = 1",
    "K = 2",
    "K = 3",
    "K = 4"
   ],
   "answer": 1,
   "explain": "2K × 1/2 × 1/2 = K/2 = 1 at K = 2, so λ = ln(K/2) = 0 there (Derrida and Pomeau 1986).",
   "cite": "src-55"
  },
  {
   "id": "cd-meta-01",
   "section": "meta",
   "tier": "name",
   "type": "mc",
   "prompt": "A system carried to its critical point by its own rules, with no knob set, is called what?",
   "options": [
    "first-order, by a jump",
    "poised by a knob",
    "self-organised critical",
    "subsampled in recording"
   ],
   "answer": 2,
   "explain": "Self-organised critical, as the sandpile is. A poised system is tuned or held near its critical point by a knob.",
   "cite": "src-64"
  },
  {
   "id": "cd-meta-02",
   "section": "meta",
   "tier": "concept",
   "type": "mc",
   "prompt": "A recording shows a well-fitted power law and a rising lag-one autocorrelation, and nothing else was tested. What is the verdict under the meta-rule?",
   "options": [
    "Acquit for now: no null that could give both has been ruled out",
    "Convict: two independent families agree on the reading",
    "Convict: a well-fitted power law is already enough",
    "Acquit: the autocorrelation should fall at a critical point"
   ],
   "answer": 0,
   "explain": "Agreement is not enough: a subcritical process or a fold can give each reading, and until a witness that tells the null apart is called there is no conviction.",
   "cite": "src-65"
  },
  {
   "id": "cd-meta-03",
   "section": "meta",
   "tier": "equation",
   "type": "mc",
   "prompt": "Three witnesses each give a false alarm with probability 0.1 on data from one null. If they are independent under that null and all three must agree, what is the false-alarm probability?",
   "options": [
    "0.1",
    "0.001",
    "0.3",
    "0.03"
   ],
   "answer": 1,
   "explain": "0.1³ = 0.001, but only if they are independent: two readouts of one mechanism share a cause, and then the product overstates the evidence.",
   "cite": "src-65"
  },
  {
   "id": "cd-meta-04",
   "section": "meta",
   "tier": "name",
   "type": "mc",
   "prompt": "A system tuned or held near a critical point by a knob, such as a temperature set to T_c, is called what?",
   "options": [
    "self-organised critical",
    "poised",
    "subcritical",
    "absorbed"
   ],
   "answer": 1,
   "explain": "Poised. A self-organised system is carried to its critical point by its own rules, with no knob set; the readouts alone cannot tell the two apart.",
   "cite": "src-64"
  },
  {
   "id": "cd-meta-05",
   "section": "meta",
   "tier": "name",
   "type": "mc",
   "prompt": "The class of non-equilibrium transitions between activity dying out for good and activity lasting, to which branching processes belong, is called what?",
   "options": [
    "the absorbing-state class",
    "the two-dimensional Ising class",
    "the first-order class",
    "the crossover class"
   ],
   "answer": 0,
   "explain": "The absorbing-state universality classes, branching processes among them, are reviewed by Ódor (2004).",
   "cite": "src-63"
  },
  {
   "id": "cd-meta-06",
   "section": "meta",
   "tier": "concept",
   "type": "mc",
   "prompt": "Why do the rising variance and the rising lag-one autocorrelation of family 3 count as one witness, not two?",
   "options": [
    "Because they are computed from the same window length of data",
    "Because only one of the two has a surrogate test behind it",
    "Because they are one mechanism read twice, failing together under one null",
    "Because the variance is never significant on its own"
   ],
   "answer": 2,
   "explain": "Independent means failing under different nulls; one mechanism read twice counts once.",
   "cite": "src-65"
  },
  {
   "id": "cd-meta-07",
   "section": "meta",
   "tier": "concept",
   "type": "mc",
   "prompt": "One null model that could have produced the data is not told apart by any witness called. What does more agreement among the other witnesses add against that null?",
   "options": [
    "Nothing: each witness's likelihood ratio against that null is 1",
    "Enough to rule it out, once three witnesses agree",
    "It halves the null's probability for each new witness",
    "It rules the null out if the witnesses come from different families"
   ],
   "answer": 0,
   "explain": "A null that no witness discriminates has Λ_i = 1 for every witness against it, whatever the readings.",
   "cite": "src-65"
  },
  {
   "id": "cd-meta-08",
   "section": "meta",
   "tier": "equation",
   "type": "mc",
   "prompt": "Two witnesses each give a false alarm with probability 0.1 on data from one null, but under that null they share a cause. About what is the chance that both agree falsely?",
   "options": [
    "about 0.01",
    "about 0.001",
    "about 0.2",
    "about 0.1"
   ],
   "answer": 3,
   "explain": "With a shared cause the probability stays near a = 0.1, however many agree; only independent witnesses give a^k = 0.01.",
   "cite": "src-65"
  }
 ]
};
