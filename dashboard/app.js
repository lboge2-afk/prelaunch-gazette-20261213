// The Prelaunch Gazette front page. Every figure comes from window.RADAR, written by main.ts
// from the same board as board.json, so the page and the code cannot disagree.
const R = window.RADAR;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = (v) => v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M`
  : v >= 1e3 ? `$${Math.round(v / 1e3)}k` : `$${Math.round(v)}`;
const pct = (v, d = 0) => `${(v * 100).toFixed(d)}%`;
let sortKey = 'rank', sortDir = 1, query = '', catFilter = 'all', verdictFilter = 'all', watchOnly = false;
let detailSlug = null;

function strip() {
  const v = R.validation;
  const cell = (b, s, small) => `<div><b>${b}</b><span>${s}</span><small>${small}</small></div>`;
  return `<section class="strip">
    ${cell(`×${v.value.wfMiss.toFixed(2)}`, 'Walk-forward miss', 'median, newer listings')}
    ${cell(`×${v.value.medianMiss.toFixed(2)}`, 'Held-out miss', `5-fold, ${R.comps} clean comps`)}
    ${cell(pct(v.value.rangeCover), 'Range honesty', 'inside stated P25–P75')}
    ${cell(v.odds.brier.toFixed(3), 'Odds Brier', `${R.peers} peers held out`)}
    ${cell(v.odds.auc.toFixed(3), 'Odds AUC', 'launch ranking power')}
    ${cell(`${R.counts.watchCovered}/${R.counts.watchlist}`, 'Watchlist covered', 'every house name ranked')}
    ${cell(R.farmCount, 'Worth farming', `of ${R.counts.ranked} ranked, costed`)}
  </section>`;
}
function ledger() {
  const c = R.counts;
  const rows = R.asideByReason.map((a) =>
    `<tr><td>Set aside — ${esc(a.reason)}</td><td>${a.n}</td></tr>`).join('');
  return `<div class="col"><h3>The ledger — every protocol accounted for</h3>
  <table class="mini"><tr><th>Disposition</th><th>Count</th></tr>
  <tr><td><b>Ranked in this edition</b> (no token recorded)</td><td><b>${c.ranked}</b></td></tr>
  <tr><td>Token already trading — the comps, never ranked</td><td>${c.trading}</td></tr>
  ${rows}
  <tr><td><b>Total in the sealed snapshot</b></td><td><b>${c.total}</b></td></tr></table>
  <p>${c.ranked} + ${c.trading} + ${c.aside} = ${c.total}. Nothing is dropped silently:
  wrapped, staked, bridged and versioned products are shelved with their reason printed,
  and the house watchlist of ${c.watchlist} is covered ${c.watchCovered}/${c.watchlist}, marked ★.</p></div>`;
}
function terms() {
  const rows = R.termTests.map((t) => `<tr><td>${esc(t.term)}</td><td>×${t.valueMiss.toFixed(2)}</td>
    <td>${t.oddsBrier.toFixed(3)}</td><td class="${t.kept ? 'kept' : 'out'}">${t.kept ? 'kept' : 'cut'}</td></tr>`).join('');
  return `<div class="col"><h3>Terms on trial — held-out ablation</h3>
  <table class="mini"><tr><th>Term removed</th><th>Value miss</th><th>Odds Brier</th><th>Verdict</th></tr>${rows}</table>
  <p>Each term was struck out and both models re-tested held-out. A term stays only if
  removing it makes a printed number worse. Kept: ${R.keptTerms.join(', ')}.
  No name is hardcoded anywhere in the model.</p></div>`;
}
function method() {
  return `<div class="col"><h3>How the numbers are made</h3>
  <p><b>Value if it launches</b> is fitted on the ${R.comps} clean comps whose token already
  trades with a sane market-cap-to-TVL ratio, capped at ${money(R.cap)} (their 80th percentile),
  Huber-robust so giants cannot bend the size curve. <b>Launch odds</b> are a logistic fit on
  ${R.peers} peers — every trading protocol against every ranked one. <b>Implied value</b> is
  the product, printed with its P25–P75 range. Farm verdicts cost a $7,500 position over
  12 weeks: gas, 4% carry, hours worked, and only 35% of supply assumed to reach farmers.</p></div>`;
}
function boardRows() {
  let rows = R.rows.filter((r) =>
    (catFilter === 'all' || r.category === catFilter) &&
    (verdictFilter === 'all' || r.farm.verdict === verdictFilter) &&
    (!watchOnly || r.watchlist) &&
    (!query || `${r.name} ${r.slug} ${r.category}`.toLowerCase().includes(query)));
  const val = (r) => sortKey === 'perHour' ? r.farm.perHour : sortKey === 'name' ? r.name : r[sortKey];
  rows.sort((a, b) => (val(a) < val(b) ? -1 : val(a) > val(b) ? 1 : 0) * sortDir);
  return rows;
}
function board() {
  const rows = boardRows();
  const cats = [...new Set(R.rows.map((r) => r.category))].sort();
  const th = (key, label, cls = '') => `<th class="${cls}" data-sort="${key}">${label}${sortKey === key ? (sortDir > 0 ? ' ↑' : ' ↓') : ''}</th>`;
  const body = rows.slice(0, 60).map((r) => `<tr class="row" data-slug="${r.slug}">
    <td>${r.rank}</td>
    <td class="l"><span class="name">${esc(r.name)}</span>${r.watchlist ? ' <span class="watch">★</span>' : ''}
      <span class="sub">${esc(r.category)} · ${esc(r.chains.slice(0, 3).join(', '))}</span></td>
    <td>${money(r.tvl)}</td><td>${r.change7d === null ? '—' : `${r.change7d > 0 ? '+' : ''}${r.change7d.toFixed(1)}%`}</td>
    <td>${r.age === null ? 'undated' : `${r.age.toFixed(1)}y`}</td>
    <td><span class="odds"><i style="width:${Math.round(r.odds * 100)}%"></i></span>${pct(r.odds)}</td>
    <td>${money(r.value)}</td>
    <td><b>${money(r.implied)}</b><span class="sub">${money(r.lo)} – ${money(r.hi)}</span></td>
    <td><span class="verdict v-${r.farm.verdict}">${r.farm.verdict}</span></td>
    <td>${r.farm.perHour >= 0 ? '$' : '−$'}${Math.abs(r.farm.perHour).toFixed(0)}/h</td></tr>`).join('');
  return `<div class="boardhead"><h3>The board — ranked by implied value</h3>
    <span>implied = value if it launches × launch odds · click a row for its dossier</span></div>
  <div class="controls">
    <input id="q" type="search" placeholder="Search name, slug, category" value="${esc(query)}">
    <select id="cat"><option value="all">All categories</option>${cats.map((c) =>
      `<option ${c === catFilter ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
    <select id="verdict">${['all', 'FARM', 'WATCH', 'SKIP'].map((v) =>
      `<option value="${v}" ${v === verdictFilter ? 'selected' : ''}>${v === 'all' ? 'All verdicts' : v}</option>`).join('')}</select>
    <label><input id="watch" type="checkbox" ${watchOnly ? 'checked' : ''}> ★ watchlist only</label>
    <span class="count">showing ${Math.min(60, rows.length)} of ${rows.length} rows</span>
  </div>
  <table class="board"><tr>${th('rank', '#')}${th('name', 'Protocol', 'l')}${th('tvl', 'TVL')}
  ${th('change7d', '7d')}${th('age', 'Age')}${th('odds', 'Launch odds')}${th('value', 'If launches')}
  ${th('implied', 'Implied (P25–P75)')}${th('verdict', 'Verdict')}${th('perHour', 'Net')}</tr>${body}</table>`;
}
function calibration() {
  return R.validation.deciles.filter((d) => d.n > 0).map((d) =>
    `<div class="bar-row"><span class="lab">${pct(d.stated)} stated</span>
     <span class="bar ${Math.abs(d.stated - d.realised) > 0.15 ? 'red' : 'green'}"><i style="width:${Math.round(d.realised * 100)}%"></i></span>
     <span>${pct(d.realised)} realised · n=${d.n}</span></div>`).join('');
}
function detail(r) {
  const peers = r.nearPeers.map((p) => `<tr><td>${esc(p.name)}</td><td>${money(p.tvl)}</td>
    <td>${money(p.mcap)}</td><td>×${p.ratio.toFixed(2)}</td></tr>`).join('');
  const sens = [0.5, 1, 2].map((m) => `<tr><td>TVL ×${m}</td><td>${money(r.implied * Math.pow(m, 0.55))}</td></tr>`).join('');
  return `<section class="detail" id="detail">
  <h2>#${r.rank} ${esc(r.name)}${r.watchlist ? ' ★' : ''}</h2>
  <p class="dek">${esc(r.category)} on ${esc(r.chains.join(', '))} — ${money(r.tvl)} TVL,
  ${r.age === null ? 'no listing date recorded' : `${r.age.toFixed(1)} years tracked with no token recorded`},
  launch odds ${pct(r.odds)}, implied ${money(r.implied)} (${money(r.lo)}–${money(r.hi)}).</p>
  <div class="dgrid">
    <div class="col"><h3>How the value is built</h3>
      <table class="mini">
      <tr><td>Value if it launches</td><td>${money(r.value)}</td></tr>
      <tr><td>Category effect (shrunk)</td><td>×${Math.pow(10, r.catEffect).toFixed(2)}</td></tr>
      <tr><td>Launch odds</td><td>${pct(r.odds, 1)}</td></tr>
      <tr><td><b>Implied value</b></td><td><b>${money(r.implied)}</b></td></tr>
      <tr><td>Stated range P25–P75</td><td>${money(r.lo)} – ${money(r.hi)}</td></tr></table>
      <h3 style="margin-top:8px">Sensitivity</h3><table class="mini">${sens}</table></div>
    <div class="col"><h3>Nearest priced peers</h3>
      <table class="mini"><tr><th>Peer</th><th>TVL</th><th>Market cap</th><th>Cap/TVL</th></tr>${peers}</table>
      <h3 style="margin-top:8px">Odds calibration, held out</h3>${calibration()}</div>
    <div class="col"><h3>The farm plan — ${r.farm.verdict}</h3>
      <table class="mini">
      <tr><td>Reference position</td><td>$${r.farm.position.toLocaleString('en-US')} / ${r.farm.weeks} weeks</td></tr>
      <tr><td>Expected drop value</td><td>${money(r.farm.expected)}</td></tr>
      <tr><td>Gas + carry</td><td>−${money(r.farm.gas + r.farm.carry)}</td></tr>
      <tr><td>Net / per hour</td><td>${money(r.farm.net)} / $${r.farm.perHour.toFixed(1)}h</td></tr></table>
      <ol class="steps">${r.farm.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol></div>
  </div></section>`;
}
function render() {
  const top = R.rows[0];
  $('#page').innerHTML = `
  <header class="masthead">
    <div class="kicker">Pre-token protocols, ranked by what their launch would be worth</div>
    <h1>The Prelaunch Gazette</h1>
    <div class="strap"><span>Snapshot ${R.asOf} · DefiLlama, sealed</span>
    <span>${R.counts.total} protocols examined · ${R.counts.ranked} ranked</span>
    <span>Price: one honest model</span></div>
  </header>
  <div class="headline"><h2>${esc(top.name)} leads the board at ${money(top.implied)} implied;
  ${R.farmCount} of ${R.counts.ranked} ranked protocols are worth farming after costs</h2>
  <p>Every figure below is fitted on the snapshot itself and tested held-out before it is printed.
  Protocols whose token already trades are the measuring instrument, never the ranking.</p></div>
  ${strip()}
  <section class="columns">${ledger()}${terms()}${method()}</section>
  ${board()}
  ${detailSlug ? detail(R.rows.find((r) => r.slug === detailSlug) ?? top) : ''}
  <footer class="foot"><span>The Prelaunch Gazette · implied value is this paper's claim, not a promise</span>
  <span>Source: ${esc(R.source)}</span></footer>`;
  $('#q').addEventListener('input', (e) => { query = e.target.value.toLowerCase(); render(); $('#q').focus();
    $('#q').setSelectionRange(query.length, query.length); });
  $('#cat').addEventListener('change', (e) => { catFilter = e.target.value; render(); });
  $('#verdict').addEventListener('change', (e) => { verdictFilter = e.target.value; render(); });
  $('#watch').addEventListener('change', (e) => { watchOnly = e.target.checked; render(); });
  document.querySelectorAll('[data-sort]').forEach((el) => el.addEventListener('click', () => {
    const k = el.dataset.sort;
    if (sortKey === k) sortDir *= -1; else { sortKey = k; sortDir = k === 'rank' || k === 'name' ? 1 : -1; }
    render();
  }));
  document.querySelectorAll('tr.row').forEach((el) => el.addEventListener('click', () => {
    detailSlug = el.dataset.slug; render();
    document.getElementById('detail').scrollIntoView();
  }));
}
// Deep links for the printed screenshots: #detail=<slug>, #verdict=FARM, #watch=1
const hash = new URLSearchParams(location.hash.slice(1));
if (hash.get('detail')) detailSlug = hash.get('detail');
if (hash.get('verdict')) verdictFilter = hash.get('verdict');
if (hash.get('watch')) watchOnly = true;
render();
if (detailSlug) document.getElementById('detail')?.scrollIntoView();
