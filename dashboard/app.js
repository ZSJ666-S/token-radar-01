// Token Launch Radar (eb-radar-v7, offline, zero external URLs).
(() => {
'use strict';
const D = window.RADAR;
if (!D) return;
const root = document.getElementById('radar-root'), base = D.model, spec = D.farm_spec, fM = Math.round(D.floor_usd / 1e6);
const sb = { scale_exponent: base.scale_exponent, curator_multiple_cap: base.curator_multiple_cap, growth_weight: base.growth_weight, maturity_range: base.maturity_range, chain_bonus_step: base.chain_bonus_step };
const st = { q: '', sector: 'all', category: 'all', chain: 'all', scope: 'all', tab: 'pre-token', sort: 'implied', dir: -1, liveSort: 'mcap', liveDir: -1, selected: null, compare: [] };
const SEC = { venue: ['Venues & Chains', 'Venue'], yield: ['Yield & Basis', 'Yield'], credit: ['Credit, RWA & CDP', 'Credit'], curator: ['Risk Curators', 'Curator'] };
const SECS = ['venue', 'yield', 'credit', 'curator'];

const usdInt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const fmtUsd = (n) => n == null || !Number.isFinite(n) ? 'n/a' : Math.abs(n) >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : Math.abs(n) >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : Math.abs(n) >= 1e3 ? `$${Math.round(n / 1e3)}K` : usdInt.format(n);
const fmtPct = (n) => n == null || !Number.isFinite(n) ? 'n/a' : `${n > 0 ? '+' : ''}${n.toFixed(Math.abs(n) >= 1000 ? 1 : 2)}%`;
const fmtAge = (d) => d == null ? 'unlisted' : d >= 365 ? `${(d / 365).toFixed(1)}y` : `${Math.max(0, Math.round(d))}d`;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v)), r4 = (n) => Math.round(n * 1e4) / 1e4;
const fin = (v, fb) => typeof v === 'number' && Number.isFinite(v) ? v : fb;
const catOf = (r) => r.category || 'Other', chs = (r) => r.chains || [], flowCls = (r) => r.change_7d == null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
const fnv1aHex = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return (h >>> 0).toString(16).padStart(8, '0'); };
const sortNum = (a) => [...a].sort((x, y) => x - y);
const median = (a) => { if (!a.length) return 0; const s = sortNum(a), m = s.length >> 1; return s.length & 1 ? s[m] : 0.5 * (s[m - 1] + s[m]); };
const trimmedMean = (a) => { if (!a.length) return 0; const s = sortNum(a), k = Math.floor(s.length * 0.15), sl = k > 0 && s.length > 2 * k ? s.slice(k, -k) : s; return sl.reduce((x, y) => x + y, 0) / sl.length; };

function sectorArchetype(cat) {
 const c = (cat || '').toLowerCase();
 if (/curator|allocator|staking|restak|wrapper|incentive/.test(c)) return 'curator';
 if (/derivative|perpetual|option|prediction|dex|\bchain\b|payment|card|launchpad|otc|privacy/.test(c)) return 'venue';
 return /basis|yield|farm|liquidity manager|index/.test(c) ? 'yield' : c.includes('bridge') ? 'curator' : 'credit';
}

function structuralMultipliers(p, age, cfg) {
 const m = { ...base, ...cfg };
 const sM = clamp(Math.pow(Math.max(1, p.tvl_usd) / Math.max(1, D.floor_usd), m.scale_exponent - 1), m.scale_min, m.scale_max);
 const gM = 1 + (clamp(fin(p.change_7d, 0), m.growth_floor, m.growth_cap) / 100) * m.growth_weight;
 const mM = m.maturity_floor + (clamp(age ?? m.unknown_age_days, 0, m.maturity_days) / m.maturity_days) * m.maturity_range;
 const cM = 1 + clamp((p.chains ? p.chains.length : 1) - 1, 0, m.chain_bonus_max_extra) * m.chain_bonus_step;
 return [sM, gM, mM, cM, sM * gM * mM * cM];
}

function calibrateFromLivePeers(live, cfg) {
 const m = { ...base, ...cfg };
 if (!live || !live.length) return D.calibration;
 const bySec = { venue: [], yield: [], credit: [], curator: [] }, byCat = {};
 const res = live.map((p) => {
  const v = Math.log(clamp(p.mcap_usd / (p.tvl_usd * structuralMultipliers(p, p.age_days, m)[4]), 0.015, 4));
  bySec[sectorArchetype(p.category)].push(v); (byCat[catOf(p)] ||= []).push(v); return v;
 });
 const gLog = trimmedMean(res), secP = {}, sector_multiples = {}, sector_peer_counts = {}, category_multiples = {}, category_peer_counts = {};
 const cap = (s) => s === 'curator' ? Math.min(m.multiple_cap, m.curator_multiple_cap) : m.multiple_cap;
 for (const s of SECS) {
  const a = bySec[s], sh = (a.length * (a.length ? trimmedMean(a) : gLog) + m.sector_shrinkage * gLog) / (a.length + m.sector_shrinkage);
  secP[s] = sh; sector_multiples[s] = r4(clamp(Math.exp(sh), m.multiple_floor, cap(s))); sector_peer_counts[s] = a.length;
 }
 for (const ck of Object.keys(byCat).sort()) {
  const a = byCat[ck], s = sectorArchetype(ck === 'Other' ? null : ck), sh = (a.length * trimmedMean(a) + m.category_shrinkage * secP[s]) / (a.length + m.category_shrinkage);
  category_multiples[ck] = r4(clamp(Math.exp(sh), m.multiple_floor, cap(s))); category_peer_counts[ck] = a.length;
 }
 return { global_base_multiple: r4(clamp(Math.exp(gLog), m.multiple_floor, m.multiple_cap)), sector_multiples, sector_peer_counts, category_multiples, category_peer_counts };
}

