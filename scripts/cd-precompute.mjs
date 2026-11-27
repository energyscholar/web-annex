#!/usr/bin/env node
/* cd-precompute.mjs — the capstone's generated data (plan 1566 §1.9, phase 2d).
 *
 *   node scripts/cd-precompute.mjs [--jobs 8] [--engine <cd-sim.js>]   run every generator on its 20 table seeds and the
 *        family-2 panel series, then write the witness table (the marked block in docs/js/cd-sim.js) and docs/js/capstone-data.js
 *   node scripts/cd-precompute.mjs --check [--jobs 8]                  regenerate both and byte-compare them with the files on disk
 *   node scripts/cd-precompute.mjs --gens G1,G9 [--seeds 20] --dry     a subset, printed and compared with the prediction, nothing written
 *   node scripts/cd-precompute.mjs --worker <G|panel> <k> [--engine p] one job: one JSON line on stdout (the parent runs these)
 *
 * The table is derived data: every live generator (G1-G6) and every precomputed one (G7-G9) runs every witness on table seeds
 * seedFor(PARAMS.capstone_seeds.table + Gi, k), k = 0..PARAMS.capstone.seeds - 1; each cell is the plurality outcome with its seed
 * count and the full split (a tie between outcomes is recorded as AMB, the witness not resolved across seeds, with the split). The
 * shipped bundles of G7, G8 and G9 are table seed 0. capstone-data.js holds their typed witness outputs and display summaries
 * (sweep curves, the sizes table, r0(L), sigma-hat(L), s_c(L), one snapshot per L, a 2000-step A_t excerpt, event histograms) and
 * the panel's sigma-hat(L) at eps = 0 (G9 seed 0) and eps = PARAMS.eps_demo; the raw channels are reproducible from the seeds.
 * After the merge it prints: each cell against §1.9's prediction (a mismatch is a finding; the measured cell ships), the panel check
 * against its declared truth, the §5 convictability check, and G9's sigma-hat(L), sigma_inf, gamma and D_s per seed.
 * Results are independent of --jobs: each job seeds its own generator and the merge order is fixed.
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url)), repo = path.resolve(here, '..');
const argv = process.argv, arg = (f) => { const i = argv.indexOf(f); return i > 0 ? argv[i + 1] : undefined; };
const ENGINE = path.resolve(arg('--engine') || path.join(repo, 'docs/js/cd-sim.js'));
const CD = createRequire(import.meta.url)(ENGINE), K = CD.capstone, P = CD.PARAMS;
const SIM = path.join(repo, 'docs/js/cd-sim.js'), DATA = path.join(repo, 'docs/js/capstone-data.js');
const BEGIN = '/* BEGIN GENERATED WITNESS TABLE */', END = '/* END GENERATED WITNESS TABLE */';
const GENS = Object.keys(K.GENERATORS), PRECOMP = ['G7', 'G8', 'G9'];

