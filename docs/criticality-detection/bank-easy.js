/* bank-easy.js: the question bank of the beginner criticality-detection page (plan 1566 P4). Three items per
 * panel, each with a tier and a cite that is a footnote id on the page; no final test on this page. */
window.CC_BANKS = window.CC_BANKS || {};
window.CC_BANKS['cd-easy'] = {
 "page": "cd-easy",
 "title": "Spotting the Edge",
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
   "id": "cd-easy-f1-01",
   "section": "f1",
   "tier": "name",
   "type": "mc",
   "prompt": "What is the name for a burst in which one event sets off others, which set off more, until it dies out?",
   "options": [
    "a power law",
    "an avalanche",
    "a null model",
    "hysteresis"
   ],
   "answer": 1,
   "explain": "An avalanche: its size is the number of events in it, all told.",
   "cite": "src-2"
  },
  {
   "id": "cd-easy-f1-02",
   "section": "f1",
   "tier": "concept",
   "type": "mc",
   "prompt": "Your avalanche sizes fall on a straight line on log-log axes. What does that show on its own?",
   "options": [
    "Weak evidence: a wide log-normal can look nearly straight too",
    "Strong evidence that the system is at a critical point",
    "That the system is far from any edge, as the line is straight",
    "Weak evidence, and only that the counting went wrong somewhere"
   ],
   "answer": 0,
   "explain": "A straight line is only a first hint; the fit must be tested against rival shapes, and even then a power law alone is weak evidence.",
   "cite": "src-1"
  },
  {
   "id": "cd-easy-f1-03",
   "section": "f1",
   "tier": "equation",
   "type": "mc",
   "prompt": "Under a power law, doubling the size always cuts the count by the same factor. If 800 avalanches have size 10 and each doubling cuts the count by a factor of about 2.8, about how many have size 20?",
   "options": [
    "about 2240",
    "about 400",
    "about 780",
    "about 290"
   ],
   "answer": 3,
   "explain": "800 ÷ 2.8 ≈ 286. (A factor of 2.8 per doubling is what the simple branching rule gives at σ = 1.)",
   "cite": "src-2"
  },
  {
   "id": "cd-easy-f2-01",
   "section": "f2",
   "tier": "name",
   "type": "mc",
   "prompt": "What is it called when a recording catches only some of the parts of a system?",
   "options": [
    "flickering",
    "subsampling",
    "hysteresis",
    "a surrogate test"
   ],
   "answer": 1,
   "explain": "Subsampling: every burst is partly missed.",
   "cite": "src-4"
  },
  {
   "id": "cd-easy-f2-02",
   "section": "f2",
   "tier": "concept",
   "type": "mc",
   "prompt": "A recording sees only a tenth of the nerve cells. Which way does the simple one-step estimate of σ go wrong?",
   "options": [
    "It is unaffected, because the missing cells cancel out exactly",
    "It reads too high, because every recorded event is counted twice",
    "It reads too low: unrecorded offspring look like no offspring",
    "It swings at random from run to run, with no fixed direction"
   ],
   "answer": 2,
   "explain": "Missed offspring pull the simple ratio down; the multistep-regression estimate is built so that the missing share cancels.",
   "cite": "src-5"
  },
  {
   "id": "cd-easy-f2-03",
   "section": "f2",
   "tier": "equation",
   "type": "mc",
   "prompt": "A sandpile reads 0.90 at one size, 0.95 at twice that size and 0.975 at twice again: each doubling halves the gap to 1. What value is the climb heading for?",
   "options": [
    "0.90",
    "0.975",
    "1.05",
    "1"
   ],
   "answer": 3,
   "explain": "The gaps are 0.10, 0.05, 0.025, halving each time, so the limit is 1. A leaky pile would climb too but level off below 1: the limit, not the climb, is the evidence.",
   "cite": "src-8"
  },
  {
   "id": "cd-easy-f3-01",
   "section": "f3",
   "tier": "name",
   "type": "mc",
   "prompt": "What is the name for a system near a change taking longer and longer to recover from small nudges?",
   "options": [
    "a subsampling bias",
    "a hysteresis loop",
    "critical slowing down",
    "the edge of chaos"
   ],
   "answer": 2,
   "explain": "Critical slowing down: the bowl flattens, and the marble rolls back more slowly.",
   "cite": "src-9"
  },
  {
   "id": "cd-easy-f3-02",
   "section": "f3",
   "tier": "concept",
   "type": "mc",
   "prompt": "Variance and autocorrelation both rise in a record from a lake. What can you conclude?",
   "options": [
    "The lake is already sitting at its critical point",
    "A change may be coming, but its kind is unknown",
    "The lake is moving away from any change of state",
    "Only that the noise shaking the lake has grown"
   ],
   "answer": 1,
   "explain": "Slowing down is generic. Growing noise alone would raise the variance but not the autocorrelation, so both rising points to slowing down, of some kind.",
   "cite": "src-10"
  },
  {
   "id": "cd-easy-f3-03",
   "section": "f3",
   "tier": "equation",
   "type": "mc",
   "prompt": "Each moment a system keeps a fixed share of its last distance from rest: 0.5 far from the change, 0.9 near it. After 3 moments, what share of a nudge is left in each case?",
   "options": [
    "about 0.13 far from it, about 0.73 near it",
    "about 0.15 far from it, about 0.27 near it",
    "about 0.50 far from it, about 0.90 near it",
    "about 1.50 far from it, about 2.70 near it"
   ],
   "answer": 0,
   "explain": "0.5 × 0.5 × 0.5 = 0.125, about 0.13, and 0.9 × 0.9 × 0.9 ≈ 0.73: near the change a nudge lingers.",
   "cite": "src-11"
  },
  {
   "id": "cd-easy-f4-01",
   "section": "f4",
   "tier": "name",
   "type": "mc",
   "prompt": "What is the name of the one number that says how much neighbouring patches of a map are alike?",
   "options": [
    "the Lyapunov exponent",
    "the branching ratio",
    "the Moran I statistic",
    "the Binder cumulant"
   ],
   "answer": 2,
   "explain": "The Moran I statistic: near zero for a random scatter, high when neighbours match.",
   "cite": "src-13"
  },
  {
   "id": "cd-easy-f4-02",
   "section": "f4",
   "tier": "concept",
   "type": "mc",
   "prompt": "Patches in a field grow as you grow the box. What else could cause that, with no edge at all?",
   "options": [
    "A hidden smooth driver, such as gently uneven rainfall",
    "Nothing else: growing patches always prove an edge",
    "Any system makes bigger patches in a bigger box",
    "Recording only part of the field at each step"
   ],
   "answer": 0,
   "explain": "A smooth driver paints patches too. Persistence from one sweep to the next separates a driver redrawn every step; a slowly drifting one is for family 3.",
   "cite": "src-15"
  },
  {
   "id": "cd-easy-f4-03",
   "section": "f4",
   "tier": "equation",
   "type": "mc",
   "prompt": "At the edge the typical patch size is a fixed share of the box. If it is 6 in a box of side 32, about what would you expect in a box of side 64?",
   "options": [
    "6",
    "12",
    "7",
    "64"
   ],
   "answer": 1,
   "explain": "A fixed share: 6 ÷ 32 × 64 = 12. Away from the edge it would grow much more slowly than the box.",
   "cite": "src-14"
  },
  {
   "id": "cd-easy-f5-01",
   "section": "f5",
   "tier": "name",
   "type": "mc",
   "prompt": "What is the ratio called whose curves for different box sizes cross at one spot at the edge?",
   "options": [
    "the Binder cumulant",
    "the Moran I statistic",
    "the branching ratio",
    "the Lyapunov exponent"
   ],
   "answer": 0,
   "explain": "The Binder cumulant: at a critical point it takes the same value for every size.",
   "cite": "src-17"
  },
  {
   "id": "cd-easy-f5-02",
   "section": "f5",
   "tier": "concept",
   "type": "mc",
   "prompt": "Curves for three box sizes bend smoothly but never cross at one spot. What does that suggest?",
   "options": [
    "That all three boxes were too big",
    "A critical point hidden between the curves",
    "A gradual crossover, not a transition",
    "A sudden jump between two states"
   ],
   "answer": 2,
   "explain": "The chain of arrows in a line does exactly this: it bends, and it has no transition above absolute zero.",
   "cite": "src-16"
  },
  {
   "id": "cd-easy-f5-03",
   "section": "f5",
   "tier": "equation",
   "type": "mc",
   "prompt": "A square box of side 32 holds 1024 arrows. How many does a box of side 64 hold?",
   "options": [
    "64",
    "2048",
    "1088",
    "4096"
   ],
   "answer": 3,
   "explain": "64 × 64 = 4096: doubling the side multiplies the area by four.",
   "cite": "src-18"
  },
  {
   "id": "cd-easy-f6-01",
   "section": "f6",
   "tier": "name",
   "type": "mc",
   "prompt": "What is it called when sweeping a setting up and back down traces a loop instead of one line?",
   "options": [
    "flickering",
    "subsampling",
    "critical slowing down",
    "hysteresis"
   ],
   "answer": 3,
   "explain": "Hysteresis: the state depends on the way the system came.",
   "cite": "src-19"
  },
  {
   "id": "cd-easy-f6-02",
   "section": "f6",
   "tier": "concept",
   "type": "mc",
   "prompt": "A system shows a large response peak at one setting. What should you check next?",
   "options": [
    "Nothing more: the peak settles the question",
    "Whether sweeping up and down traces a loop",
    "Whether the peak is taller than 10 units",
    "Whether the peak moves if the axis is relabelled"
   ],
   "answer": 1,
   "explain": "A first-order jump peaks too; the loop, not the peak, separates the two.",
   "cite": "src-19"
  },
  {
   "id": "cd-easy-f6-03",
   "section": "f6",
   "tier": "equation",
   "type": "mc",
   "prompt": "A network passes each event to σ others on average. For which value of σ does it tell apart the widest range of input strengths?",
   "options": [
    "2",
    "0.5",
    "1",
    "0"
   ],
   "answer": 2,
   "explain": "At σ = 1, the edge, the dynamic range is largest in this model: a clue, not a proof.",
   "cite": "src-20"
  },
  {
   "id": "cd-easy-f7-01",
   "section": "f7",
   "tier": "name",
   "type": "mc",
   "prompt": "What is the name for a hidden quantity, never measured itself, that pushes many measured parts up or down together?",
   "options": [
    "a null model",
    "an order parameter",
    "a latent variable",
    "a branching ratio"
   ],
   "answer": 2,
   "explain": "A latent variable: like the weather behind ice-cream and sun-cream sales.",
   "cite": "src-22"
  },
  {
   "id": "cd-easy-f7-02",
   "section": "f7",
   "tier": "concept",
   "type": "mc",
   "prompt": "Pattern counts from a group of units follow Zipf law. What could cause that with no edge at all?",
   "options": [
    "A shared hidden input that varies widely",
    "Nothing: Zipf law shows an edge",
    "Counting the patterns in alphabetical order",
    "Units whose rules are drawn at random"
   ],
   "answer": 0,
   "explain": "A broadly varying hidden input can be enough, with no interaction and no transition.",
   "cite": "src-22"
  },
  {
   "id": "cd-easy-f7-03",
   "section": "f7",
   "tier": "equation",
   "type": "mc",
   "prompt": "Under Zipf law the commonest pattern occurs 600 times. About how often does the third commonest occur?",
   "options": [
    "1800",
    "300",
    "597",
    "200"
   ],
   "answer": 3,
   "explain": "The third is about a third as common as the first: 600 ÷ 3 = 200.",
   "cite": "src-21"
  },
  {
   "id": "cd-easy-f8-01",
   "section": "f8",
   "tier": "name",
   "type": "mc",
   "prompt": "What is the name for the average rate at which two almost identical starting states drift apart?",
   "options": [
    "the correlation length",
    "the branching ratio",
    "the Binder cumulant",
    "the Lyapunov exponent"
   ],
   "answer": 3,
   "explain": "The Lyapunov exponent: negative for order, positive for chaos, zero at the edge of chaos.",
   "cite": "src-24"
  },
  {
   "id": "cd-easy-f8-02",
   "section": "f8",
   "tier": "concept",
   "type": "mc",
   "prompt": "A signal shows 1/f noise. What does that tell you about an edge, on its own?",
   "options": [
    "That the system is chaotic, with no order left",
    "That the system sits at the edge of chaos",
    "Little: summed slow and fast processes give it too",
    "That the system is perfectly ordered and frozen"
   ],
   "answer": 2,
   "explain": "1/f noise is neither needed for an edge nor proof of one.",
   "cite": "src-26"
  },
  {
   "id": "cd-easy-f8-03",
   "section": "f8",
   "tier": "equation",
   "type": "mc",
   "prompt": "Each changed switch changes on average K/2 switches at the next tick. With K = 4, a difference of 1 switch grows to about how many after 3 ticks?",
   "options": [
    "8",
    "4",
    "6",
    "12"
   ],
   "answer": 0,
   "explain": "K/2 = 2 per tick: 1 → 2 → 4 → 8. With K = 4 the network is on the chaotic side.",
   "cite": "src-24"
  },
  {
   "id": "cd-easy-meta-01",
   "section": "meta",
   "tier": "name",
   "type": "mc",
   "prompt": "What is the name for a system that carries itself to its edge by its own rules, with nobody tuning it?",
   "options": [
    "poised, held near its edge by a knob",
    "SOC, self-organised criticality",
    "first-order, with a sudden jump",
    "hysteresis, a loop on sweeping"
   ],
   "answer": 1,
   "explain": "Self-organised criticality, like the sandpile. A poised system is tuned or held near its edge instead.",
   "cite": "src-6"
  },
  {
   "id": "cd-easy-meta-02",
   "section": "meta",
   "tier": "concept",
   "type": "mc",
   "prompt": "Which makes the strongest case that a system sits at a critical point?",
   "options": [
    "A rise in variance shortly before a change of state",
    "One very clean power law over several decades of size",
    "One large, sharp response peak at a single setting",
    "Several unrelated clues agree, and each has ruled out its own fake"
   ],
   "answer": 3,
   "explain": "Each single clue has its fake; agreement across independent families, each against its own rival, is what counts.",
   "cite": "src-29"
  },
  {
   "id": "cd-easy-meta-03",
   "section": "meta",
   "tier": "equation",
   "type": "mc",
   "prompt": "Three independent clues each turn up by chance in 1 ordinary system out of 10. How often would all three turn up together by chance?",
   "options": [
    "1 in 1000",
    "1 in 3000",
    "3 in 1000",
    "3 in 10"
   ],
   "answer": 0,
   "explain": "1/10 × 1/10 × 1/10 = 1/1000, if the clues are truly independent; that is why independent families matter.",
   "cite": "src-30"
  }
 ]
};