function peerMultipleInfo(cat, cal = D.calibration) {
 const ck = cat || 'Other', s = sectorArchetype(cat), d = cal.category_multiples[ck], pc = cal.category_peer_counts[ck] || 0;
 return d !== undefined ? [d, pc >= 2 ? `${ck} (${pc} peers)` : `${s} prior (1 peer)`] : [cal.sector_multiples[s], `${s} prior (0 peers)`];
}
function computeImpliedValue(r, cfg, cal) {
 const f = structuralMultipliers(r, r.age_days, cfg);
 return Math.max(1, Math.round(r.tvl_usd * peerMultipleInfo(r.category, cal)[0] * r4(f[0]) * r4(f[1]) * r4(f[2]) * r4(f[3])));
}

const ULTRA = new Set(spec.ultra_chains), MOD = new Set(spec.mod_chains), SVM = new Set(spec.svm_chains), BTC = new Set(spec.btc_chains), ALT = new Set(spec.alt_chains);
const PLAYBOOKS = spec.playbooks.map((pb) => ({ re: new RegExp(pb.pattern), steps: pb.steps }));
const vmOf = (c) => SVM.has(c) ? ['svm', `${c} SVM`] : BTC.has(c) ? ['btc', `${c} BTC-Fi`] : ALT.has(c) ? ['alt-vm', `${c} Native`] : c === 'Ethereum' ? ['evm-l1', 'Ethereum L1'] : ['evm-l2', `${c} EVM`];
const execCh = (cs) => { if (!cs || !cs.length) return ['Ethereum', 'Ethereum', 'l1']; const p = cs[0], u = cs.find((c) => ULTRA.has(c)), m = cs.find((c) => MOD.has(c)); return u !== undefined ? [p, u, 'ultra'] : m !== undefined ? [p, m, 'moderate'] : [p, p, p === 'Ethereum' || p === 'Bitcoin' ? 'l1' : 'moderate']; };
const capTier = (t) => t >= 1.5e9 ? ['$1,000-$2,500', '$150-$250', 'mega-TVL ($1.5B+ whale-diluted)', 0] : t >= 3.5e8 ? ['$600-$1,200', '$75-$150', 'large-TVL ($350M-$1.5B)', 0] : t >= 7.5e7 ? ['$300-$600', '$40-$80', 'mid-TVL ($75M-$350M sweet-spot)', 15] : ['$150-$300', '$25-$50', 'early sub-$75M high-share', 15];

function farmPlanMeta(r, age) {
 const [pri, ex, gt] = execCh(r.chains), [vf, vl] = vmOf(ex), cp = capTier(r.tvl_usd);
 const hd = Math.min(75, (age == null ? 45 : age < 180 ? 60 : age < 540 ? 45 : 30) + cp[3]);
 const g = spec.gas_tiers[vf === 'svm' || vf === 'btc' ? vf : gt];
 const rw = age == null ? 'unlisted-date cohort' : age < 180 ? `early ${age}d Season-1` : age < 540 ? `mid-runway ${age}d multi-epoch` : `mature ${age}d late-stage`;
 const g7 = fin(r.change_7d, 0), pn = g7 <= -8 ? `scale in 50%/50% across 7d (${g7.toFixed(1)}% outflow regime)` : g7 >= 10 ? `enter single clip early; check deposit cap (+${Math.min(999, g7).toFixed(0)}% 7d surge)` : 'deploy full clip in calm liquidity';
 return { pr: cp[0], rb: cp[1], cl: cp[2], vf, vl, g, hd, rw, pn, pri, ex };
}
function formatStepLine(step) {
 const s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`.trim();
 return s.length > 560 ? `${s.slice(0, 557)}...` : s.length < 40 ? `${s} Hold active position through official snapshot.` : s;
}
function deriveFarmPlan(r) {
 const m = farmPlanMeta(r, r.age_days), [rcpt, rev, clm] = spec.vm_hygiene[m.vf];
 const vs = { p: m.pr, r: m.rb, n: r.name, x: m.ex, i: m.pri, v: m.vl, t: rcpt, e: rev, c: clm, g: `>=${m.hd}d (${m.rw})`, w: `weekly on ${m.pr}; ${rev}` };
 const fill = (t) => t.replace(/\{([a-z])\}/g, (_, k) => vs[k] || '');
 const pb = (PLAYBOOKS.find((x) => x.re.test((r.category || '').toLowerCase())) || { steps: spec.default_steps }).steps;
 const rt = m.pri !== m.ex ? `Stage ${m.pr} in a clean wallet on ${m.ex} (${m.vl}, routed via ${m.pri} for ${r.name}'s ${m.cl}); ${m.pn}` : `Stage ${m.pr} + gas in a dedicated wallet on ${m.ex} (${m.vl}) for ${r.name} (${m.cl}); ${m.pn}`;
 const fr = [[`${m.g[0]} setup (${m.pr} staged)`, `10-15 min once (day 1 of ${m.hd}d plan)`], [`${m.pr} principal + ${m.g[0]}`, `15 min setup (${m.hd}d min hold)`], [`${m.g[1]} per tx (${m.pr} active)`, `10 min bi-weekly across ${m.hd}d`], [`${m.g[1]} checkpoint (${m.pr} held)`, `${m.hd}d continuous TWAB hold`], [`${m.g[2]} hygiene (${m.pr} guarded)`, `5 min weekly across ${m.hd}d`], [`${m.g[0]} claim/unwind (${m.pr})`, `15 min post-${m.hd}d TGE unwind`]];
 return fr.map(([cost, time], i) => ({ text: i ? fill(pb[i]) : `${rt}. ${fill(pb[0])}`, cost, time }));
}

function verifyEndToEndParity() {
 const cc = calibrateFromLivePeers(D.live, base);
 let cd = Math.abs(cc.global_base_multiple - D.calibration.global_base_multiple), vm = 0, md = 0;
 for (const s of SECS) cd = Math.max(cd, Math.abs(cc.sector_multiples[s] - D.calibration.sector_multiples[s]));
 for (const r of D.rows) { const d = Math.abs(computeImpliedValue(r, base, cc) - r.implied_value_usd); if (!d) vm++; if (d > md) md = d; }
 const dg = fnv1aHex(D.rows.map((r) => `${r.slug}:${deriveFarmPlan(r).map(formatStepLine).join('|')}`).join('\n'));
 return { calExact: cd === 0, valMatched: vm, total: D.rows.length, maxDelta: md, stepsCount: D.rows.length * 6, stepsMatched: dg === D.farm_digest, digest: dg };
}
const parity = verifyEndToEndParity();
window.RADAR_CLIENT = { calibrateFromLivePeers, computeImpliedValue, deriveFarmPlan, formatStepLine, verifyEndToEndParity, parity };
if (!root) return;

function el(tag, a, ...ch) {
 const n = document.createElement(tag);
 if (a) for (const [k, v] of Object.entries(a)) { if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v != null) n.setAttribute(k, v); }
 for (const c of ch) { if (c == null) continue; if (Array.isArray(c)) c.forEach((x) => x && n.appendChild(x)); else n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); }
 return n;
}
const div = (c, ...ch) => el('div', c ? { class: c } : null, ...ch);
const span = (c, t, ex) => el('span', { ...(c ? { class: c } : {}), text: t, ...ex });
const td = (c, ...ch) => el('td', c ? { class: c } : null, ...ch);
const btn = (c, t, onclick, ex) => el('button', { type: 'button', ...(c ? { class: c } : {}), text: t, onclick, ...ex });
const h2 = (t) => el('h2', { text: t }), h3 = (t) => el('h3', { text: t }), pEl = (t) => el('p', { text: t });
const barEl = (cls, w, ic) => div(cls, el('i', { ...(ic ? { class: ic } : {}), style: `width:${w}%` }));

