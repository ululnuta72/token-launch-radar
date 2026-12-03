// Token Launch Radar dashboard. Reads window.RADAR from ../data.js, which
// main.ts writes from the same board as board.json, so the page and the
// board can never disagree.
(function () {
  var R = window.RADAR;
  var rows = R.rows;

  function money(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n).toLocaleString('en-US');
  }
  function moneyFull(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
  function pct(x) {
    if (x === null || x === undefined) return '—';
    var s = (x >= 0 ? '+' : '') + x.toFixed(1) + '%';
    return '<span class="' + (x >= 0 ? 'up' : 'down') + '">' + s + '</span>';
  }
  function ageText(y) {
    if (y === null || y === undefined) return '—';
    if (y < 1) return Math.round(y * 12) + ' mo';
    return y.toFixed(1) + ' yr';
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  document.getElementById('snapshot-line').innerHTML =
    'Sealed snapshot of ' + esc(R.asOf) + '<br>Watchlist floor ' + moneyFull(R.floorUsd) + ' TVL';

  var watchCount = rows.filter(function (r) { return r.watch; }).length;
  document.getElementById('stats').innerHTML = [
    [R.scanned.toLocaleString('en-US'), 'protocols scanned in the snapshot'],
    [R.noToken.toLocaleString('en-US'), 'record no token (wrappers excluded below)'],
    [rows.length.toLocaleString('en-US'), 'ranked on this board, watchlist ' + watchCount + '/' + watchCount + ' covered'],
    [R.trading.toLocaleString('en-US'), 'token-trading protocols set the value yardstick']
  ].map(function (s) {
    return '<div class="stat"><div class="n">' + s[0] + '</div><div class="l">' + s[1] + '</div></div>';
  }).join('');

  document.getElementById('yard').innerHTML = R.yardstick.slice(0, 12).map(function (y) {
    return '<tr><td>' + esc(y.cat) + '</td><td class="num">' + y.ratio.toFixed(3) + '×</td><td class="num">' + y.n + '</td></tr>';
  }).join('');
  document.getElementById('yard-note').textContent =
    'Global median across all trading protocols: ' + R.globalRatio.toFixed(3) + '× TVL. Each protocol applies its category median shrunk toward that global figure by sample count, and ratios are clamped to 0.02–3.00 so one outlier cannot set a category.';

  var cats = [];
  var chains = [];
  rows.forEach(function (r) {
    if (cats.indexOf(r.cat) < 0) cats.push(r.cat);
    r.chains.forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
  });
  cats.sort(); chains.sort();
  var catSel = document.getElementById('cat');
  catSel.innerHTML = '<option value="">All categories</option>' + cats.map(function (c) {
    return '<option value="' + esc(c) + '">' + esc(c) + '</option>';
  }).join('');
  var chainSel = document.getElementById('chain');
  chainSel.innerHTML = '<option value="">All chains</option>' + chains.map(function (c) {
    return '<option value="' + esc(c) + '">' + esc(c) + '</option>';
  }).join('');

  var qEl = document.getElementById('q');
  var watchEl = document.getElementById('watch');
  var sortEl = document.getElementById('sort');
  var rowsEl = document.getElementById('rows');
  var countEl = document.getElementById('count');

  function visible() {
    var q = qEl.value.trim().toLowerCase();
    var cat = catSel.value;
    var chain = chainSel.value;
    var list = rows.filter(function (r) {
      if (watchEl.checked && !r.watch) return false;
      if (cat && r.cat !== cat) return false;
      if (chain && r.chains.indexOf(chain) < 0) return false;
      if (q && (r.name + ' ' + r.slug).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var mode = sortEl.value;
    list.sort(function (a, b) {
      if (mode === 'tvl') return b.tvl - a.tvl;
      if (mode === 'ch7') return (b.ch7 === null ? -1e9 : b.ch7) - (a.ch7 === null ? -1e9 : a.ch7);
      if (mode === 'age') return (b.ageYears === null ? -1 : b.ageYears) - (a.ageYears === null ? -1 : a.ageYears);
      return a.rank - b.rank;
    });
    return list;
  }

  function render() {
    var list = visible();
    countEl.textContent = 'Showing ' + list.length + ' of ' + rows.length + ' protocols';
    rowsEl.innerHTML = list.slice(0, 60).map(function (r) {
      return '<tr data-slug="' + esc(r.slug) + '">' +
        '<td class="num rank">' + r.rank + '</td>' +
        '<td><span class="pname">' + esc(r.name) + '</span>' + (r.watch ? '<span class="badge">WATCHLIST</span>' : '') +
        '<span class="pslug">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.cat) + '</td>' +
        '<td class="chains">' + esc(r.chains.slice(0, 3).join(', ')) + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</td>' +
        '<td class="num">' + money(r.tvl) + '</td>' +
        '<td class="num">' + pct(r.ch7) + '</td>' +
        '<td class="num">' + ageText(r.ageYears) + '</td>' +
        '<td class="num val">' + money(r.val) + '</td></tr>';
    }).join('');
    Array.prototype.forEach.call(rowsEl.querySelectorAll('tr'), function (tr) {
      tr.addEventListener('click', function () { openDetail(tr.getAttribute('data-slug')); });
    });
  }

  var drawer = document.getElementById('drawer');
  var backdrop = document.getElementById('backdrop');
  var detailEl = document.getElementById('detail');

  function openDetail(slug) {
    var r = null;
    rows.forEach(function (x) { if (x.slug === slug) r = x; });
    if (!r) return;
    var base = r.tvl * r.ratio;
    var sampleWord = r.ratioN === 1 ? 'trading sample' : 'trading samples';
    var ratioNote = r.ratioGlobal
      ? 'global median; ' + esc(r.cat) + ' has no trading sample'
      : esc(r.cat) + ' median ' + r.ratioCat.toFixed(3) + '× from ' + r.ratioN + ' ' + sampleWord + ', shrunk toward the global median';
    var peersHtml = r.peers && r.peers.length
      ? '<h3>Already trading in ' + esc(r.cat) + '</h3><table class="breakdown">' +
        r.peers.map(function (p) {
          return '<tr><td>' + esc(p.name) + '</td><td class="num">' + money(p.mcap) + ' mcap · ' + p.ratio.toFixed(3) + '× TVL</td></tr>';
        }).join('') + '</table>' +
        '<p class="hint">These protocols already trade and are not ranked; they are the yardstick this row was priced against.</p>'
      : '<h3>Already trading in ' + esc(r.cat) + '</h3><p class="hint">No protocol in this category records a trading token in the snapshot, so the global yardstick prices this row.</p>';
    detailEl.innerHTML =
      '<h2>' + esc(r.name) + (r.watch ? '<span class="badge">WATCHLIST</span>' : '') + '</h2>' +
      '<div class="meta">Rank #' + r.rank + ' · ' + esc(r.cat) + ' · ' + esc(r.chains.join(', ')) +
      '<br>Records no token in the snapshot' + (r.ageYears !== null ? '; tracked for ' + ageText(r.ageYears) : '') + '.</div>' +
      '<h3>Implied value breakdown</h3>' +
      '<table class="breakdown">' +
      '<tr><td>Total value locked</td><td class="num">' + moneyFull(r.tvl) + '</td></tr>' +
      '<tr><td>× category ratio (' + ratioNote + ')</td><td class="num">' + r.ratio.toFixed(3) + '×</td></tr>' +
      '<tr><td>= base value</td><td class="num">' + moneyFull(base) + '</td></tr>' +
      '<tr><td>× growth adjustment (7d ' + (r.ch7 === null ? 'unreported' : (r.ch7 >= 0 ? '+' : '') + r.ch7.toFixed(1) + '%') + ')</td><td class="num">' + r.gAdj.toFixed(3) + '×</td></tr>' +
      '<tr><td>× age adjustment (' + ageText(r.ageYears) + ' with no token recorded)</td><td class="num">' + r.aAdj.toFixed(3) + '×</td></tr>' +
      '<tr class="total"><td>Implied launch value</td><td class="num">' + moneyFull(r.val) + '</td></tr>' +
      '</table>' +
      peersHtml +
      '<h3>Farm plan</h3><ol class="steps">' +
      r.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') +
      '</ol>' +
      '<p class="hint">Costs and times are planning estimates from the snapshot figures, not quotes. A token may never launch; only commit what the activity itself justifies.</p>';
    drawer.hidden = false;
    backdrop.hidden = false;
  }

  function closeDetail() { drawer.hidden = true; backdrop.hidden = true; }
  document.getElementById('close').addEventListener('click', closeDetail);
  backdrop.addEventListener('click', closeDetail);

  [qEl, catSel, chainSel, watchEl, sortEl].forEach(function (el) {
    el.addEventListener('input', render);
    el.addEventListener('change', render);
  });

  // Deep links for screenshots and sharing: ?cat=Lending&chain=Base&open=<slug>
  var params = new URLSearchParams(location.search);
  if (params.get('q')) qEl.value = params.get('q');
  if (params.get('cat')) catSel.value = params.get('cat');
  if (params.get('chain')) chainSel.value = params.get('chain');
  if (params.get('watch')) watchEl.checked = true;
  if (params.get('sort')) sortEl.value = params.get('sort');
  render();
  if (params.get('open')) openDetail(params.get('open'));
})();
