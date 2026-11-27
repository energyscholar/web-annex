/* bank.js: the question bank of the expert criticality-detection page (plan 1566; P5a wrote families 1-4,
 * P5b families 5-8 and the meta-rule). Three items per section, each with a tier and a cite that is a footnote id on the page. */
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
  },
  {
   "id": "cd-f5-01",
   "section": "f5",
   "tier": "name",
   "type": "mc",
   "prompt": "What is the quantity U_L = 1 − ⟨m⁴⟩/(3⟨m²⟩²) called?",
   "options": [
    "the Binder cumulant",
    "the susceptibility",
    "the order parameter",
    "the dynamic range"
   ],
   "answer": 0,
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
    "There is no transition at any T > 0: a crossover is not a transition",
    "The chain is critical where the curves come closest",
    "The boxes are too small to show the crossing",
    "The chain has a first-order transition"
   ],
   "answer": 0,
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
    "about 0.61",
    "about 0.39",
    "about 0.86",
    "about 0.67"
   ],
   "answer": 0,
   "explain": "1/(3 × 0.856) ≈ 0.389, so U* ≈ 0.611, the universal crossing value of the square-lattice model on a periodic box.",
   "cite": "src-41"
  },
  {
   "id": "cd-f6-01",
   "section": "f6",
   "tier": "name",
   "type": "mc",
   "prompt": "A system swept up and then down in T follows different branches over a range of T. What is that memory called?",
   "options": [
    "hysteresis",
    "flickering",
    "subsampling",
    "universality"
   ],
   "answer": 0,
   "explain": "Hysteresis: over the range of bistability the system stays on the branch it came from. It marks a first-order transition.",
   "cite": "src-45"
  },
  {
   "id": "cd-f6-02",
   "section": "f6",
   "tier": "concept",
   "type": "mc",
   "prompt": "The first-order Landau model has a finite cusp in χ_eq at T = 11/9, and the mean-field χ grows without limit at T = 1. Both give a response peak. What tells them apart?",
   "options": [
    "The loop: swept up and down, the first-order model shows hysteresis and bistability, and the mean-field model does not",
    "The height of the peak",
    "The position of the peak",
    "Whether χ is drawn on a log axis"
   ],
   "answer": 0,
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
    "about 26 dB",
    "about 40 dB",
    "about 2.6 dB",
    "about 400 dB"
   ],
   "answer": 0,
   "explain": "10 × log₁₀(400) = 10 × 2.60 ≈ 26 dB, close to the mean-field maximum of 26.36 dB at σ = 1.",
   "cite": "src-46"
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
    "Nothing about a critical point: a broad latent variable gives both, with no interaction and nothing tuned",
    "The units are poised at a critical point",
    "The units are coupled in pairs",
    "The recording is subsampled"
   ],
   "answer": 0,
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
    "about 300",
    "about 600",
    "about 75",
    "about 1196"
   ],
   "answer": 0,
   "explain": "Frequency falls as rank^(−1): 1200/4 = 300.",
   "cite": "src-48"
  },
  {
   "id": "cd-f8-01",
   "section": "f8",
   "tier": "name",
   "type": "mc",
   "prompt": "The exponent that measures how fast two nearly identical starts move apart is called what?",
   "options": [
    "the Lyapunov exponent",
    "a critical exponent",
    "the branching ratio",
    "the DFA exponent"
   ],
   "answer": 0,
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
    "Little: superposed relaxations with spread timescales give the same, with nothing critical",
    "The system sits at the edge of chaos",
    "The largest Lyapunov exponent is 0",
    "The system is self-organised critical"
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
    "about 0.69",
    "0",
    "about −0.69",
    "about 1.39"
   ],
   "answer": 0,
   "explain": "ln(4/2) = ln 2 ≈ 0.69: chaotic. λ = 0 at K = 2, the edge.",
   "cite": "src-55"
  },
  {
   "id": "cd-meta-01",
   "section": "meta",
   "tier": "name",
   "type": "mc",
   "prompt": "A system carried to its critical point by its own rules, with no knob set, is called what?",
   "options": [
    "self-organised critical",
    "poised by a knob",
    "first-order",
    "subsampled"
   ],
   "answer": 0,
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
    "Acquit for now: no null that could produce both without criticality has been named and ruled out",
    "Convict: two families agree",
    "Convict: a well-fitted power law is enough",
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
    "0.001",
    "0.1",
    "0.3",
    "0.03"
   ],
   "answer": 0,
   "explain": "0.1³ = 0.001, but only if they are independent: two readouts of one mechanism share a cause, and then the product overstates the evidence.",
   "cite": "src-65"
  }
 ]
};