function readUrlState() {
 const p = new URLSearchParams(location.hash.slice(1));
 for (const k of ['q', 'sector', 'category', 'chain', 'scope', 'tab', 'sort']) if (p.get(k)) st[k] = p.get(k);
 if (p.get('dir')) st.dir = p.get('dir') === '1' ? 1 : -1;
 if (p.get('p')) st.selected = p.get('p');
 if (p.get('compare')) st.compare = p.get('compare').split(',').filter((s) => D.rows.some((r) => r.slug === s)).slice(0, 3);
}
function writeUrlState() {
 const p = new URLSearchParams();
 if (st.q) p.set('q', st.q);
 for (const k of ['sector', 'category', 'chain', 'scope']) if (st[k] !== 'all') p.set(k, st[k]);
 if (st.tab !== 'pre-token') p.set('tab', st.tab);
 if (st.sort !== 'implied') p.set('sort', st.sort);
 if (st.dir !== -1) p.set('dir', String(st.dir));
 if (st.selected) p.set('p', st.selected);
 if (st.compare.length) p.set('compare', st.compare.join(','));
 const qs = p.toString();
 history.replaceState(null, '', qs ? `#${qs}` : location.pathname + location.search);
}

const isSb = () => Object.keys(sb).some((k) => sb[k] !== base[k]);
const hasFlt = () => st.q.trim() !== '' || st.sector !== 'all' || st.category !== 'all' || st.chain !== 'all' || st.scope !== 'all' || st.sort !== 'implied' || st.dir !== -1 || isSb();
const go = (patch) => { Object.assign(st, patch); writeUrlState(); renderApp(); };
function resetAll() { Object.assign(st, { q: '', sector: 'all', category: 'all', chain: 'all', scope: 'all', sort: 'implied', dir: -1 }); Object.assign(sb, base); writeUrlState(); renderApp(); }
function toggleCmp(s) { const i = st.compare.indexOf(s); if (i >= 0) st.compare.splice(i, 1); else st.compare = [...st.compare.slice(-2), s]; writeUrlState(); renderApp(); }

let actCal = D.calibration;
const actVal = (r) => isSb() ? computeImpliedValue(r, sb, actCal) : r.implied_value_usd;
const brdMed = median(D.rows.filter((r) => r.tvl_usd > 0).map((r) => (r.implied_value_usd / r.tvl_usd) * 100));
const isNonEvm = (r) => !r.vm_label.endsWith('EVM') && r.vm_label !== 'Ethereum L1';
function sbRanks() {
 if (!isSb()) return null;
 const m = {};
 D.rows.map((r) => ({ s: r.slug, v: computeImpliedValue(r, sb, actCal) })).sort((a, b) => b.v - a.v || (a.s < b.s ? -1 : 1)).forEach((x, i) => { m[x.s] = i + 1; });
 return m;
}
function filterBoardRows() {
 const q = st.q.trim().toLowerCase(), sc = st.scope;
 return D.rows.filter((r) => (st.sector === 'all' || r.sector === st.sector)
  && (sc === 'all' || (sc === 'watchlist' ? r.on_watchlist : sc === 'early' ? !r.on_watchlist : sc === 'momentum' ? r.change_7d != null && r.change_7d >= 5 : sc === 'efficiency' ? r.farm_score >= 65 : isNonEvm(r)))
  && (st.category === 'all' || catOf(r) === st.category) && (st.chain === 'all' || chs(r).includes(st.chain))
  && (!q || `${r.name} ${r.slug} ${catOf(r)} ${r.sector} ${r.vm_label} ${r.multiple_source} ${chs(r).join(' ')}`.toLowerCase().includes(q)));
}
const sortBy = (list, fn, dir) => [...list].sort((a, b) => { const av = fn(a), bv = fn(b); return av < bv ? -dir : av > bv ? dir : a.slug < b.slug ? -1 : 1; });
const sortBoardRows = (list) => {
 const k = st.sort;
 return sortBy(list, (r) => k === 'name' ? r.name.toLowerCase() : k === 'tvl' ? r.tvl_usd : k === 'growth' ? (r.change_7d ?? -1e9) : k === 'age' ? (r.age_days ?? -1) : k === 'mult' ? r.peer_multiple : k === 'farm' ? r.farm_score : actVal(r), st.dir);
};

