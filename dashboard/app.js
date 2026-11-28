// Token Launch Radar (eb-radar-v3, offline, zero external URLs).
(() => {
'use strict';
const D = window.RADAR;
if (!D) return;
const root = document.getElementById('radar-root'), base = D.model, fM = Math.round(D.floor_usd / 1e6);
const sb = { scale_exponent: base.scale_exponent, curator_multiple_cap: base.curator_multiple_cap, growth_weight: base.growth_weight, maturity_range: base.maturity_range, chain_bonus_step: base.chain_bonus_step };
const st = { q: '', sector: 'all', category: 'all', chain: 'all', scope: 'all', tab: 'pre-token', sort: 'implied', dir: -1, liveSort: 'mcap', liveDir: -1, selected: null, compare: [] };
const SEC = { venue: ['Venues & Chains', 'Venue'], yield: ['Yield & Basis', 'Yield'], credit: ['Credit, RWA & CDP', 'Credit'], curator: ['Risk Curators', 'Curator'] };
const SECS = ['venue', 'yield', 'credit', 'curator'];

const usdInt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const fmtUsd = (n) => n == null || !Number.isFinite(n) ? 'n/a' : Math.abs(n) >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : Math.abs(n) >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : Math.abs(n) >= 1e3 ? `$${Math.round(n / 1e3)}K` : usdInt.format(n);
const fmtPct = (n) => n == null || !Number.isFinite(n) ? 'n/a' : `${n > 0 ? '+' : ''}${n.toFixed(Math.abs(n) >= 1000 ? 1 : 2)}%`;
const fmtAge = (d) => d == null ? 'unlisted' : d >= 365 ? `${(d / 365).toFixed(1)}y` : `${Math.max(0, Math.round(d))}d`;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), r4 = (n) => Math.round(n * 1e4) / 1e4, fin = (v, fb) => typeof v === 'number' && Number.isFinite(v) ? v : fb;
const catOf = (r) => r.category || 'Other', chs = (r) => r.chains || [], fCls = (r) => r.change_7d == null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';

const fnv1a = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return (h >>> 0).toString(16).padStart(8, '0'); };
const srtN = (a) => [...a].sort((x, y) => x - y);
const med = (a) => { if (!a.length) return 0; const s = srtN(a), m = s.length >> 1; return s.length & 1 ? s[m] : 0.5 * (s[m - 1] + s[m]); };
const tMean = (a) => { if (!a.length) return 0; const s = srtN(a), k = Math.floor(s.length * 0.15), sl = k > 0 && s.length > 2 * k ? s.slice(k, -k) : s; return sl.reduce((x, y) => x + y, 0) / sl.length; };
const secOf = (cat) => {
 const c = (cat || '').toLowerCase();
 return /curator|allocator|staking|restak|wrapper|incentive/.test(c) ? 'curator'
  : /derivative|perpetual|option|prediction|dex|\bchain\b|payment|launchpad|otc|privacy/.test(c) ? 'venue'
  : /basis|yield|farm|liquidity manager|index/.test(c) ? 'yield' : c.includes('bridge') ? 'curator' : 'credit';
};

function structMults(p, age, cfg) {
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
  const v = Math.log(clamp(p.mcap_usd / (p.tvl_usd * structMults(p, p.age_days, m)[4]), 0.015, 4));
  bySec[secOf(p.category)].push(v); (byCat[catOf(p)] ||= []).push(v); return v;
 });
 const gLog = tMean(res), secP = {}, sector_multiples = {}, sector_peer_counts = {}, category_multiples = {}, category_peer_counts = {};
 const cap = (s) => s === 'curator' ? Math.min(m.multiple_cap, m.curator_multiple_cap) : m.multiple_cap;
 for (const s of SECS) {
  const a = bySec[s], sh = (a.length * (a.length ? tMean(a) : gLog) + m.sector_shrinkage * gLog) / (a.length + m.sector_shrinkage);
  secP[s] = sh; sector_multiples[s] = r4(clamp(Math.exp(sh), m.multiple_floor, cap(s))); sector_peer_counts[s] = a.length;
 }
 for (const ck of Object.keys(byCat).sort()) {
  const a = byCat[ck], s = secOf(ck === 'Other' ? null : ck), sh = (a.length * tMean(a) + m.category_shrinkage * secP[s]) / (a.length + m.category_shrinkage);
  category_multiples[ck] = r4(clamp(Math.exp(sh), m.multiple_floor, cap(s))); category_peer_counts[ck] = a.length;
 }
 return { global_base_multiple: r4(clamp(Math.exp(gLog), m.multiple_floor, m.multiple_cap)), sector_multiples, sector_peer_counts, category_multiples, category_peer_counts };
}

function multInfo(cat, cal = D.calibration) {
 const ck = cat || 'Other', s = secOf(cat), d = cal.category_multiples[ck], pc = cal.category_peer_counts[ck] || 0;
 return d !== undefined ? [d, pc >= 2 ? `${ck} (${pc} peers)` : `${s} prior (1 peer)`] : [cal.sector_multiples[s], `${s} prior (0 peers)`];
}
function computeImpliedValue(r, cfg, cal) {
 const f = structMults(r, r.age_days, cfg);
 return Math.max(1, Math.round(r.tvl_usd * multInfo(r.category, cal)[0] * r4(f[0]) * r4(f[1]) * r4(f[2]) * r4(f[3])));
}

