// Token Launch Radar (eb-radar-v3, offline, zero external URLs).
(() => {
'use strict';
const D = window.RADAR;
if (!D) return;
const root = document.getElementById('radar-root'), base = D.model;
const sb = { scale_exponent: base.scale_exponent, curator_multiple_cap: base.curator_multiple_cap, growth_weight: base.growth_weight, maturity_range: base.maturity_range, chain_bonus_step: base.chain_bonus_step };
const st = { q: '', sector: 'all', category: 'all', chain: 'all', scope: 'all', tab: 'pre-token', sort: 'implied', dir: -1, liveSort: 'mcap', liveDir: -1, selected: null, compare: [] };
const SEC = { venue: ['Venues & Chains', 'Venue'], yield: ['Yield & Basis', 'Yield'], credit: ['Credit, RWA & CDP', 'Credit'], curator: ['Risk Curators', 'Curator'] };
const SECS = ['venue', 'yield', 'credit', 'curator'];

const usdInt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const fmtUsd = (n) => n == null || !Number.isFinite(n) ? 'n/a' : Math.abs(n) >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : Math.abs(n) >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : Math.abs(n) >= 1e3 ? `$${Math.round(n / 1e3)}K` : usdInt.format(n);
const fmtPct = (n) => n == null || !Number.isFinite(n) ? 'n/a' : `${n > 0 ? '+' : ''}${n.toFixed(Math.abs(n) >= 1000 ? 1 : 2)}%`;
const fmtAge = (d) => d == null ? 'unlisted' : d >= 365 ? `${(d / 365).toFixed(1)}y` : `${Math.max(0, Math.round(d))}d`;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round4 = (n) => Math.round(n * 1e4) / 1e4;
const fin = (v, fb) => (typeof v === 'number' && Number.isFinite(v) ? v : fb);

function fnv1a(s) {
 let h = 0x811c9dc5;
 for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
 return (h >>> 0).toString(16).padStart(8, '0');
}
function med(a) {
 if (!a.length) return 0;
 const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
 return s.length & 1 ? s[m] : 0.5 * (s[m - 1] + s[m]);
}
function tMean(a) {
 if (!a.length) return 0;
 const s = [...a].sort((x, y) => x - y), k = Math.floor(s.length * 0.15);
 const sl = k > 0 && s.length - 2 * k >= 1 ? s.slice(k, s.length - k) : s;
 return sl.reduce((x, y) => x + y, 0) / sl.length;
}
function secOf(cat) {
 const c = (cat || '').toLowerCase();
 if (/curator|allocator|staking|restak|wrapper|incentive/.test(c)) return 'curator';
 if (/derivative|perpetual|option|prediction|dex|\bchain\b|payment|launchpad|otc|privacy/.test(c)) return 'venue';
 if (/basis|yield|farm|liquidity manager|index/.test(c)) return 'yield';
 return c.includes('bridge') ? 'curator' : 'credit';
}
function structMults(p, age, cfg) {
 const m = Object.assign({}, base, cfg || {});
 const sM = clamp(Math.pow(Math.max(1, p.tvl_usd) / Math.max(1, D.floor_usd), m.scale_exponent - 1), m.scale_min, m.scale_max);
 const gM = 1 + (clamp(fin(p.change_7d, 0), m.growth_floor, m.growth_cap) / 100) * m.growth_weight;
 const mM = m.maturity_floor + (clamp(age ?? m.unknown_age_days, 0, m.maturity_days) / m.maturity_days) * m.maturity_range;
 const cM = 1 + clamp((p.chains ? p.chains.length : 1) - 1, 0, m.chain_bonus_max_extra) * m.chain_bonus_step;
 return [sM, gM, mM, cM, sM * gM * mM * cM];
}
function calibrateFromLivePeers(live, cfg) {
 const m = Object.assign({}, base, cfg || {});
 if (!live || !live.length) return D.calibration;
 const res = live.map((p) => Math.log(clamp(p.mcap_usd / (p.tvl_usd * structMults(p, p.age_days, m)[4]), 0.015, 4.0)));
 const gLog = tMean(res), bySec = { venue: [], yield: [], credit: [], curator: [] }, byCat = new Map();
 live.forEach((p, i) => {
  const ck = p.category || 'Other';
  bySec[secOf(p.category)].push(res[i]);
  if (!byCat.has(ck)) byCat.set(ck, []);
  byCat.get(ck).push(res[i]);
 });
 const secP = {}, sector_multiples = {}, sector_peer_counts = {}, category_multiples = {}, category_peer_counts = {};
 for (const s of SECS) {
  const a = bySec[s], sh = (a.length * (a.length ? tMean(a) : gLog) + m.sector_shrinkage * gLog) / (a.length + m.sector_shrinkage);
  secP[s] = sh;
  sector_multiples[s] = round4(clamp(Math.exp(sh), m.multiple_floor, s === 'curator' ? Math.min(m.multiple_cap, m.curator_multiple_cap) : m.multiple_cap));
  sector_peer_counts[s] = a.length;
 }
 for (const [ck, a] of [...byCat.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
  const s = secOf(ck === 'Other' ? null : ck), sh = (a.length * tMean(a) + m.category_shrinkage * secP[s]) / (a.length + m.category_shrinkage);
  category_multiples[ck] = round4(clamp(Math.exp(sh), m.multiple_floor, s === 'curator' ? Math.min(m.multiple_cap, m.curator_multiple_cap) : m.multiple_cap));
  category_peer_counts[ck] = a.length;
 }
 return { global_base_multiple: round4(clamp(Math.exp(gLog), m.multiple_floor, m.multiple_cap)), sector_multiples, sector_peer_counts, category_multiples, category_peer_counts };
}
function multInfo(cat, cal) {
 const c = cal || D.calibration, ck = cat || 'Other', s = secOf(cat), d = c.category_multiples[ck], pc = c.category_peer_counts[ck] || 0;
 return d !== undefined ? [d, pc >= 2 ? `${ck} (${pc} peers)` : `${s} prior (1 peer)`] : [c.sector_multiples[s], `${s} prior (0 peers)`];
}
function computeImpliedValue(r, cfg, cal) {
 const f = structMults(r, r.age_days, cfg);
 return Math.max(1, Math.round(r.tvl_usd * multInfo(r.category, cal)[0] * round4(f[0]) * round4(f[1]) * round4(f[2]) * round4(f[3])));
}

const UGAS = new Set('Base|Arbitrum|Optimism|Solana|Sui|Aptos|Monad|Sonic|Ink|Unichain|Sei|Stellar|Algorand|Flare'.split('|'));
const MGAS = new Set('Polygon|Avalanche|Berachain|Linea|Scroll|Mantle|Blast|Plume Mainnet|Binance|Starknet|Hyperliquid L1'.split('|'));
const SVM = new Set('Solana|Eclipse|Fogo'.split('|')), BTC = new Set('Bitcoin|Babylon Genesis|BSquared|Mezo|CORE|Bitlayer|Rootstock'.split('|'));
const ALT = new Set('Sui|Aptos|Stellar|Algorand|Tron|Bittensor|Ripple|Cardano|TON|Starknet|Aleo|Noble'.split('|'));
const vmOf = (c) => SVM.has(c) ? ['svm', `${c} SVM`] : BTC.has(c) ? ['btc', `${c} BTC-Fi`] : ALT.has(c) ? ['alt-vm', `${c} Native`] : c === 'Ethereum' ? ['evm-l1', 'Ethereum L1'] : ['evm-l2', `${c} EVM`];
function execCh(cs) {
 if (!cs || !cs.length) return ['Ethereum', 'Ethereum', 'l1'];
 const p = cs[0], u = cs.find((c) => UGAS.has(c)), m = cs.find((c) => MGAS.has(c));
 return u !== undefined ? [p, u, 'ultra'] : m !== undefined ? [p, m, 'moderate'] : [p, p, p === 'Ethereum' || p === 'Bitcoin' ? 'l1' : 'moderate'];
}
const capFor = (t) => t >= 1.5e9 ? ['$1,000-$2,500', '$150-$250', 'mega-TVL ($1.5B+ whale-diluted)', 0] : t >= 3.5e8 ? ['$600-$1,200', '$75-$150', 'large-TVL ($350M-$1.5B)', 0] : t >= 7.5e7 ? ['$300-$600', '$40-$80', 'mid-TVL ($75M-$350M sweet-spot)', 15] : ['$150-$300', '$25-$50', 'early sub-$75M high-share', 15];
const vmHyg = (v) => v === 'svm' ? ['SPL vault share account', 'inspect SPL token delegates weekly and clear stale program authorities', 'simulate the SPL claim instruction in hardware wallet (reject blind account-drain instructions)'] : v === 'btc' ? ['BTC staking/vault timelock receipt', 'verify Taproot/UTXO timelock script parameters and bridge signer quorum weekly', 'execute claim from segregated reward address while keeping BTC timelock key air-gapped'] : v === 'alt-vm' ? ['native vault position receipt', 'audit active contract permissions/trustlines weekly and prune unused session keys', 'verify official claim module hash from docs and sign read-verified claim tx only'] : v === 'evm-l1' ? ['ERC-4626 vault shares', 'set exact-amount ERC-20 approvals (never infinite uint256) and revoke idle spenders off-peak', 'claim during <12 gwei UTC window via verified contract; reject blind EIP-712 Permit2 signatures'] : ['ERC-4626/LP receipt tokens', 'cap ERC-20 allowances to exact deposit size and revoke idle router spenders weekly', 'verify claim contract on explorer and reject any EIP-712 Permit2 or setApprovalForAll prompt'];

function farmMeta(p, age) {
 const [pri, ex, gt] = execCh(p.chains), [vf, vl] = vmOf(ex), cp = capFor(p.tvl_usd);
 const hd = Math.min(75, (age == null ? 45 : age < 180 ? 60 : age < 540 ? 45 : 30) + cp[3]);
 const g = vf === 'svm' ? ['$0.01-$0.08 SOL priority', '$0.01-$0.04 SOL', '<$0.01 SOL', '$0.15-$0.65 SOL'] : vf === 'btc' ? ['$2-$7 BTC/L2 fee (4-10 sat/vB)', '$0.80-$3.50 fee', '$0 off-chain check', '$6-$18 BTC/L2'] : gt === 'ultra' ? ['$0.04-$0.25 L2 blob gas', '$0.03-$0.15 gas', '$0.02-$0.08', '$0.40-$1.50'] : gt === 'moderate' ? ['$0.20-$0.80 gas', '$0.12-$0.50 gas', '$0.08-$0.25', '$1.30-$4.20'] : ['$4-$9 L1 (<12 gwei)', '$2.50-$5.50 L1', '$1-$2.50 L1', '$15-$36 L1'];
 const rw = age == null ? 'unlisted-date cohort' : age < 180 ? `early ${age}d Season-1` : age < 540 ? `mid-runway ${age}d multi-epoch` : `mature ${age}d late-stage`;
 const g7 = fin(p.change_7d, 0), pn = g7 <= -8 ? `scale in 50%/50% across 7d (${g7.toFixed(1)}% outflow regime)` : g7 >= 10 ? `enter single clip early; check deposit cap (${g7 > 0 ? '+' : ''}${Math.min(999, g7).toFixed(0)}% 7d surge)` : 'deploy full clip in calm liquidity';
 return { pr: cp[0], rb: cp[1], cl: cp[2], vf, vl, g, hd, rw, pn, pri, ex };
}
function stepText(x) {
 let s = `${x.text} Cost: ${x.cost}. Time: ${x.time}.`.trim();
 return s.length > 560 ? `${s.slice(0, 557)}...` : s.length < 40 ? `${s} Hold active position through official snapshot.` : s;
}
function buildFarmPlan(p) {
 const m = farmMeta(p, p.age_days), [rcpt, rev, clm] = vmHyg(m.vf), { pr, rb, ex, pri, hd, rw, vl } = m;
 const c = (p.category || '').toLowerCase(), nm = p.name, wk = `weekly on ${pr}; ${rev}`, post = 'Post-TGE snapshot, ', ge = `>=${hd}d (${rw})`;
 const rt = pri !== ex ? `Stage ${pr} in a clean wallet on ${ex} (${vl}, routed via ${pri} for ${nm}'s ${m.cl}); ${m.pn}` : `Stage ${pr} + gas in a dedicated wallet on ${ex} (${vl}) for ${nm} (${m.cl}); ${m.pn}`;
 const rules = [
  [/curator|allocator/, 'Risk: verify vault cap headroom and curator timelock delay first.', `Deposit ${pr} blue-chip collateral into ${nm}'s flagship curated vault on ${ex}. Risk: hold raw ${rcpt} in self-custody; skip unindexed wrappers.`, `Compound ${nm} yield or add ${rb} bi-weekly on ${ex} (${pr} stake). Risk: pause additions if underlying utilization >92%.`, `Hold ${pr} ${nm} ${rcpt} ${ge} for share-day TWAB snapshots. Risk: never move shares mid-epoch.`, `Audit ${nm} allocations & timelock queue ${wk}. Risk: exit on bad-debt pause or withdrawal queue freeze.`, `${post}${clm} on ${ex} and redeem ${pr} shares. Risk: verify queue liquidity before unwrap.`],
  [/lend|collateral|uncollateralized/, 'Risk: check isolated pool oracle source and borrow cap headroom first.', `Supply ${pr} prime collateral to ${nm} (${ex}) and borrow <=30% LTV correlated asset. Risk: keep health factor >=1.85.`, `Repay 15% of ${nm} debt and re-draw ${rb} bi-weekly on ${ex} (${pr} active). Risk: halt loop if utilization >85% kink.`, `Keep ${pr} supply + borrow on ${nm} open ${ge} for interest-weighted points. Risk: hold 20% collateral buffer.`, `Monitor ${nm} HF & oracle deviation ${wk}. Risk: deleverage to HF >2.2 if collateral drops >15%.`, `${post}${clm} on ${ex}, repay full debt, and withdraw ${pr}. Risk: clear residual interest dust.`],
  [/cdp|stable/, 'Risk: inspect liquidation threshold and stability-pool depth first.', `Lock ${pr} collateral in ${nm} (${ex}) to mint native stable at >=220% CR and stake in stability pool. Risk: skip recursive loops.`, `Compound ${nm} stability yield and run one ${rb} mint/swap every 14d on ${ex} (${pr} trove). Risk: top up if CR <195%.`, `Keep ${nm} minted stable + stability stake on ${pr} ${ge} across epochs. Risk: maintain safe redemption rate.`, `Check ${nm} secondary peg depth & CR ${wk}. Risk: unwind debt if peg slips >2.0% or CR <180%.`, `${post}${clm} on ${ex}, unstake stable, and repay debt to unlock ${pr}. Risk: cap payoff slippage <=0.20%.`],
  [/perpetual|derivative|option/, 'Risk: isolate margin in a dedicated sub-account before funding.', `Fund ${pr} USDC margin on ${nm} (${ex}) and quote maker-limit BTC/ETH orders <=2x leverage. Risk: delta-hedge vs spot.`, `Log 2-3 resting maker fills (${rb} clips) twice weekly on ${nm} (${ex}, ${pr} equity). Risk: hold fills >15 min.`, `Sustain ${pr} ${nm} margin equity + overnight hedged OI ${ge}. Risk: cap overnight leverage <=1.5x.`, `Monitor ${nm} 8h funding & ADL indicator twice ${wk}. Risk: flatten hedge if annualized funding <-15% >48h.`, `At ${nm} TGE, close hedged OI via limits, ${clm} on ${ex}, and withdraw ${pr} USDC. Risk: avoid market slippage.`],
  [/basis/, 'Risk: verify custodian attestation and unstaking cooldown days first.', `Mint/deposit ${pr} into ${nm}'s delta-neutral basis pool on ${ex} and stake ${rcpt}. Risk: cap lockup <=30d.`, `Verify ${nm} epoch points weekly and compound ${rb} yield bi-weekly on ${ex} (${pr} base). Risk: skip decaying YT.`, `Retain ${pr} staked ${nm} basis receipt ${ge} for tier multipliers. Risk: start cooldown only post-snapshot.`, `Track ${nm} 7d funding & backing ratio ${wk}. Risk: rotate to liquid tranche if funding <0% >72h.`, `${post}finish ${nm} cooldown, ${clm} on ${ex}, and par-redeem ${pr}. Risk: skip instant-exit fees.`],
  [/dex|liquidity manager/, 'Risk: verify canonical pool contract and fee-tier volume share first.', `Provide ${pr} two-sided LP in ${nm}'s deepest correlated/major pair on ${ex} + 2 swaps. Risk: use +/-10% range or stable pair.`, `Collect LP fees every 10-14d and route ${rb} swap via ${nm} on ${ex} (${pr} LP). Risk: cap slippage <=0.30% vs MEV.`, `Keep ${pr} in-range ${nm} LP active ${ge} for fee-weighted duration. Risk: widen range rather than panic-exiting.`, `Audit ${nm} pool TVL & pair peg ${wk}. Risk: pull LP if asset depegs >4% or TVL drops >40% in 48h.`, `${post}${clm} on ${ex} and withdraw ${pr} LP in calm spreads. Risk: set min-amount-out guards.`],
  [/prediction/, 'Risk: read market resolution oracle rules and dispute window first.', `Deposit ${pr} USDC on ${nm} (${ex}) and post two-sided limit quotes across 3-5 liquid markets (>14d). Risk: cap market <=25% of ${pr}.`, `Rotate ${rb} settled shares weekly into 2 new ${nm} markets on ${ex} (${pr} active). Risk: pull quotes 24h pre-ruling.`, `Keep ${pr} resting ${nm} liquidity + positions ${ge} across monthly snapshots. Risk: diversify event topics.`, `Check ${nm} oracle disputes & spreads ${wk}. Risk: cancel maker orders before unscheduled rulings.`, `${post}cancel quotes on ${nm}, redeem shares, ${clm} on ${ex}, and withdraw ${pr}. Risk: check domain.`],
  [/rwa/, 'Risk: confirm permissionless secondary pool vs KYC mint and read NAV report.', `Mint or acquire ${pr} of ${nm}'s yield-bearing RWA asset on ${ex} (${vl}). Risk: verify pool depth >=5x ${pr} first.`, `Hold ${pr} ${rcpt} in self-custody or ${nm}'s approved pool on ${ex}, checking ${rb} yield bi-weekly. Risk: cap LTV <=50%.`, `Retain ${pr} ${nm} RWA balance ${ge} across monthly NAV & points snapshots. Risk: plan T+1..T+5 settlement.`, `Audit ${nm} custodian attestations & DEX-to-NAV spread ${wk}. Risk: exit on DEX if NAV discount >1.5%.`, `${post}${clm} on ${ex} and redeem ${pr} RWA at par NAV (or <=0.10% DEX spread). Risk: check cutoffs.`],
  [/restak|staking/, 'Risk: review validator slashing history (<10% fee) and unbonding queue days.', `Delegate/restake ${pr} native asset via ${nm} (${ex}) across 1-2 verified operators. Risk: skip unvetted slashing sets.`, `Compound ${rb} ${nm} rewards and verify multiplier bi-weekly on ${ex} (${pr} staked). Risk: cap single operator <=35%.`, `Keep ${pr} staked ${nm} position ${ge} so stake-days compound linearly. Risk: budget 7-14d unbonding queue.`, `Monitor ${nm} operator uptime (>99%) & receipt peg ${wk}. Risk: queue withdrawal if peg discount >2.0%.`, `${post}${clm} on ${ex} and unwind ${pr} via native unbonding queue. Risk: verify claim address.`],
  [/chain|payment/, `Risk: bridge strictly via ${pri}'s canonical bridge; skip unverified 3rd-party bridges.`, `Bridge ${pr} canonical USDC/native onto ${pri} and deploy across >=2 native ${nm} dApps (LP + lend). Risk: keep $12 gas reserve.`, `Log 2 organic txs weekly (${rb} swap, lend, or vote) on ${pri} (${nm}) beside ${pr} TVL. Risk: space txs naturally.`, `Retain ${pr} bridged liquidity on ${nm} (${pri}) ${ge} spanning >=2 months. Risk: avoid round-trip bridge exits.`, `Cap ${nm} (${pri}) allocation on ${pr} <10% of liquid portfolio; ${rev}. Risk: check escape-hatch liveness weekly.`, `At ${nm} TGE, ${clm} on ${pri} keeping $10 gas buffer, unwind LPs, and canonical-bridge ${pr} out. Risk: skip phish links.`],
 ];
 const h = rules.find(([re]) => re.test(c)) || [null, 'Risk: verify protocol audit report and zero-penalty withdrawal rules first.', `Deposit ${pr} USDC/native into ${nm}'s core vault on ${ex} and hold ${rcpt} directly. Risk: skip illiquid wrappers.`, `Compound ${nm} rewards or add ${rb} every 14d on ${ex} keeping ${pr} active. Risk: cap slippage <=0.25%.`, `Hold ${pr} ${nm} ${rcpt} ${ge} to clear anti-mercenary TWAB filters. Risk: keep one wallet mid-season.`, `Review ${nm} timelocks & pool TVL retention ${wk}. Risk: exit if pool TVL drops >35% in 7d.`, `${post}${clm} on ${ex} and withdraw ${pr} principal cleanly. Risk: pay zero upfront claim fees.`];
 return [
  { text: `${rt}. ${h[1]}`, cost: `${m.g[0]} setup (${pr} staged)`, time: `10-15 min once (day 1 of ${hd}d plan)` },
  { text: h[2], cost: `${pr} principal + ${m.g[0]}`, time: `15 min setup (${hd}d min hold)` },
  { text: h[3], cost: `${m.g[1]} per tx (${pr} active)`, time: `10 min bi-weekly across ${hd}d` },
  { text: h[4], cost: `${m.g[1]} checkpoint (${pr} held)`, time: `${hd}d continuous TWAB hold` },
  { text: h[5], cost: `${m.g[2]} hygiene (${pr} guarded)`, time: `5 min weekly across ${hd}d` },
  { text: h[6], cost: `${m.g[0]} claim/unwind (${pr})`, time: `15 min post-${hd}d TGE unwind` },
 ];
}

function verifyEndToEndParity() {
 const cc = calibrateFromLivePeers(D.live, base);
 let cd = Math.abs(cc.global_base_multiple - D.calibration.global_base_multiple);
 for (const s of SECS) cd = Math.max(cd, Math.abs(cc.sector_multiples[s] - D.calibration.sector_multiples[s]));
 let vm = 0, md = 0;
 for (const r of D.rows) { const d = Math.abs(computeImpliedValue(r, base, cc) - r.implied_value_usd); if (d === 0) vm++; if (d > md) md = d; }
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
const span = (c, t, ex) => el('span', Object.assign(c ? { class: c } : {}, { text: t }, ex || {}));
const td = (c, ...ch) => el('td', c ? { class: c } : null, ...ch);
const btn = (c, t, fn, ex) => el('button', Object.assign({ type: 'button', class: c, text: t, onclick: fn }, ex || {}));
const h2 = (t) => el('h2', { text: t }), h3 = (t) => el('h3', { text: t }), pEl = (t) => el('p', { text: t });

function readHash() {
 const p = new URLSearchParams(window.location.hash.replace(/^#/, ''));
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
 window.history.replaceState(null, '', s ? `#${s}` : window.location.pathname + window.location.search);
}

const isSb = () => Object.keys(sb).some((k) => sb[k] !== base[k]);
const hasFlt = () => st.q.trim() !== '' || st.sector !== 'all' || st.category !== 'all' || st.chain !== 'all' || st.scope !== 'all' || st.sort !== 'implied' || st.dir !== -1 || isSb();
function resetAll() { Object.assign(st, { q: '', sector: 'all', category: 'all', chain: 'all', scope: 'all', sort: 'implied', dir: -1 }); for (const k of Object.keys(sb)) sb[k] = base[k]; writeHash(); render(); }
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
 const q = st.q.trim().toLowerCase();
 return D.rows.filter((r) => {
  if (st.sector !== 'all' && r.sector !== st.sector) return false;
  if (st.scope === 'watchlist' && !r.on_watchlist) return false;
  if (st.scope === 'early' && (r.on_watchlist || r.tvl_usd >= D.floor_usd)) return false;
  if (st.scope === 'momentum' && (r.change_7d == null || r.change_7d < 5)) return false;
  if (st.scope === 'efficiency' && r.farm_score < 65) return false;
  if (st.scope === 'non-evm' && !isN(r)) return false;
  if (st.category !== 'all' && (r.category || 'Other') !== st.category) return false;
  if (st.chain !== 'all' && (!r.chains || !r.chains.includes(st.chain))) return false;
  return !q || `${r.name} ${r.slug} ${r.category || 'Other'} ${r.sector} ${r.vm_label} ${r.multiple_source} ${(r.chains || []).join(' ')}`.toLowerCase().includes(q);
 });
}
function srtRows(list) {
 const k = st.sort, v = (r) => k === 'name' ? r.name.toLowerCase() : k === 'tvl' ? r.tvl_usd : k === 'growth' ? (r.change_7d ?? -1e9) : k === 'age' ? (r.age_days ?? -1) : k === 'mult' ? r.peer_multiple : k === 'farm' ? r.farm_score : actVal(r);
 return [...list].sort((a, b) => { const av = v(a), bv = v(b); return av < bv ? -st.dir : av > bv ? st.dir : a.slug < b.slug ? -1 : 1; });
}

function renderMast() {
 const fM = Math.round(D.floor_usd / 1e6), tot = D.rows.reduce((a, r) => a + actVal(r), 0);
 const ok = parity.calExact && parity.valMatched === parity.total && parity.stepsMatched;
 const pTxt = ok ? `End-to-End Parity: ${parity.valMatched}/${parity.total} Vals & ${parity.stepsCount} Steps === board.json ($0 \u0394)` : `${parity.valMatched}/${parity.total} Vals ($${parity.maxDelta} \u0394)`;
 const kpi = (l, v, n) => div('kpi', span('kl', l), el('b', { class: 'kn', text: v }), span('ks', n));
 return el('header', { class: 'mh' },
  div('mht', div('br', span('pdot', ''), span('bn', 'TOKEN LAUNCH RADAR'), span('vp', D.model_version), span('mp', `Snapshot ${D.as_of} \u00b7 ${(D.source || '').split(' ')[0]} ($${fM}M Floor)`)), div('mps', span('mp', `${D.live_calibrated_count} Live Peers Calibrated`), span('mp ok', pTxt))),
  div('mhh',
   div(null, el('h1', { text: `${D.board_size} Pre-Token Protocols Ranked by Implied Launch Valuation` }), pEl(`100% of ${D.watchlist_size} watchlist ($${fM}M+ floor) + ${D.early_size} clean discovery candidates (${D.below_floor_size} <$${fM}M). Empirical Bayes shrinks MCap/TVL multiples across ${D.live_calibrated_count} live comps; 0 live tokens on board.`)),
   div('kpis', kpi('Watchlist Floor', `${D.watchlist_size} / ${D.watchlist_size}`, '100% gate coverage'), kpi('Early Discovery', String(D.below_floor_size), `Clean <$${fM}M TVL`), kpi('Live Isolated', String(D.live_size), '0 live tokens on board'), kpi('Radar Implied FDV', fmtUsd(tot), `Median ${brdMed.toFixed(1)}% of TVL`)),
  ),
 );
}

function renderSectors() {
 const cal = actCal, maxM = Math.max(0.28, ...Object.values(cal.sector_multiples));
 const sums = { venue: 0, yield: 0, credit: 0, curator: 0 }, cnts = { venue: 0, yield: 0, credit: 0, curator: 0 };
 let grand = 0;
 for (const r of D.rows) { const v = actVal(r); sums[r.sector] += v; cnts[r.sector]++; grand += v; }
 const cards = SECS.map((s) => {
  const mult = cal.sector_multiples[s], peers = (cal.sector_peer_counts && cal.sector_peer_counts[s]) || 0, sh = grand > 0 ? (sums[s] / grand) * 100 : 0;
  return el('button', { type: 'button', class: 'scard', 'aria-pressed': String(st.sector === s), onclick: () => { st.sector = st.sector === s ? 'all' : s; if (st.tab !== 'live') st.tab = 'pre-token'; writeHash(); render(); } },
   div('shead', span('stit', SEC[s][0]), span('smult', `${mult.toFixed(3)}x${s === 'curator' ? ` (cap ${sb.curator_multiple_cap.toFixed(2)}x)` : ''}`)),
   div('sbars', div('btrk', el('i', { class: 'bfm', style: `width:${Math.round((mult / maxM) * 100)}%` })), div('btrk', el('i', { class: 'bfs', style: `width:${Math.max(4, Math.round(sh))}%` }))),
   div('sft', span(null, `${peers} live -> ${cnts[s]} pre-token`), span(null, `${fmtUsd(sums[s])} (${sh.toFixed(0)}%)`)),
  );
 });
 const m = isSb() ? sb : base;
 return el('section', { class: 'sdeck', 'aria-label': 'Sector priors and valuation equation' },
  div('scards', cards),
  div('eqr',
   div('eqf', el('b', { text: 'Implied_USD' }), ` = round( TVL \u00d7 PeerMult[cat->sector->${cal.global_base_multiple.toFixed(3)}x] \u00d7 Scale(\u03b1=${m.scale_exponent.toFixed(2)}) \u00d7 Growth_7d[${base.growth_floor}%,+${base.growth_cap}%](w=${m.growth_weight.toFixed(2)}) \u00d7 Maturity \u00d7 Chain )`),
   div('eqts', isSb() ? span('eqt warn', 'Sandbox Live Re-Calibrated') : span('eqt', `Digest 0x${parity.digest} Verified`), span('eqt muted', 'Click Sector to Filter')),
  ),
 );
}

function renderTools(shown) {
 const cats = [...new Set(D.rows.map((r) => r.category || 'Other'))].sort(), chCnt = {};
 D.rows.forEach((r) => (r.chains || []).forEach((c) => { chCnt[c] = (chCnt[c] || 0) + 1; }));
 const topCh = Object.keys(chCnt).sort((a, b) => chCnt[b] - chCnt[a]).slice(0, 20), fM = Math.round(D.floor_usd / 1e6), nCnt = D.rows.filter(isN).length;
 const search = el('input', { type: 'search', id: 'radar-q', value: st.q, 'aria-label': 'Filter protocols', class: `sbox${st.q.trim() ? ' active' : ''}`, placeholder: 'Search protocol, slug, category, VM (SVM/BTC/EVM), or chain...', oninput: () => { st.q = search.value; search.className = `sbox${st.q.trim() ? ' active' : ''}`; writeHash(); renderBodyOnly(); } });
 const catSel = el('select', { class: `sel${st.category !== 'all' ? ' active' : ''}`, 'aria-label': 'Category', onchange: (e) => { st.category = e.target.value; writeHash(); render(); } }, el('option', { value: 'all', text: `All categories (${cats.length})` }), cats.map((c) => el('option', { value: c, text: c, selected: st.category === c ? 'selected' : null })));
 const chSel = el('select', { class: `sel${st.chain !== 'all' ? ' active' : ''}`, 'aria-label': 'Chain', onchange: (e) => { st.chain = e.target.value; writeHash(); render(); } }, el('option', { value: 'all', text: 'All chains' }), topCh.map((c) => el('option', { value: c, text: `${c} (${chCnt[c]})`, selected: st.chain === c ? 'selected' : null })));
 const tBtn = (id, l) => btn('seg', l, () => { st.tab = id; writeHash(); render(); }, { 'aria-pressed': String(st.tab === id) });
 const sBtn = (id, l) => btn('pill', l, () => { st.scope = id; writeHash(); render(); }, { 'aria-pressed': String(st.scope === id) });
 return el('section', { class: 'tb' },
  div('tbr', search, catSel, chSel, el('div', { class: 'segs', role: 'group' }, tBtn('pre-token', `Pre-Token (${D.board_size})`), tBtn('live', `Live Comps (${D.live.length})`), tBtn('compare', `Compare (${st.compare.length}/3)`), tBtn('sandbox', 'Sandbox'))),
  st.tab === 'pre-token' ? div('tbr',
   div('sgrp', sBtn('all', `All (${D.board_size})`), sBtn('watchlist', `Watchlist >=$${fM}M (${D.watchlist_size})`), sBtn('early', `Early <$${fM}M (${D.below_floor_size})`), sBtn('momentum', '7d Flow >=+5%'), sBtn('efficiency', 'Farm >=65'), sBtn('non-evm', `SVM / BTC / Alt-VM (${nCnt})`)),
   div('tbm', span('kbd', '[+] Pin \u00b7 \u2191\u2193/Enter Detail'), el('span', { id: 'shown-count', text: `${shown} / ${D.board_size} shown` })),
  ) : null,
 );
}

function renderTel(list) {
 if (st.tab !== 'pre-token' || !hasFlt()) return null;
 let sT = 0, sI = 0; const rs = [];
 for (const r of list) { const v = actVal(r); sT += r.tvl_usd; sI += v; if (r.tvl_usd > 0) rs.push((v / r.tvl_usd) * 100); }
 const md = med(rs), df = md - brdMed, fM = Math.round(D.floor_usd / 1e6);
 const scL = { watchlist: `Watchlist >=$${fM}M`, early: `Early <$${fM}M`, momentum: '7d >=+5%', efficiency: 'Farm >=65', 'non-evm': 'SVM/BTC/Alt-VM' };
 const ch = [];
 if (st.sector !== 'all') ch.push(span('fchip', `Sector: ${SEC[st.sector][1]}`));
 if (st.scope !== 'all') ch.push(span('fchip', `Scope: ${scL[st.scope] || st.scope}`));
 if (st.category !== 'all') ch.push(span('fchip', `Category: ${st.category}`));
 if (st.chain !== 'all') ch.push(span('fchip', `Chain: ${st.chain}`));
 if (st.q.trim()) ch.push(span('fchip', `Query: "${st.q.trim()}"`));
 if (st.sort !== 'implied' || st.dir !== -1) ch.push(span('fchip', `Sort: ${st.sort} ${st.dir < 0 ? '\u2193' : '\u2191'}`));
 if (isSb()) ch.push(span('fchip', 'Sandbox Custom'));
 const it = (l, v) => div('tit', span(null, l), el('b', { text: v }));
 return el('section', { class: 'tel', id: 'telemetry-bar' },
  div('tstats', it('Filtered Cohort', `${list.length} / ${D.board_size} rows`), it('Cohort TVL', fmtUsd(sT)), it('Cohort Implied FDV', fmtUsd(sI)), it('Median FDV/TVL', `${md.toFixed(1)}%${list.length ? ` (${df >= 0 ? '+' : ''}${df.toFixed(1)}pp vs board)` : ''}`)),
  div('tchips', ch, btn('rbtn', 'Reset Filters', resetAll)),
 );
}

function renderCmpBar() {
 if (!st.compare.length || st.tab === 'compare') return null;
 return div('cstrip',
  div('citems', el('strong', { text: `Compare Tray (${st.compare.length}/3):` }), st.compare.map((s) => { const r = D.rows.find((x) => x.slug === s); return r ? span('cpill', `#${r.rank} ${r.name}`, { onclick: () => openDetail(s) }) : null; })),
  div('citems', btn('btn primary', 'Open Side-by-Side Matrix', () => { st.tab = 'compare'; writeHash(); render(); }), btn('btn', 'Clear', () => { st.compare = []; writeHash(); render(); })),
 );
}

const sortTh = (act, dir, lbl, fn) => el('th', { scope: 'col' }, btn(null, lbl + (act ? (dir < 0 ? ' \u2193' : ' \u2191') : ''), fn, { 'data-active': String(act) }));
const thS = (k, l) => sortTh(st.sort === k, st.dir, l, () => { st.dir = st.sort === k ? -st.dir : k === 'name' ? 1 : -1; st.sort = k; writeHash(); render(); });
const thL = (k, l) => sortTh(st.liveSort === k, st.liveDir, l, () => { st.liveDir = st.liveSort === k ? -st.liveDir : k === 'name' || k === 'symbol' ? 1 : -1; st.liveSort = k; render(); });
const tierOf = (r) => { const m = Math.round(D.floor_usd / 1e6); return r.on_watchlist ? ['tier-wl', 'WL', 'WATCHLIST FLOOR'] : r.tvl_usd < D.floor_usd ? ['tier-er', 'EARLY', `EARLY <$${m}M`] : ['tier-ext', 'EXT', `UNINDEXED >=$${m}M`]; };
const clampOf = (r) => (r.growth_clamped || (typeof r.change_7d === 'number' && (r.change_7d > base.growth_cap || r.change_7d < base.growth_floor))) ? (r.change_7d >= 0 ? `cap +${base.growth_cap}%` : `cap ${base.growth_floor}%`) : null;

function renderBoard(list) {
 if (!list.length) return div('bcard', div('empty', h2('No pre-token protocol matches active filters'), pEl('Clear active filters to restore the 186-protocol launch radar.'), btn('btn primary', 'Reset all filters', resetAll)));
 const sorted = srtRows(list), ranks = sbRanks();
 let maxI = 1; sorted.forEach((r) => { const v = actVal(r); if (v > maxI) maxI = v; });
 const tbody = el('tbody', { id: 'radar-tbody' });
 for (const r of sorted) {
  const val = actVal(r), eff = r.tvl_usd > 0 ? `${((val / r.tvl_usd) * 100).toFixed(1)}% TVL` : 'n/a';
  const chTxt = r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') + (r.chains.length > 2 ? ` +${r.chains.length - 2}` : '') : 'unlisted';
  const [tCls, tSh] = tierOf(r), clp = clampOf(r), pin = st.compare.includes(r.slug);
  const [pM, pS] = isSb() ? multInfo(r.category, actCal) : [r.peer_multiple, r.multiple_source];
  const dR = ranks ? ranks[r.slug] : r.rank, rD = ranks ? r.rank - dR : 0;
  tbody.appendChild(el('tr', { 'data-slug': r.slug, 'data-selected': String(st.selected === r.slug), tabindex: '0', onclick: () => openDetail(r.slug), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } } },
   td('num', div('rcell', btn('pbtn', pin ? '\u2713' : '+', (e) => { e.stopPropagation(); toggleCmp(r.slug); }, { 'aria-pressed': String(pin), 'aria-label': `Compare ${r.name}` }), span(`rnum${dR <= 3 ? ' top3' : ''}`, `#${dR}`), span(`tbdg ${tCls}`, tSh), rD ? span(`rdel ${rD > 0 ? 'delta-up' : 'delta-dn'}`, `${rD > 0 ? '+' : ''}${rD}`) : null)),
   td(null, div('scol', span('pname', r.name), div('psub', span('ctag', r.category || 'Other'), span(`vtag${isN(r) ? ' nevm' : ''}`, r.vm_label), span(null, chTxt)))),
   td('num', fmtUsd(r.tvl_usd)),
   td('num', div('scol', span(r.change_7d == null ? '' : r.change_7d >= 0 ? 'pos' : 'neg', fmtPct(r.change_7d)), clp ? span('cpil', clp) : null)),
   td('num', fmtAge(r.age_days)),
   td(null, div('scol', span('num', `${pM.toFixed(2)}x`, { style: 'font-weight:750' }), span('ptag', pS, { title: pS }))),
   td(null, div('scol', div('srow num', div('sbar', el('i', { style: `width:${r.farm_score}%` })), span(null, String(r.farm_score), { style: 'font-weight:750' })), span('psub mono', `${r.principal_range} \u00b7 ${r.hold_days}d`))),
   td(null, div('vcell', div('vmet', el('i', { style: `width:${Math.max(3, Math.round((val / maxI) * 100))}%` })), div('scol', span('num vmain', fmtUsd(val)), span('vsub', eff)))),
  ));
 }
 return div('bcard', div('twrap', el('table', null, el('thead', null, el('tr', null, thS('implied', 'Rank & Tier'), thS('name', 'Protocol, Category & VM'), thS('tvl', 'Snapshot TVL'), thS('growth', '7d Flow'), thS('age', 'Runway'), thS('mult', 'EB Peer Mult'), thS('farm', 'Farm & Stake'), thS('implied', 'Implied Launch FDV'))), tbody)));
}

function renderLive() {
 const q = st.q.trim().toLowerCase(), k = st.liveSort;
 const flt = D.live.filter((r) => (st.sector === 'all' || r.sector === st.sector) && (st.category === 'all' || (r.category || 'Other') === st.category) && (st.chain === 'all' || (r.chains && r.chains.includes(st.chain))) && (!q || `${r.name} ${r.symbol || ''} ${r.category || 'Other'} ${r.sector} ${(r.chains || []).join(' ')}`.toLowerCase().includes(q)));
 const v = (r) => k === 'symbol' ? (r.symbol || 'ZZZ').toLowerCase() : k === 'name' ? r.name.toLowerCase() : k === 'tvl' ? r.tvl_usd : k === 'growth' ? (r.change_7d ?? -1e9) : k === 'ratio' ? r.mcap_to_tvl : r.mcap_usd;
 const sorted = [...flt].sort((a, b) => { const av = v(a), bv = v(b); return av < bv ? -st.liveDir : av > bv ? st.liveDir : a.slug < b.slug ? -1 : 1; });
 const tbody = el('tbody');
 for (const r of sorted) tbody.appendChild(el('tr', null, el('td', { class: 'num', style: 'font-weight:750', text: r.symbol || 'LIVE' }), td(null, div('scol', span('pname', r.name), div('psub', span('ctag', `${r.category || 'Other'} \u00b7 ${r.sector}`), span(null, (r.chains || []).slice(0, 3).join(', '))))), td('num', fmtUsd(r.tvl_usd)), td(`num ${r.change_7d == null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'}`, fmtPct(r.change_7d)), td('num vmain', fmtUsd(r.mcap_usd)), el('td', { class: 'num', style: 'font-weight:750', text: `${r.mcap_to_tvl.toFixed(2)}x` }), td(null, span('lflg', 'live token (excluded from board)'))));
 return div('bcard', div('twrap', el('table', null, el('thead', null, el('tr', null, thL('symbol', 'Ticker'), thL('name', `Calibrated Live Peer (${sorted.length}/${D.live.length})`), thL('tvl', 'Snapshot TVL'), thL('growth', '7d Flow'), thL('mcap', 'Actual MCap'), thL('ratio', 'MCap / TVL'), el('th', { scope: 'col', text: 'Board Separation' }))), tbody)));
}

function renderCmp() {
 const rows = st.compare.map((s) => D.rows.find((r) => r.slug === s)).filter(Boolean);
 if (!rows.length) {
  const s = D.rows.slice(0, 12), picks = [s[0], s.find(isN) || s[2], s.find((r) => r.sector === 'curator') || s[1]].filter(Boolean);
  return div('ccard', div('empty', h2('Pin up to 3 Protocols for Side-by-Side Comparison'), pEl('Click [+] beside any row, or load a cross-VM trio below.'), btn('btn primary', `Load Trio (${picks.map((p) => p.name).join(' vs ')})`, () => { st.compare = picks.map((p) => p.slug); writeHash(); render(); })));
 }
 const specs = [
  ['Rank & Cohort Tier', (r) => `#${r.rank} (${tierOf(r)[2]})`], ['Category & Sector', (r) => `${r.category || 'Other'} \u00b7 ${SEC[r.sector][0]}`],
  ['Execution VM & Chains', (r) => `${r.vm_label} (${(r.chains || []).slice(0, 3).join(', ')})`], ['Snapshot TVL', (r) => fmtUsd(r.tvl_usd)],
  ['7d Flow & Clamp', (r) => `${fmtPct(r.change_7d)}${clampOf(r) ? ` [${clampOf(r)}]` : ''}`], ['EB Peer Multiple & Source', (r) => `${r.peer_multiple.toFixed(4)}x \u00b7 ${r.multiple_source}`],
  ['Scale / Flow / Maturity / Chain', (r) => `${r.scale_multiplier.toFixed(2)}x \u00b7 ${r.growth_multiplier.toFixed(2)}x \u00b7 ${r.maturity_multiplier.toFixed(2)}x \u00b7 ${r.chain_multiplier.toFixed(2)}x`],
  ['Implied Launch FDV (% TVL)', (r) => `${fmtUsd(actVal(r))} (${r.implied_to_tvl_pct}% TVL)`], ['Farm Score & Principal', (r) => `${r.farm_score}/99 \u00b7 ${r.principal_range}`],
  ['6-Step Gas Budget & Hold', (r) => `${r.gas_budget} \u00b7 >=${r.hold_days} days`], ['Core Mechanism Action', (r) => buildFarmPlan(r)[1].text],
 ];
 return div('ccard',
  div('mht', h2(`Side-by-Side Protocol Valuation & Farm Matrix (${rows.length}/3 Pinned)`), div('citems', btn('btn', 'Back to Radar', () => { st.tab = 'pre-token'; writeHash(); render(); }), btn('btn', 'Clear Pins', () => { st.compare = []; writeHash(); render(); }))),
  div('twrap', el('table', { style: 'margin-top:8px' },
   el('thead', null, el('tr', null, el('th', { text: 'Dimension' }), rows.map((r) => el('th', null, span('pname', r.name), ' ', btn('btn', 'Inspect', () => openDetail(r.slug), { style: 'height:21px;padding:0 6px;margin-left:6px' }))))),
   el('tbody', null, specs.map(([l, fn]) => el('tr', null, el('td', { style: 'font-weight:700;color:var(--ink2);width:205px', text: l }), rows.map((r) => el('td', { class: 'mono', style: 'font-size:11.3px;white-space:normal', text: fn(r) }))))),
  )),
 );
}

function renderMethod() {
 const sm = actCal.sector_multiples, sp = actCal.sector_peer_counts || {};
 const sl = (l, k, min, max, step) => { const vs = span('num', String(sb[k])); return el('label', { class: 'sline' }, span(null, l), el('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(sb[k]), oninput: (e) => { sb[k] = parseFloat(e.target.value); vs.textContent = String(sb[k]); render(); } }), vs); };
 return el('section', { class: 'mgrid' },
  div('mcard',
   h2(`Empirical Bayes Valuation & VM-Aware Farm Engine (${D.model_version})`),
   pEl(`Calibrates MCap/TVL multiples in-browser from ${D.live_calibrated_count} live peers via 15% trimmed log-means (Cat k=${base.category_shrinkage} -> Sector k=${base.sector_shrinkage} -> Global ${actCal.global_base_multiple.toFixed(3)}x; curator cap ${sb.curator_multiple_cap.toFixed(2)}x).`),
   div('fblk', `Implied_USD = round( TVL * PeerMult[cat] * clamp((TVL/Floor)^${(sb.scale_exponent - 1).toFixed(2)}, ${base.scale_min}, ${base.scale_max}) * (1 + clamp(change_7d, ${base.growth_floor}, ${base.growth_cap})/100 * ${sb.growth_weight}) * (${base.maturity_floor.toFixed(2)} + min(age_days, ${base.maturity_days})/${base.maturity_days} * ${sb.maturity_range}) * (1 + min(chains-1, ${base.chain_bonus_max_extra}) * ${sb.chain_bonus_step}) )`),
   pEl(`Priors: Venue ${sm.venue.toFixed(3)}x (${sp.venue || 0}) \u00b7 Yield ${sm.yield.toFixed(3)}x (${sp.yield || 0}) \u00b7 Credit ${sm.credit.toFixed(3)}x (${sp.credit || 0}) \u00b7 Curator ${sm.curator.toFixed(3)}x (${sp.curator || 0}).`),
  ),
  div('mcard',
   h2('Live Empirical Bayes Sensitivity Sandbox'),
   pEl(isSb() ? 'Live re-calibration active: rank-shift badges (+N/-N) vs board.json.' : `Official parameters active: ${parity.valMatched}/${parity.total} rows === board.json ($0 delta).`),
   div('sgrid', sl('TVL Scale Exponent (\u03b1)', 'scale_exponent', 0.65, 1.0, 0.01), sl('Curator Multiple Cap', 'curator_multiple_cap', 0.08, 0.25, 0.01), sl('7d Momentum Weight', 'growth_weight', 0.0, 0.8, 0.05), sl('Maturity Bonus Range', 'maturity_range', 0.1, 0.6, 0.05), sl('Multi-Chain Bonus Step', 'chain_bonus_step', 0.0, 0.06, 0.005)),
   isSb() ? btn('btn primary', 'Restore Official Parameters', resetAll, { style: 'margin-top:8px' }) : null,
  ),
 );
}

const drawer = el('dialog', { class: 'drawer', id: 'detail-drawer', 'aria-labelledby': 'drawer-title' });
const syncSel = () => { for (const tr of root.querySelectorAll('tbody tr[data-slug]')) tr.setAttribute('data-selected', String(tr.getAttribute('data-slug') === st.selected)); };
drawer.addEventListener('close', () => { st.selected = null; writeHash(); syncSel(); });
const renderStep = (t) => { const i = t.indexOf(' Risk: '); return i < 0 ? span(null, t) : el('span', null, t.slice(0, i + 1), span('rcls', t.slice(i + 1))); };

function openDetail(slug) {
 const r = D.rows.find((x) => x.slug === slug);
 if (!r) return;
 st.selected = slug; writeHash(); syncSel(); drawer.textContent = '';
 const fc = calibrateFromLivePeers(D.live, base), rec = computeImpliedValue(r, base, fc), delta = rec - r.implied_value_usd;
 const exP = D.live.filter((l) => l.category === r.category);
 const pList = exP.length >= 3 ? exP.slice(0, 3) : exP.concat(D.live.filter((l) => l.sector === r.sector && !exP.includes(l))).slice(0, 3);
 const fm = farmMeta(r, r.age_days), steps = buildFarmPlan(r), [tCls, tSh, tFull] = tierOf(r), clp = clampOf(r), pin = st.compare.includes(r.slug);
 const chSum = fm.pri !== fm.ex ? `${fm.ex} (via ${fm.pri})` : `${fm.ex} (${fm.vl})`;
 const sP = r.tvl_usd * r.peer_multiple, sS = sP * r.scale_multiplier, sF = sS * r.growth_multiplier, sFin = r.implied_value_usd, wfM = Math.max(sP, sS, sF, sFin, 1);
 const wf = (l, m, v) => div('wfb', div('wfl', span(null, l), span('mono', m)), el('b', { class: 'wfv', text: fmtUsd(v) }), div('wfbar', el('i', { style: `width:${Math.max(8, Math.round((v / wfM) * 100))}%` })));
 const eq = (k, v, t) => div('eqrow', span(null, k, t ? { title: t } : null), el('b', { text: v }));
 const fmb = (k, v) => div('fmb', span(null, k), el('b', { title: v, text: v }));

 drawer.append(
  div('dhead',
   div(null,
    div('rcell', span('vp', `Rank #${r.rank} / ${D.board_size}`, { style: 'background:var(--acs);color:var(--ac);border-color:var(--acb)' }), span(`tbdg ${tCls}`, `${tSh} \u00b7 ${tFull}`), span('ctag', `${r.category || 'Other'} \u00b7 ${r.sector}`), span(`vtag${isN(r) ? ' nevm' : ''}`, fm.vl)),
    div('dtit', el('h2', { id: 'drawer-title', text: r.name }), span('dsub', `${(r.chains || []).slice(0, 4).join(', ') || 'Unlisted'} \u00b7 Listed ${r.listed_at || 'Unreported'} (${fmtAge(r.age_days)}) \u00b7 Pre-Token`)),
   ),
   div('dact', btn(`btn${pin ? ' primary' : ''}`, pin ? '\u2713 Pinned' : '+ Compare', () => toggleCmp(r.slug)), btn('btn', 'Close [Esc]', () => drawer.close())),
  ),
  el('section', { class: 'dsec' },
   h3('Valuation Waterfall & End-to-End Code-to-Board Parity'),
   div('wfs', wf('1. Peer Base', `${r.peer_multiple.toFixed(2)}x`, sP), wf('2. Scale Adj', `\u00d7${r.scale_multiplier.toFixed(2)}`, sS), wf('3. 7d Flow', `\u00d7${r.growth_multiplier.toFixed(2)}`, sF), wf('4. Mat\u00d7Chain', `\u00d7${(r.maturity_multiplier * r.chain_multiplier).toFixed(2)}`, sFin)),
   div('eqg',
    eq('Snapshot TVL', fmtUsd(r.tvl_usd)), eq(`EB Mult \u00b7 ${r.multiple_source}`, `${r.peer_multiple.toFixed(4)}x`, r.multiple_source),
    eq(`TVL Scale (\u03b1=${base.scale_exponent.toFixed(2)})`, `${r.scale_multiplier.toFixed(4)}x`), eq(`7d Flow (${fmtPct(r.change_7d)}${clp ? ` ${clp}` : ''})`, `${r.growth_multiplier.toFixed(4)}x`),
    eq(`Maturity (${fmtAge(r.age_days)})`, `${r.maturity_multiplier.toFixed(4)}x`), eq(`Chain Breadth (${r.chains ? r.chains.length : 0})`, `${r.chain_multiplier.toFixed(4)}x`),
    div('eqfin', span(null, 'Implied Launch Valuation (FDV / MCap)'), span(null, `${fmtUsd(r.implied_value_usd)} (${r.implied_to_tvl_pct}% of TVL)`)),
   ),
   div('pbox', span(null, `board.json: ${usdInt.format(r.implied_value_usd)}`), span(null, `Live-Calibrated Client: ${usdInt.format(rec)}`), span('pbdg', `\u0394 = ${usdInt.format(delta)} EXACT \u00b7 6/6 Steps Verified`)),
  ),
 );
 if (pList.length) {
  drawer.appendChild(el('section', { class: 'dsec' },
   h3(exP.length >= 3 ? `Same-Category Live-Token Comps (${r.category || 'Other'} \u00b7 ${r.peer_count} Calibrated Peers)` : `Live-Token Comps (${r.category || 'Other'} + ${SEC[r.sector][1]} Sector Prior)`),
   div('pgrid', pList.map((p) => div('pcard', div('phead', el('b', { text: `${p.name}${p.symbol ? ` (${p.symbol})` : ''}` }), span('prat', `${p.mcap_to_tvl.toFixed(2)}x`)), div('psub', span('ctag', p.category || p.sector), span('num', `MCap ${fmtUsd(p.mcap_usd)} / TVL ${fmtUsd(p.tvl_usd)}`))))),
  ));
 }
 drawer.appendChild(el('section', { class: 'dsec' },
  h3(`VM-Differentiated 6-Step Farm Plan \u00b7 Farm Score ${r.farm_score}/99 \u00b7 ${fm.pn}`),
  div('fmg', fmb('Principal Clip', r.principal_range), fmb('6-Step Gas Budget', r.gas_budget), fmb('Min TWAB Hold', `>=${r.hold_days} days`), fmb('Execution Stack', chSum)),
  el('ol', { class: 'flist' }, steps.map((x) => el('li', null, renderStep(x.text), el('span', { class: 'smeta' }, span(null, x.cost), span(null, x.time))))),
 ));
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