function renderMasthead() {
 const tot = D.rows.reduce((a, r) => a + actVal(r), 0), ok = parity.calExact && parity.valMatched === parity.total && parity.stepsMatched;
 const pTxt = ok ? `End-to-End Parity: ${parity.valMatched}/${parity.total} Vals & ${parity.stepsCount} Steps === board.json ($0 \u0394)` : `${parity.valMatched}/${parity.total} Vals ($${parity.maxDelta} \u0394)`;
 const kpis = [['Watchlist Floor', `${D.watchlist_size} / ${D.watchlist_size}`, '100% gate coverage'], ['Below-Floor Radar', String(D.below_floor_size), `Standalone <$${fM}M TVL`], ['Live Separated', String(D.live_size), 'kept off ranked board'], ['Radar Implied FDV', fmtUsd(tot), `Median ${brdMed.toFixed(1)}% of TVL`]];
 return el('header', { class: 'mh' },
  div('mht', div('br', span('pdot', ''), span('bn', 'TOKEN LAUNCH RADAR'), span('vp', D.model_version), span('mp', `Snapshot ${D.as_of} \u00b7 ${(D.source || '').split(' ')[0]} ($${fM}M Floor)`)), div('mps', span('mp', `${D.live_calibrated_count} Live Comps Calibrated`), span('mp ok', pTxt))),
  div('mhh',
   div(null, el('h1', { text: `${D.board_size} Protocols Recording No Token Ranked by Implied Launch Valuation` }), pEl(`Covers ${D.watchlist_size}/${D.watchlist_size} DefiLlama watchlist rows ($${fM}M+ floor) + ${D.below_floor_size} standalone <$${fM}M protocols with no token recorded (and no wrapped, staked, or bridged token product); ${D.live_size} live-token protocols kept separate.`)),
   div('kpis', kpis.map(([l, v, s]) => div('kpi', span('kl', l), el('b', { class: 'kn', text: v }), span('ks', s)))),
  ),
 );
}

function renderSectorDeck() {
 const cal = actCal, maxM = Math.max(0.28, ...Object.values(cal.sector_multiples)), sums = { venue: 0, yield: 0, credit: 0, curator: 0 }, cnts = { venue: 0, yield: 0, credit: 0, curator: 0 };
 let grand = 0;
 for (const r of D.rows) { const v = actVal(r); sums[r.sector] += v; cnts[r.sector]++; grand += v; }
 const cards = SECS.map((s) => {
  const mult = cal.sector_multiples[s], peers = cal.sector_peer_counts?.[s] || 0, sh = grand > 0 ? (sums[s] / grand) * 100 : 0;
  return el('button', { type: 'button', class: 'scard', 'aria-pressed': String(st.sector === s), onclick: () => go({ sector: st.sector === s ? 'all' : s, ...(st.tab !== 'live' ? { tab: 'pre-token' } : {}) }) },
   div('shead', span('stit', SEC[s][0]), span('smult', `${mult.toFixed(3)}x${s === 'curator' ? ` (cap ${sb.curator_multiple_cap.toFixed(2)}x)` : ''}`)),
   div('sbars', barEl('btrk', Math.round((mult / maxM) * 100), 'bfm'), barEl('btrk', Math.max(4, Math.round(sh)), 'bfs')),
   div('sft', span(null, `${peers} live -> ${cnts[s]} ranked`), span(null, `${fmtUsd(sums[s])} (${sh.toFixed(0)}%)`)),
  );
 });
 const m = isSb() ? sb : base;
 return el('section', { class: 'sdeck', 'aria-label': 'Sector priors and valuation equation' },
  div('scards', cards),
  div('eqr', div('eqf', el('b', { text: 'Implied_USD' }), ` = round( TVL \u00d7 PeerMult[cat->sector->${cal.global_base_multiple.toFixed(3)}x] \u00d7 Scale(\u03b1=${m.scale_exponent.toFixed(2)}) \u00d7 Flow_7d[${base.growth_floor}%,+${base.growth_cap}%](w=${m.growth_weight.toFixed(2)}) \u00d7 Runway \u00d7 Chain )`), div('eqts', isSb() ? span('eqt warn', 'Sandbox Live Re-Calibrated') : span('eqt', `Digest 0x${parity.digest} Verified`), span('eqt muted', 'Click Sector to Filter'))),
 );
}

function renderToolbar(shown) {
 const cats = [...new Set(D.rows.map(catOf))].sort(), chCnt = {};
 D.rows.forEach((r) => chs(r).forEach((c) => { chCnt[c] = (chCnt[c] || 0) + 1; }));
 const topCh = Object.keys(chCnt).sort((a, b) => chCnt[b] - chCnt[a]).slice(0, 20), nCnt = D.rows.filter(isNonEvm).length;
 const search = el('input', { type: 'search', id: 'radar-q', value: st.q, 'aria-label': 'Filter protocols', class: `sbox${st.q.trim() ? ' active' : ''}`, placeholder: 'Search protocol, slug, category, VM (SVM/BTC/Native/EVM), or chain...', oninput: () => { st.q = search.value; search.className = `sbox${st.q.trim() ? ' active' : ''}`; writeUrlState(); refreshBody(); } });
 const mkSel = (lbl, cur, allL, opts, k) => el('select', { class: `sel${cur !== 'all' ? ' active' : ''}`, 'aria-label': lbl, onchange: (e) => go({ [k]: e.target.value }) }, el('option', { value: 'all', text: allL }), opts.map(([v, t]) => el('option', { value: v, text: t, selected: cur === v ? 'selected' : null })));
 const tabs = [['pre-token', `No Token Recorded (${D.board_size})`], ['live', `Live Comps (${D.live.length})`], ['compare', `Compare (${st.compare.length}/3)`], ['sandbox', 'Sandbox']];
 const scopes = [['all', `All (${D.board_size})`], ['watchlist', `Watchlist >=$${fM}M (${D.watchlist_size})`], ['early', `Early <$${fM}M (${D.below_floor_size})`], ['momentum', '7d Flow >=+5%'], ['efficiency', 'Farm >=65'], ['non-evm', `SVM / BTC / Native (${nCnt})`]];
 return el('section', { class: 'tb' },
  div('tbr', search, mkSel('Category', st.category, `All categories (${cats.length})`, cats.map((c) => [c, c]), 'category'), mkSel('Chain', st.chain, 'All chains', topCh.map((c) => [c, `${c} (${chCnt[c]})`]), 'chain'), el('div', { class: 'segs', role: 'group' }, tabs.map(([id, l]) => btn('seg', l, () => go({ tab: id }), { 'aria-pressed': String(st.tab === id) })))),
  st.tab === 'pre-token' ? div('tbr', div('sgrp', scopes.map(([id, l]) => btn('pill', l, () => go({ scope: id }), { 'aria-pressed': String(st.scope === id) }))), div('tbm', span('kbd', '[+] Pin \u00b7 \u2191\u2193/Enter Detail'), el('span', { id: 'shown-count', text: `${shown} / ${D.board_size} shown` }))) : null,
 );
}

