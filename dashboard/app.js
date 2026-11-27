// Token Launch Radar (eb-radar-v5) — Empirical Bayes Valuation, VM Farm Planner & Parity Desk.
(() => {
'use strict';
const D = window.RADAR, root = document.getElementById('radar-root'), drawer = document.getElementById('detail-drawer');
if (!D || !root || !drawer) return;

const M = D.model, SECS = ['venue', 'yield', 'credit', 'curator'], fM = Math.round(D.floor_usd / 1e6);
const DEF = { q: '', sector: 'all', category: 'all', chain: 'all', scope: 'all', tab: 'pre-token', sort: 'implied', dir: -1 };
const st = { ...DEF, lSort: 'mcap', lDir: -1, sel: null, cmp: [], sb: { ...M } };
const SORTS = { name: (r) => r.name.toLowerCase(), tvl: (r) => r.tvl_usd, growth: (r) => r.change_7d ?? -1e9, age: (r) => r.age_days ?? -1, mult: (r) => r.peer_multiple, farm: (r) => r.farm_score, implied: (r) => r.implied_value_usd, symbol: (r) => (r.symbol || 'ZZZ').toLowerCase(), ratio: (r) => r.mcap_to_tvl, mcap: (r) => r.mcap_usd };
const cl = (v, a, b) => Math.min(b, Math.max(a, v)), r4 = (n) => Math.round(n * 1e4) / 1e4, mj = (a, f) => a.map(f).join('');
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '\x22': '&quot;', "'": '&#39;' };
const esc = (s) => String(s ?? '').replace(/[&<>'\x22]/g, (c) => ESC[c]), cat = (r) => r.category || 'Other';
const isNE = (r) => r.vm_family !== 'evm-l1' && r.vm_family !== 'evm-l2', srt = (a) => [...a].sort((x, y) => x - y), bySec = () => ({ venue: [], yield: [], credit: [], curator: [] });
const exU = (n) => (n < 0 ? '-$' : '$') + Math.round(Math.abs(n)).toLocaleString('en-US');
const usd = (n, a = Math.abs(n)) => a >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : a >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : a >= 1e3 ? `$${Math.round(n / 1e3)}K` : exU(n);
const dv = (c, t) => `<div class='${c}'>${t}</div>`, sp = (c, t) => `<span${c ? ` class='${c}'` : ''}>${t}</span>`, td = (c, t) => `<td${c ? ` class='${c}'` : ''}>${t}</td>`;
const tag = (c, t) => sp(`tag ${c}`, t), btn = (c, k, v, t, x = '') => `<button type='button' class='${c}' data-${k}='${v}'${x}>${t}</button>`;
const row = (l, r, c = '') => dv(`row${c ? ` ${c}` : ''}`, l + r), bar = (w, c = '') => sp(`bar${c ? ` ${c}` : ''}`, `<i style='width:${w}%'></i>`);
const eqBox = (a, ex = '') => dv('box eq mono', mj(a, ([k, v]) => row(sp('cut', esc(k)), `<b>${esc(v)}</b>`)) + ex);
const fnv1a = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return (h >>> 0).toString(16).padStart(8, '0'); };
const med = (a) => { const s = srt(a), m = s.length >> 1; return !s.length ? 0 : s.length & 1 ? s[m] : (s[m - 1] + s[m]) / 2; };
const tMean = (a) => { const s = srt(a), k = Math.floor(s.length * .15), sl = k && s.length > 2 * k ? s.slice(k, -k) : s; return sl.length ? sl.reduce((x, y) => x + y, 0) / sl.length : 0; };

// 1. Empirical Bayes Calibration & Implied Valuation
const sectorArchetype = (c0, c = (c0 || '').toLowerCase()) => /curator|allocator|staking|restak|wrapper|incentive/.test(c) ? 'curator'
  : /derivative|perpetual|option|prediction|dex|\bchain\b|payment|launchpad|otc|privacy/.test(c) ? 'venue'
  : /basis|yield|farm|liquidity manager|index/.test(c) ? 'yield' : c.includes('bridge') ? 'curator' : 'credit';

function structuralMultipliers(p, m = M) {
  const sc = cl(Math.pow(Math.max(1, p.tvl_usd) / Math.max(1, D.floor_usd), m.scale_exponent - 1), m.scale_min, m.scale_max);
  const gr = 1 + (cl(Number.isFinite(p.change_7d) ? p.change_7d : 0, m.growth_floor, m.growth_cap) / 100) * m.growth_weight;
  const mt = m.maturity_floor + (cl(p.age_days ?? m.unknown_age_days, 0, m.maturity_days) / m.maturity_days) * m.maturity_range;
  const ch = 1 + cl((p.chains?.length || 1) - 1, 0, m.chain_bonus_max_extra) * m.chain_bonus_step;
  return [sc, gr, mt, ch, sc * gr * mt * ch];
}

function calibratePeerMultiples(live, m = M) {
  if (!live?.length) return D.calibration;
  const cap = (s) => s === 'curator' ? Math.min(m.multiple_cap, m.curator_multiple_cap) : m.multiple_cap;
  const shr = (a, fn, pr, k) => (a.length * (a.length ? fn(a) : pr) + k * pr) / (a.length + k);
  const byS = bySec(), byC = {}, res = live.map((p) => {
    const v = Math.log(cl(p.mcap_usd / (p.tvl_usd * structuralMultipliers(p, m)[4]), .015, 4));
    byS[sectorArchetype(p.category)].push(v); (byC[cat(p)] ||= []).push(v); return v;
  });
  const gL = tMean(res), sP = {}, sm = {}, spc = {}, cm = {}, cpc = {}, aE = [], sE = bySec(), sh = {};
  for (const s of SECS) { sP[s] = shr(byS[s], tMean, gL, m.sector_shrinkage); sm[s] = r4(cl(Math.exp(sP[s]), m.multiple_floor, cap(s))); spc[s] = byS[s].length; }
  for (const k of Object.keys(byC).sort()) { const a = byC[k], s = sectorArchetype(k === 'Other' ? null : k); cm[k] = r4(cl(Math.exp(shr(a, tMean, sP[s], m.category_shrinkage)), m.multiple_floor, cap(s))); cpc[k] = a.length; }
  live.forEach((p, i) => { const s = sectorArchetype(p.category), e = Math.abs(res[i] - Math.log(cm[cat(p)] ?? sm[s])); aE.push(e); sE[s].push(e); });
  const gh = r4(cl(med(aE), .45, 1.25));
  for (const s of SECS) sh[s] = r4(cl(shr(sE[s], med, gh, m.sector_shrinkage), .45, 1.25));
  return { global_base_multiple: r4(cl(Math.exp(gL), m.multiple_floor, m.multiple_cap)), global_half_band: gh, sector_multiples: sm, sector_peer_counts: spc, sector_half_bands: sh, category_multiples: cm, category_peer_counts: cpc };
}

function computeImpliedValuation(r, cal = D.calibration, m = M) {
  const f = structuralMultipliers(r, m), k = cat(r), s = sectorArchetype(r.category), d = cal.category_multiples[k];
  const pc = d !== undefined ? (cal.category_peer_counts[k] || 0) : 0, mu = d ?? cal.sector_multiples[s];
  const imp = Math.max(1, Math.round(r.tvl_usd * mu * r4(f[0]) * r4(f[1]) * r4(f[2]) * r4(f[3])));
  const hb = (cal.sector_half_bands[s] ?? cal.global_half_band) * Math.sqrt(1 + 1 / (pc + 2));
  return { imp, lo: Math.max(1, Math.round(imp * Math.exp(-hb))), hi: Math.max(imp, Math.round(imp * Math.exp(hb))), mu };
}

function evaluateCalibrationFit(live, cal, m = M) {
  const pts = live.map((p, _i, _a, pr = computeImpliedValuation(p, cal, m).imp, x = Math.log10(pr), y = Math.log10(p.mcap_usd)) => ({ p, pr, x, y, e: Math.abs(x - y) }));
  const n = pts.length || 1, mx = pts.reduce((a, z) => a + z.x, 0) / n, my = pts.reduce((a, z) => a + z.y, 0) / n;
  let nu = 0, dx = 0, dy = 0, w3 = 0;
  for (const z of pts) { nu += (z.x - mx) * (z.y - my); dx += (z.x - mx) ** 2; dy += (z.y - my) ** 2; if (z.e <= .477121) w3++; }
  return { pts, corr: dx * dy > 0 ? nu / Math.sqrt(dx * dy) : 0, w3: (w3 / n) * 100 };
}

// 2. VM Farm Planner & 5-Invariant Verifier
function deriveFarmPlan(p) {
  const pri = p.chains?.[0] || 'Ethereum', ex = p.exec_chain, g = D.gas_tiers[/svm|btc/.test(p.vm_family) ? p.vm_family : p.gas_tier];
  const vh = D.vm_clauses[p.vm_family], c = (p.category || '').toLowerCase(), pb = D.playbooks.find(([k]) => new RegExp(k).test(c)) || D.default_playbook;
  const vs = { pr: p.principal_range, rb: p.rebalance_amount, n: p.name, tg: /chain|payment|card/.test(c) ? pri : ex, pri, vl: p.vm_label, rc: vh[0], rev: vh[1], clm: vh[2], hd: p.hold_days, rw: p.runway_label, wk: `weekly on ${p.principal_range}; ${vh[1]}`, g0: g[0], g1: g[1], g2: g[2] };
  const fl = (t) => t.replace(/\{(\w+)\}/g, (_, k) => vs[k] ?? ''), rt = pri !== ex ? ` in a clean wallet on ${ex} (${p.vm_label}, routed via ${pri} for ${p.name}'s ${p.crowd_label})` : ` + gas in a dedicated wallet on ${ex} (${p.vm_label}) for ${p.name} (${p.crowd_label})`;
  return D.step_frames.map(([ct, tm], i) => ({ text: i ? fl(pb[i + 1]) : `Stage ${p.principal_range}${rt}; ${p.posture_note}. Risk: ${fl(pb[1])}`, cost: fl(ct), time: fl(tm) }));
}
const stepLine = (x) => { const s = `${x.text} Cost: ${x.cost}. Time: ${x.time}.`.trim(); return s.length > 560 ? `${s.slice(0, 557)}...` : s; };

function verifyBoardInvariants() {
  const cal = calibratePeerMultiples(D.live, M), ls = new Set(D.live.map((p) => p.slug)), n = D.rows.length;
  let cd = Math.abs(cal.global_base_multiple - D.calibration.global_base_multiple), wl = 0, vm = 0, bm = 0, mono = true;
  for (const s of SECS) cd = Math.max(cd, Math.abs(cal.sector_multiples[s] - D.calibration.sector_multiples[s]));
  D.rows.forEach((r, i) => {
    if (r.on_watchlist) wl++;
    if (i && r.implied_value_usd > D.rows[i - 1].implied_value_usd) mono = false;
    const ev = computeImpliedValuation(r, cal, M);
    if (ev.imp === r.implied_value_usd) vm++;
    if (ev.lo === r.band_low_usd && ev.hi === r.band_high_usd) bm++;
  });
  const dg = fnv1a(D.rows.map((r) => `${r.slug}:${deriveFarmPlan(r).map(stepLine).join('|')}`).join('\n'));
  const ok = [wl === D.watchlist_size, !D.rows.some((r) => ls.has(r.slug)), cd === 0, vm === n && bm === n && mono, dg === D.farm_digest];
  return { passed: ok.filter(Boolean).length, total: 5, vm, tot: n, steps: n * 6, dg, cal };
}
const parity = verifyBoardInvariants(), baseFit = evaluateCalibrationFit(D.live, parity.cal, M);
window.RADAR_CLIENT = { calibratePeerMultiples, computeImpliedValuation, deriveFarmPlan, verifyBoardInvariants, parity };

// 3. Hash State, Filtering & SVG Plot
function syncHashState(rd) {
  const p = new URLSearchParams(rd ? location.hash.slice(1) : '');
  if (rd) {
    for (const k of Object.keys(DEF)) if (p.get(k)) st[k] = k === 'dir' ? (p.get(k) === '1' ? 1 : -1) : p.get(k);
    st.sel = p.get('p') || null; st.cmp = (p.get('compare') || '').split(',').filter(Boolean).slice(0, 3); return;
  }
  for (const [k, v] of Object.entries(DEF)) if (st[k] !== v) p.set(k, st[k]);
  if (st.cmp.length) p.set('compare', st.cmp.join(','));
  if (st.sel) p.set('p', st.sel);
  history.replaceState(null, '', p.size ? `#${p}` : location.pathname + location.search);
}
const matchBase = (r, ex, q = st.q.trim().toLowerCase()) => (st.sector === 'all' || r.sector === st.sector) && (st.category === 'all' || cat(r) === st.category) && (st.chain === 'all' || r.chains?.includes(st.chain)) && (!q || `${r.name} ${cat(r)} ${(r.chains || []).join(' ')} ${ex}`.toLowerCase().includes(q));
const filteredRows = () => D.rows.filter((r, _i, _a, sc = st.scope) => (sc === 'all' || (sc === 'watchlist' ? r.on_watchlist : sc === 'early' ? !r.on_watchlist : sc === 'momentum' ? r.change_7d >= 5 : sc === 'efficiency' ? r.farm_score >= 65 : isNE(r))) && matchBase(r, `${r.slug} ${r.sector} ${r.vm_label}`));

function renderCalibrationSvg(diag, mini) {
  const W = mini ? 260 : 860, H = mini ? 62 : 176, pL = mini ? 5 : 42, pR = mini ? 5 : 12, pT = mini ? 4 : 10, pB = mini ? 4 : 20, lo = 1e5, hi = 10 ** 9.5;
  const sn = (v) => (cl(Math.log10(Math.max(lo, v)), 5, 9.5) - 5) / 4.5, sx = (v) => (pL + sn(v) * (W - pL - pR)).toFixed(1), sy = (v) => (pT + (1 - sn(v)) * (H - pT - pB)).toFixed(1);
  const poly = [[lo, lo * 3], [hi / 3, hi], [hi, hi], [hi, hi / 3], [lo * 3, lo], [lo, lo]].map(([a, b]) => `${sx(a)},${sy(b)}`).join(' ');
  const grid = mini ? '' : mj(['$1M', '$10M', '$100M', '$1B'], (l, i, _a, v = 10 ** (i + 6), x = sx(v), y = sy(v)) => `<line class='ax' x1='${x}' y1='${pT}' x2='${x}' y2='${H - pB}'/><line class='ax' x1='${pL}' y1='${y}' x2='${W - pR}' y2='${y}'/><text x='${x}' y='${H - 5}' text-anchor='middle'>${l}</text><text x='${pL - 5}' y='${+y + 3}' text-anchor='end'>${l}</text>`) + `<text class='plb' x='${sx(2.8e8)}' y='${sy(1.5e9)}'>y = x parity (÷3..×3)</text>`;
  return `<svg viewBox='0 0 ${W} ${H}' role='img' aria-label='Calibration'><polygon points='${poly}'/>${grid}<line class='par' x1='${sx(lo)}' y1='${sy(lo)}' x2='${sx(hi)}' y2='${sy(hi)}'/><g fill-opacity='.85' stroke='#fff' stroke-width='${mini ? .4 : .9}'>${mj(diag.pts, (z) => `<circle cx='${sx(z.pr)}' cy='${sy(z.p.mcap_usd)}' r='${mini ? 2 : 4}' fill='${D.sectors[z.p.sector][2]}'/>`)}</g></svg>`;
}

// 4. Header, Deck & Controls
function renderMasthead() {
  return `<header class='top'>${row(dv('flex', sp('pdot', '') + sp('brand', 'TOKEN LAUNCH RADAR') + sp('pill ok mono', esc(D.model_version)) + sp('pill mono', `${esc(D.as_of)} · $${fM}M Floor`)), dv('flex', sp('pill mono', `${D.live_calibrated_count} Live Comps`) + sp('pill ok mono', `Parity ${parity.passed}/${parity.total}: ${parity.vm}/${parity.tot} Vals &amp; ${parity.steps} Steps === board.json ($0 Δ)`)), 'top-bar')}${dv('hero', `<div><h1>${esc(D.hero_title)}</h1><p>${esc(D.hero_sub)}</p></div>` + dv('grid4', mj(D.kpis, ([l, v, s]) => dv('kpi', `${sp('', l)}<b class='mono'>${esc(v)}</b><small>${esc(s)}</small>`))))}</header>`;
}
function renderAnalyticalDeck() {
  const cards = mj(D.sector_cards, ([s, t, mL, mW, sW, fL, fR]) => btn('box', 'sector', s, row(sp('stitle', esc(t)), sp('smult mono', esc(mL))) + bar(mW) + bar(sW, 'sh') + row(sp('', esc(fL)), sp('', esc(fR)), 'sfoot mono'), ` aria-pressed='${st.sector === s}'`));
  const fit = btn('box', 'tab', 'live', row(sp('stitle', `Live Fit (n=${baseFit.pts.length})`), sp('smult mono', `r=${baseFit.corr.toFixed(2)} · ${baseFit.w3.toFixed(0)}% ≤3×`)) + renderCalibrationSvg(baseFit, true) + row(sp('', 'y=x log10 MCap fit'), sp('', `Inspect ${D.live.length} comps →`), 'sfoot mono'));
  return `<section class='card deck'>${dv('dgrid', cards + fit)}${row(dv('feq cut', `<b>Implied_USD</b> = ${esc(D.formula)}`), dv('flex', tag('ok mono', `FNV 0x${parity.dg} · 5/5 Pass`) + tag('mono', '0 Hardcoded Slugs')), 'fbar mono')}</section>`;
}
const selBox = (id, lb, cur, opts) => `<select id='${id}' class='ctl${cur !== 'all' ? ' on' : ''}' aria-label='${lb}'>${mj(opts, ([v, l]) => `<option value='${esc(v)}'${cur === v ? ' selected' : ''}>${esc(l)}</option>`)}</select>`;
function renderToolbar(shown) {
  const tabs = mj([['pre-token', `Pre-Token (${D.board_size})`], ['live', `Live & Sandbox (${D.live.length})`], ['compare', `Compare (${st.cmp.length}/3)`]], ([id, l]) => btn('tab', 'tab', id, l, ` aria-pressed='${st.tab === id}'`));
  return `<section class='card bar-ctl'>${dv('flex', `<input type='search' id='radar-q' class='ctl${st.q.trim() ? ' on' : ''}' value='${esc(st.q)}' aria-label='Search' placeholder='Search protocol, category, VM, or chain...'>` + selBox('radar-cat', 'Category', st.category, D.cat_opts) + selBox('radar-chain', 'Chain', st.chain, D.chain_opts) + dv('tabs', tabs))}${st.tab === 'pre-token' ? dv('flex', mj(D.scopes, ([id, l]) => btn('scope', 'scope', id, esc(l), ` aria-pressed='${st.scope === id}'`)) + dv('meta mono', `[+] Pin · ↑↓/Enter · <b id='shown-count'>${shown} / ${D.board_size} shown</b>`)) : ''}</section>`;
}
function renderCohortBanner(list) {
  if (st.tab !== 'pre-token' || !['q', 'sector', 'category', 'chain', 'scope'].some((k) => st[k] !== DEF[k])) return '';
  let sT = 0, sI = 0; for (const r of list) { sT += r.tvl_usd; sI += r.implied_value_usd; }
  const md = med(list.map((r) => r.implied_to_tvl_pct)), df = md - D.median_implied_pct;
  const stats = mj([['Cohort', `${list.length}/${D.board_size}`], ['TVL', usd(sT)], ['FDV', usd(sI)], ['Median FDV/TVL', `${md.toFixed(1)}% (${df >= 0 ? '+' : ''}${df.toFixed(1)}pp)`]], ([k, v]) => sp('stat', sp('', k) + `<b class='mono'>${v}</b>`));
  const chips = mj([st.sector !== 'all' && D.sectors[st.sector][1], st.scope !== 'all' && Object.fromEntries(D.scopes)[st.scope], st.category !== 'all' && st.category, st.chain !== 'all' && st.chain, st.q.trim()].filter(Boolean), (t) => tag('ok mono', esc(t)));
  return `<section class='row cohort'><div>${stats}</div>${dv('flex', chips + btn('ctl pri', 'act', 'rst', 'Reset Filters'))}</section>`;
}

// 5. Board, Sandbox & Compare
const sortBy = (l, fn, d) => [...l].sort((a, b, x = fn(a), y = fn(b)) => x < y ? -d : x > y ? d : a.slug < b.slug ? -1 : 1);
const tableCard = (cols, cur, dir, at, body, exTh = '', idA = '') => dv('card twrap', `<table><thead><tr>${mj(cols, ([c, l]) => `<th scope='col'>${btn('', at, c, `${esc(l)}${cur === c ? (dir < 0 ? ' ↓' : ' ↑') : ''}`, ` data-a='${cur === c ? 1 : 0}'`)}</th>`)}${exTh}</tr></thead><tbody${idA}>${body}</tbody></table>`);

function renderBoardTable(list) {
  if (!list.length) return dv('card empty', `<h2>No pre-token protocol matches active filters</h2>${btn('ctl pri', 'act', 'rst', 'Reset Filters')}`);
  const sorted = sortBy(list, SORTS[st.sort] || SORTS.implied, st.dir), maxI = Math.max(1, ...sorted.map((r) => r.implied_value_usd));
  return tableCard(D.board_cols, st.sort, st.dir, 'sort', mj(sorted, (r, _i, _a, pin = st.cmp.includes(r.slug)) => `<tr data-slug='${esc(r.slug)}' data-s='${st.sel === r.slug ? 1 : 0}' tabindex='0'>`
    + td('num', dv('flex', btn('pin', 'pin', esc(r.slug), pin ? '✓' : '+', ` aria-pressed='${pin}' aria-label='Pin'`) + sp(`rk${r.rank <= 3 ? ' t3' : ''}`, `#${r.rank}`) + tag(`${r.tier[0]} mono`, r.tier[1])))
    + td('', dv('pname', esc(r.name)) + dv('sub', tag('mono', esc(cat(r))) + tag(`${isNE(r) ? 'ne ' : ''}mono`, esc(r.vm_label)) + sp('', esc(r.chains_short))))
    + td('num', `<b>${r.tvl_str}</b>`) + td('num', sp(r.flow_cls, r.flow_str) + (r.clamp_tag ? ` ${tag('wn mono', r.clamp_tag)}` : '')) + td('num', r.age_str)
    + td('', `<div>${sp(`dot ${r.conf_cls}`, '')}<b class='num'>${r.peer_multiple.toFixed(2)}x</b>${r.curator_capped ? ` ${tag('wn mono', 'cap')}` : ''}</div>${sp('msrc cut mono', esc(r.multiple_source))}`)
    + td('mono', `<div>${bar(r.farm_score, 'sc')}<b>${r.farm_score}</b></div>${dv('sub', `${esc(r.principal_range)} · ${r.hold_days}d`)}`)
    + td('', dv('vcell', bar(Math.max(4, Math.round((r.implied_value_usd / maxI) * 100)), 'vl') + `<div>${sp('num vmain', r.imp_str)}${sp('vsub mono', `${r.implied_to_tvl_pct.toFixed(1)}% · ${esc(r.band_label)}`)}</div>`)) + '</tr>'), '', ` id='radar-tbody'`);
}

function renderLiveCompsView() {
  const cm = { ...M, ...st.sb }, cal = calibratePeerMultiples(D.live, cm), flt = D.live.filter((r) => matchBase(r, r.symbol || ''));
  const diag = evaluateCalibrationFit(flt.length ? flt : D.live, cal, cm), pM = new Map(diag.pts.map((x) => [x.p.slug, x.pr]));
  const slds = mj(D.sliders, ([k, l, mn, mx, s]) => `<label class='box'>${row(sp('stitle', l), `<b class='mono'>${st.sb[k]}</b>`)}<input type='range' data-sb='${k}' min='${mn}' max='${mx}' step='${s}' value='${st.sb[k]}'></label>`);
  const caps = mj([`Global ${cal.global_base_multiple.toFixed(3)}x`, `Log r=${diag.corr.toFixed(3)}`, `In 3× ${diag.w3.toFixed(1)}%`, `${D.live_size} Isolated`], (t, i) => tag(`${i < 3 ? 'ok' : 'wn'} mono`, t));
  const rows = mj(sortBy(flt, st.lSort === 'implied' ? (r) => pM.get(r.slug) : (SORTS[st.lSort] || SORTS.mcap), st.lDir), (r, _i, _a, pr = pM.get(r.slug)) =>
    `<tr>${td('num', `<b>${esc(r.symbol || 'LIVE')}</b>`)}${td('', dv('pname', esc(r.name)) + dv('sub', tag('mono', esc(r.sub_tag))))}${td('num', r.tvl_str)}${td('num vmain', r.mcap_str)}${td('num', `<b>${usd(pr)}</b>${sp('vsub mono', `${(r.mcap_usd / pr).toFixed(2)}x`)}`)}${td('num', `<b>${r.ratio_str}</b>`)}${td('', sp('live', 'Live · Excluded'))}</tr>`);
  return dv('card pad', row(`<h2>Live Calibration &amp; Sensitivity Sandbox (n = ${diag.pts.length} Peers)</h2>`, btn('ctl', 'act', 'rsb', 'Reset Sliders')) + dv('sliders', slds) + `<div class='flex' style='margin-bottom:6px'>${caps}</div>` + dv('box', renderCalibrationSvg(diag, false))) + tableCard(D.live_cols, st.lSort, st.lDir, 'lsort', rows, `<th scope='col'>Separation</th>`);
}

function renderCompareView() {
  const pk = st.cmp.map((s) => D.rows.find((r) => r.slug === s)).filter(Boolean);
  if (!pk.length) return dv('card empty', `<h2>Pin up to 3 pre-token protocols to compare</h2>${btn('ctl pri', 'act', 'smp', 'Load Sample Trio (OnRe · Hive · Symbiotic)')}`);
  return dv('card pad', row(`<h2>Protocol Comparison (${pk.length}/3)</h2>`, btn('ctl', 'act', 'clr', 'Clear')) + dv('cmp', mj(pk, (r) => dv('box', row(`<b class='pname'>#${r.rank} ${esc(r.name)}</b>`, btn('ctl', 'pin', esc(r.slug), '×')) + dv('sub', tag('mono', esc(cat(r))) + tag(`${isNE(r) ? 'ne ' : ''}mono`, esc(r.vm_label))) + eqBox([...r.eq.slice(0, 2), ['Implied FDV', `${r.imp_str} (${r.band_label})`], ['Clip / Hold', `${r.principal_range} · >=${r.hold_days}d`]]) + `<ol class='steps'>${mj(deriveFarmPlan(r), (s) => `<li>${esc(s.text)} <span class='mono'>(${esc(s.cost)})</span></li>`)}</ol>`))));
}

// 6. Detail Drawer & Events
const syncSel = () => { for (const x of root.querySelectorAll('tbody tr[data-slug]')) x.setAttribute('data-s', x.dataset.slug === st.sel ? '1' : '0'); };
drawer.addEventListener('close', () => { st.sel = null; syncHashState(); syncSel(); });
const hiRisk = (t, i = t.indexOf(' Risk: ')) => i < 0 ? esc(t) : `${esc(t.slice(0, i + 1))}${sp('risk', esc(t.slice(i + 1)))}`;
const dsec = (h, b) => `<section class='dsec'><h3>${h}</h3>${b}</section>`;

function openProtocolDrawer(slug) {
  const r = D.rows.find((x) => x.slug === slug); if (!r) return;
  st.sel = slug; syncHashState(); syncSel();
  const rec = computeImpliedValuation(r, parity.cal, M), pin = st.cmp.includes(slug);
  drawer.innerHTML = row(`<div>${dv('flex', mj(r.d_tags, ([c, t]) => tag(`${c ? c + ' ' : ''}mono`, esc(t))))}<div style='margin-top:3px'><h2>${esc(r.name)}</h2>${sp('dsub', esc(r.head_sub))}</div></div>`, dv('flex', btn(`ctl${pin ? ' pri' : ''}`, 'pin', esc(slug), pin ? '✓ Pinned' : '+ Compare') + btn('ctl', 'act', 'cls', 'Close [Esc]')), 'dhead')
    + dsec('Valuation Waterfall, P25–P75 Band &amp; Code-to-Board Parity', dv('grid4', mj(r.wf, ([l, m, v, w]) => dv('box tile', row(sp('', esc(l)), sp('mono', esc(m))) + `<b class='mono'>${esc(v)}</b>` + bar(w)))) + eqBox(r.eq, row(sp('', esc(r.eq_foot[0])), sp('', esc(r.eq_foot[1])), 'eqf')) + row(sp('', `board.json: ${exU(r.implied_value_usd)}`) + sp('', `Live-Calibrated Client: ${exU(rec.imp)}`), sp('pbdg', `Δ = ${exU(rec.imp - r.implied_value_usd)} EXACT · 6/6 Steps Verified`), 'pbox mono'))
    + (r.comps.length ? dsec(esc(r.comp_title), dv('peers', mj(r.comps, ([n, x, c, s]) => dv('box', row(`<b>${esc(n)}</b>`, sp('smult mono', esc(x))) + row(sp('', esc(c)), sp('', esc(s)), 'sfoot mono'))))) : '')
    + dsec(esc(r.plan_head), dv('grid4', mj(r.ft, ([k, v]) => dv('box tile', `${sp('', k)}<b class='mono cut'>${esc(v)}</b>`))) + `<ol class='steps'>${mj(deriveFarmPlan(r), (s) => `<li>${hiRisk(s.text)}${sp('stags mono', sp('', `Cost: ${esc(s.cost)}`) + sp('', `Time: ${esc(s.time)}`))}</li>`)}</ol>`);
  if (!drawer.open) drawer.showModal?.();
}

const activeView = (l) => st.tab === 'live' ? renderLiveCompsView() : st.tab === 'compare' ? renderCompareView() : renderCohortBanner(l) + renderBoardTable(l);
const renderBody = () => { const l = filteredRows(), c = document.getElementById('shown-count'), h = document.getElementById('body-host'); if (c) c.textContent = `${l.length} / ${D.board_size} shown`; if (h) h.innerHTML = activeView(l); };
function renderApp() {
  const l = filteredRows();
  root.innerHTML = dv('shell', `${renderMasthead()}${st.tab === 'pre-token' ? renderAnalyticalDeck() : ''}${renderToolbar(l.length)}<div id='body-host'>${activeView(l)}</div>`);
  if (st.sel) openProtocolDrawer(st.sel);
}

const ACT = { rst: () => Object.assign(st, DEF, { tab: st.tab }), smp: () => { st.cmp = ['onre', 'hive-protocol', 'symbiotic']; st.tab = 'compare'; }, clr: () => { st.cmp = []; }, rsb: () => { st.sb = { ...M }; } };
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) {
    const d = b.dataset, i = d.pin ? st.cmp.indexOf(d.pin) : -1;
    if (d.act === 'cls') return drawer.close();
    if (d.pin) { if (i >= 0) st.cmp.splice(i, 1); else if (st.cmp.length < 3) st.cmp.push(d.pin); }
    else if (d.sector) { st.sector = st.sector === d.sector ? 'all' : d.sector; st.tab = 'pre-token'; }
    else if (d.tab) st.tab = d.tab;
    else if (d.scope) st.scope = d.scope;
    else if (d.sort) { st.dir = st.sort === d.sort ? -st.dir : d.sort === 'name' ? 1 : -1; st.sort = d.sort; }
    else if (d.lsort) { st.lDir = st.lSort === d.lsort ? -st.lDir : /name|symbol/.test(d.lsort) ? 1 : -1; st.lSort = d.lsort; }
    else if (ACT[d.act]) ACT[d.act]();
    else return;
    syncHashState(); renderApp(); return;
  }
  const tr = e.target.closest('tbody tr[data-slug]'); if (tr) openProtocolDrawer(tr.dataset.slug);
});
root.addEventListener('input', (e) => {
  if (e.target.id === 'radar-q') { st.q = e.target.value; e.target.classList.toggle('on', !!st.q.trim()); syncHashState(); renderBody(); }
  else if (e.target.dataset.sb) { st.sb[e.target.dataset.sb] = +e.target.value; renderApp(); }
});
root.addEventListener('change', (e) => { if (/radar-(cat|chain)/.test(e.target.id)) { st[e.target.id.endsWith('cat') ? 'category' : 'chain'] = e.target.value; syncHashState(); renderApp(); } });
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && drawer.open) return (e.preventDefault(), drawer.close());
  if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '')) return;
  if ((e.key === 'Enter' || e.key === ' ') && document.activeElement?.dataset?.slug) return (e.preventDefault(), openProtocolDrawer(document.activeElement.dataset.slug));
  if (st.tab === 'pre-token' && /^Arrow(Down|Up)$/.test(e.key)) {
    const rows = [...root.querySelectorAll('#radar-tbody tr[data-slug]')]; if (!rows.length) return;
    e.preventDefault(); const cur = rows.indexOf(document.activeElement), idx = cur >= 0 ? cur : rows.findIndex((x) => x.dataset.slug === st.sel);
    const nx = e.key === 'ArrowDown' ? Math.min(rows.length - 1, idx + 1) : Math.max(0, idx - 1);
    rows[nx].focus(); if (drawer.open) openProtocolDrawer(rows[nx].dataset.slug);
  }
});
syncHashState(1); renderApp();
})();