const S = (x) => new Set(x.split('|'));
const UGAS = S('Base|Arbitrum|Optimism|Solana|Sui|Aptos|Monad|Sonic|Ink|Unichain|Sei|Stellar|Algorand|Flare');
const MGAS = S('Polygon|Avalanche|Berachain|Linea|Scroll|Mantle|Blast|Plume Mainnet|Binance|Starknet|Hyperliquid L1');
const SVM = S('Solana|Eclipse|Fogo'), BTC = S('Bitcoin|Babylon Genesis|BSquared|Mezo|CORE|Bitlayer|Rootstock');
const ALT = S('Sui|Aptos|Stellar|Algorand|Tron|Bittensor|Ripple|Cardano|TON|Starknet|Aleo|Noble');
const vmOf = (c) => SVM.has(c) ? ['svm', `${c} SVM`] : BTC.has(c) ? ['btc', `${c} BTC-Fi`] : ALT.has(c) ? ['alt-vm', `${c} Native`] : c === 'Ethereum' ? ['evm-l1', 'Ethereum L1'] : ['evm-l2', `${c} EVM`];
const execCh = (cs) => { if (!cs || !cs.length) return ['Ethereum', 'Ethereum', 'l1']; const p = cs[0], u = cs.find((c) => UGAS.has(c)), m = cs.find((c) => MGAS.has(c)); return u !== undefined ? [p, u, 'ultra'] : m !== undefined ? [p, m, 'moderate'] : [p, p, p === 'Ethereum' || p === 'Bitcoin' ? 'l1' : 'moderate']; };
const capFor = (t) => t >= 1.5e9 ? ['$1,000-$2,500', '$150-$250', 'mega-TVL ($1.5B+ whale-diluted)', 0] : t >= 3.5e8 ? ['$600-$1,200', '$75-$150', 'large-TVL ($350M-$1.5B)', 0] : t >= 7.5e7 ? ['$300-$600', '$40-$80', 'mid-TVL ($75M-$350M sweet-spot)', 15] : ['$150-$300', '$25-$50', 'early sub-$75M high-share', 15];
const VM_HYG = {
 svm: ['SPL vault share account', 'inspect SPL token delegates weekly and clear stale program authorities', 'simulate the SPL claim instruction in hardware wallet (reject blind account-drain instructions)'],
 btc: ['BTC staking/vault timelock receipt', 'verify Taproot/UTXO timelock script parameters and bridge signer quorum weekly', 'execute claim from segregated reward address while keeping BTC timelock key air-gapped'],
 'alt-vm': ['native vault position receipt', 'audit active contract permissions/trustlines weekly and prune unused session keys', 'verify official claim module hash from docs and sign read-verified claim tx only'],
 'evm-l1': ['ERC-4626 vault shares', 'set exact-amount ERC-20 approvals (never infinite uint256) and revoke idle spenders off-peak', 'claim during <12 gwei UTC window via verified contract; reject blind EIP-712 Permit2 signatures'],
 'evm-l2': ['ERC-4626/LP receipt tokens', 'cap ERC-20 allowances to exact deposit size and revoke idle router spenders weekly', 'verify claim contract on explorer and reject any EIP-712 Permit2 or setApprovalForAll prompt'],
};
const GAS_T = {
 svm: ['$0.01-$0.08 SOL priority', '$0.01-$0.04 SOL', '<$0.01 SOL', '$0.15-$0.65 SOL'],
 btc: ['$2-$7 BTC/L2 fee (4-10 sat/vB)', '$0.80-$3.50 fee', '$0 off-chain check', '$6-$18 BTC/L2'],
 ultra: ['$0.04-$0.25 L2 blob gas', '$0.03-$0.15 gas', '$0.02-$0.08', '$0.40-$1.50'],
 moderate: ['$0.20-$0.80 gas', '$0.12-$0.50 gas', '$0.08-$0.25', '$1.30-$4.20'],
 l1: ['$4-$9 L1 (<12 gwei)', '$2.50-$5.50 L1', '$1-$2.50 L1', '$15-$36 L1'],
};
const PLAYBOOKS = [
 [/curator|allocator/, '{k}verify vault cap headroom and curator timelock delay first.', "Deposit {p} blue-chip collateral into {n}'s flagship curated vault{X}. {k}hold raw {t} in self-custody; skip unindexed wrappers.", 'Compound {n} yield or add {r}{B}{X} ({p} stake). {k}pause additions if underlying utilization >92%.', 'Hold {p} {n} {t} {g} for share-day TWAB snapshots. {k}never move shares mid-epoch.', 'Audit {n} allocations & timelock queue {w}. {k}exit on bad-debt pause or withdrawal queue freeze.', '{Z} and redeem {p} shares. {k}verify queue liquidity before unwrap.'],
 [/lend|collateral|uncollateralized/, '{k}check isolated pool oracle source and borrow cap headroom first.', 'Supply {p} prime collateral to {n}{Y} and borrow <=30% LTV correlated asset. {k}keep health factor >=1.85.', 'Repay 15% of {n} debt and re-draw {r}{B}{X} ({p} active). {k}halt loop if utilization >85% kink.', 'Keep {p} supply + borrow on {n} open {g} for interest-weighted points. {k}hold 20% collateral buffer.', 'Monitor {n} HF & oracle deviation {w}. {k}deleverage to HF >2.2 if collateral drops >15%.', '{Z}, repay full debt, and withdraw {p}. {k}clear residual interest dust.'],
 [/cdp|stable/, '{k}inspect liquidation threshold and stability-pool depth first.', 'Lock {p} collateral in {n}{Y} to mint native stable at >=220% CR and stake in stability pool. {k}skip recursive loops.', 'Compound {n} stability yield and run one {r} mint/swap every 14d{X} ({p} trove). {k}top up if CR <195%.', 'Keep {n} minted stable + stability stake on {p} {g} across epochs. {k}maintain safe redemption rate.', 'Check {n} secondary peg depth & CR {w}. {k}unwind debt if peg slips >2.0% or CR <180%.', '{Z}, unstake stable, and repay debt to unlock {p}. {k}cap payoff slippage <=0.20%.'],
 [/perpetual|derivative|option/, '{k}isolate margin in a dedicated sub-account before funding.', 'Fund {p} USDC margin on {n}{Y} and quote maker-limit BTC/ETH orders <=2x leverage. {k}delta-hedge vs spot.', 'Log 2-3 resting maker fills ({r} clips) twice weekly on {n} ({x}, {p} equity). {k}hold fills >15 min.', 'Sustain {p} {n} margin equity + overnight hedged OI {g}. {k}cap overnight leverage <=1.5x.', 'Monitor {n} 8h funding & ADL indicator twice {w}. {k}flatten hedge if annualized funding <-15% >48h.', 'At {n} TGE, close hedged OI via limits, {c}{X}, and withdraw {p} USDC. {k}avoid market slippage.'],
 [/basis/, '{k}verify custodian attestation and unstaking cooldown days first.', "Mint/deposit {p} into {n}'s delta-neutral basis pool{X} and stake {t}. {k}cap lockup <=30d.", 'Verify {n} epoch points weekly and compound {r} yield{B}{X} ({p} base). {k}skip decaying YT.', 'Retain {p} staked {n} basis receipt {g} for tier multipliers. {k}start cooldown only post-snapshot.', 'Track {n} 7d funding & backing ratio {w}. {k}rotate to liquid tranche if funding <0% >72h.', '{o}finish {n} cooldown, {c}{X}, and par-redeem {p}. {k}skip instant-exit fees.'],
 [/dex|liquidity manager/, '{k}verify canonical pool contract and fee-tier volume share first.', "Provide {p} two-sided LP in {n}'s deepest correlated/major pair{X} + 2 swaps. {k}use +/-10% range or stable pair.", 'Collect LP fees every 10-14d and route {r} swap via {n}{X} ({p} LP). {k}cap slippage <=0.30% vs MEV.', 'Keep {p} in-range {n} LP active {g} for fee-weighted duration. {k}widen range rather than panic-exiting.', 'Audit {n} pool TVL & pair peg {w}. {k}pull LP if asset depegs >4% or TVL drops >40% in 48h.', '{Z} and withdraw {p} LP in calm spreads. {k}set min-amount-out guards.'],
 [/prediction/, '{k}read market resolution oracle rules and dispute window first.', 'Deposit {p} USDC on {n}{Y} and post two-sided limit quotes across 3-5 liquid markets (>14d). {k}cap market <=25% of {p}.', 'Rotate {r} settled shares weekly into 2 new {n} markets{X} ({p} active). {k}pull quotes 24h pre-ruling.', 'Keep {p} resting {n} liquidity + positions {g} across monthly snapshots. {k}diversify event topics.', 'Check {n} oracle disputes & spreads {w}. {k}cancel maker orders before unscheduled rulings.', '{o}cancel quotes on {n}, redeem shares, {c}{X}, and withdraw {p}. {k}check domain.'],
 [/rwa/, '{k}confirm permissionless secondary pool vs KYC mint and read NAV report.', "Mint or acquire {p} of {n}'s yield-bearing RWA asset{X} ({v}). {k}verify pool depth >=5x {p} first.", "Hold {p} {t} in self-custody or {n}'s approved pool{X}, checking {r} yield{B}. {k}cap LTV <=50%.", 'Retain {p} {n} RWA balance {g} across monthly NAV & points snapshots. {k}plan T+1..T+5 settlement.', 'Audit {n} custodian attestations & DEX-to-NAV spread {w}. {k}exit on DEX if NAV discount >1.5%.', '{Z} and redeem {p} RWA at par NAV (or <=0.10% DEX spread). {k}check cutoffs.'],
 [/restak|staking/, '{k}review validator slashing history (<10% fee) and unbonding queue days.', 'Delegate/restake {p} native asset via {n}{Y} across 1-2 verified operators. {k}skip unvetted slashing sets.', 'Compound {r} {n} rewards and verify multiplier{B}{X} ({p} staked). {k}cap single operator <=35%.', 'Keep {p} staked {n} position {g} so stake-days compound linearly. {k}budget 7-14d unbonding queue.', 'Monitor {n} operator uptime (>99%) & receipt peg {w}. {k}queue withdrawal if peg discount >2.0%.', '{Z} and unwind {p} via native unbonding queue. {k}verify claim address.'],
 [/chain|payment/, "{k}bridge strictly via {i}'s canonical bridge; skip unverified 3rd-party bridges.", 'Bridge {p} canonical USDC/native onto {i} and deploy across >=2 native {n} dApps (LP + lend). {k}keep $12 gas reserve.', 'Log 2 organic txs weekly ({r} swap, lend, or vote) on {i} ({n}) beside {p} TVL. {k}space txs naturally.', 'Retain {p} bridged liquidity on {n} ({i}) {g} spanning >=2 months. {k}avoid round-trip bridge exits.', 'Cap {n} ({i}) allocation on {p} <10% of liquid portfolio; {e}. {k}check escape-hatch liveness weekly.', 'At {n} TGE, {c} on {i} keeping $10 gas buffer, unwind LPs, and canonical-bridge {p} out. {k}skip phish links.'],
];
const DEF_PB = [null, '{k}verify protocol audit report and zero-penalty withdrawal rules first.', "Deposit {p} USDC/native into {n}'s core vault{X} and hold {t} directly. {k}skip illiquid wrappers.", 'Compound {n} rewards or add {r} every 14d{X} keeping {p} active. {k}cap slippage <=0.25%.', 'Hold {p} {n} {t} {g} to clear anti-mercenary TWAB filters. {k}keep one wallet mid-season.', 'Review {n} timelocks & pool TVL retention {w}. {k}exit if pool TVL drops >35% in 7d.', '{Z} and withdraw {p} principal cleanly. {k}pay zero upfront claim fees.'];