/* §1.9's predicted table (the planner's derivation); a set of outcomes where the plan writes "X-or-Y". */
const PREDICTED = {
  F1: { G1: 'AWAY', G2: 'AWAY', G3: 'AWAY', G4: 'N/A', G5: 'N/A', G6: 'N/A', G7: 'N/A', G8: 'N/A', G9: 'AWAY' },
  F2: { G1: 'TO', G2: 'AWAY', G3: 'N/A', G4: 'AMB', G5: 'TO', G6: 'TO', G7: 'TO|AMB', G8: 'AWAY', G9: 'TO' },
  F3: { G1: 'AWAY', G2: 'AWAY', G3: 'N/A', G4: 'AWAY', G5: 'TO', G6: 'AMB', G7: 'AWAY', G8: 'AWAY', G9: 'AWAY' },
  F4: { G1: 'N/A', G2: 'N/A', G3: 'N/A', G4: 'N/A', G5: 'N/A', G6: 'N/A', G7: 'TO', G8: 'AWAY', G9: 'AWAY|AMB' },
  F5: { G1: 'N/A', G2: 'N/A', G3: 'N/A', G4: 'N/A', G5: 'N/A', G6: 'N/A', G7: 'TO', G8: 'AWAY', G9: 'TO' },
  F6: { G1: 'N/A', G2: 'N/A', G3: 'N/A', G4: 'N/A', G5: 'AWAY', G6: 'N/A', G7: 'TO|AMB', G8: 'AWAY', G9: 'N/A' },
  F7: { G1: 'N/A', G2: 'N/A', G3: 'N/A', G4: 'AMB', G5: 'N/A', G6: 'N/A', G7: 'AMB', G8: 'AWAY', G9: 'AWAY|AMB' },
  F8: { G1: 'AMB|AWAY', G2: 'AWAY', G3: 'N/A', G4: 'AWAY', G5: 'AWAY', G6: 'AWAY', G7: 'AMB', G8: 'AWAY', G9: 'AMB' }
};
/* The family-2 panel's declared truth for the dissipative series (§1.9 F2, dry run 7): sigma_inf = 0.88 [0.87, 0.89], AWAY. */
const PANEL_TRUTH = { eps: P.eps_demo.v, outcome: 'AWAY', v: 0.88, lo: 0.87, hi: 0.89 };

