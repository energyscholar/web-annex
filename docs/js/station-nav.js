/* station-nav.js: fills in "previous station" and "next station" on an expert page of the line.
 *
 * The page carries <nav class="station-nav" data-station="N"> with a static link to the ride map;
 * js/station-data.js (written from ride/stations.json) loads first. This script adds the nearest live
 * station before and after N, linked to that station's physics page, so a reader already in the
 * physics layer can keep riding in it. It is for expert pages only: a beginner page must not load it
 * (STANDARD.md, S5). Spur pages (data-spur) get no previous/next. No dependencies; ES2019.
 *
 * A station row marked "external": true has its physics page on freethemath.org. Its link is the URL as
 * it stands, opens in a new tab and says so; and beside it the nav offers a skip to the nearest live
 * station on this site in the same direction, so the expert line goes on without leaving the site.
 * The choice of neighbours is the pure function neighbours(), tested by station-nav.selftest.mjs.
 */
(function (root, factory) {
  'use strict';
  var SN = factory();
  if (typeof module === 'object' && module.exports) module.exports = SN;
  if (root && root.document) SN.mount(root.document, root.RIDE_STATIONS);
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  var NEW_TAB = ' (on freethemath.org; opens in a new tab)';

  function live(rows, from, step, localOnly) {
    for (var j = from + step; j >= 0 && j < rows.length; j += step) {
      var r = rows[j];
      if (r.state === 'live' && r.expert && !(localOnly && r.external)) return r;
    }
    return null;
  }

  /* The rows to link from station sid: prev and next are the nearest live stations; prevSkip and
   * nextSkip are the nearest live local stations beyond an external prev or next, else null. */
  function neighbours(rows, sid) {
    var at = -1;
    for (var i = 0; i < rows.length; i++) if (rows[i].id === sid) at = i;
    if (at < 0) return null;
    var prev = live(rows, at, -1, false), next = live(rows, at, 1, false);
    return {
      prev: prev,
      next: next,
      prevSkip: prev && prev.external ? live(rows, at, -1, true) : null,
      nextSkip: next && next.external ? live(rows, at, 1, true) : null
    };
  }

  /* href, label text and new-tab flag for one row; root is the path from the page to the site root. */
  function target(row, root) {
    if (row.external) return { href: row.expert, text: 'station ' + row.id + ', ' + row.title + NEW_TAB, newTab: true };
    return { href: root + row.expert.replace(/index\.html$/, ''), text: 'station ' + row.id + ', ' + row.title, newTab: false };
  }

  function mount(doc, rows) {
    var nav = doc.querySelector('nav.station-nav[data-station]');
    if (!nav || !rows) return;
    var line = nav.querySelector('a[data-line]');
    var root = line ? line.getAttribute('href').replace(/ride\/.*$/, '') : '';
    var n = neighbours(rows, nav.getAttribute('data-station'));
    if (!n) return;
    function anchor(row, before, after) {
      var t = target(row, root), a = doc.createElement('a');
      a.href = t.href;
      a.textContent = before + t.text + after;
      if (t.newTab) { a.target = '_blank'; a.rel = 'noopener'; }
      return a;
    }
    function link(row, skip, cls, before, after) {
      var span = doc.createElement('span');
      span.className = cls;
      if (row) span.appendChild(anchor(row, before, after));
      if (skip) {
        span.appendChild(doc.createTextNode(' · '));
        var a = anchor(skip, before + 'skip to ', after);
        a.className = 'skip';
        span.appendChild(a);
      }
      return span;
    }
    nav.insertBefore(link(n.prev, n.prevSkip, 'prev', '← ', ''), nav.firstChild);
    nav.appendChild(link(n.next, n.nextSkip, 'next', '', ' →'));
  }

  return { neighbours: neighbours, target: target, mount: mount, NEW_TAB: NEW_TAB };
});