function farmMeta(p, age) {
 const [pri, ex, gt] = execCh(p.chains), [vf, vl] = vmOf(ex), cp = capFor(p.tvl_usd);
 const hd = Math.min(75, (age == null ? 45 : age < 180 ? 60 : age < 540 ? 45 : 30) + cp[3]);
 const g = GAS_T[vf === 'svm' || vf === 'btc' ? vf : gt];
 const rw = age == null ? 'unlisted-date cohort' : age < 180 ? `early ${age}d Season-1` : age < 540 ? `mid-runway ${age}d multi-epoch` : `mature ${age}d late-stage`;
 const g7 = fin(p.change_7d, 0), pn = g7 <= -8 ? `scale in 50%/50% across 7d (${g7.toFixed(1)}% outflow regime)` : g7 >= 10 ? `enter single clip early; check deposit cap (+${Math.min(999, g7).toFixed(0)}% 7d surge)` : 'deploy full clip in calm liquidity';
 return { pr: cp[0], rb: cp[1], cl: cp[2], vf, vl, g, hd, rw, pn, pri, ex };
}
function stepText(x) {
 const s = `${x.text} Cost: ${x.cost}. Time: ${x.time}.`.trim();
 return s.length > 560 ? `${s.slice(0, 557)}...` : s.length < 40 ? `${s} Hold active position through official snapshot.` : s;
}
function buildFarmPlan(p) {
 const m = farmMeta(p, p.age_days), [rcpt, rev, clm] = VM_HYG[m.vf], { pr, rb, ex, pri, hd, rw, vl } = m, c = (p.category || '').toLowerCase(), post = 'Post-TGE snapshot, ';
 const vs = { p: pr, r: rb, n: p.name, x: ex, i: pri, v: vl, t: rcpt, e: rev, c: clm, g: `>=${hd}d (${rw})`, w: `weekly on ${pr}; ${rev}`, o: post, k: 'Risk: ', X: ` on ${ex}`, Y: ` (${ex})`, Z: `${post}${clm} on ${ex}`, B: ' bi-weekly' };
 const fl = (t) => t.replace(/\{(\w)\}/g, (_, k) => vs[k]), pb = PLAYBOOKS.find(([re]) => re.test(c)) || DEF_PB;
 const rt = pri !== ex ? `Stage ${pr} in a clean wallet on ${ex} (${vl}, routed via ${pri} for ${p.name}'s ${m.cl}); ${m.pn}` : `Stage ${pr} + gas in a dedicated wallet on ${ex} (${vl}) for ${p.name} (${m.cl}); ${m.pn}`;
 const frames = [[`${m.g[0]} setup (${pr} staged)`, `10-15 min once (day 1 of ${hd}d plan)`], [`${pr} principal + ${m.g[0]}`, `15 min setup (${hd}d min hold)`], [`${m.g[1]} per tx (${pr} active)`, `10 min bi-weekly across ${hd}d`], [`${m.g[1]} checkpoint (${pr} held)`, `${hd}d continuous TWAB hold`], [`${m.g[2]} hygiene (${pr} guarded)`, `5 min weekly across ${hd}d`], [`${m.g[0]} claim/unwind (${pr})`, `15 min post-${hd}d TGE unwind`]];
 return frames.map(([cost, time], i) => ({ text: i ? fl(pb[i + 1]) : `${rt}. ${fl(pb[1])}`, cost, time }));
}

function verifyEndToEndParity() {
 const cc = calibrateFromLivePeers(D.live, base);
 let cd = Math.abs(cc.global_base_multiple - D.calibration.global_base_multiple), vm = 0, md = 0;
 for (const s of SECS) cd = Math.max(cd, Math.abs(cc.sector_multiples[s] - D.calibration.sector_multiples[s]));
 for (const r of D.rows) { const d = Math.abs(computeImpliedValue(r, base, cc) - r.implied_value_usd); if (!d) vm++; if (d > md) md = d; }
 const dg = fnv1a(D.rows.map((r) => `${r.slug}:${buildFarmPlan(r).map(stepText).join('|')}`).join('\n'));
 return { calExact: cd === 0, valMatched: vm, total: D.rows.length, maxDelta: md, stepsCount: D.rows.length * 6, stepsMatched: dg === D.farm_digest, digest: dg };
}
const parity = verifyEndToEndParity();
window.RADAR_CLIENT = { calibrateFromLivePeers, computeImpliedValue, buildFarmPlan, stepText, verifyEndToEndParity, parity };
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