/* ------------------------------------------------------------------ one job */
const keep = ['kind', 'v', 'lo', 'hi', 'se', 'method', 'n', 'param', 'at', 'why', 'size_ge', 'censored', 'B', 'n_undefined'];
function slim(o, extra) {
  if (!o || typeof o !== 'object') return o;
  const s = {};
  for (const k of keep.concat(extra || [])) if (o[k] !== undefined) s[k] = o[k];
  return s;
}
const round = (a, d = 6) => Array.from(a, (x) => (typeof x === 'number' && isFinite(x) ? Number(x.toPrecision(d)) : x));
const SLIM = {
  F1: (x) => (x.kind === 'not-applicable' ? x : { tau: slim(x.tau), ln: x.ln && (x.ln.kind === 'edge' ? slim(x.ln) : { R: x.ln.R, z: x.ln.z, p: x.ln.p }), geo: x.geo && { R: x.geo.R, z: x.geo.z, p: x.geo.p },
    xmin: x.fit && x.fit.xmin, n_tail: x.fit && x.fit.n_tail }),
  F2: (x) => (x.kind === 'not-applicable' ? x : x.sigma_inf
    ? { sigma_inf: slim(x.sigma_inf, ['dinf', 'dinf_set', 'gamma_hat', 'a', 'chi2_min', 'at_dinf']), per_L: x.per_L.map((r) => ({ L: r.L, sigma: slim(r.sigma) })) }
    : { sigma: slim(x.sigma) }),
  F3: (x) => (x.kind === 'not-applicable' ? x : { p_ar1: slim(x.p_ar1), p_var: slim(x.p_var), tau_ar1: x.trends && slim(x.trends.rows[0].tau), tau_var: x.trends && slim(x.trends.rows[1].tau) }),
  F4: (x) => (x.kind === 'not-applicable' ? x : { kappa: slim(x.kappa), p1: slim(x.p1), r0: x.r0.map((r) => ({ L: r.L, r0: slim(r.r0) })) }),
  F5: (x) => (x.kind === 'not-applicable' ? x : 'Ds' in x ? { Ds: slim(x.Ds), sc: x.sc.map((r) => ({ L: r.L, sc: slim(r.sc) })) }
    : { dU: slim(x.dU), U: x.U.rows.map((r) => ({ L: r.L, U: slim(r.params) })) }),
  F6: (x) => (x.kind === 'not-applicable' ? x : { Ah: slim(x.Ah), d: slim(x.d) }),
  F7: (x) => (x.kind === 'not-applicable' ? x : { slope: slim(x.slope, ['ranks']) }),
  F8: (x) => (x.kind === 'not-applicable' ? x : { spec: slim(x.spec), dfa: slim(x.dfa) })
};
function packField(s, alphabet) {
  /* pm1 -> one bit per site ((s + 1)/2), height -> two bits per site (h in 0..3 after relaxation); base64 */
  const bits = alphabet === 'pm1' ? 1 : 2, buf = Buffer.alloc(Math.ceil(s.length * bits / 8));
  for (let i = 0; i < s.length; i++) { const v = alphabet === 'pm1' ? (s[i] + 1) >> 1 : s[i], b = i * bits; buf[b >> 3] |= v << (b & 7); }
  return { bits, b64: buf.toString('base64') };
}
function display(id, b) {
  const d = { At_excerpt: round(Array.from(b.At.slice(0, 2000)), 6) };
  if (b.sweep && b.sweep.reps) {
    const reps = b.sweep.reps, T = reps[0].T, avg = (f) => T.map((_, k) => reps.reduce((s, r) => s + f(r)[k], 0) / reps.length);
    d.sweep = { T: round(T), up_absm: round(avg((r) => r.up.absm)), down_absm: round(avg((r) => r.down.absm)), chi: round(avg((r) => r.up.chi.map((c, k) => (c + r.down.chi[k]) / 2))), reps: reps.length };
  }
  if (b.field) d.snapshot = b.field.sets.map((s) => Object.assign({ L: s.L, alphabet: b.field.alphabet }, packField(s.snaps[0], b.field.alphabet)));
  if (b.runs) d.events_hist = b.runs.map((r) => ({ L: r.L, hist: CD.core.logHist(r.events) }));
  if (b.events && !b.runs) d.events_hist = [{ hist: CD.core.logHist(b.events) }];
  return d;
}
function job(id, k) {
  const panel = id === 'panel', salt = panel ? P.capstone_seeds.v.panel : P.capstone_seeds.v.table + id, seed = CD.seedFor(salt, k), rng = CD.rng(seed), t0 = Date.now();
  const b = panel ? Object.assign({ id: 'panel' }, CD.core.btwBundle(P.eps_demo.v, rng)) : K.generate(id, rng);
  const t1 = Date.now(), out = {};
  for (const F of panel ? ['F2'] : K.WITNESSES) {
    const x = K.witness(F, b, rng), c = K.classify(F, x);
    out[F] = { outcome: c.outcome, by: c.by, row: c.row, x: SLIM[F](x) };
    if (F === 'F1' && x.kind !== 'not-applicable') out[F].ln_edge = !!(x.ln && x.ln.kind === 'edge');
  }
  const rec = { id, k, salt, out, ms: { generate: t1 - t0, witness: Date.now() - t1 } };
  if (panel || (k === 0 && PRECOMP.includes(id))) rec.display = display(id, b);
  return rec;
}
if (argv.includes('--worker')) {
  const i = argv.indexOf('--worker');
  process.stdout.write(JSON.stringify(job(argv[i + 1], +argv[i + 2])) + '\n');
  process.exit(0);
}

/* ------------------------------------------------------------------ the pool */
const JOBS = +(arg('--jobs') || 8), SEEDS = +(arg('--seeds') || P.capstone.v.seeds);
const gens = arg('--gens') ? arg('--gens').split(',') : GENS, withPanel = !arg('--gens') || gens.includes('panel');
const list = [];
/* longest first (G9, then the Ising pair, then the panel), so the pool's tail is short; the merge order is fixed below */
for (const id of ['G9', 'G7', 'G8', 'panel', 'G1', 'G2', 'G4', 'G5', 'G3', 'G6']) {
  if (id === 'panel') { if (withPanel) list.push([id, 0]); continue; }
  if (gens.includes(id)) for (let k = 0; k < SEEDS; k++) list.push([id, k]);
}
function runPool() {
  return new Promise((resolve, reject) => {
    const res = new Map(), self = url.fileURLToPath(import.meta.url);
    let next = 0, live = 0;
    const launch = () => {
      while (live < JOBS && next < list.length) {
        const [id, k] = list[next++], ch = spawn(process.execPath, [self, '--worker', id, String(k), '--engine', ENGINE], { stdio: ['ignore', 'pipe', 'inherit'] });
        let buf = ''; live++;
        ch.stdout.on('data', (d) => { buf += d; });
        ch.on('close', (code) => {
          live--;
          if (code !== 0) return reject(new Error('worker ' + id + ' ' + k + ' exited ' + code));
          const r = JSON.parse(buf); res.set(id + '/' + k, r);
          process.stderr.write('  done ' + id + ' seed ' + k + ' (' + r.ms.generate + ' + ' + r.ms.witness + ' ms)  [' + res.size + '/' + list.length + ']\n');
          if (res.size === list.length) resolve(res); else launch();
        });
      }
    };
    launch();
  });
}