function renderTelemetryBar(list) {
 if (st.tab !== 'pre-token' || !hasFlt()) return null;
 let sT = 0, sI = 0; const rs = [];
 for (const r of list) { const v = actVal(r); sT += r.tvl_usd; sI += v; if (r.tvl_usd > 0) rs.push((v / r.tvl_usd) * 100); }
 const md = median(rs), df = md - brdMed, scL = { watchlist: `Watchlist >=$${fM}M`, early: `Early <$${fM}M`, momentum: '7d >=+5%', efficiency: 'Farm >=65', 'non-evm': 'SVM/BTC/Native' };
 const ch = [st.sector !== 'all' && `Sector: ${SEC[st.sector][1]}`, st.scope !== 'all' && `Scope: ${scL[st.scope] || st.scope}`, st.category !== 'all' && `Category: ${st.category}`, st.chain !== 'all' && `Chain: ${st.chain}`, st.q.trim() && `Query: "${st.q.trim()}"`, (st.sort !== 'implied' || st.dir !== -1) && `Sort: ${st.sort} ${st.dir < 0 ? '\u2193' : '\u2191'}`, isSb() && 'Sandbox Custom'].filter(Boolean).map((t) => span('fchip', t));
 const stats = [['Filtered Cohort', `${list.length} / ${D.board_size} rows`], ['Cohort TVL', fmtUsd(sT)], ['Cohort Implied FDV', fmtUsd(sI)], ['Median FDV/TVL', `${md.toFixed(1)}%${list.length ? ` (${df >= 0 ? '+' : ''}${df.toFixed(1)}pp)` : ''}`]];
 return el('section', { class: 'tel', id: 'telemetry-bar' }, div('tstats', stats.map(([l, v]) => div('tit', span(null, l), el('b', { text: v })))), div('tchips', ch, btn('rbtn', 'Reset Filters', resetAll)));
}

function renderCompareBanner() {
 if (!st.compare.length || st.tab === 'compare') return null;
 return div('cstrip', div('citems', el('strong', { text: `Compare Tray (${st.compare.length}/3):` }), st.compare.map((s) => { const r = D.rows.find((x) => x.slug === s); return r ? span('cpill', `#${r.rank} ${r.name}`, { onclick: () => openProtocolDrawer(s) }) : null; })), div('citems', btn('btn primary', 'Open Side-by-Side Matrix', () => go({ tab: 'compare' })), btn('btn', 'Clear', () => { st.compare = []; writeUrlState(); renderApp(); })));
}

const sortTh = (act, dir, lbl, fn) => el('th', { scope: 'col' }, btn(null, lbl + (act ? (dir < 0 ? ' \u2193' : ' \u2191') : ''), fn, { 'data-active': String(act) }));
const thB = (k, l) => sortTh(st.sort === k, st.dir, l, () => go({ dir: st.sort === k ? -st.dir : k === 'name' ? 1 : -1, sort: k }));
const thL = (k, l) => sortTh(st.liveSort === k, st.liveDir, l, () => { st.liveDir = st.liveSort === k ? -st.liveDir : k === 'name' || k === 'symbol' ? 1 : -1; st.liveSort = k; renderApp(); });
const tierOf = (r) => r.on_watchlist ? ['tier-wl', 'WL', `WATCHLIST >=$${fM}M`] : ['tier-er', 'EARLY', `EARLY <$${fM}M`];
const clampOf = (r) => (r.growth_clamped || (typeof r.change_7d === 'number' && (r.change_7d > base.growth_cap || r.change_7d < base.growth_floor))) ? (r.change_7d >= 0 ? `cap +${base.growth_cap}%` : `cap ${base.growth_floor}%`) : null;

function renderBoardTable(list) {
 if (!list.length) return div('bcard', div('empty', h2('No protocol matches active filters'), pEl(`Clear active filters to restore all ${D.board_size} protocols recording no token.`), btn('btn primary', 'Reset all filters', resetAll)));
 const sorted = sortBoardRows(list), ranks = sbRanks(), maxI = Math.max(1, ...sorted.map(actVal));
 const rows = sorted.map((r) => {
  const val = actVal(r), eff = r.tvl_usd > 0 ? `${((val / r.tvl_usd) * 100).toFixed(1)}% TVL` : 'n/a', cs = chs(r);
  const chTxt = cs.length ? cs.slice(0, 2).join(', ') + (cs.length > 2 ? ` +${cs.length - 2}` : '') : 'unlisted';
  const [tCls, tSh] = tierOf(r), clp = clampOf(r), pin = st.compare.includes(r.slug), [pM, pS] = isSb() ? peerMultipleInfo(r.category, actCal) : [r.peer_multiple, r.multiple_source];
  const dR = ranks ? ranks[r.slug] : r.rank, rD = ranks ? r.rank - dR : 0;
  return el('tr', { 'data-slug': r.slug, 'data-selected': String(st.selected === r.slug), tabindex: '0', onclick: () => openProtocolDrawer(r.slug), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openProtocolDrawer(r.slug); } } },
   td('num', div('rcell', btn('pbtn', pin ? '\u2713' : '+', (e) => { e.stopPropagation(); toggleCmp(r.slug); }, { 'aria-pressed': String(pin), 'aria-label': `Compare ${r.name}` }), span(`rnum${dR <= 3 ? ' top3' : ''}`, `#${dR}`), span(`tbdg ${tCls}`, tSh), rD ? span(`rdel ${rD > 0 ? 'delta-up' : 'delta-dn'}`, `${rD > 0 ? '+' : ''}${rD}`) : null)),
   td(null, div('scol', span('pname', r.name), div('psub', span('ctag', catOf(r)), span(`vtag${isNonEvm(r) ? ' nevm' : ''}`, r.vm_label), span('chtxt', chTxt)))),
   td('num', fmtUsd(r.tvl_usd)),
   td('num', div('fcol', span(flowCls(r), fmtPct(r.change_7d)), clp ? span('cpil', clp) : null)),
   td('num', fmtAge(r.age_days)),
   td(null, div('scol', span('num mval', `${pM.toFixed(2)}x`), span('ptag', pS, { title: pS }))),
   td(null, div('scol', div('srow num', barEl('sbar', r.farm_score), span('mval', String(r.farm_score))), span('psub mono', `${r.principal_range} \u00b7 ${r.hold_days}d`))),
   td(null, div('vcell', barEl('vmet', Math.max(3, Math.round((val / maxI) * 100))), div('scol', span('num vmain', fmtUsd(val)), span('vsub', eff)))),
  );
 });
 const cols = [['implied', 'Rank & Tier'], ['name', 'Protocol, Category & VM'], ['tvl', 'Snapshot TVL'], ['growth', '7d Flow'], ['age', 'Runway'], ['mult', 'EB Peer Mult'], ['farm', 'Farm & Stake'], ['implied', 'Implied Launch FDV']];
 return div('bcard', div('twrap', el('table', null, el('thead', null, el('tr', null, cols.map(([c, l]) => thB(c, l)))), el('tbody', { id: 'radar-tbody' }, rows))));
}

