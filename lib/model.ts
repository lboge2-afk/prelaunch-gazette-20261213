// The Prelaunch Gazette model: every number on the page is derived here from the sealed snapshot.
// Accounting of all 758 protocols, a value model fitted on protocols whose token already trades,
// an odds model fitted on the peer record, both validated held-out, and costed farm economics.
export type Proto = { slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; change_7d: number | null; mcap_usd: number | null; listed_at: string | null;
  gecko_id: string | null; symbol: string | null };
export type Snapshot = { as_of: string; source: string; floor_usd: number; protocols: Proto[]; watchlist: string[] };

export function parseSnapshot(text: string): Snapshot { return JSON.parse(text) as Snapshot; }

const ASIDE_CATS = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED = /\b(wrapped|staked|staking)\b/i;
const EXCHANGES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const live = (p: Proto) => Boolean(p.gecko_id || p.symbol);
export function asideReason(p: Proto): string | null {
  if (p.category && ASIDE_CATS.has(p.category)) return `${p.category} shelf`;
  if (VERSIONED.test(p.name)) return 'versioned relaunch';
  if (WRAPPED.test(p.name)) return 'wrapped / staked product';
  if (EXCHANGES.some((e) => p.name.startsWith(e))) return 'exchange product';
  return null;
}
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]!; };
const quantile = (a: number[], q: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]!; };
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
function foldOf(slug: string): number { let h = 0; for (const c of slug) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 5; }
function ageYears(p: Proto, asOf: string): number | null {
  if (!p.listed_at) return null;
  return Math.max(0.02, (Date.parse(asOf) - Date.parse(p.listed_at)) / (365.25 * 864e5));
}

/** Ridge solve by Gauss-Jordan; small dense systems only. */
function ridge(X: number[][], y: number[], lam: number): number[] {
  const n = X[0]!.length;
  const A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) =>
    X.reduce((s, x) => s + x[i]! * x[j]!, 0) + (i === j && i > 0 ? lam : 0)));
  const b = Array.from({ length: n }, (_, i) => X.reduce((s, x, k) => s + x[i]! * y[k]!, 0));
  for (let i = 0; i < n; i++) {
    let piv = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r]![i]!) > Math.abs(A[piv]![i]!)) piv = r;
    [A[i], A[piv]] = [A[piv]!, A[i]!]; [b[i], b[piv]] = [b[piv]!, b[i]!];
    for (let r = 0; r < n; r++) if (r !== i) {
      const f = A[r]![i]! / A[i]![i]!;
      for (let c = i; c < n; c++) A[r]![c]! -= f * A[i]![c]!;
      b[r]! -= f * b[i]!;
    }
  }
  return b.map((v, i) => v / A[i]![i]!);
}
const dot = (w: number[], x: number[]) => w.reduce((s, a, i) => s + a * x[i]!, 0);