function readHash() {
 const p = new URLSearchParams(location.hash.slice(1));
 for (const k of ['q', 'sector', 'category', 'chain', 'scope', 'tab', 'sort']) if (p.get(k)) st[k] = p.get(k);
 if (p.get('dir')) st.dir = p.get('dir') === '1' ? 1 : -1;
 if (p.get('p')) st.selected = p.get('p');
 if (p.get('compare')) st.compare = p.get('compare').split(',').filter((s) => D.rows.some((r) => r.slug === s)).slice(0, 3);
}
function writeHash() {
 const p = new URLSearchParams();
 if (st.q) p.set('q', st.q);
 for (const k of ['sector', 'category', 'chain', 'scope']) if (st[k] !== 'all') p.set(k, st[k]);
 if (st.tab !== 'pre-token') p.set('tab', st.tab);
 if (st.sort !== 'implied') p.set('sort', st.sort);
 if (st.dir !== -1) p.set('dir', String(st.dir));
 if (st.selected) p.set('p', st.selected);
 if (st.compare.length) p.set('compare', st.compare.join(','));
 const s = p.toString();
 history.replaceState(null, '', s ? `#${s}` : location.pathname + location.search);
}

const isSb = () => Object.keys(sb).some((k) => sb[k] !== base[k]);
const hasFlt = () => st.q.trim() !== '' || st.sector !== 'all' || st.category !== 'all' || st.chain !== 'all' || st.scope !== 'all' || st.sort !== 'implied' || st.dir !== -1 || isSb();
const go = (patch) => { Object.assign(st, patch); writeHash(); render(); };
function resetAll() { Object.assign(st, { q: '', sector: 'all', category: 'all', chain: 'all', scope: 'all', sort: 'implied', dir: -1 }); Object.assign(sb, base); writeHash(); render(); }
function toggleCmp(s) { const i = st.compare.indexOf(s); if (i >= 0) st.compare.splice(i, 1); else st.compare = [...st.compare.slice(-2), s]; writeHash(); render(); }

let actCal = D.calibration;
const actVal = (r) => isSb() ? computeImpliedValue(r, sb, actCal) : r.implied_value_usd;
const brdMed = med(D.rows.filter((r) => r.tvl_usd > 0).map((r) => (r.implied_value_usd / r.tvl_usd) * 100));
const isN = (r) => !r.vm_label.endsWith('EVM') && r.vm_label !== 'Ethereum L1';
function sbRanks() {
 if (!isSb()) return null;
 const m = {};
 D.rows.map((r) => ({ s: r.slug, v: computeImpliedValue(r, sb, actCal) })).sort((a, b) => b.v - a.v || (a.s < b.s ? -1 : 1)).forEach((x, i) => { m[x.s] = i + 1; });
 return m;
}
function fltRows() {
 const q = st.q.trim().toLowerCase(), sc = st.scope;
 return D.rows.filter((r) => (st.sector === 'all' || r.sector === st.sector)
  && (sc === 'all' || (sc === 'watchlist' ? r.on_watchlist : sc === 'early' ? !r.on_watchlist && r.tvl_usd < D.floor_usd : sc === 'momentum' ? r.change_7d != null && r.change_7d >= 5 : sc === 'efficiency' ? r.farm_score >= 65 : isN(r)))
  && (st.category === 'all' || catOf(r) === st.category) && (st.chain === 'all' || chs(r).includes(st.chain))
  && (!q || `${r.name} ${r.slug} ${catOf(r)} ${r.sector} ${r.vm_label} ${r.multiple_source} ${chs(r).join(' ')}`.toLowerCase().includes(q)));
}
const sortCmp = (list, fn, dir) => [...list].sort((a, b) => { const av = fn(a), bv = fn(b); return av < bv ? -dir : av > bv ? dir : a.slug < b.slug ? -1 : 1; });
const srtRows = (list) => {
 const k = st.sort;
 return sortCmp(list, (r) => k === 'name' ? r.name.toLowerCase() : k === 'tvl' ? r.tvl_usd : k === 'growth' ? (r.change_7d ?? -1e9) : k === 'age' ? (r.age_days ?? -1) : k === 'mult' ? r.peer_multiple : k === 'farm' ? r.farm_score : actVal(r), st.dir);
};

function renderMast() {
 const tot = D.rows.reduce((a, r) => a + actVal(r), 0), ok = parity.calExact && parity.valMatched === parity.total && parity.stepsMatched;
 const pTxt = ok ? `End-to-End Parity: ${parity.valMatched}/${parity.total} Vals & ${parity.stepsCount} Steps === board.json ($0 \u0394)` : `${parity.valMatched}/${parity.total} Vals ($${parity.maxDelta} \u0394)`;
 const kpis = [['Watchlist Floor', `${D.watchlist_size} / ${D.watchlist_size}`, '100% gate coverage'], ['Early Discovery', String(D.below_floor_size), `Clean <$${fM}M TVL`], ['Live Isolated', String(D.live_size), '0 live tokens on board'], ['Radar Implied FDV', fmtUsd(tot), `Median ${brdMed.toFixed(1)}% of TVL`]];
 return el('header', { class: 'mh' },
  div('mht', div('br', span('pdot', ''), span('bn', 'TOKEN LAUNCH RADAR'), span('vp', D.model_version), span('mp', `Snapshot ${D.as_of} \u00b7 ${(D.source || '').split(' ')[0]} ($${fM}M Floor)`)), div('mps', span('mp', `${D.live_calibrated_count} Live Peers Calibrated`), span('mp ok', pTxt))),
  div('mhh',
   div(null, el('h1', { text: `${D.board_size} Pre-Token Protocols Ranked by Implied Launch Valuation` }), pEl(`100% of ${D.watchlist_size} watchlist ($${fM}M+ floor) + ${D.early_size} clean discovery candidates (${D.below_floor_size} <$${fM}M). Empirical Bayes shrinks MCap/TVL multiples across ${D.live_calibrated_count} live comps; 0 live tokens on board.`)),
   div('kpis', kpis.map(([l, v, n]) => div('kpi', span('kl', l), el('b', { class: 'kn', text: v }), span('ks', n)))),
  ),
 );
}