/* ------------------------------------------------------------------ merge, write, report */
function tableOf(res) {
  const cells = {};
  for (const id of GENS) {
    if (!gens.includes(id)) continue;
    cells[id] = {};
    for (const F of K.WITNESSES) {
      const split = {};
      for (let k = 0; k < SEEDS; k++) { const o = res.get(id + '/' + k).out[F].outcome; split[o] = (split[o] || 0) + 1; }
      const top = Math.max(...Object.values(split)), at = K.OUTCOMES.filter((o) => split[o] === top);
      cells[id][F] = { outcome: at.length === 1 ? at[0] : 'AMB', count: top, of: SEEDS, split: Object.fromEntries(K.OUTCOMES.filter((o) => split[o]).map((o) => [o, split[o]])), tie: at.length > 1 ? at : undefined };
    }
  }
  return { seeds: SEEDS, salt: P.capstone_seeds.v.table, rule: 'plurality over the seeds; a tie is AMB with its split', cells };
}
const stable = (o) => JSON.stringify(o, null, 1).replace(/\n\s*/g, ' ');
function tableBlock(T) {
  const lines = [BEGIN, '/* generated by scripts/cd-precompute.mjs: ' + T.seeds + ' seeds per generator; do not edit by hand */', 'var WITNESS_TABLE = { seeds: ' + T.seeds + ', salt: ' + JSON.stringify(T.salt) + ', rule: ' + JSON.stringify(T.rule) + ', cells: {'];
  const ids = Object.keys(T.cells);
  ids.forEach((id, i) => {
    lines.push('  ' + id + ': {');
    K.WITNESSES.forEach((F, j) => { const c = T.cells[id][F]; lines.push('    ' + F + ': ' + JSON.stringify(c).replace(/"(\w+)":/g, '$1: ') + (j < K.WITNESSES.length - 1 ? ',' : '')); });
    lines.push('  }' + (i < ids.length - 1 ? ',' : ''));
  });
  lines.push('} };', END);
  return lines.join('\n');
}
function dataText(res, T) {
  const gen = {};
  for (const id of PRECOMP) {
    const r = res.get(id + '/0');
    gen[id] = { seed: { salt: r.salt, k: 0 }, truth: K.GENERATORS[id].truth, own_null: K.GENERATORS[id].own_null, knob: K.GENERATORS[id].knob || null,
      witnesses: r.out, display: r.display, table: T.cells[id] };
  }
  const p0 = res.get('G9/0'), pe = res.get('panel/0');
  const D = { what: 'plan 1566 §1.9: the precomputed capstone generators (G7, G8, G9: table seed 0) and the family-2 extrapolation panel', engine: CD.version,
    generators: gen,
    panel: { eps0: { eps: 0, seed: { salt: p0.salt, k: 0 }, F2: p0.out.F2 }, eps_demo: { eps: P.eps_demo.v, seed: { salt: pe.salt, k: 0 }, F2: pe.out.F2, truth: PANEL_TRUTH }, display: pe.display } };
  return '/* capstone-data.js: generated by scripts/cd-precompute.mjs (plan 1566 §1.9); do not edit by hand. `node scripts/cd-precompute.mjs --check` regenerates it and byte-compares. */\n' +
    '(function (root) {\nvar D = ' + JSON.stringify(D) + ';\nroot.CD_CAPSTONE = D;\nif (typeof module !== \'undefined\' && module.exports) module.exports = D;\n})(typeof window !== \'undefined\' ? window : globalThis);\n';
}
function report(res, T) {
  const lines = [], put = (s) => lines.push(s), inSet = (pred, o) => pred.split('|').includes(o);
  put('== the generated witness table (' + T.seeds + ' seeds; cell = plurality [count] {split}) against §1.9');
  let mism = 0;
  for (const F of K.WITNESSES) {
    const row = [];
    for (const id of Object.keys(T.cells)) {
      const c = T.cells[id][F], pr = PREDICTED[F][id], hit = inSet(pr, c.outcome);
      if (!hit) mism++;
      row.push(id + ' ' + c.outcome + ' [' + c.count + '] ' + JSON.stringify(c.split) + (hit ? '' : '  <-- MISMATCH (predicted ' + pr + ')'));
    }
    put(F + ':\n    ' + row.join('\n    '));
  }
  put('mismatches against §1.9: ' + mism);
  /* §5 checks */
  put('\n== §5 convictability and coverage (on the generated table)');
  const stops = [];
  for (const id of Object.keys(T.cells)) {
    const n = { TO: 0, AMB: 0, AWAY: 0, 'N/A': 0 };
    K.WITNESSES.forEach((F) => n[T.cells[id][F].outcome]++);
    const G = K.GENERATORS[id], line = id + ' (' + G.truth + '): n_TO ' + n.TO + ', n_AMB ' + n.AMB + ', n_AWAY ' + n.AWAY + ', N/A ' + n['N/A'];
    put('  ' + line);
    if ((id === 'G7' || id === 'G9') && n.TO <= 1) stops.push(id + ' unconvictable (n_TO ' + n.TO + ')');
    /* §1.9: G1 is the designed DEFENSIBLE case, and it "does not count against the §5 condition, which names G7 and G9"; a
     * convictable G1 is a reported finding (the measured cell ships), never a stop */
    if (id === 'G1' && n.TO >= 2) put('      FINDING: G1 convictable (n_TO ' + n.TO + '), against §1.9\'s designed DEFENSIBLE reading (n_TO 1)');
    if (G.truth === 'not' && n.AWAY === 0) stops.push(id + ' has no AWAY witness');
    let lnEdge = 0, f1 = 0;
    for (let k = 0; k < SEEDS; k++) { const o = res.get(id + '/' + k).out.F1; if (o.x && o.x.kind !== 'not-applicable') { f1++; lnEdge += o.ln_edge ? 1 : 0; } }
    if (f1) { put('      F1 log-normal fit edge in ' + lnEdge + '/' + SEEDS + ' seeds'); if (lnEdge > SEEDS / 2) stops.push(id + ': the log-normal fit is edge in a majority of seeds (' + lnEdge + ')'); }
  }
  const U = new Set(Object.values(K.DISCRIMINATES).flat());
  const reach = K.NULLS.map((v) => { const g = Object.keys(T.cells).filter((id) => K.GENERATORS[id].truth === 'poised-or-SOC' && K.WITNESSES.some((F) => T.cells[id][F].outcome === 'TO' && K.DISCRIMINATES[F].includes(v))); return v + ': ' + (g.length ? g.join(',') : '-'); });
  put('  every null reachable from a TO witness (the mapping): ' + K.NULLS.every((v) => U.has(v)) + '; poised generators whose table TO cells rule each null out: ' + reach.join('; '));
  if (!K.NULLS.every((v) => U.has(v))) stops.push('a null unreachable from every TO witness');
  if (T.cells.G9) {
    let bad = 0;
    put('\n== G9 per seed: sigma-hat(L), sigma_inf (or edge) with dinf set and gamma-hat, D_s, outcomes F2/F5');
    for (let k = 0; k < SEEDS; k++) {
      const o = res.get('G9/' + k).out, f2 = o.F2.x, si = f2.sigma_inf, f5 = o.F5.x;
      const sig = f2.per_L.map((r) => r.L + ':' + (r.sigma.kind === 'value' ? r.sigma.v.toFixed(3) + ' [' + r.sigma.lo.toFixed(3) + ', ' + r.sigma.hi.toFixed(3) + ']' : r.sigma.kind)).join(' ');
      const s = si.kind === 'value' ? si.v.toFixed(4) + ' [' + si.lo.toFixed(4) + ', ' + si.hi.toFixed(4) + ']' : 'edge ' + si.param + ' at ' + si.at;
      if (o.F2.outcome !== 'TO') bad++;
      put('  seed ' + k + ': ' + sig + ' | sigma_inf ' + s + ' (dinf set [' + si.dinf_set.map((x) => x.toFixed(4)).join(', ') + '], gamma-hat ' + si.gamma_hat + ') ' + o.F2.outcome +
        ' | D_s ' + (f5.Ds.kind === 'value' ? f5.Ds.v.toFixed(3) + ' [' + f5.Ds.lo.toFixed(3) + ', ' + f5.Ds.hi.toFixed(3) + ']' : f5.Ds.kind) + ' ' + o.F5.outcome);
    }
    if (bad > SEEDS / 2) stops.push('the conservative sandpile sigma_inf is edge or outside the window in ' + bad + '/' + SEEDS + ' seeds');
  }
  if (res.has('panel/0')) {
    const o = res.get('panel/0').out.F2, si = o.x.sigma_inf, tr = PANEL_TRUTH;
    const meets = si.kind === 'value' && si.hi >= tr.lo && si.lo <= tr.hi, pass = o.outcome === tr.outcome && meets;
    put('\n== the panel check (eps = ' + tr.eps + '): sigma-hat(L) ' + o.x.per_L.map((r) => r.L + ':' + (r.sigma.v !== undefined ? r.sigma.v.toFixed(3) : r.sigma.kind)).join(' ') +
      '; sigma_inf ' + (si.kind === 'value' ? si.v.toFixed(4) + ' [' + si.lo.toFixed(4) + ', ' + si.hi.toFixed(4) + ']' : si.kind + ' ' + si.param) + ' -> ' + o.outcome + ' (' + o.by + ')' +
      '; declared truth ' + tr.v + ' [' + tr.lo + ', ' + tr.hi + '] ' + tr.outcome + ': ' + (pass ? 'PASS' : 'FAIL'));
    if (!pass) stops.push('the panel check failed');
  }
  put('\n§5: ' + (stops.length ? 'STOP — ' + stops.join('; ') : 'no stop condition fired'));
  return { text: lines.join('\n'), stops, mism };
}