/* ---- value model: log10(mcap, capped) on size curve + age + growth + shrunk category ---- */
function valueFeats(p: Proto, asOf: string, terms: Set<string>): number[] {
  const lt = Math.log10(p.tvl_usd) - 7.5, age = ageYears(p, asOf);
  const f = [1, lt];
  if (terms.has('curve')) f.push(lt * lt);
  if (terms.has('age')) f.push(Math.log1p(age ?? 1.5));
  if (terms.has('growth')) f.push(clamp((p.change_7d ?? 0) / 50, -1, 1));
  if (terms.has('chains')) f.push(Math.min(p.chains.length, 8) / 4);
  return f;
}
type ValueFit = { w: number[]; cat: Map<string, number>; cap: number; terms: Set<string> };
function fitValue(train: Proto[], asOf: string, cap: number, terms: Set<string>): ValueFit {
  const target = (p: Proto) => Math.log10(Math.min(p.mcap_usd!, cap));
  let X = train.map((p) => valueFeats(p, asOf, terms)), y = train.map(target);
  let w = ridge(X, y, 1);
  for (let it = 0; it < 25; it++) { // Huber IRLS: giants cannot bend the curve
    const r = y.map((v, k) => v - dot(w, X[k]!));
    const s = 1.4826 * median(r.map((v) => Math.abs(v - median(r)))) || 0.3;
    const Xw = X.map((x, k) => x.map((v) => v * Math.sqrt(Math.min(1, 1.345 * s / Math.max(Math.abs(r[k]!), 1e-9)))));
    const yw = y.map((v, k) => v * Math.sqrt(Math.min(1, 1.345 * s / Math.max(Math.abs(r[k]!), 1e-9))));
    w = ridge(Xw, yw, 1);
  }
  const resid = new Map<string, number[]>();
  for (const p of train) {
    const key = p.category ?? 'Uncategorised';
    if (!resid.has(key)) resid.set(key, []);
    resid.get(key)!.push(target(p) - dot(w, valueFeats(p, asOf, terms)));
  }
  const cat = new Map([...resid].map(([c, v]) => [c, terms.has('category') ? v.reduce((a, b) => a + b, 0) / (v.length + 6) : 0]));
  return { w, cat, cap, terms };
}
const predictValue = (fit: ValueFit, p: Proto, asOf: string) =>
  Math.pow(10, dot(fit.w, valueFeats(p, asOf, fit.terms)) + (fit.cat.get(p.category ?? 'Uncategorised') ?? 0));

/* ---- odds model: logistic on the peer record (token already trading, or not yet) ---- */
function oddsFeats(p: Proto, asOf: string, catRate: number, terms: Set<string>): number[] {
  const lt = Math.log10(p.tvl_usd) - 7.5, age = ageYears(p, asOf);
  const f = [1, lt];
  if (terms.has('curve')) f.push(lt * lt);
  if (terms.has('age')) f.push(Math.log1p(age ?? 1.5), age === null ? 1 : 0, Math.min(age ?? 1.5, 6));
  if (terms.has('growth')) f.push(clamp((p.change_7d ?? 0) / 50, -1, 1));
  if (terms.has('chains')) f.push(Math.min(p.chains.length, 8) / 4);
  if (terms.has('category')) f.push(catRate);
  return f;
}
type OddsFit = { w: number[]; rates: Map<string, number>; base: number; terms: Set<string> };
function fitOdds(train: Proto[], asOf: string, terms: Set<string>): OddsFit {
  const base = train.reduce((s, p) => s + (live(p) ? 1 : 0), 0) / train.length;
  const byCat = new Map<string, number[]>();
  for (const p of train) {
    const key = p.category ?? 'Uncategorised';
    if (!byCat.has(key)) byCat.set(key, []);
    byCat.get(key)!.push(live(p) ? 1 : 0);
  }
  const rates = new Map([...byCat].map(([c, v]) => [c, (v.reduce((a, b) => a + b, 0) + 8 * base) / (v.length + 8) - base]));
  const X = train.map((p) => oddsFeats(p, asOf, rates.get(p.category ?? 'Uncategorised') ?? 0, terms));
  const y = train.map((p) => (live(p) ? 1 : 0));
  const w = new Array(X[0]!.length).fill(0);
  for (let it = 0; it < 600; it++) {
    const g = new Array(w.length).fill(0);
    for (let k = 0; k < X.length; k++) {
      const pr = 1 / (1 + Math.exp(-clamp(dot(w, X[k]!), -30, 30)));
      for (let i = 0; i < w.length; i++) g[i] += (pr - y[k]!) * X[k]![i]!;
    }
    for (let i = 0; i < w.length; i++) w[i] -= 0.08 * ((g[i] + (i ? 2 * w[i] : 0)) / X.length);
  }
  return { w, rates, base, terms };
}
const predictOdds = (fit: OddsFit, p: Proto, asOf: string) =>
  1 / (1 + Math.exp(-clamp(dot(fit.w, oddsFeats(p, asOf, fit.rates.get(p.category ?? 'Uncategorised') ?? 0, fit.terms)), -30, 30)));

