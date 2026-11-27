/* bank.js: the question bank of the expert criticality-detection page (plan 1566; P5a wrote families 1-4,
 * P5b extends it). Three items per family, each with a tier and a cite that is a footnote id on the page. */
window.CC_BANKS = window.CC_BANKS || {};
window.CC_BANKS.cd = {
 "page": "cd",
 "title": "Detecting Criticality",
 "quizN": 3,
 "sections": [
  "f1",
  "f2",
  "f3",
  "f4"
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
    "The fit leans toward the power law, but the test cannot decide between the two",
    "The sample is shown to be critical",
    "The log-normal is the better fit",
    "The power law is rejected"
   ],
   "answer": 0,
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
    "about 0.37",
    "about 0.50",
    "about 0.14",
    "about 0.0025"
   ],
   "answer": 0,
   "explain": "e^(−1) × 1^0/1! = e^(−1) ≈ 0.368.",
   "cite": "src-5"
  },
  {
   "id": "cd-f2-01",
   "section": "f2",
   "tier": "name",
   "type": "mc",
   "prompt": "What is it called when a recording catches only some of the units of a network, which biases the one-step estimate of σ toward zero?",
   "options": [
    "subsampling",
    "flickering",
    "finite-size scaling",
    "a surrogate test"
   ],
   "answer": 0,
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
    "The noise of a branching process scales with its activity, so the formula for a linear process with independent innovations understates the spread",
    "Bartlett's formula holds only for subsampled data",
    "The runs were too short to estimate any spread",
    "The naive estimate is biased, and bias widens the spread"
   ],
   "answer": 0,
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
    "about 0.72",
    "0.98",
    "about 0.74",
    "about 0.10"
   ],
   "answer": 0,
   "explain": "r_1 = b σ = 0.7372 × 0.98 ≈ 0.7225. MR reads σ from the decay of r_k and recovers 0.98.",
   "cite": "src-12"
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
    "Rising noise, driver drift, and not slowing down: slowing down raises both",
    "Critical slowing down before a fold",
    "A pitchfork rather than a fold",
    "A continuous critical point"
   ],
   "answer": 0,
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
    "about 0.990",
    "about 0.995",
    "about 0.980",
    "about 0.25"
   ],
   "answer": 0,
   "explain": "λ = −2 × 0.5 = −1, so e^(−0.01) ≈ 0.990. As μ falls to 0, λ rises to 0 and the autocorrelation goes to 1.",
   "cite": "src-23"
  },
  {
   "id": "cd-f4-01",
   "section": "f4",
   "tier": "name",
   "type": "mc",
   "prompt": "What is the name for the distance over which two sites still tend to agree, which diverges at a continuous critical point?",
   "options": [
    "the correlation length",
    "the susceptibility",
    "the order parameter",
    "the branching ratio"
   ],
   "answer": 0,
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
    "Persistence: the Ising patches last from one sweep to the next, and the redrawn field leaves none",
    "The Moran I statistic, which is low for the redrawn field",
    "The size of r₀ at L = 16",
    "The slope κ, which is 0 for the redrawn field"
   ],
   "answer": 0,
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
  }
 ]
};