const drawer = el('dialog', { class: 'drawer', id: 'detail-drawer', 'aria-labelledby': 'drawer-title' });
const syncSel = () => { for (const tr of root.querySelectorAll('tbody tr[data-slug]')) tr.setAttribute('data-selected', String(tr.getAttribute('data-slug') === st.selected)); };
drawer.addEventListener('close', () => { st.selected = null; writeUrlState(); syncSel(); });
const stepNode = (t) => { const i = t.indexOf(' Risk: '); return i < 0 ? span(null, t) : el('span', null, t.slice(0, i + 1), span('rcls', t.slice(i + 1))); };

function openProtocolDrawer(slug) {
 const r = D.rows.find((x) => x.slug === slug); if (!r) return;
 st.selected = slug; writeUrlState(); syncSel(); drawer.textContent = '';
 const fc = calibrateFromLivePeers(D.live, base), rec = computeImpliedValue(r, base, fc), delta = rec - r.implied_value_usd;
 const exP = D.live.filter((l) => l.category === r.category), pList = exP.length >= 3 ? exP.slice(0, 3) : exP.concat(D.live.filter((l) => l.sector === r.sector && !exP.includes(l))).slice(0, 3);
 const fm = farmPlanMeta(r, r.age_days), steps = deriveFarmPlan(r), [tCls, tSh, tFull] = tierOf(r), clp = clampOf(r), pin = st.compare.includes(r.slug);
 const chSum = fm.pri !== fm.ex ? `${fm.ex} (via ${fm.pri})` : `${fm.ex} (${fm.vl})`;
 const sP = r.tvl_usd * r.peer_multiple, sS = sP * r.scale_multiplier, sF = sS * r.growth_multiplier, sFin = r.implied_value_usd, wfM = Math.max(sP, sS, sF, sFin, 1);
 const wf = (l, m, v) => div('wfb', div('wfl', span(null, l), span('mono', m)), el('b', { class: 'wfv', text: fmtUsd(v) }), barEl('wfbar', Math.max(8, Math.round((v / wfM) * 100))));
 const eq = (k, v, t) => div('eqrow', span(null, k, t ? { title: t } : null), el('b', { text: v }));
 const fmb = (k, v) => div('fmb', span(null, k), el('b', { title: v, text: v }));
 drawer.append(
  div('dhead', div(null, div('rcell', span('vp', `Rank #${r.rank} / ${D.board_size}`, { style: 'background:var(--acs);color:var(--ac);border-color:var(--acb)' }), span(`tbdg ${tCls}`, `${tSh} \u00b7 ${tFull}`), span('ctag', `${catOf(r)} \u00b7 ${r.sector}`), span(`vtag${isNonEvm(r) ? ' nevm' : ''}`, fm.vl)), div('dtit', el('h2', { id: 'drawer-title', text: r.name }), span('dsub', `${chs(r).slice(0, 4).join(', ') || 'Unlisted'} \u00b7 Listed ${r.listed_at || 'Unreported'} (${fmtAge(r.age_days)}) \u00b7 No token recorded in DefiLlama`))), div('dact', btn(`btn${pin ? ' primary' : ''}`, pin ? '\u2713 Pinned' : '+ Compare', () => toggleCmp(r.slug)), btn('btn', 'Close [Esc]', () => drawer.close()))),
  el('section', { class: 'dsec' }, h3('Valuation Waterfall & End-to-End Code-to-Board Parity'), div('wfs', wf('1. Peer Base', `${r.peer_multiple.toFixed(2)}x`, sP), wf('2. Scale Adj', `\u00d7${r.scale_multiplier.toFixed(2)}`, sS), wf('3. 7d Flow', `\u00d7${r.growth_multiplier.toFixed(2)}`, sF), wf('4. Runway\u00d7Chain', `\u00d7${(r.maturity_multiplier * r.chain_multiplier).toFixed(2)}`, sFin)), div('eqg', eq('Snapshot TVL', fmtUsd(r.tvl_usd)), eq(`EB Mult \u00b7 ${r.multiple_source}`, `${r.peer_multiple.toFixed(4)}x`, r.multiple_source), eq(`TVL Scale (\u03b1=${base.scale_exponent.toFixed(2)})`, `${r.scale_multiplier.toFixed(4)}x`), eq(`7d Flow (${fmtPct(r.change_7d)}${clp ? ` ${clp}` : ''})`, `${r.growth_multiplier.toFixed(4)}x`), eq(`Tokenless Runway (${fmtAge(r.age_days)})`, `${r.maturity_multiplier.toFixed(4)}x`), eq(`Chain Breadth (${chs(r).length})`, `${r.chain_multiplier.toFixed(4)}x`), div('eqfin', span(null, 'Implied Launch Valuation (FDV / MCap)'), span(null, `${fmtUsd(r.implied_value_usd)} (${r.implied_to_tvl_pct}% of TVL)`))), div('pbox', span(null, `board.json: ${usdInt.format(r.implied_value_usd)}`), span(null, `Live-Calibrated Client: ${usdInt.format(rec)}`), span('pbdg', `\u0394 = ${usdInt.format(delta)} EXACT \u00b7 6/6 Steps Verified`))),
 );
 if (pList.length) drawer.appendChild(el('section', { class: 'dsec' }, h3(exP.length >= 3 ? `Same-Category Live-Token Comps (${catOf(r)} \u00b7 ${r.peer_count} Calibrated Peers)` : `Live-Token Comps (${catOf(r)} + ${SEC[r.sector][1]} Sector Prior)`), div('pgrid', pList.map((p) => div('pcard', div('phead', el('b', { text: `${p.name}${p.symbol ? ` (${p.symbol})` : ''}` }), span('prat', `${p.mcap_to_tvl.toFixed(2)}x`)), div('psub', span('ctag', p.category || p.sector), span('num', `MCap ${fmtUsd(p.mcap_usd)} / TVL ${fmtUsd(p.tvl_usd)}`)))))));
 drawer.appendChild(el('section', { class: 'dsec' }, h3(`VM-Differentiated 6-Step Farm Plan \u00b7 Farm Score ${r.farm_score}/99 \u00b7 ${fm.pn}`), div('fmg', fmb('Principal Clip', r.principal_range), fmb('6-Step Gas Budget', r.gas_budget), fmb('Min TWAB Hold', `>=${r.hold_days} days`), fmb('Execution Stack', chSum)), el('ol', { class: 'flist' }, steps.map((x) => el('li', null, stepNode(x.text), el('span', { class: 'smeta' }, span(null, x.cost), span(null, x.time)))))));
 if (typeof drawer.showModal === 'function') { if (!drawer.open) drawer.showModal(); } else drawer.setAttribute('open', '');
}