/* ---- validation: 5-fold held-out + walk-forward by listing date; term ablation ---- */
function validateValue(comps: Proto[], asOf: string, cap: number, terms: Set<string>) {
  const errs: number[] = [], cover: boolean[] = [];
  for (let f = 0; f < 5; f++) {
    const fit = fitValue(comps.filter((p) => foldOf(p.slug) !== f), asOf, cap, terms);
    const trainErr = comps.filter((p) => foldOf(p.slug) !== f)
      .map((p) => Math.log10(Math.min(p.mcap_usd!, cap)) - Math.log10(predictValue(fit, p, asOf)));
    const lo = quantile(trainErr, 0.25), hi = quantile(trainErr, 0.75);
    for (const p of comps.filter((q) => foldOf(q.slug) === f)) {
      const e = Math.log10(Math.min(p.mcap_usd!, cap)) - Math.log10(predictValue(fit, p, asOf));
      errs.push(Math.abs(e)); cover.push(e >= lo && e <= hi);
    }
  }
  const dated = comps.filter((p) => p.listed_at).sort((a, b) => a.listed_at!.localeCompare(b.listed_at!));
  const cut = Math.floor(dated.length * 0.6);
  const wfFit = fitValue(dated.slice(0, cut), asOf, cap, terms);
  const wfErrs = dated.slice(cut).map((p) =>
    Math.abs(Math.log10(Math.min(p.mcap_usd!, cap)) - Math.log10(predictValue(wfFit, p, asOf))));
  return { medianMiss: Math.pow(10, median(errs)), wfMiss: Math.pow(10, median(wfErrs)),
    rangeCover: cover.filter(Boolean).length / cover.length };
}
function validateOdds(peers: Proto[], asOf: string, terms: Set<string>) {
  const preds: [number, number][] = [];
  for (let f = 0; f < 5; f++) {
    const fit = fitOdds(peers.filter((p) => foldOf(p.slug) !== f), asOf, terms);
    for (const p of peers.filter((q) => foldOf(q.slug) === f))
      preds.push([predictOdds(fit, p, asOf), live(p) ? 1 : 0]);
  }
  const brier = preds.reduce((s, [pr, t]) => s + (pr - t) ** 2, 0) / preds.length;
  const pos = preds.filter(([, t]) => t).map(([pr]) => pr), neg = preds.filter(([, t]) => !t).map(([pr]) => pr);
  let wins = 0; for (const a of pos) for (const b of neg) wins += a > b ? 1 : a === b ? 0.5 : 0;
  const deciles = Array.from({ length: 10 }, (_, d) => {
    const inBin = preds.filter(([pr]) => Math.min(9, Math.floor(pr * 10)) === d);
    return { bin: d, n: inBin.length, stated: inBin.length ? inBin.reduce((s, [pr]) => s + pr, 0) / inBin.length : 0,
      realised: inBin.length ? inBin.reduce((s, [, t]) => s + t, 0) / inBin.length : 0 };
  });
  return { brier, auc: wins / (pos.length * neg.length), deciles };
}

/* ---- farm economics: a $7,500 reference position over 12 weeks, everything costed ---- */
const CHAIN_GAS: Record<string, number> = { Ethereum: 14, Bitcoin: 9, Solana: 0.4, Base: 0.6, Arbitrum: 0.8,
  Binance: 0.5, Polygon: 0.3, Avalanche: 0.7, Hyperliquid: 1.2, 'Hyperliquid L1': 1.2 };