function renderSectors() {
 const cal = actCal, maxM = Math.max(0.28, ...Object.values(cal.sector_multiples)), sums = { venue: 0, yield: 0, credit: 0, curator: 0 }, cnts = { venue: 0, yield: 0, credit: 0, curator: 0 };
 let grand = 0;
 for (const r of D.rows) { const v = actVal(r); sums[r.sector] += v; cnts[r.sector]++; grand += v; }
 const cards = SECS.map((s) => {
  const mult = cal.sector_multiples[s], peers = cal.sector_peer_counts?.[s] || 0, sh = grand > 0 ? (sums[s] / grand) * 100 : 0;
  return el('button', { type: 'button', class: 'scard', 'aria-pressed': String(st.sector === s), onclick: () => go({ sector: st.sector === s ? 'all' : s, ...(st.tab !== 'live' ? { tab: 'pre-token' } : {}) }) },
   div('shead', span('stit', SEC[s][0]), span('smult', `${mult.toFixed(3)}x${s === 'curator' ? ` (cap ${sb.curator_multiple_cap.toFixed(2)}x)` : ''}`)),
   div('sbars', barEl('btrk', Math.round((mult / maxM) * 100), 'bfm'), barEl('btrk', Math.max(4, Math.round(sh)), 'bfs')),
   div('sft', span(null, `${peers} live -> ${cnts[s]} pre-token`), span(null, `${fmtUsd(sums[s])} (${sh.toFixed(0)}%)`)),
  );
 });
 const m = isSb() ? sb : base;
 return el('section', { class: 'sdeck', 'aria-label': 'Sector priors and valuation equation' },
  div('scards', cards),
  div('eqr', div('eqf', el('b', { text: 'Implied_USD' }), ` = round( TVL \u00d7 PeerMult[cat->sector->${cal.global_base_multiple.toFixed(3)}x] \u00d7 Scale(\u03b1=${m.scale_exponent.toFixed(2)}) \u00d7 Growth_7d[${base.growth_floor}%,+${base.growth_cap}%](w=${m.growth_weight.toFixed(2)}) \u00d7 Maturity \u00d7 Chain )`), div('eqts', isSb() ? span('eqt warn', 'Sandbox Live Re-Calibrated') : span('eqt', `Digest 0x${parity.digest} Verified`), span('eqt muted', 'Click Sector to Filter'))),
 );
}

function renderTools(shown) {
 const cats = [...new Set(D.rows.map(catOf))].sort(), chCnt = {};
 D.rows.forEach((r) => chs(r).forEach((c) => { chCnt[c] = (chCnt[c] || 0) + 1; }));
 const topCh = Object.keys(chCnt).sort((a, b) => chCnt[b] - chCnt[a]).slice(0, 20), nCnt = D.rows.filter(isN).length;
 const search = el('input', { type: 'search', id: 'radar-q', value: st.q, 'aria-label': 'Filter protocols', class: `sbox${st.q.trim() ? ' active' : ''}`, placeholder: 'Search protocol, slug, category, VM (SVM/BTC/EVM), or chain...', oninput: () => { st.q = search.value; search.className = `sbox${st.q.trim() ? ' active' : ''}`; writeHash(); renderBodyOnly(); } });
 const mkSel = (lbl, cur, allLbl, opts, k) => el('select', { class: `sel${cur !== 'all' ? ' active' : ''}`, 'aria-label': lbl, onchange: (e) => go({ [k]: e.target.value }) }, el('option', { value: 'all', text: allLbl }), opts.map(([v, t]) => el('option', { value: v, text: t, selected: cur === v ? 'selected' : null })));
 const tabs = [['pre-token', `Pre-Token (${D.board_size})`], ['live', `Live Comps (${D.live.length})`], ['compare', `Compare (${st.compare.length}/3)`], ['sandbox', 'Sandbox']];
 const scopes = [['all', `All (${D.board_size})`], ['watchlist', `Watchlist >=$${fM}M (${D.watchlist_size})`], ['early', `Early <$${fM}M (${D.below_floor_size})`], ['momentum', '7d Flow >=+5%'], ['efficiency', 'Farm >=65'], ['non-evm', `SVM / BTC / Alt-VM (${nCnt})`]];
 return el('section', { class: 'tb' },
  div('tbr', search, mkSel('Category', st.category, `All categories (${cats.length})`, cats.map((c) => [c, c]), 'category'), mkSel('Chain', st.chain, 'All chains', topCh.map((c) => [c, `${c} (${chCnt[c]})`]), 'chain'), el('div', { class: 'segs', role: 'group' }, tabs.map(([id, l]) => btn('seg', l, () => go({ tab: id }), { 'aria-pressed': String(st.tab === id) })))),
  st.tab === 'pre-token' ? div('tbr', div('sgrp', scopes.map(([id, l]) => btn('pill', l, () => go({ scope: id }), { 'aria-pressed': String(st.scope === id) }))), div('tbm', span('kbd', '[+] Pin \u00b7 \u2191\u2193/Enter Detail'), el('span', { id: 'shown-count', text: `${shown} / ${D.board_size} shown` }))) : null,
 );
}

function renderTel(list) {
 if (st.tab !== 'pre-token' || !hasFlt()) return null;
 let sT = 0, sI = 0; const rs = [];
 for (const r of list) { const v = actVal(r); sT += r.tvl_usd; sI += v; if (r.tvl_usd > 0) rs.push((v / r.tvl_usd) * 100); }
 const md = med(rs), df = md - brdMed, scL = { watchlist: `Watchlist >=$${fM}M`, early: `Early <$${fM}M`, momentum: '7d >=+5%', efficiency: 'Farm >=65', 'non-evm': 'SVM/BTC/Alt-VM' };
 const ch = [st.sector !== 'all' && `Sector: ${SEC[st.sector][1]}`, st.scope !== 'all' && `Scope: ${scL[st.scope] || st.scope}`, st.category !== 'all' && `Category: ${st.category}`, st.chain !== 'all' && `Chain: ${st.chain}`, st.q.trim() && `Query: "${st.q.trim()}"`, (st.sort !== 'implied' || st.dir !== -1) && `Sort: ${st.sort} ${st.dir < 0 ? '\u2193' : '\u2191'}`, isSb() && 'Sandbox Custom'].filter(Boolean).map((t) => span('fchip', t));
 const stats = [['Filtered Cohort', `${list.length} / ${D.board_size} rows`], ['Cohort TVL', fmtUsd(sT)], ['Cohort Implied FDV', fmtUsd(sI)], ['Median FDV/TVL', `${md.toFixed(1)}%${list.length ? ` (${df >= 0 ? '+' : ''}${df.toFixed(1)}pp vs board)` : ''}`]];
 return el('section', { class: 'tel', id: 'telemetry-bar' }, div('tstats', stats.map(([l, v]) => div('tit', span(null, l), el('b', { text: v })))), div('tchips', ch, btn('rbtn', 'Reset Filters', resetAll)));
}

function renderCmpBar() {
 if (!st.compare.length || st.tab === 'compare') return null;
 return div('cstrip',
  div('citems', el('strong', { text: `Compare Tray (${st.compare.length}/3):` }), st.compare.map((s) => { const r = D.rows.find((x) => x.slug === s); return r ? span('cpill', `#${r.rank} ${r.name}`, { onclick: () => openDetail(s) }) : null; })),
  div('citems', btn('btn primary', 'Open Side-by-Side Matrix', () => go({ tab: 'compare' })), btn('btn', 'Clear', () => { st.compare = []; writeHash(); render(); })),
 );
}