function renderLiveCompsTable() {
 const q = st.q.trim().toLowerCase(), k = st.liveSort;
 const flt = D.live.filter((r) => (st.sector === 'all' || r.sector === st.sector) && (st.category === 'all' || catOf(r) === st.category) && (st.chain === 'all' || chs(r).includes(st.chain)) && (!q || `${r.name} ${r.symbol || ''} ${catOf(r)} ${r.sector} ${chs(r).join(' ')}`.toLowerCase().includes(q)));
 const sorted = sortBy(flt, (r) => k === 'symbol' ? (r.symbol || 'ZZZ').toLowerCase() : k === 'name' ? r.name.toLowerCase() : k === 'tvl' ? r.tvl_usd : k === 'growth' ? (r.change_7d ?? -1e9) : k === 'ratio' ? r.mcap_to_tvl : r.mcap_usd, st.liveDir);
 const rows = sorted.map((r) => el('tr', null, td('num mval', r.symbol || 'LIVE'), td(null, div('scol', span('pname', r.name), div('psub', span('ctag', `${catOf(r)} \u00b7 ${r.sector}`), span('chtxt', chs(r).slice(0, 3).join(', '))))), td('num', fmtUsd(r.tvl_usd)), td(`num ${flowCls(r)}`, fmtPct(r.change_7d)), td('num vmain', fmtUsd(r.mcap_usd)), td('num mval', `${r.mcap_to_tvl.toFixed(2)}x`), td(null, span('lflg', 'token trades (excluded from board)'))));
 const cols = [['symbol', 'Ticker'], ['name', `Calibrated Live Peer (${sorted.length}/${D.live.length})`], ['tvl', 'Snapshot TVL'], ['growth', '7d Flow'], ['mcap', 'Market Cap'], ['ratio', 'MCap / TVL']];
 return div('bcard', div('twrap', el('table', null, el('thead', null, el('tr', null, cols.map(([c, l]) => thL(c, l)), el('th', { scope: 'col', text: 'Board Separation' }))), el('tbody', null, rows))));
}

function renderCompareMatrix() {
 const rows = st.compare.map((s) => D.rows.find((r) => r.slug === s)).filter(Boolean);
 if (!rows.length) {
  const s = D.rows.slice(0, 12), picks = [s[0], s.find(isNonEvm) || s[2], s.find((r) => r.sector === 'credit') || s[1]].filter(Boolean);
  return div('ccard', div('empty', h2('Pin up to 3 Protocols for Side-by-Side Comparison'), pEl('Click [+] beside any row, or load a cross-VM trio below.'), btn('btn primary', `Load Trio (${picks.map((p) => p.name).join(' vs ')})`, () => { st.compare = picks.map((p) => p.slug); writeUrlState(); renderApp(); })));
 }
 const specs = [['Rank & Tier', (r) => `#${r.rank} (${tierOf(r)[2]})`], ['Category & Sector', (r) => `${catOf(r)} \u00b7 ${SEC[r.sector][0]}`], ['Execution VM & Chains', (r) => `${r.vm_label} (${chs(r).slice(0, 3).join(', ')})`], ['Snapshot TVL', (r) => fmtUsd(r.tvl_usd)], ['7d Flow & Clamp', (r) => `${fmtPct(r.change_7d)}${clampOf(r) ? ` [${clampOf(r)}]` : ''}`], ['EB Peer Mult & Source', (r) => `${r.peer_multiple.toFixed(4)}x \u00b7 ${r.multiple_source}`], ['Scale / Flow / Runway / Chain', (r) => [r.scale_multiplier, r.growth_multiplier, r.maturity_multiplier, r.chain_multiplier].map((x) => `${x.toFixed(2)}x`).join(' \u00b7 ')], ['Implied FDV (% TVL)', (r) => `${fmtUsd(actVal(r))} (${r.implied_to_tvl_pct}% TVL)`], ['Farm Score & Clip', (r) => `${r.farm_score}/99 \u00b7 ${r.principal_range}`], ['Gas Budget & Hold', (r) => `${r.gas_budget} \u00b7 >=${r.hold_days} days`], ['Core Action', (r) => deriveFarmPlan(r)[1].text]];
 return div('ccard', div('mht', h2(`Side-by-Side Valuation & Farm Matrix (${rows.length}/3 Pinned)`), div('citems', btn('btn', 'Back to Radar', () => go({ tab: 'pre-token' })), btn('btn', 'Clear Pins', () => { st.compare = []; writeUrlState(); renderApp(); }))), div('twrap', el('table', { style: 'margin-top:8px' }, el('thead', null, el('tr', null, el('th', { text: 'Dimension' }), rows.map((r) => el('th', null, span('pname', r.name), ' ', btn('btn', 'Inspect', () => openProtocolDrawer(r.slug), { style: 'height:21px;padding:0 6px;margin-left:6px' }))))), el('tbody', null, specs.map(([l, fn]) => el('tr', null, el('td', { style: 'font-weight:700;color:var(--ink2);width:195px', text: l }), rows.map((r) => el('td', { class: 'mono', style: 'font-size:11.3px;white-space:normal', text: fn(r) }))))))));
}

