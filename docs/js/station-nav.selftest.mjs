#!/usr/bin/env node
/* station-nav.selftest.mjs — the self-test of station-nav.js's pure core (neighbours, target).
 *
 *   node docs/js/station-nav.selftest.mjs                    run against the script beside this file
 *   node docs/js/station-nav.selftest.mjs --engine <path>    run against another copy (used to see a test go red)
 *
 * No dependencies, no browser. Exit 1 on any failure.
 */
import { createRequire } from 'node:module';
import path from 'node:path';

const argv = process.argv.slice(2);
const at = argv.indexOf('--engine');
const eng = at >= 0 ? path.resolve(argv[at + 1]) : new URL('./station-nav.js', import.meta.url).pathname;
const SN = createRequire(import.meta.url)(eng);

const row = (id, extra) => Object.assign({ id: String(id), title: 'T' + id, expert: 's' + id + '/index.html', start: null, state: 'live' }, extra || {});
const AT = 'https://freethemath.org/ashkin-teller/';
const ids = (r) => (r ? r.id : null);

let fails = 0;
function expect(label, cond) {
  console.log((cond ? 'ok   ' : 'BAD  ') + label);
  if (!cond) fails++;
}

// a line of five: 1 live, 2 planned, 3 live, 4 live and external, 5 live
const line = [row(1), row(2, { state: 'planned', expert: null }), row(3), row(4, { expert: AT, external: true }), row(5)];

let n = SN.neighbours(line, '3');
expect("station 3's next is external ⇒ a local skip to station 5 is offered", ids(n.next) === '4' && ids(n.nextSkip) === '5');
expect("station 3's previous skips the planned station 2 and is local, so no skip", ids(n.prev) === '1' && n.prevSkip === null);
n = SN.neighbours(line, '5');
expect("station 5's previous is external ⇒ a local skip to station 3 is offered", ids(n.prev) === '4' && ids(n.prevSkip) === '3');
expect('station 5 is last: no next and no skip', n.next === null && n.nextSkip === null);
n = SN.neighbours(line, '4');
expect('the external station itself has local neighbours and no skips', ids(n.prev) === '3' && ids(n.next) === '5' && !n.prevSkip && !n.nextSkip);
n = SN.neighbours(line, '1');
expect('an all-local stretch offers no skip', ids(n.next) === '3' && n.nextSkip === null);
expect('an unknown station gives null', SN.neighbours(line, '9') === null);

const two = [row(1), row(2, { expert: AT, external: true }), row(3, { expert: 'https://freethemath.org/x/', external: true })];
n = SN.neighbours(two, '1');
expect('external neighbours with no local station beyond: the skip is null', ids(n.next) === '2' && n.nextSkip === null);

const local = [row(1), row(2), row(3)];
n = SN.neighbours(local, '2');
expect('a line with no external row behaves as before', ids(n.prev) === '1' && ids(n.next) === '3' && !n.prevSkip && !n.nextSkip);

let t = SN.target(line[3], '../');
expect('an external target is the URL as it stands, in a new tab, and says so',
  t.href === AT && t.newTab === true && t.text === 'station 4, T4 (on freethemath.org; opens in a new tab)');
t = SN.target(line[4], '../');
expect('a local target is root + path without index.html, same tab', t.href === '../s5/' && t.newTab === false && t.text === 'station 5, T5');

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