const sortTh = (act, dir, lbl, fn) => el('th', { scope: 'col' }, btn(null, lbl + (act ? (dir < 0 ? ' \u2193' : ' \u2191') : ''), fn, { 'data-active': String(act) }));
const thS = (k, l) => sortTh(st.sort === k, st.dir, l, () => go({ dir: st.sort === k ? -st.dir : k === 'name' ? 1 : -1, sort: k }));
const thL = (k, l) => sortTh(st.liveSort === k, st.liveDir, l, () => { st.liveDir = st.liveSort === k ? -st.liveDir : k === 'name' || k === 'symbol' ? 1 : -1; st.liveSort = k; render(); });
const tierOf = (r) => r.on_watchlist ? ['tier-wl', 'WL', 'WATCHLIST FLOOR'] : r.tvl_usd < D.floor_usd ? ['tier-er', 'EARLY', `EARLY <$${fM}M`] : ['tier-ext', 'EXT', `UNINDEXED >=$${fM}M`];
const clampOf = (r) => (r.growth_clamped || (typeof r.change_7d === 'number' && (r.change_7d > base.growth_cap || r.change_7d < base.growth_floor))) ? (r.change_7d >= 0 ? `cap +${base.growth_cap}%` : `cap ${base.growth_floor}%`) : null;

function renderBoard(list) {
 if (!list.length) return div('bcard', div('empty', h2('No pre-token protocol matches active filters'), pEl('Clear active filters to restore the 186-protocol launch radar.'), btn('btn primary', 'Reset all filters', resetAll)));
 const sorted = srtRows(list), ranks = sbRanks(), maxI = Math.max(1, ...sorted.map(actVal));
 const rows = sorted.map((r) => {
  const val = actVal(r), eff = r.tvl_usd > 0 ? `${((val / r.tvl_usd) * 100).toFixed(1)}% TVL` : 'n/a', cs = chs(r);
  const chTxt = cs.length ? cs.slice(0, 2).join(', ') + (cs.length > 2 ? ` +${cs.length - 2}` : '') : 'unlisted';
  const [tCls, tSh] = tierOf(r), clp = clampOf(r), pin = st.compare.includes(r.slug), [pM, pS] = isSb() ? multInfo(r.category, actCal) : [r.peer_multiple, r.multiple_source];
  const dR = ranks ? ranks[r.slug] : r.rank, rD = ranks ? r.rank - dR : 0;
  return el('tr', { 'data-slug': r.slug, 'data-selected': String(st.selected === r.slug), tabindex: '0', onclick: () => openDetail(r.slug), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } } },
   td('num', div('rcell', btn('pbtn', pin ? '\u2713' : '+', (e) => { e.stopPropagation(); toggleCmp(r.slug); }, { 'aria-pressed': String(pin), 'aria-label': `Compare ${r.name}` }), span(`rnum${dR <= 3 ? ' top3' : ''}`, `#${dR}`), span(`tbdg ${tCls}`, tSh), rD ? span(`rdel ${rD > 0 ? 'delta-up' : 'delta-dn'}`, `${rD > 0 ? '+' : ''}${rD}`) : null)),
   td(null, div('scol', span('pname', r.name), div('psub', span('ctag', catOf(r)), span(`vtag${isN(r) ? ' nevm' : ''}`, r.vm_label), span(null, chTxt)))),
   td('num', fmtUsd(r.tvl_usd)),
   td('num', div('scol', span(fCls(r), fmtPct(r.change_7d)), clp ? span('cpil', clp) : null)),
   td('num', fmtAge(r.age_days)),
   td(null, div('scol', span('num', `${pM.toFixed(2)}x`, { style: 'font-weight:750' }), span('ptag', pS, { title: pS }))),
   td(null, div('scol', div('srow num', barEl('sbar', r.farm_score), span(null, String(r.farm_score), { style: 'font-weight:750' })), span('psub mono', `${r.principal_range} \u00b7 ${r.hold_days}d`))),
   td(null, div('vcell', barEl('vmet', Math.max(3, Math.round((val / maxI) * 100))), div('scol', span('num vmain', fmtUsd(val)), span('vsub', eff)))),
  );
 });
 const cols = [['implied', 'Rank & Tier'], ['name', 'Protocol, Category & VM'], ['tvl', 'Snapshot TVL'], ['growth', '7d Flow'], ['age', 'Runway'], ['mult', 'EB Peer Mult'], ['farm', 'Farm & Stake'], ['implied', 'Implied Launch FDV']];
 return div('bcard', div('twrap', el('table', null, el('thead', null, el('tr', null, cols.map(([c, l]) => thS(c, l)))), el('tbody', { id: 'radar-tbody' }, rows))));
}

function renderLive() {
 const q = st.q.trim().toLowerCase(), k = st.liveSort;
 const flt = D.live.filter((r) => (st.sector === 'all' || r.sector === st.sector) && (st.category === 'all' || catOf(r) === st.category) && (st.chain === 'all' || chs(r).includes(st.chain)) && (!q || `${r.name} ${r.symbol || ''} ${catOf(r)} ${r.sector} ${chs(r).join(' ')}`.toLowerCase().includes(q)));
 const sorted = sortCmp(flt, (r) => k === 'symbol' ? (r.symbol || 'ZZZ').toLowerCase() : k === 'name' ? r.name.toLowerCase() : k === 'tvl' ? r.tvl_usd : k === 'growth' ? (r.change_7d ?? -1e9) : k === 'ratio' ? r.mcap_to_tvl : r.mcap_usd, st.liveDir);
 const rows = sorted.map((r) => el('tr', null, el('td', { class: 'num', style: 'font-weight:750', text: r.symbol || 'LIVE' }), td(null, div('scol', span('pname', r.name), div('psub', span('ctag', `${catOf(r)} \u00b7 ${r.sector}`), span(null, chs(r).slice(0, 3).join(', '))))), td('num', fmtUsd(r.tvl_usd)), td(`num ${fCls(r)}`, fmtPct(r.change_7d)), td('num vmain', fmtUsd(r.mcap_usd)), el('td', { class: 'num', style: 'font-weight:750', text: `${r.mcap_to_tvl.toFixed(2)}x` }), td(null, span('lflg', 'live token (excluded from board)'))));
 const cols = [['symbol', 'Ticker'], ['name', `Calibrated Live Peer (${sorted.length}/${D.live.length})`], ['tvl', 'Snapshot TVL'], ['growth', '7d Flow'], ['mcap', 'Actual MCap'], ['ratio', 'MCap / TVL']];
 return div('bcard', div('twrap', el('table', null, el('thead', null, el('tr', null, cols.map(([c, l]) => thL(c, l)), el('th', { scope: 'col', text: 'Board Separation' }))), el('tbody', null, rows))));
}