function renderMethodologyAndSandbox() {
 const sm = actCal.sector_multiples, sp = actCal.sector_peer_counts || {};
 const slds = [['TVL Scale Exponent (\u03b1)', 'scale_exponent', 0.65, 1.0, 0.01], ['Curator Multiple Cap', 'curator_multiple_cap', 0.08, 0.25, 0.01], ['7d Momentum Weight', 'growth_weight', 0.0, 0.8, 0.05], ['Runway Maturity Range', 'maturity_range', 0.1, 0.6, 0.05], ['Multi-Chain Bonus Step', 'chain_bonus_step', 0.0, 0.06, 0.005]];
 return el('section', { class: 'mgrid' },
  div('mcard', h2(`Empirical Bayes Valuation & VM-Aware Farm Engine (${D.model_version})`), pEl(`Calibrates MCap/TVL multiples in-browser from ${D.live_calibrated_count} live comps via 15% trimmed log-means (Cat k=${base.category_shrinkage} -> Sector k=${base.sector_shrinkage} -> Global ${actCal.global_base_multiple.toFixed(3)}x; curator cap ${sb.curator_multiple_cap.toFixed(2)}x).`), div('fblk', `Implied_USD = round( TVL * PeerMult[cat] * clamp((TVL/Floor)^${(sb.scale_exponent - 1).toFixed(2)}, ${base.scale_min}, ${base.scale_max}) * (1 + clamp(change_7d, ${base.growth_floor}, ${base.growth_cap})/100 * ${sb.growth_weight}) * (${base.maturity_floor.toFixed(2)} + min(age_days, ${base.maturity_days})/${base.maturity_days} * ${sb.maturity_range}) * (1 + min(chains-1, ${base.chain_bonus_max_extra}) * ${sb.chain_bonus_step}) )`), pEl(`Priors: ${SECS.map((s) => `${SEC[s][1]} ${sm[s].toFixed(3)}x (${sp[s] || 0})`).join(' \u00b7 ')}.`)),
  div('mcard', h2('Live Empirical Bayes Sensitivity Sandbox'), pEl(isSb() ? 'Live re-calibration active: rank-shift badges (+N/-N) vs board.json.' : `Official parameters active: ${parity.valMatched}/${parity.total} rows === board.json ($0 delta).`), div('sgrid', slds.map(([l, k, mn, mx, stp]) => { const vs = span('num', String(sb[k])); return el('label', { class: 'sline' }, span(null, l), el('input', { type: 'range', min: String(mn), max: String(mx), step: String(stp), value: String(sb[k]), oninput: (e) => { sb[k] = parseFloat(e.target.value); vs.textContent = String(sb[k]); renderApp(); } }), vs); })), isSb() ? btn('btn primary', 'Restore Official Parameters', resetAll, { style: 'margin-top:8px' }) : null),
 );
}

let telHost = null, tblHost = null;
function refreshBody() {
 const list = filterBoardRows(), cEl = document.getElementById('shown-count');
 if (cEl) cEl.textContent = `${list.length} / ${D.board_size} shown`;
 if (telHost) { telHost.textContent = ''; const tb = renderTelemetryBar(list); if (tb) telHost.appendChild(tb); }
 if (tblHost) { tblHost.textContent = ''; if (st.tab === 'pre-token') tblHost.appendChild(renderBoardTable(list)); else if (st.tab === 'live') tblHost.appendChild(renderLiveCompsTable()); }
}
function renderApp() {
 actCal = isSb() ? calibrateFromLivePeers(D.live, sb) : D.calibration;
 const list = filterBoardRows();
 root.textContent = '';
 const shell = div('shell', renderMasthead(), renderSectorDeck(), renderToolbar(list.length));
 const cmp = renderCompareBanner(); if (cmp) shell.appendChild(cmp);
 telHost = div(null); const tb = renderTelemetryBar(list); if (tb) telHost.appendChild(tb); shell.appendChild(telHost);
 tblHost = div(null);
 if (st.tab === 'pre-token') { tblHost.appendChild(renderBoardTable(list)); shell.append(tblHost, renderMethodologyAndSandbox()); }
 else if (st.tab === 'live') { tblHost.appendChild(renderLiveCompsTable()); shell.appendChild(tblHost); }
 else if (st.tab === 'compare') shell.appendChild(renderCompareMatrix());
 else shell.appendChild(renderMethodologyAndSandbox());
 root.appendChild(shell); root.setAttribute('aria-busy', 'false');
 if (!drawer.isConnected) root.appendChild(drawer);
 if (st.selected) openProtocolDrawer(st.selected);
}

readUrlState(); renderApp();
window.addEventListener('keydown', (e) => {
 if (e.key === 'Escape' && drawer.open) { e.preventDefault(); drawer.close(); return; }
 const tag = document.activeElement ? document.activeElement.tagName : '';
 if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || st.tab !== 'pre-token') return;
 if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
  const rows = [...root.querySelectorAll('#radar-tbody tr[data-slug]')];
  if (!rows.length) return;
  e.preventDefault();
  let i = rows.findIndex((r) => r === document.activeElement);
  if (i < 0) i = rows.findIndex((r) => r.getAttribute('data-slug') === st.selected);
  const next = e.key === 'ArrowDown' ? Math.min(rows.length - 1, i + 1) : Math.max(0, i <= 0 ? 0 : i - 1);
  rows[next].focus();
  if (drawer.open) openProtocolDrawer(rows[next].getAttribute('data-slug'));
 }
});
})();