const t0 = Date.now();
const res = await runPool();
const wall = (Date.now() - t0) / 1000;
const T = tableOf(res), R = report(res, T);
console.log(R.text);
console.log('\nwall ' + wall.toFixed(1) + ' s for ' + list.length + ' jobs on ' + JOBS + ' processes');
if (argv.includes('--dry') || arg('--gens')) process.exit(R.stops.length ? 3 : 0);
const sim = fs.readFileSync(SIM, 'utf8'), a = sim.indexOf(BEGIN), z = sim.indexOf(END);
const newSim = sim.slice(0, a) + tableBlock(T) + sim.slice(z + END.length), text = dataText(res, T);
if (argv.includes('--check')) {
  const okSim = newSim === sim, okData = fs.existsSync(DATA) && fs.readFileSync(DATA, 'utf8') === text;
  console.log('--check: witness table block ' + (okSim ? 'identical' : 'DIFFERS') + '; capstone-data.js ' + (okData ? 'identical' : 'DIFFERS') + ' (' + Buffer.byteLength(text) + ' bytes)');
  process.exit(okSim && okData ? 0 : 1);
}
fs.writeFileSync(SIM, newSim);
fs.writeFileSync(DATA, text);
console.log('wrote the witness table into ' + path.relative(repo, SIM) + ' and ' + path.relative(repo, DATA) + ' (' + Buffer.byteLength(text) + ' bytes)');
process.exit(R.stops.length ? 3 : 0);