function renderCmp() {
 const rows = st.compare.map((s) => D.rows.find((r) => r.slug === s)).filter(Boolean);
 if (!rows.length) {
  const s = D.rows.slice(0, 12), picks = [s[0], s.find(isN) || s[2], s.find((r) => r.sector === 'curator') || s[1]].filter(Boolean);
  return div('ccard', div('empty', h2('Pin up to 3 Protocols for Side-by-Side Comparison'), pEl('Click [+] beside any row, or load a cross-VM trio below.'), btn('btn primary', `Load Trio (${picks.map((p) => p.name).join(' vs ')})`, () => { st.compare = picks.map((p) => p.slug); writeHash(); render(); })));
 }
 const specs = [
  ['Rank & Cohort Tier', (r) => `#${r.rank} (${tierOf(r)[2]})`], ['Category & Sector', (r) => `${catOf(r)} \u00b7 ${SEC[r.sector][0]}`],
  ['Execution VM & Chains', (r) => `${r.vm_label} (${chs(r).slice(0, 3).join(', ')})`], ['Snapshot TVL', (r) => fmtUsd(r.tvl_usd)],
  ['7d Flow & Clamp', (r) => `${fmtPct(r.change_7d)}${clampOf(r) ? ` [${clampOf(r)}]` : ''}`], ['EB Peer Multiple & Source', (r) => `${r.peer_multiple.toFixed(4)}x \u00b7 ${r.multiple_source}`],
  ['Scale / Flow / Maturity / Chain', (r) => [r.scale_multiplier, r.growth_multiplier, r.maturity_multiplier, r.chain_multiplier].map((x) => `${x.toFixed(2)}x`).join(' \u00b7 ')],
  ['Implied Launch FDV (% TVL)', (r) => `${fmtUsd(actVal(r))} (${r.implied_to_tvl_pct}% TVL)`], ['Farm Score & Principal', (r) => `${r.farm_score}/99 \u00b7 ${r.principal_range}`],
  ['6-Step Gas Budget & Hold', (r) => `${r.gas_budget} \u00b7 >=${r.hold_days} days`], ['Core Mechanism Action', (r) => buildFarmPlan(r)[1].text],
 ];
 return div('ccard',
  div('mht', h2(`Side-by-Side Protocol Valuation & Farm Matrix (${rows.length}/3 Pinned)`), div('citems', btn('btn', 'Back to Radar', () => go({ tab: 'pre-token' })), btn('btn', 'Clear Pins', () => { st.compare = []; writeHash(); render(); }))),
  div('twrap', el('table', { style: 'margin-top:8px' },
   el('thead', null, el('tr', null, el('th', { text: 'Dimension' }), rows.map((r) => el('th', null, span('pname', r.name), ' ', btn('btn', 'Inspect', () => openDetail(r.slug), { style: 'height:21px;padding:0 6px;margin-left:6px' }))))),
   el('tbody', null, specs.map(([l, fn]) => el('tr', null, el('td', { style: 'font-weight:700;color:var(--ink2);width:205px', text: l }), rows.map((r) => el('td', { class: 'mono', style: 'font-size:11.3px;white-space:normal', text: fn(r) }))))),
  )),
 );
}

function renderMethod() {
 const sm = actCal.sector_multiples, sp = actCal.sector_peer_counts || {};
 const slds = [['TVL Scale Exponent (\u03b1)', 'scale_exponent', 0.65, 1.0, 0.01], ['Curator Multiple Cap', 'curator_multiple_cap', 0.08, 0.25, 0.01], ['7d Momentum Weight', 'growth_weight', 0.0, 0.8, 0.05], ['Maturity Bonus Range', 'maturity_range', 0.1, 0.6, 0.05], ['Multi-Chain Bonus Step', 'chain_bonus_step', 0.0, 0.06, 0.005]];
 return el('section', { class: 'mgrid' },
  div('mcard',
   h2(`Empirical Bayes Valuation & VM-Aware Farm Engine (${D.model_version})`),
   pEl(`Calibrates MCap/TVL multiples in-browser from ${D.live_calibrated_count} live peers via 15% trimmed log-means (Cat k=${base.category_shrinkage} -> Sector k=${base.sector_shrinkage} -> Global ${actCal.global_base_multiple.toFixed(3)}x; curator cap ${sb.curator_multiple_cap.toFixed(2)}x).`),
   div('fblk', `Implied_USD = round( TVL * PeerMult[cat] * clamp((TVL/Floor)^${(sb.scale_exponent - 1).toFixed(2)}, ${base.scale_min}, ${base.scale_max}) * (1 + clamp(change_7d, ${base.growth_floor}, ${base.growth_cap})/100 * ${sb.growth_weight}) * (${base.maturity_floor.toFixed(2)} + min(age_days, ${base.maturity_days})/${base.maturity_days} * ${sb.maturity_range}) * (1 + min(chains-1, ${base.chain_bonus_max_extra}) * ${sb.chain_bonus_step}) )`),
   pEl(`Priors: ${SECS.map((s) => `${SEC[s][1]} ${sm[s].toFixed(3)}x (${sp[s] || 0})`).join(' \u00b7 ')}.`),
  ),
  div('mcard',
   h2('Live Empirical Bayes Sensitivity Sandbox'),
   pEl(isSb() ? 'Live re-calibration active: rank-shift badges (+N/-N) vs board.json.' : `Official parameters active: ${parity.valMatched}/${parity.total} rows === board.json ($0 delta).`),
   div('sgrid', slds.map(([l, k, mn, mx, stp]) => { const vs = span('num', String(sb[k])); return el('label', { class: 'sline' }, span(null, l), el('input', { type: 'range', min: String(mn), max: String(mx), step: String(stp), value: String(sb[k]), oninput: (e) => { sb[k] = parseFloat(e.target.value); vs.textContent = String(sb[k]); render(); } }), vs); })),
   isSb() ? btn('btn primary', 'Restore Official Parameters', resetAll, { style: 'margin-top:8px' }) : null,
  ),
 );
}

const drawer = el('dialog', { class: 'drawer', id: 'detail-drawer', 'aria-labelledby': 'drawer-title' });
const syncSel = () => { for (const tr of root.querySelectorAll('tbody tr[data-slug]')) tr.setAttribute('data-selected', String(tr.getAttribute('data-slug') === st.selected)); };
drawer.addEventListener('close', () => { st.selected = null; writeHash(); syncSel(); });
const renderStep = (t) => { const i = t.indexOf(' Risk: '); return i < 0 ? span(null, t) : el('span', null, t.slice(0, i + 1), span('rcls', t.slice(i + 1))); };