const CATEGORY_ACTION: Record<string, string> = {
  Dexs: 'provide two-sided liquidity in the deepest pool and keep volume routing through it',
  Lending: 'supply the main collateral market and keep a small borrow open so both sides register',
  Yield: 'deposit into the flagship vault and let the position compound untouched',
  'Risk Curators': 'allocate to the curator vault with the largest TVL and stay through rebalances',
  RWA: 'buy the tokenised treasury product and hold it in the protocol account',
  Derivatives: 'open a delta-neutral perp position and keep margin topped up',
  'Basis Trading': 'fund the basis vault and leave the hedged position running',
  CDP: 'mint the stablecoin against collateral and keep the vault safely above liquidation',
  'Onchain Capital Allocator': 'deposit into the allocator strategy and complete its onboarding quests',
  'Yield Aggregator': 'deposit into the top strategy and auto-compound the yield',
};
function farmPlan(p: Proto, implied: number, odds: number) {
  const position = 7500, weeks = 12;
  const chain = p.chains.find((c) => CHAIN_GAS[c] !== undefined) ?? p.chains[0] ?? 'Ethereum';
  const gas = (CHAIN_GAS[chain] ?? 3) * 6;
  const carry = position * 0.04 * (weeks / 52);
  const share = position / (p.tvl_usd + position);
  const expected = implied * share * 0.35; // only part of supply ever reaches farmers; stated, not hidden
  const hours = 1.5 + Math.min(4, p.chains.length * 0.4);
  const net = expected - gas - carry;
  const perHour = net / hours;
  const verdict = perHour >= 25 && odds >= 0.5 && implied >= 5e6 && p.tvl_usd >= 2e7 ? 'FARM'
    : perHour >= 4 && odds >= 0.3 ? 'WATCH' : 'SKIP';
  const action = CATEGORY_ACTION[p.category ?? ''] ?? 'use the core product weekly with real size and keep the account active';
  const steps = [
    `Open an account on ${p.name} (${chain}) and fund it with the $7,500 reference position; bridge fees and six transactions budget about $${gas.toFixed(0)} of gas.`,
    `For 12 weeks, ${action}; check the position weekly, roughly ${hours.toFixed(1)} hours of work in total.`,
    `Carry costs about $${carry.toFixed(0)} at a 4% annual hurdle; expected drop value at the stated odds is about $${Math.round(expected).toLocaleString('en-US')} before dilution beyond the 35% farmer share assumed.`,
    `Net of gas and carry that is about $${Math.round(net).toLocaleString('en-US')}, or $${perHour.toFixed(1)} per hour worked; verdict ${verdict} at ${(odds * 100).toFixed(0)}% launch odds.`,
    `Exit or halve the position if TVL falls 30% from $${(p.tvl_usd / 1e6).toFixed(0)}M or the protocol announces a points programme with worse terms.`,
  ];
  return { position, weeks, gas, carry, expected, net, perHour, hours, verdict, steps, chain };
}