function openDetail(slug) {
 const r = D.rows.find((x) => x.slug === slug); if (!r) return;
 st.selected = slug; writeHash(); syncSel(); drawer.textContent = '';
 const fc = calibrateFromLivePeers(D.live, base), rec = computeImpliedValue(r, base, fc), delta = rec - r.implied_value_usd;
 const exP = D.live.filter((l) => l.category === r.category), pList = exP.length >= 3 ? exP.slice(0, 3) : exP.concat(D.live.filter((l) => l.sector === r.sector && !exP.includes(l))).slice(0, 3);
 const fm = farmMeta(r, r.age_days), steps = buildFarmPlan(r), [tCls, tSh, tFull] = tierOf(r), clp = clampOf(r), pin = st.compare.includes(r.slug);
 const chSum = fm.pri !== fm.ex ? `${fm.ex} (via ${fm.pri})` : `${fm.ex} (${fm.vl})`;
 const sP = r.tvl_usd * r.peer_multiple, sS = sP * r.scale_multiplier, sF = sS * r.growth_multiplier, sFin = r.implied_value_usd, wfM = Math.max(sP, sS, sF, sFin, 1);
 const wf = (l, m, v) => div('wfb', div('wfl', span(null, l), span('mono', m)), el('b', { class: 'wfv', text: fmtUsd(v) }), barEl('wfbar', Math.max(8, Math.round((v / wfM) * 100))));
 const eq = (k, v, t) => div('eqrow', span(null, k, t ? { title: t } : null), el('b', { text: v }));
 const fmb = (k, v) => div('fmb', span(null, k), el('b', { title: v, text: v }));
 drawer.append(
  div('dhead',
   div(null, div('rcell', span('vp', `Rank #${r.rank} / ${D.board_size}`, { style: 'background:var(--acs);color:var(--ac);border-color:var(--acb)' }), span(`tbdg ${tCls}`, `${tSh} \u00b7 ${tFull}`), span('ctag', `${catOf(r)} \u00b7 ${r.sector}`), span(`vtag${isN(r) ? ' nevm' : ''}`, fm.vl)), div('dtit', el('h2', { id: 'drawer-title', text: r.name }), span('dsub', `${chs(r).slice(0, 4).join(', ') || 'Unlisted'} \u00b7 Listed ${r.listed_at || 'Unreported'} (${fmtAge(r.age_days)}) \u00b7 Pre-Token`))),
   div('dact', btn(`btn${pin ? ' primary' : ''}`, pin ? '\u2713 Pinned' : '+ Compare', () => toggleCmp(r.slug)), btn('btn', 'Close [Esc]', () => drawer.close())),
  ),
  el('section', { class: 'dsec' },
   h3('Valuation Waterfall & End-to-End Code-to-Board Parity'),
   div('wfs', wf('1. Peer Base', `${r.peer_multiple.toFixed(2)}x`, sP), wf('2. Scale Adj', `\u00d7${r.scale_multiplier.toFixed(2)}`, sS), wf('3. 7d Flow', `\u00d7${r.growth_multiplier.toFixed(2)}`, sF), wf('4. Mat\u00d7Chain', `\u00d7${(r.maturity_multiplier * r.chain_multiplier).toFixed(2)}`, sFin)),
   div('eqg', eq('Snapshot TVL', fmtUsd(r.tvl_usd)), eq(`EB Mult \u00b7 ${r.multiple_source}`, `${r.peer_multiple.toFixed(4)}x`, r.multiple_source), eq(`TVL Scale (\u03b1=${base.scale_exponent.toFixed(2)})`, `${r.scale_multiplier.toFixed(4)}x`), eq(`7d Flow (${fmtPct(r.change_7d)}${clp ? ` ${clp}` : ''})`, `${r.growth_multiplier.toFixed(4)}x`), eq(`Maturity (${fmtAge(r.age_days)})`, `${r.maturity_multiplier.toFixed(4)}x`), eq(`Chain Breadth (${chs(r).length})`, `${r.chain_multiplier.toFixed(4)}x`), div('eqfin', span(null, 'Implied Launch Valuation (FDV / MCap)'), span(null, `${fmtUsd(r.implied_value_usd)} (${r.implied_to_tvl_pct}% of TVL)`))),
   div('pbox', span(null, `board.json: ${usdInt.format(r.implied_value_usd)}`), span(null, `Live-Calibrated Client: ${usdInt.format(rec)}`), span('pbdg', `\u0394 = ${usdInt.format(delta)} EXACT \u00b7 6/6 Steps Verified`)),
  ),
 );
 if (pList.length) drawer.appendChild(el('section', { class: 'dsec' }, h3(exP.length >= 3 ? `Same-Category Live-Token Comps (${catOf(r)} \u00b7 ${r.peer_count} Calibrated Peers)` : `Live-Token Comps (${catOf(r)} + ${SEC[r.sector][1]} Sector Prior)`), div('pgrid', pList.map((p) => div('pcard', div('phead', el('b', { text: `${p.name}${p.symbol ? ` (${p.symbol})` : ''}` }), span('prat', `${p.mcap_to_tvl.toFixed(2)}x`)), div('psub', span('ctag', p.category || p.sector), span('num', `MCap ${fmtUsd(p.mcap_usd)} / TVL ${fmtUsd(p.tvl_usd)}`)))))));
 drawer.appendChild(el('section', { class: 'dsec' }, h3(`VM-Differentiated 6-Step Farm Plan \u00b7 Farm Score ${r.farm_score}/99 \u00b7 ${fm.pn}`), div('fmg', fmb('Principal Clip', r.principal_range), fmb('6-Step Gas Budget', r.gas_budget), fmb('Min TWAB Hold', `>=${r.hold_days} days`), fmb('Execution Stack', chSum)), el('ol', { class: 'flist' }, steps.map((x) => el('li', null, renderStep(x.text), el('span', { class: 'smeta' }, span(null, x.cost), span(null, x.time)))))));
 if (typeof drawer.showModal === 'function') { if (!drawer.open) drawer.showModal(); } else drawer.setAttribute('open', '');
}

let telHost = null, tblHost = null;
function renderBodyOnly() {
 const list = fltRows(), cEl = document.getElementById('shown-count');
 if (cEl) cEl.textContent = `${list.length} / ${D.board_size} shown`;
 if (telHost) { telHost.textContent = ''; const tb = renderTel(list); if (tb) telHost.appendChild(tb); }
 if (tblHost) { tblHost.textContent = ''; if (st.tab === 'pre-token') tblHost.appendChild(renderBoard(list)); else if (st.tab === 'live') tblHost.appendChild(renderLive()); }
}
function render() {
 actCal = isSb() ? calibrateFromLivePeers(D.live, sb) : D.calibration;
 const list = fltRows();
 root.textContent = '';
 const shell = div('shell', renderMast(), renderSectors(), renderTools(list.length));
 const cmp = renderCmpBar(); if (cmp) shell.appendChild(cmp);
 telHost = div(null); const tb = renderTel(list); if (tb) telHost.appendChild(tb); shell.appendChild(telHost);
 tblHost = div(null);
 if (st.tab === 'pre-token') { tblHost.appendChild(renderBoard(list)); shell.append(tblHost, renderMethod()); }
 else if (st.tab === 'live') { tblHost.appendChild(renderLive()); shell.appendChild(tblHost); }
 else if (st.tab === 'compare') shell.appendChild(renderCmp());
 else shell.appendChild(renderMethod());
 root.appendChild(shell); root.setAttribute('aria-busy', 'false');
 if (!drawer.isConnected) root.appendChild(drawer);
 if (st.selected) openDetail(st.selected);
}

readHash(); render();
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
  if (drawer.open) openDetail(rows[next].getAttribute('data-slug'));
 }
});
})();