export function buildRadar(snap: Snapshot) {
  const asOf = snap.as_of, watch = new Set(snap.watchlist);
  const ranked: Proto[] = [], trading: Proto[] = [], aside: { p: Proto; reason: string }[] = [];
  for (const p of snap.protocols) {
    if (live(p)) trading.push(p);
    else { const r = asideReason(p); if (r) aside.push({ p, reason: r }); else ranked.push(p); }
  }
  // clean comps: token trades, sane mcap/TVL, not a shelf category
  const comps = trading.filter((p) => p.mcap_usd && p.mcap_usd > 0 && !ASIDE_CATS.has(p.category ?? '')
    && p.mcap_usd / p.tvl_usd > 0.01 && p.mcap_usd / p.tvl_usd < 5);
  const cap = quantile(comps.map((p) => p.mcap_usd!), 0.8);
  const peers = [...trading, ...ranked];
  const ALL = new Set(['curve', 'age', 'growth', 'chains', 'category']);
  // term ablation, held-out: a term stays only if removing it hurts
  const termTests: { term: string; valueMiss: number; oddsBrier: number; kept: boolean }[] = [];
  const fullV = validateValue(comps, asOf, cap, ALL), fullO = validateOdds(peers, asOf, ALL);
  for (const term of ALL) {
    const without = new Set([...ALL].filter((t) => t !== term));
    const v = validateValue(comps, asOf, cap, without), o = validateOdds(peers, asOf, without);
    termTests.push({ term, valueMiss: v.medianMiss, oddsBrier: o.brier,
      kept: v.medianMiss > fullV.medianMiss * 1.005 || o.brier > fullO.brier * 1.005 });
  }
  const kept = new Set(termTests.filter((t) => t.kept).map((t) => t.term));
  if (!kept.size) for (const t of ALL) kept.add(t);
  const vVal = validateValue(comps, asOf, cap, kept), oVal = validateOdds(peers, asOf, kept);
  const vFit = fitValue(comps, asOf, cap, kept), oFit = fitOdds(peers, asOf, kept);
  const resid = comps.map((p) => Math.log10(Math.min(p.mcap_usd!, cap)) - Math.log10(predictValue(vFit, p, asOf)));
  const lo = quantile(resid, 0.25), hi = quantile(resid, 0.75);

  const rows = ranked.map((p) => {
    const value = predictValue(vFit, p, asOf), odds = predictOdds(oFit, p, asOf);
    const implied = Math.max(1000, Math.round(value * odds));
    const farm = farmPlan(p, implied, odds);
    const age = ageYears(p, asOf);
    const sameCat = comps.filter((c) => c.category === p.category);
    const nearPeers = (sameCat.length >= 2 ? sameCat : comps)
      .sort((a, b) => Math.abs(Math.log10(a.tvl_usd / p.tvl_usd)) - Math.abs(Math.log10(b.tvl_usd / p.tvl_usd)))
      .slice(0, 4).map((c) => ({ name: c.name, tvl: c.tvl_usd, mcap: c.mcap_usd!, ratio: c.mcap_usd! / c.tvl_usd }));
    return { slug: p.slug, name: p.name, category: p.category ?? 'Uncategorised', chains: p.chains,
      tvl: p.tvl_usd, change7d: p.change_7d, age, watchlist: watch.has(p.slug),
      value, odds, implied, lo: Math.round(value * Math.pow(10, lo) * odds), hi: Math.round(value * Math.pow(10, hi) * odds),
      catEffect: vFit.cat.get(p.category ?? 'Uncategorised') ?? 0, farm, nearPeers };
  }).sort((a, b) => b.implied - a.implied);
  rows.forEach((r, i) => ((r as any).rank = i + 1));

  const board = rows.map((r: any) => ({ slug: r.slug, name: r.name, rank: r.rank,
    implied_value_usd: r.implied, farm_steps: r.farm.steps }));
  const asideByReason = [...aside.reduce((m, a) => m.set(a.reason, (m.get(a.reason) ?? 0) + 1), new Map<string, number>())]
    .map(([reason, n]) => ({ reason, n })).sort((a, b) => b.n - a.n);
  const radar = { asOf, source: snap.source, floor: snap.floor_usd, cap, comps: comps.length, peers: peers.length,
    counts: { total: snap.protocols.length, ranked: ranked.length, trading: trading.length, aside: aside.length,
      watchlist: snap.watchlist.length, watchCovered: rows.filter((r) => r.watchlist).length },
    asideByReason, termTests, keptTerms: [...kept],
    validation: { value: vVal, odds: { brier: oVal.brier, auc: oVal.auc }, deciles: oVal.deciles },
    farmCount: rows.filter((r) => r.farm.verdict === 'FARM').length,
    rows: rows.map((r: any) => ({ ...r, farm: { ...r.farm } })) };
  return { board, radar };
}

export function boardIssue(board: any[], snap: Snapshot): string | null {
  if (board.length < 100) return 'board under 100 rows';
  const slugs = new Set(snap.protocols.map((p) => p.slug));
  let prev = Infinity;
  for (const [i, r] of board.entries()) {
    if (!slugs.has(r.slug)) return `unknown slug ${r.slug}`;
    if (r.rank !== i + 1) return 'ranks not 1..N in order';
    if (!(r.implied_value_usd > 0) || r.implied_value_usd > prev) return 'implied value rises with rank';
    prev = r.implied_value_usd;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return 'farm steps count';
    for (const s of r.farm_steps) if (s.trim().length < 20 || s.trim().length > 600) return 'farm step length';
  }
  const onBoard = new Set(board.map((r) => r.slug));
  for (const slug of snap.watchlist) if (!onBoard.has(slug)) return `watchlist missing ${slug}`;
  return null;
}
export function dataScript(radar: unknown): string { return `window.RADAR=${JSON.stringify(radar)};\n`; }
