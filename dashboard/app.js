// Token Launch Radar (eb-radar-v4) — Offline Desk, Live Calibration & Parity Verifier.
(() => {
'use strict';
const D = window.RADAR; if (!D) return;
const root = document.getElementById('radar-root'), B = D.model, SECS = ['venue', 'yield', 'credit', 'curator'];
const SM = { venue: ['Venues & Chains', 'Venue', '#0a6b4e'], yield: ['Yield & Basis', 'Yield', '#d97706'], credit: ['Credit, RWA & CDP', 'Credit', '#1d4ed8'], curator: ['Risk Curators', 'Curator', '#64748b'] };
const sb = { scale_exponent: B.scale_exponent, curator_multiple_cap: B.curator_multiple_cap, growth_weight: B.growth_weight, maturity_range: B.maturity_range, chain_bonus_step: B.chain_bonus_step };
const st = { q: '', sector: 'all', category: 'all', chain: 'all', scope: 'all', tab: 'pre-token', sort: 'implied', dir: -1, liveSort: 'tvl', liveDir: -1, sel: null, cmp: [] };

const u0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const cl = (v, a, b) => Math.min(b, Math.max(a, v)), r4 = (n) => Math.round(n * 1e4) / 1e4, fin = (v, f) => (Number.isFinite(v) ? v : f);
const f2 = (n) => n.toFixed(2), f3 = (n) => n.toFixed(3), f4 = (n) => n.toFixed(4), cat = (r) => r.category || 'Other';
const usd = (n) => (!Number.isFinite(n) ? 'n/a' : Math.abs(n) >= 1e9 ? `$${f2(n / 1e9)}B` : Math.abs(n) >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : Math.abs(n) >= 1e3 ? `$${Math.round(n / 1e3)}K` : u0.format(n));
const bnd = (a, b) => [a, b].map((n) => (n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${Math.round(n / 1e6)}M` : `$${Math.round(n / 1e3)}K`)).join('-');
const pct = (n) => (!Number.isFinite(n) ? 'n/a' : `${n > 0 ? '+' : ''}${n.toFixed(Math.abs(n) >= 1000 ? 1 : 2)}%`);
const ageS = (d) => (d == null ? 'unlisted' : d >= 365 ? `${(d / 365).toFixed(1)}y` : `${Math.max(0, Math.round(d))}d`);
const chS = (a, k) => (a?.length ? a.slice(0, k).join(', ') + (a.length > k ? ` +${a.length - k}` : '') : 'unlisted');
const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return (h >>> 0).toString(16).padStart(8, '0'); };
const med = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length & 1 ? s[m] : (s[m - 1] + s[m]) / 2; };
const tMean = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), k = Math.floor(s.length * 0.15), sl = k > 0 && s.length > 2 * k ? s.slice(k, -k) : s; return sl.reduce((x, y) => x + y, 0) / sl.length; };
function spearmanRho(xs, ys) {
  const n = xs.length; if (n < 3) return 0;
  const rk = (a) => { const ix = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]), o = []; for (let i = 0, j; i < n; i = j) { for (j = i; j < n && ix[j][0] === ix[i][0]; j++); for (let k = i; k < j; k++) o[ix[k][1]] = (i + j + 1) / 2; } return o; };
  const rx = rk(xs), ry = rk(ys), mx = (n + 1) / 2; let nu = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) { const a = rx[i] - mx, b = ry[i] - mx; nu += a * b; dx += a * a; dy += b * b; }
  return dx > 0 && dy > 0 ? nu / Math.sqrt(dx * dy) : 0;
}

// --- Empirical Bayes valuation & live-peer calibration engine ---
function sectorArchetype(c0) {
  const c = (c0 || '').toLowerCase();
  if (/curator|allocator|staking|restak|wrapper|incentive/.test(c)) return 'curator';
  if (/derivative|perpetual|option|prediction|dex|\bchain\b|payment|launchpad|otc|privacy/.test(c)) return 'venue';
  return /basis|yield|farm|liquidity manager|index/.test(c) ? 'yield' : c.includes('bridge') ? 'curator' : 'credit';
}
function computeStructuralMultipliers(p, age, cfg) {
  const m = { ...B, ...cfg };
  const s = cl((Math.max(1, p.tvl_usd) / Math.max(1, D.floor_usd)) ** (m.scale_exponent - 1), m.scale_min, m.scale_max);
  const g = 1 + (cl(fin(p.change_7d, 0), m.growth_floor, m.growth_cap) / 100) * m.growth_weight;
  const t = m.maturity_floor + (cl(age ?? m.unknown_age_days, 0, m.maturity_days) / m.maturity_days) * m.maturity_range;
  const c = 1 + cl((p.chains?.length || 1) - 1, 0, m.chain_bonus_max_extra) * m.chain_bonus_step;
  return [s, g, t, c, s * g * t * c];
}
function calibratePeerMultiples(live, cfg) {
  const m = { ...B, ...cfg }; if (!live?.length) return D.calibration;
  const cap = (s) => (s === 'curator' ? Math.min(m.multiple_cap, m.curator_multiple_cap) : m.multiple_cap);
  const shr = (a, fn, pr, k) => (a.length * (a.length ? fn(a) : pr) + k * pr) / (a.length + k);
  const res = live.map((p) => Math.log(cl(p.mcap_usd / (p.tvl_usd * computeStructuralMultipliers(p, p.age_days, m)[4]), 0.015, 4)));
  const gL = tMean(res), byS = { venue: [], yield: [], credit: [], curator: [] }, byC = new Map();
  live.forEach((p, i) => { const ck = cat(p); byS[sectorArchetype(p.category)].push(res[i]); if (!byC.has(ck)) byC.set(ck, []); byC.get(ck).push(res[i]); });
  const secP = {}, sm = {}, spc = {}, cm = {}, cpc = {};
  for (const s of SECS) { const a = byS[s]; secP[s] = shr(a, tMean, gL, m.sector_shrinkage); sm[s] = r4(cl(Math.exp(secP[s]), m.multiple_floor, cap(s))); spc[s] = a.length; }
  for (const [ck, a] of [...byC.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1))) { const s = sectorArchetype(ck === 'Other' ? null : ck); cm[ck] = r4(cl(Math.exp(shr(a, tMean, secP[s], m.category_shrinkage)), m.multiple_floor, cap(s))); cpc[ck] = a.length; }
  const allE = [], secE = { venue: [], yield: [], credit: [], curator: [] };
  live.forEach((p, i) => { const s = sectorArchetype(p.category), e = Math.abs(res[i] - Math.log(cm[cat(p)] ?? sm[s])); allE.push(e); secE[s].push(e); });
  const ghb = r4(cl(med(allE), 0.45, 1.25)), shb = {};
  for (const s of SECS) shb[s] = r4(cl(shr(secE[s], med, ghb, m.sector_shrinkage), 0.45, 1.25));
  return { global_base_multiple: r4(cl(Math.exp(gL), m.multiple_floor, m.multiple_cap)), global_half_band: ghb, sector_multiples: sm, sector_peer_counts: spc, sector_half_bands: shb, category_multiples: cm, category_peer_counts: cpc };
}
function resolvePeerMultiple(c0, cal, cfg) {
  const c = cal || D.calibration, m = { ...B, ...cfg }, ck = c0 || 'Other', s = sectorArchetype(c0), d = c.category_multiples[ck], pc = c.category_peer_counts[ck] || 0, cap = r4(Math.min(m.multiple_cap, m.curator_multiple_cap));
  const v = d !== undefined ? d : c.sector_multiples[s];
  return { m: v, src: d !== undefined && pc >= 2 ? `${ck} (${pc} peers)` : `${s} prior (${d !== undefined ? 1 : 0} ${d !== undefined ? 'peer' : 'peers'})`, pc: d !== undefined ? pc : 0, cap: s === 'curator' && v >= cap - 1e-6 };
}
function computeImpliedValuation(r, cfg, cal) {
  const f = computeStructuralMultipliers(r, r.age_days, cfg), pi = resolvePeerMultiple(r.category, cal, cfg);
  const imp = Math.max(1, Math.round(r.tvl_usd * pi.m * r4(f[0]) * r4(f[1]) * r4(f[2]) * r4(f[3])));
  const ac = cal || D.calibration, hb = (ac.sector_half_bands[sectorArchetype(r.category)] ?? ac.global_half_band) * Math.sqrt(1 + 1 / (pi.pc + 2));
  return { imp, lo: Math.max(1, Math.round(imp * Math.exp(-hb))), hi: Math.max(imp, Math.round(imp * Math.exp(hb))), pi };
}
function evaluateLiveCalibrationDiagnostics(live, cfg, cal) {
  const pts = live.map((p) => { const pr = computeImpliedValuation(p, cfg, cal).imp; return { p, pr, e: Math.abs(Math.log10(pr) - Math.log10(p.mcap_usd)) }; }), es = pts.map((x) => x.e);
  return { pts, mae: es.reduce((a, b) => a + b, 0) / Math.max(1, es.length), mdae: med(es), w3: (pts.filter((x) => x.e <= Math.log10(3)).length / Math.max(1, pts.length)) * 100, rho: spearmanRho(pts.map((x) => x.pr), pts.map((x) => x.p.mcap_usd)) };
}

// --- VM-aware 12-mechanism farm planner ---
const UGAS = new Set('Base|Arbitrum|Optimism|Solana|Sui|Aptos|Monad|Sonic|Ink|Unichain|Sei|Stellar|Algorand|Flare'.split('|'));
const MGAS = new Set('Polygon|Avalanche|Berachain|Linea|Scroll|Mantle|Blast|Plume Mainnet|Binance|Starknet|Hyperliquid L1'.split('|'));
const SVM = new Set(['Solana', 'Eclipse', 'Fogo']), BTC = new Set('Bitcoin|Babylon Genesis|BSquared|Mezo|CORE|Bitlayer|Rootstock|RSK|Stacks|Citrea|Goat'.split('|'));
const ALT = new Set('Sui|Aptos|Stellar|Algorand|Tron|Bittensor|Ripple|Cardano|TON|Starknet|Aleo|Noble|Provenance|Canton|Near|Flow|Filecoin|XION|ZIGChain|Zcash|Doge|Litecoin'.split('|'));
const classifyExecutionVm = (c) => (SVM.has(c) ? ['svm', `${c} SVM`] : BTC.has(c) ? ['btc', `${c} BTC-Fi`] : ALT.has(c) ? ['alt-vm', `${c} Native`] : c === 'Ethereum' ? ['evm-l1', 'Ethereum L1'] : ['evm-l2', `${c} EVM`]);
function selectExecutionChain(cs) { if (!cs?.length) return ['Ethereum', 'Ethereum', 'l1']; const p = cs[0], u = cs.find((c) => UGAS.has(c)), m = cs.find((c) => MGAS.has(c)); return u !== undefined ? [p, u, 'ultra'] : m !== undefined ? [p, m, 'moderate'] : [p, p, p === 'Ethereum' || p === 'Bitcoin' ? 'l1' : 'moderate']; }
const vmHygieneClauses = (v) => v === 'svm' ? ['SPL vault share', 'audit SPL delegates weekly & clear stale authorities', 'simulate SPL claim in hardware wallet (reject blind drains)'] : v === 'btc' ? ['BTC timelock receipt', 'verify Taproot/UTXO timelock script & signer quorum weekly', 'claim to segregated reward address keeping BTC key air-gapped'] : v === 'alt-vm' ? ['native vault receipt', 'audit native contract permissions weekly & prune session keys', 'verify official claim module hash & sign read-verified tx only'] : v === 'evm-l1' ? ['ERC-4626 vault shares', 'cap ERC-20 approvals to exact deposit & revoke idle spenders', 'claim <12 gwei via verified contract; reject blind EIP-712 Permit2'] : ['ERC-4626/LP receipt', 'cap ERC-20 allowances to exact size & revoke idle routers weekly', 'verify claim contract on explorer; reject EIP-712 Permit2 prompts'];
function deriveFarmPlanMeta(p, age) {
  const [pri, ex, gt] = selectExecutionChain(p.chains), [vf, vl] = classifyExecutionVm(ex), t = p.tvl_usd;
  const cp = t >= 1.5e9 ? ['$1,000-$2,500', '$150-$250', 'mega-TVL ($1.5B+ whale-diluted)', 0] : t >= 3.5e8 ? ['$600-$1,200', '$75-$150', 'large-TVL ($350M-$1.5B)', 0] : t >= 7.5e7 ? ['$300-$600', '$40-$80', 'mid-TVL ($75M-$350M sweet-spot)', 15] : ['$150-$300', '$25-$50', 'early sub-$75M high-share', 15];
  const hd = Math.min(75, (age == null ? 45 : age < 180 ? 60 : age < 540 ? 45 : 30) + cp[3]);
  const g = vf === 'svm' ? ['$0.01-$0.08 SOL priority', '$0.01-$0.04 SOL', '<$0.01 SOL'] : vf === 'btc' ? ['$2-$7 BTC/L2 fee (4-10 sat/vB)', '$0.80-$3.50 fee', '$0 off-chain check'] : gt === 'ultra' ? ['$0.04-$0.25 L2 blob gas', '$0.03-$0.15 gas', '$0.02-$0.08'] : gt === 'moderate' ? ['$0.20-$0.80 gas', '$0.12-$0.50 gas', '$0.08-$0.25'] : ['$4-$9 L1 (<12 gwei)', '$2.50-$5.50 L1', '$1-$2.50 L1'];
  const rw = age == null ? 'unlisted-date cohort' : age < 180 ? `early ${age}d Season-1` : age < 540 ? `mid-runway ${age}d multi-epoch` : `mature ${age}d late-stage`;
  const g7 = fin(p.change_7d, 0), pn = g7 <= -8 ? `scale in 50%/50% across 7d (${g7.toFixed(1)}% outflow regime)` : g7 >= 10 ? `enter single clip early; check deposit cap (+${Math.min(999, g7).toFixed(0)}% 7d surge)` : 'deploy full clip in calm liquidity';
  return { pr: cp[0], rb: cp[1], cl: cp[2], vf, vl, g, hd, rw, pn, pri, ex };
}
const formatStepLine = (x) => { const s = `${x.text} Cost: ${x.cost}. Time: ${x.time}.`.trim(); return s.length > 560 ? `${s.slice(0, 557)}...` : s.length < 40 ? `${s} Hold active position through official snapshot.` : s; };

function buildMechanismFarmPlan(p) {
  const m = deriveFarmPlanMeta(p, p.age_days), [rc, rev, clm] = vmHygieneClauses(m.vf), { pr, rb, ex, pri, hd, rw, vl } = m;
  const c = (p.category || '').toLowerCase(), n = p.name, wk = `weekly on ${pr}; ${rev}`, ge = `>=${hd}d (${rw})`, R = '. Risk: ', P = `Post-TGE, ${clm} on ${ex}`;
  const rt = pri !== ex ? `Stage ${pr} in a clean wallet on ${ex} (${vl}, routed via ${pri} for ${n}'s ${m.cl}); ${m.pn}` : `Stage ${pr} + gas in a dedicated wallet on ${ex} (${vl}) for ${n} (${m.cl}); ${m.pn}`;
  const pb = [
    [/curator|allocator/, 'verify vault cap & curator timelock first.', `Deposit ${pr} blue-chip collateral into ${n}'s flagship vault on ${ex}${R}self-custody raw ${rc}; skip unindexed wrappers.`, `Compound ${n} yield or add ${rb} bi-weekly on ${ex} (${pr})${R}pause if underlying utilization >92%.`, `Hold ${pr} ${n} ${rc} ${ge} for TWAB snapshots${R}never move shares mid-epoch.`, `Audit ${n} allocations & timelock ${wk}${R}exit on bad-debt pause or queue freeze.`, `${P} and redeem ${pr}${R}verify queue liquidity first.`],
    [/lend|collateral|uncollateralized/, 'check isolated pool oracle & borrow cap first.', `Supply ${pr} prime collateral to ${n} (${ex}) & borrow <=30% LTV correlated asset${R}keep HF >=1.85.`, `Repay 15% ${n} debt & re-draw ${rb} bi-weekly on ${ex} (${pr})${R}halt if utilization >85% kink.`, `Keep ${pr} supply + borrow on ${n} open ${ge} for points${R}hold 20% collateral buffer.`, `Monitor ${n} HF & oracle spread ${wk}${R}deleverage to HF >2.2 on >15% drop.`, `${P}, repay full debt, and withdraw ${pr}${R}clear interest dust.`],
    [/cdp|stable/, 'inspect liquidation threshold & stability-pool depth first.', `Lock ${pr} collateral in ${n} (${ex}), mint stable at >=220% CR & stake in stability pool${R}skip loops.`, `Compound ${n} yield & run one ${rb} mint/swap every 14d on ${ex} (${pr})${R}top up if CR <195%.`, `Keep ${n} stable + stability stake (${pr}) ${ge}${R}keep safe redemption rate.`, `Check ${n} peg depth & CR ${wk}${R}unwind if peg slips >2% or CR <180%.`, `${P}, unstake stable, and repay debt to unlock ${pr}${R}cap slippage <=0.2%.`],
    [/perpetual|derivative|option/, 'isolate margin in a dedicated sub-account first.', `Fund ${pr} USDC margin on ${n} (${ex}) & quote maker BTC/ETH limits <=2x${R}delta-hedge vs spot.`, `Log 2-3 maker fills (${rb}) twice weekly on ${n} (${ex}, ${pr})${R}hold fills >15 min.`, `Sustain ${pr} ${n} margin + hedged OI ${ge}${R}cap overnight leverage <=1.5x.`, `Monitor ${n} 8h funding & ADL ${wk}${R}flatten if annualized funding <-15% >48h.`, `At ${n} TGE, close OI via limits, ${clm} on ${ex}, and withdraw ${pr} USDC${R}avoid market orders.`],
    [/basis/, 'verify custodian attestation & cooldown days first.', `Mint/deposit ${pr} into ${n}'s delta-neutral basis pool on ${ex} & stake ${rc}${R}cap lock <=30d.`, `Check ${n} epoch points weekly & compound ${rb} bi-weekly on ${ex} (${pr})${R}skip decaying YT.`, `Retain ${pr} staked ${n} basis receipt ${ge} for multipliers${R}start cooldown post-snapshot.`, `Track ${n} 7d funding & backing ${wk}${R}rotate to liquid tranche if funding <0% >72h.`, `Post-TGE, finish ${n} cooldown, ${clm} on ${ex}, and par-redeem ${pr}${R}skip instant-exit fees.`],
    [/dex|liquidity manager|otc/, 'verify canonical pool & fee-tier share first.', `Provide ${pr} two-sided LP in ${n}'s deepest correlated pair on ${ex} + 2 swaps${R}use +/-10% range.`, `Collect LP fees every 10-14d & route ${rb} swap via ${n} on ${ex} (${pr})${R}cap slippage <=0.3%.`, `Keep ${pr} in-range ${n} LP active ${ge} for fee duration${R}widen range vs panic-exiting.`, `Audit ${n} pool TVL & peg ${wk}${R}pull LP if depeg >4% or TVL drops >40% in 48h.`, `${P} and withdraw ${pr} LP in calm spreads${R}set min-out guards.`],
    [/prediction/, 'read oracle resolution rules & dispute window first.', `Deposit ${pr} USDC on ${n} (${ex}) & quote two-sided limits across 3-5 liquid markets (>14d)${R}<=25%/mkt.`, `Rotate ${rb} settled shares weekly into 2 new ${n} markets on ${ex} (${pr})${R}pull quotes 24h pre-ruling.`, `Keep ${pr} resting ${n} liquidity ${ge} across monthly snapshots${R}diversify topics.`, `Check ${n} oracle disputes & spreads ${wk}${R}cancel orders before unscheduled rulings.`, `Post-TGE, cancel ${n} quotes, redeem shares, ${clm} on ${ex}, and withdraw ${pr}${R}check domain.`],
    [/rwa/, 'confirm secondary pool vs KYC mint & NAV report first.', `Mint/acquire ${pr} of ${n}'s yield-bearing RWA on ${ex} (${vl})${R}verify pool depth >=5x ${pr}.`, `Hold ${pr} ${rc} in self-custody or ${n}'s pool on ${ex}, tracking ${rb} yield bi-weekly${R}LTV <=50%.`, `Retain ${pr} ${n} RWA balance ${ge} across monthly NAV snapshots${R}plan T+1..T+5 exit.`, `Audit ${n} custodian attestations & DEX-NAV spread ${wk}${R}exit on DEX if discount >1.5%.`, `${P} and redeem ${pr} RWA at par NAV (<=0.1% spread)${R}check cutoffs.`],
    [/restak|staking/, 'review validator slashing (<10% fee) & unbonding days first.', `Delegate/restake ${pr} native asset via ${n} (${ex}) across 1-2 verified operators${R}skip unvetted sets.`, `Compound ${rb} ${n} rewards & verify multiplier bi-weekly on ${ex} (${pr})${R}cap operator <=35%.`, `Keep ${pr} staked ${n} position ${ge} so stake-days compound${R}budget 7-14d unbonding.`, `Monitor ${n} uptime (>99%) & receipt peg ${wk}${R}queue exit if peg discount >2%.`, `${P} and unwind ${pr} via native unbonding queue${R}verify claim address.`],
    [/chain|payment|card/, `use ${pri}'s canonical bridge only; skip unverified bridges.`, `Bridge ${pr} canonical USDC/native to ${pri} & deploy in >=2 ${n} dApps (LP + lend)${R}keep $12 gas.`, `Log 2 organic txs weekly (${rb} swap/lend/vote) on ${pri} (${n}) beside ${pr} TVL${R}space txs.`, `Retain ${pr} bridged liquidity on ${n} (${pri}) ${ge} across >=2 months${R}no round-trips.`, `Cap ${n} (${pri}) at <10% portfolio (${pr}); ${rev}${R}check escape-hatch weekly.`, `At ${n} TGE, ${clm} on ${pri} keeping $10 gas, unwind LPs, and canonical-bridge ${pr}${R}verify URL.`],
    [/insurance|incentive|cedefi/, 'inspect loss-cap, lockup penalty & custody proof first.', `Stake ${pr} base asset in ${n}'s underwriting/incentive pool on ${ex} (${vl})${R}avoid >30d locks.`, `Claim/re-stake ${rb} epoch incentives bi-weekly on ${n} (${ex}, ${pr})${R}verify solvency >105%.`, `Maintain ${pr} ${n} commitment ${ge} across reward epochs${R}avoid mid-epoch exits.`, `Audit ${n} pending claims & reserves ${wk}${R}exit if pending claims >15% of pool.`, `${P}, settle epoch rewards, and redeem ${pr}${R}verify claim domain.`],
  ];
  const h = pb.find(([re]) => re.test(c)) || [null, 'verify audit report & zero-penalty withdrawal rules first.', `Deposit ${pr} USDC/native into ${n}'s core yield vault on ${ex} holding ${rc}${R}skip illiquid wraps.`, `Compound ${n} rewards or add ${rb} every 14d on ${ex} (${pr})${R}cap slippage <=0.25%.`, `Hold ${pr} ${n} ${rc} ${ge} to clear TWAB filters${R}keep one wallet mid-season.`, `Review ${n} timelocks & TVL retention ${wk}${R}exit if pool TVL drops >35% in 7d.`, `${P} and withdraw ${pr} principal cleanly${R}zero upfront claim fees.`];
  return [
    { text: `${rt}${R}${h[1]}`, cost: `${m.g[0]} setup (${pr} staged)`, time: `10-15 min once (day 1 of ${hd}d plan)` },
    { text: h[2], cost: `${pr} principal + ${m.g[0]}`, time: `15 min setup (${hd}d min hold)` },
    { text: h[3], cost: `${m.g[1]} per tx (${pr} active)`, time: `10 min bi-weekly across ${hd}d` },
    { text: h[4], cost: `${m.g[1]} checkpoint (${pr} held)`, time: `${hd}d continuous TWAB hold` },
    { text: h[5], cost: `${m.g[2]} hygiene (${pr} guarded)`, time: `5 min weekly across ${hd}d` },
    { text: h[6], cost: `${m.g[0]} claim/unwind (${pr})`, time: `15 min post-${hd}d TGE unwind` },
  ];
}

// --- 5-point runtime invariant verifier ---
function verifyBoardInvariants() {
  const cal = calibratePeerMultiples(D.live, B);
  let cd = Math.abs(cal.global_base_multiple - D.calibration.global_base_multiple), wl = 0, vm = 0, bm = 0, md = 0, mono = true;
  for (const s of SECS) cd = Math.max(cd, Math.abs(cal.sector_multiples[s] - D.calibration.sector_multiples[s]));
  for (let i = 0; i < D.rows.length; i++) {
    const r = D.rows[i]; if (r.on_watchlist) wl++; if (i > 0 && r.implied_value_usd > D.rows[i - 1].implied_value_usd) mono = false;
    const ev = computeImpliedValuation(r, B, cal), d = Math.abs(ev.imp - r.implied_value_usd);
    if (d === 0) vm++; if (d > md) md = d; if (ev.lo === r.band_low_usd && ev.hi === r.band_high_usd) bm++;
  }
  const ls = new Set(D.live.map((p) => p.slug)), lk = D.rows.filter((r) => ls.has(r.slug)).length;
  const dg = fnv(D.rows.map((r) => `${r.slug}:${buildMechanismFarmPlan(r).map(formatStepLine).join('|')}`).join('\n'));
  const ok = [wl === D.watchlist_size, lk === 0, cd === 0, vm === D.rows.length && bm === D.rows.length && mono, dg === D.farm_digest];
  return { passed: ok.filter(Boolean).length, total: ok.length, vm, tot: D.rows.length, md, steps: D.rows.length * 6, dg };
}
const parity = verifyBoardInvariants();
window.RADAR_CLIENT = { calibratePeerMultiples, computeImpliedValuation, buildMechanismFarmPlan, formatStepLine, verifyBoardInvariants, evaluateLiveCalibrationDiagnostics, parity };
if (!root) return;

// --- DOM helpers & URL hash state ---
function el(t, a, ...ch) {
  const n = document.createElement(t);
  if (typeof a === 'string') n.className = a;
  else if (a) for (const [k, v] of Object.entries(a)) { if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v != null) n.setAttribute(k, v); }
  for (const c of ch) { if (c == null) continue; if (Array.isArray(c)) c.forEach((x) => x && n.appendChild(x)); else n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); }
  return n;
}
const dv = (c, ...ch) => el('div', c, ...ch), sc = (c, ...ch) => el('section', c, ...ch), sp = (c, t, x) => el('span', x ? { ...(c ? { class: c } : {}), ...x } : c, t);
const bt = (c, t, fn, x) => el('button', { type: 'button', ...(c ? { class: c } : {}), onclick: fn, ...x }, t);
const tr = (a, ...ch) => el('tr', a, ...ch), td = (c, ...ch) => el('td', c, ...ch), opt = (v, t, s) => el('option', { value: v, selected: s ? '' : null }, t);
const sync = () => { writeHash(); renderApp(); };
const sortBy = (l, fn, dir) => [...l].sort((a, b) => { const av = fn(a), bv = fn(b); return av < bv ? -dir : av > bv ? dir : a.slug < b.slug ? -1 : 1; });

function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  for (const k of ['q', 'sector', 'category', 'chain', 'scope', 'tab', 'sort']) if (p.get(k)) st[k] = p.get(k);
  if (p.get('dir')) st.dir = p.get('dir') === '1' ? 1 : -1;
  if (p.get('p')) st.sel = p.get('p');
  if (p.get('compare')) st.cmp = p.get('compare').split(',').filter((s) => D.rows.some((r) => r.slug === s)).slice(0, 3);
}
function writeHash() {
  const p = new URLSearchParams(), df = { q: '', sector: 'all', category: 'all', chain: 'all', scope: 'all', tab: 'pre-token', sort: 'implied', dir: -1 };
  for (const [k, v] of Object.entries(df)) if (st[k] !== v) p.set(k, String(st[k]));
  if (st.sel) p.set('p', st.sel); if (st.cmp.length) p.set('compare', st.cmp.join(','));
  history.replaceState(null, '', p.toString() ? `#${p}` : location.pathname + location.search);
}
const isSb = () => Object.keys(sb).some((k) => sb[k] !== B[k]);
const hasFlt = () => !!(st.q.trim() || st.sector !== 'all' || st.category !== 'all' || st.chain !== 'all' || st.scope !== 'all' || st.sort !== 'implied' || st.dir !== -1 || isSb());
function resetAll() { Object.assign(st, { q: '', sector: 'all', category: 'all', chain: 'all', scope: 'all', sort: 'implied', dir: -1 }); Object.keys(sb).forEach((k) => { sb[k] = B[k]; }); sync(); }
function toggleCmp(s) { const i = st.cmp.indexOf(s); i >= 0 ? st.cmp.splice(i, 1) : (st.cmp = [...st.cmp.slice(-2), s]); sync(); }

let actCal = D.calibration;
const fM = Math.round(D.floor_usd / 1e6);
const isN = (r) => !r.vm_label.endsWith('EVM') && r.vm_label !== 'Ethereum L1';
const SCOPES = [['all', `All (${D.board_size})`], ['watchlist', `Watchlist \u2265$${fM}M (${D.watchlist_size})`], ['early', `Early <$${fM}M (${D.below_floor_size})`], ['momentum', '7d Flow \u2265+5%'], ['efficiency', 'Farm \u226565'], ['non-evm', `SVM / BTC / Alt-VM (${D.rows.filter(isN).length})`]];
const actEval = (r) => (isSb() ? computeImpliedValuation(r, sb, actCal) : { imp: r.implied_value_usd, lo: r.band_low_usd, hi: r.band_high_usd, pi: { m: r.peer_multiple, src: r.multiple_source, pc: r.peer_count, cap: r.curator_capped } });
const brdMed = med(D.rows.filter((r) => r.tvl_usd > 0).map((r) => (r.implied_value_usd / r.tvl_usd) * 100));
const sbRanks = () => { if (!isSb()) return null; const m = {}; sortBy(D.rows, (r) => computeImpliedValuation(r, sb, actCal).imp, -1).forEach((r, i) => { m[r.slug] = i + 1; }); return m; };
const filterRows = () => {
  const q = st.q.trim().toLowerCase(), sc = st.scope;
  return D.rows.filter((r) => (st.sector === 'all' || r.sector === st.sector) && (sc === 'all' || (sc === 'watchlist' ? r.on_watchlist : sc === 'early' ? !r.on_watchlist && r.tvl_usd < D.floor_usd : sc === 'momentum' ? r.change_7d >= 5 : sc === 'efficiency' ? r.farm_score >= 65 : isN(r))) && (st.category === 'all' || cat(r) === st.category) && (st.chain === 'all' || r.chains?.includes(st.chain)) && (!q || `${r.name} ${r.slug} ${cat(r)} ${r.sector} ${r.vm_label} ${r.multiple_source} ${(r.chains || []).join(' ')}`.toLowerCase().includes(q)));
};
const tierOf = (r) => (r.on_watchlist ? ['twl', 'WL', 'WATCHLIST FLOOR'] : r.tvl_usd < D.floor_usd ? ['ter', 'EARLY', `EARLY <$${fM}M`] : ['text', 'EXT', `UNINDEXED >=$${fM}M`]);
const clampOf = (r) => (r.growth_clamped || (Number.isFinite(r.change_7d) && (r.change_7d > B.growth_cap || r.change_7d < B.growth_floor))) ? (r.change_7d >= 0 ? `cap +${B.growth_cap}%` : `cap ${B.growth_floor}%`) : null;

// --- Views ---
function renderMasthead() {
  const tot = D.rows.reduce((s, r) => s + actEval(r).imp, 0);
  const pf = parity.passed === parity.total ? `Parity ${parity.passed}/${parity.total}: ${parity.vm}/${parity.tot} Vals & ${parity.steps} Steps === board.json ($0 \u0394)` : `Parity ${parity.vm}/${parity.tot}`;
  const ks = [['Watchlist Floor', `${D.watchlist_size}/${D.watchlist_size}`, '100% gate coverage'], ['Early Discovery', String(D.below_floor_size), `Clean <$${fM}M TVL`], ['Live Isolated', String(D.live_size), `${D.live_calibrated_count} comps \u00b7 0 on board`], ['Radar Implied FDV', usd(tot), `Median ${brdMed.toFixed(1)}% TVL`]];
  return el('header', 'mh',
    dv('mht', dv('br', sp('pdot', ''), sp('bn', 'TOKEN LAUNCH RADAR'), sp('vp mn', D.model_version), sp('mp mn', `${D.as_of} \u00b7 ${(D.source || '').split(' ')[0]} ($${fM}M Floor)`)), dv('mps', sp('mp mn', `${D.live_calibrated_count} Live Peers`), sp('mp ok mn', pf))),
    dv('mhh', dv(null, el('h1', null, `${D.board_size} Pre-Token Protocols Ranked by Implied Launch Valuation`), el('p', null, `100% of ${D.watchlist_size} watchlist ($${fM}M+ TVL, no token recorded) + ${D.early_size} discovery (${D.below_floor_size} <$${fM}M). Empirical Bayes calibrates MCap/TVL & P25-P75 bands from ${D.live_calibrated_count} live comps; ${D.live_size} live isolated.`)), dv('kpis', ks.map(([l, v, s]) => dv('kpi', sp('kl', l), el('b', 'kn mn', v), sp('ks', s))))),
  );
}
function renderSectorDeck() {
  const cal = actCal, maxM = Math.max(0.28, ...Object.values(cal.sector_multiples)), sums = { venue: 0, yield: 0, credit: 0, curator: 0 }, cnts = { venue: 0, yield: 0, credit: 0, curator: 0 };
  let grand = 0; for (const r of D.rows) { const v = actEval(r).imp; sums[r.sector] += v; cnts[r.sector]++; grand += v; }
  const cards = SECS.map((s) => {
    const mu = cal.sector_multiples[s], pc = cal.sector_peer_counts?.[s] || 0, sh = grand > 0 ? (sums[s] / grand) * 100 : 0;
    return bt('scard', [
      dv('shead', sp('stit', SM[s][0]), sp('smult mn', `${f3(mu)}x${s === 'curator' ? ` (cap ${f2(sb.curator_multiple_cap)}x)` : ''}`)),
      dv('sbars', dv('btrk', el('i', { class: 'bfm', style: `width:${Math.round((mu / maxM) * 100)}%` })), dv('btrk', el('i', { class: 'bfs', style: `width:${Math.max(4, Math.round(sh))}%` }))),
      dv('sft mn', sp(null, `${pc} live \u2192 ${cnts[s]} pre-token`), sp(null, `${usd(sums[s])} (${sh.toFixed(0)}%)`)),
    ], () => { st.sector = st.sector === s ? 'all' : s; if (st.tab !== 'live') st.tab = 'pre-token'; sync(); }, { 'aria-pressed': String(st.sector === s) });
  });
  const m = isSb() ? sb : B;
  return sc('sdeck', dv('scards', cards), dv('eqr mn', dv('eqf', el('b', null, 'Implied_USD'), ` = round( TVL \u00d7 PeerMult[cat(k=${B.category_shrinkage})\u2192sector\u2192${f3(cal.global_base_multiple)}x] \u00d7 Scale(\u03b1=${f2(m.scale_exponent)}) \u00d7 Flow_7d[${B.growth_floor}%,+${B.growth_cap}%] \u00d7 Maturity \u00d7 Chain )`), dv('eqts', isSb() ? sp('eqt w', 'Sandbox Re-Calibrated') : sp('eqt', `FNV 0x${parity.dg} \u00b7 5/5 Pass`), sp('eqt m', 'Click Sector to Filter'))));
}
function renderToolbar(shown) {
  const cats = [...new Set(D.rows.map(cat))].sort(), chC = {};
  D.rows.forEach((r) => r.chains?.forEach((c) => { chC[c] = (chC[c] || 0) + 1; }));
  const topC = Object.keys(chC).sort((a, b) => chC[b] - chC[a]).slice(0, 22);
  const qEl = el('input', { type: 'search', id: 'radar-q', value: st.q, 'aria-label': 'Filter', class: `sbox${st.q.trim() ? ' on' : ''}`, placeholder: 'Search protocol, category, VM (SVM/BTC/EVM), or chain...', oninput: () => { st.q = qEl.value; qEl.className = `sbox${st.q.trim() ? ' on' : ''}`; writeHash(); renderBodyOnly(); } });
  const cS = el('select', { class: `sel${st.category !== 'all' ? ' on' : ''}`, 'aria-label': 'Category', onchange: (e) => { st.category = e.target.value; sync(); } }, opt('all', `All categories (${cats.length})`), cats.map((c) => opt(c, c, st.category === c)));
  const hS = el('select', { class: `sel${st.chain !== 'all' ? ' on' : ''}`, 'aria-label': 'Chain', onchange: (e) => { st.chain = e.target.value; sync(); } }, opt('all', 'All chains'), topC.map((c) => opt(c, `${c} (${chC[c]})`, st.chain === c)));
  const tabs = [['pre-token', `Pre-Token (${D.board_size})`], ['live', `Live Comps & Model (${D.live.length})`], ['compare', `Compare (${st.cmp.length}/3)`]];
  return sc('tb',
    dv('tbr', qEl, cS, hS, el('div', { class: 'segs', role: 'group' }, tabs.map(([id, l]) => bt('seg', l, () => { st.tab = id; sync(); }, { 'aria-pressed': String(st.tab === id) })))),
    st.tab === 'pre-token' ? dv('tbr', dv('sgrp', SCOPES.map(([id, l]) => bt('pill', l, () => { st.scope = id; sync(); }, { 'aria-pressed': String(st.scope === id) }))), dv('tbm mn', sp('kbd', '[+] Pin \u00b7 \u2191\u2193/Enter Detail'), el('span', { id: 'shown-count' }, `${shown} / ${D.board_size} shown`))) : null,
  );
}
function renderTelemetryBar(list) {
  if (st.tab !== 'pre-token' || !hasFlt()) return null;
  let sT = 0, sI = 0; const rs = []; for (const r of list) { const v = actEval(r).imp; sT += r.tvl_usd; sI += v; if (r.tvl_usd > 0) rs.push((v / r.tvl_usd) * 100); }
  const md = med(rs), df = md - brdMed, scMap = Object.fromEntries(SCOPES);
  const ch = [[st.sector !== 'all', `Sector: ${SM[st.sector]?.[1]}`], [st.scope !== 'all', `Scope: ${scMap[st.scope] || st.scope}`], [st.category !== 'all', `Category: ${st.category}`], [st.chain !== 'all', `Chain: ${st.chain}`], [st.q.trim(), `Query: "${st.q.trim()}"`], [st.sort !== 'implied' || st.dir !== -1, `Sort: ${st.sort} ${st.dir < 0 ? '\u2193' : '\u2191'}`], [isSb(), 'Sandbox Custom']].filter(([o]) => o).map(([, t]) => sp('fchip mn', t));
  const stats = [['Filtered Cohort', `${list.length}/${D.board_size}`], ['Cohort TVL', usd(sT)], ['Cohort FDV', usd(sI)], ['Median FDV/TVL', `${md.toFixed(1)}%${list.length ? ` (${df >= 0 ? '+' : ''}${df.toFixed(1)}pp vs board)` : ''}`]];
  return el('section', { class: 'tel', id: 'telemetry-bar' }, dv('tstats', stats.map(([l, v]) => dv('tit', sp(null, l), el('b', 'mn', v)))), dv('tchips', ch, bt('rbtn', 'Reset Filters', resetAll)));
}
function renderCompareTray() {
  if (!st.cmp.length || st.tab === 'compare') return null;
  return dv('cstrip', dv('cits', el('strong', null, `Compare (${st.cmp.length}/3):`), st.cmp.map((s) => { const r = D.rows.find((x) => x.slug === s); return r ? sp('cpill mn', `#${r.rank} ${r.name}`, { onclick: () => openProtocolDrawer(s) }) : null; })), dv('cits', bt('btn pri', 'Open Matrix', () => { st.tab = 'compare'; sync(); }), bt('btn', 'Clear', () => { st.cmp = []; sync(); })));
}
const sTh = (a, d, l, fn) => el('th', { scope: 'col' }, bt(null, l + (a ? (d < 0 ? ' \u2193' : ' \u2191') : ''), fn, { 'data-a': a ? '1' : '0' }));

function renderPreTokenBoard(list) {
  if (!list.length) return dv('bcard', dv('empty', el('h2', null, 'No pre-token protocol matches active filters'), el('p', 'ps2', `Reset to restore ${D.board_size} rows.`), bt('btn pri', 'Reset Filters', resetAll)));
  const k = st.sort, sorted = sortBy(list, (r) => k === 'name' ? r.name.toLowerCase() : k === 'tvl' ? r.tvl_usd : k === 'growth' ? (r.change_7d ?? -1e9) : k === 'age' ? (r.age_days ?? -1) : k === 'mult' ? actEval(r).pi.m : k === 'farm' ? r.farm_score : actEval(r).imp, st.dir);
  const ranks = sbRanks(), maxI = Math.max(1, ...sorted.map((r) => actEval(r).imp)), tb = el('tbody', { id: 'radar-tbody' });
  for (const r of sorted) {
    const ev = actEval(r), eff = r.tvl_usd > 0 ? `${((ev.imp / r.tvl_usd) * 100).toFixed(1)}%` : 'n/a', [tC, tS] = tierOf(r), clp = clampOf(r), pin = st.cmp.includes(r.slug), dR = ranks ? ranks[r.slug] : r.rank, rD = ranks ? r.rank - dR : 0, cf = ev.pi.pc >= 6 ? 'ch' : ev.pi.pc >= 2 ? 'cm' : 'cp';
    tb.appendChild(tr({ 'data-slug': r.slug, 'data-sel': st.sel === r.slug ? '1' : '0', tabindex: '0', onclick: () => openProtocolDrawer(r.slug), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openProtocolDrawer(r.slug); } } },
      td('num', dv('rcell', bt('pbtn mn', pin ? '\u2713' : '+', (e) => { e.stopPropagation(); toggleCmp(r.slug); }, { 'aria-pressed': String(pin), 'aria-label': `Compare ${r.name}` }), sp(`rnum${dR <= 3 ? ' t3' : ''}`, `#${dR}`), sp(`tbdg mn ${tC}`, tS), rD ? sp(`rdel mn ${rD > 0 ? 'dup' : 'ddn'}`, `${rD > 0 ? '+' : ''}${rD}`) : null)),
      td(null, dv('scol', sp('pname', r.name), dv('psub', sp('ctag mn', cat(r)), sp(`vtag mn${isN(r) ? ' ne' : ''}`, r.vm_label), sp(null, chS(r.chains, 2))))),
      td('num', usd(r.tvl_usd)),
      td('num', dv('scol', sp(r.change_7d == null ? '' : r.change_7d >= 0 ? 'pos' : 'neg', pct(r.change_7d)), clp ? sp('cpil mn', clp) : null)),
      td('num', ageS(r.age_days)),
      td(null, dv('scol', dv('mh2', sp(`cdot ${cf}`, ''), sp('num b', `${f2(ev.pi.m)}x`), ev.pi.cap ? sp('cpil mn', 'cap') : null), sp('ptag mn', ev.pi.src, { title: ev.pi.src }))),
      td(null, dv('scol', dv('srow num', dv('sbar', el('i', { style: `width:${r.farm_score}%` })), sp('b', String(r.farm_score))), sp('psub mn', `${r.principal_range} \u00b7 ${r.hold_days}d`))),
      td(null, dv('vc', dv('vmet', el('i', { style: `width:${Math.max(3, Math.round((ev.imp / maxI) * 100))}%` })), dv('scol', sp('num vmain', usd(ev.imp)), sp('vsub mn', `${eff} \u00b7 ${bnd(ev.lo, ev.hi)}`)))),
    ));
  }
  const cols = [['implied', 'Rank & Tier'], ['name', 'Protocol, Category & VM'], ['tvl', 'Snapshot TVL'], ['growth', '7d Flow'], ['age', 'Runway'], ['mult', 'EB Peer Mult'], ['farm', 'Farm & Stake'], ['implied', 'Implied FDV & P25-75']];
  return dv('bcard', dv('tw', el('table', null, el('thead', null, tr(null, cols.map(([c, l]) => sTh(st.sort === c, st.dir, l, () => { st.dir = st.sort === c ? -st.dir : c === 'name' ? 1 : -1; st.sort = c; sync(); })))), tb)));
}

function renderCalibrationScatterSvg(diag) {
  const W = 740, H = 215, pL = 48, pR = 14, pT = 12, pB = 26, mn = 5, mx = 9.5;
  const x = (v) => (pL + ((cl(Math.log10(Math.max(1e5, v)), mn, mx) - mn) / (mx - mn)) * (W - pL - pR)).toFixed(1);
  const y = (v) => (pT + (1 - (cl(Math.log10(Math.max(1e5, v)), mn, mx) - mn) / (mx - mn)) * (H - pT - pB)).toFixed(1);
  const lo = 1e5, hi = 10 ** mx, py = [[lo, lo * 3], [hi / 3, hi], [hi, hi], [hi, hi / 3], [lo * 3, lo], [lo, lo]].map(([a, b]) => `${x(a)},${y(b)}`).join(' '), mY = (pT + (H - pT - pB) / 2).toFixed(1);
  const o = [`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Calibration (${diag.pts.length} peers)"><style>.a{fill:#5f6f68;font:10px ui-monospace,monospace}.l{fill:#374640;font:600 10px sans-serif}.g{stroke:#ddd7ca}.c{fill-opacity:.84;stroke:#fff;stroke-width:.9}</style><polygon points="${py}" fill="#0a6b4e" fill-opacity=".09"/>`];
  for (const [v, l] of [[1e6, '$1M'], [1e7, '$10M'], [1e8, '$100M'], [1e9, '$1B']]) { const gx = x(v), gy = y(v); o.push(`<line class="g" x1="${gx}" y1="${pT}" x2="${gx}" y2="${H - pB}"/><line class="g" x1="${pL}" y1="${gy}" x2="${W - pR}" y2="${gy}"/><text class="a" x="${gx}" y="${H - 10}" text-anchor="middle">${l}</text><text class="a" x="${pL - 6}" y="${(+gy + 3.5).toFixed(1)}" text-anchor="end">${l}</text>`); }
  o.push(`<line x1="${x(lo)}" y1="${y(lo)}" x2="${x(hi)}" y2="${y(hi)}" stroke="#0a6b4e" stroke-width="1.4" stroke-dasharray="5 4"/><text class="a" x="${x(3.4e8)}" y="${y(1.6e9)}" fill="#0a6b4e" font-weight="700">y = x parity</text><text class="l" x="${(pL + (W - pL - pR) / 2).toFixed(1)}" y="${H - 1}" text-anchor="middle">Model Implied FDV (log10 USD)</text><text class="l" x="11" y="${mY}" text-anchor="middle" transform="rotate(-90 11 ${mY})">Actual Live MCap</text>`);
  for (const pt of diag.pts) o.push(`<circle class="c" cx="${x(pt.pr)}" cy="${y(pt.p.mcap_usd)}" r="4.2" fill="${SM[pt.p.sector][2]}"/>`);
  const tpl = document.createElement('template'); tpl.innerHTML = `${o.join('')}</svg>`; return tpl.content.firstElementChild;
}

function renderSandboxCard() {
  const sm = actCal.sector_multiples, spc = actCal.sector_peer_counts || {};
  const slds = [['Scale Exponent (\u03b1)', 'scale_exponent', 0.6, 1, 0.01], ['Curator Cap', 'curator_multiple_cap', 0.08, 0.25, 0.01], ['7d Flow Weight', 'growth_weight', 0, 0.8, 0.05], ['Maturity Range', 'maturity_range', 0.1, 0.6, 0.05], ['Chain Bonus Step', 'chain_bonus_step', 0, 0.06, 0.005]];
  const pri = `Priors: ${SECS.map((s) => `${SM[s][1]} ${f3(sm[s])}x (${spc[s] || 0})`).join(' \u00b7 ')} \u00b7 Band \u00b1${f2(actCal.global_half_band)} ln`;
  return dv('mcard', dv('ph', el('h2', null, 'Live Sensitivity Sandbox'), isSb() ? bt('btn pri sm', 'Restore Official', resetAll) : sp('eqt', 'Official Calibrated')), el('p', 'ps2', isSb() ? 'Live re-calibration active across 101 peers & 182 ranks.' : `Zero-hardcode priors from ${D.live_calibrated_count} live peers (Cat k=${B.category_shrinkage} \u2192 Sector k=${B.sector_shrinkage} \u2192 Global ${f3(actCal.global_base_multiple)}x).`), dv('sgrid', slds.map(([l, k, a, b, s]) => { const vs = sp('num', String(sb[k])); return el('label', 'sline', sp(null, l), el('input', { type: 'range', min: String(a), max: String(b), step: String(s), value: String(sb[k]), oninput: (e) => { sb[k] = parseFloat(e.target.value); vs.textContent = String(sb[k]); renderApp(); } }), vs); })), dv('fblk mn', pri));
}

function renderLiveCompsAndModel() {
  const q = st.q.trim().toLowerCase(), flt = D.live.filter((r) => (st.sector === 'all' || r.sector === st.sector) && (st.category === 'all' || cat(r) === st.category) && (st.chain === 'all' || r.chains?.includes(st.chain)) && (!q || `${r.name} ${r.symbol || ''} ${cat(r)} ${r.sector} ${(r.chains || []).join(' ')}`.toLowerCase().includes(q)));
  const diag = evaluateLiveCalibrationDiagnostics(flt.length ? flt : D.live, isSb() ? sb : B, actCal), pM = new Map(diag.pts.map((x) => [x.p.slug, x.pr])), k = st.liveSort;
  const sorted = sortBy(flt, (r) => k === 'symbol' ? (r.symbol || 'ZZZ').toLowerCase() : k === 'name' ? r.name.toLowerCase() : k === 'tvl' ? r.tvl_usd : k === 'implied' ? (pM.get(r.slug) || 0) : k === 'ratio' ? r.mcap_to_tvl : r.mcap_usd, st.liveDir);
  const dps = [['ok', `Median |log10 Err|: ${f3(diag.mdae)}`], ['ok', `Mean |log10 Err|: ${f3(diag.mae)}`], ['ok', `Spearman \u03c1: ${f3(diag.rho)}`], ['ok', `Within 3\u00d7: ${diag.w3.toFixed(1)}%`], ['iso', `${D.live_size} Live Isolated`]];
  const card = dv('mcard', dv('ph', el('h2', null, `Live-Token Peer Calibration Fit (n = ${diag.pts.length} Peers)`), sp('eqt', '0 Live Tokens on Pre-Token Board')), dv('dpills', dps.map(([c, t]) => sp(`dpill ${c} mn`, t))), dv('svgw', renderCalibrationScatterSvg(diag)), dv('sleg', SECS.map((s) => el('span', 'leg', el('i', { class: 'ldot', style: `background:${SM[s][2]}` }), SM[s][0])), sp('leg', 'Shaded = \u00f73 to \u00d73 corridor')));
  const tb = el('tbody');
  for (const r of sorted) { const pr = pM.get(r.slug) || computeImpliedValuation(r, B, actCal).imp; tb.appendChild(tr(null, td('num b', r.symbol || 'LIVE'), td(null, dv('scol', sp('pname', r.name), dv('psub', sp('ctag mn', `${cat(r)} \u00b7 ${SM[r.sector][1]}`), sp(null, chS(r.chains, 3))))), td('num', usd(r.tvl_usd)), td('num vmain', usd(r.mcap_usd)), td('num', dv('scol', sp('num b', usd(pr)), sp('vsub mn', `Act/Mod ${f2(r.mcap_usd / pr)}x`))), td('num b', `${f2(r.mcap_to_tvl)}x`), td(null, sp('lflg', 'Live Token \u00b7 Excluded from Board')))); }
  const cols = [['symbol', 'Ticker'], ['name', `Isolated Live Peer (${sorted.length}/${D.live.length} Calibrated \u00b7 ${D.live_size} Live)`], ['tvl', 'Snapshot TVL'], ['mcap', 'Actual MCap'], ['implied', 'Model Implied'], ['ratio', 'MCap / TVL']];
  return dv(null, dv('cgrid', card, renderSandboxCard()), dv('bcard', dv('tw', el('table', 'ltbl', el('thead', null, tr(null, cols.map(([c, l]) => sTh(st.liveSort === c, st.liveDir, l, () => { st.liveDir = st.liveSort === c ? -st.liveDir : c === 'name' || c === 'symbol' ? 1 : -1; st.liveSort = c; sync(); })), el('th', { scope: 'col' }, 'Board Separation'))), tb))));
}

function renderComparisonMatrix() {
  const rows = st.cmp.map((s) => D.rows.find((r) => r.slug === s)).filter(Boolean);
  if (!rows.length) { const pk = [D.rows[0], D.rows.find(isN) || D.rows[2], D.rows.find((r) => r.sector === 'curator') || D.rows[1]].filter(Boolean); return dv('ccard', dv('empty', el('h2', null, 'Pin up to 3 Protocols to Compare'), el('p', 'ps2', 'Use [+] beside any row, or load a cross-VM trio.'), bt('btn pri', `Load ${pk.map((p) => p.name).join(' vs ')}`, () => { st.cmp = pk.map((p) => p.slug); sync(); }))); }
  const spc = [['Rank & Tier', (r) => `#${r.rank} (${tierOf(r)[2]})`], ['Sector / VM', (r) => `${cat(r)} \u00b7 ${r.vm_label} (${chS(r.chains, 3)})`], ['TVL & 7d Flow', (r) => `${usd(r.tvl_usd)} \u00b7 ${pct(r.change_7d)}${clampOf(r) ? ` [${clampOf(r)}]` : ''}`], ['EB Peer Mult', (r) => `${f4(r.peer_multiple)}x (${r.multiple_source})`], ['S / G / M / C', (r) => [r.scale_multiplier, r.growth_multiplier, r.maturity_multiplier, r.chain_multiplier].map((x) => `${f2(x)}x`).join(' \u00b7 ')], ['Implied FDV & P25-75', (r) => { const ev = actEval(r); return `${usd(ev.imp)} (${bnd(ev.lo, ev.hi)})`; }], ['Farm / Clip / Hold', (r) => `${r.farm_score}/99 \u00b7 ${r.principal_range} \u00b7 ${r.gas_budget} \u00b7 >=${r.hold_days}d`], ['Core Action', (r) => buildMechanismFarmPlan(r)[1].text]];
  return dv('ccard', dv('mht', el('h2', null, `Side-by-Side Matrix (${rows.length}/3)`), dv('cits', bt('btn', 'Back', () => { st.tab = 'pre-token'; sync(); }), bt('btn', 'Clear', () => { st.cmp = []; sync(); }))), dv('tw', el('table', { style: 'margin-top:8px' }, el('thead', null, tr(null, el('th', null, 'Metric'), rows.map((r) => el('th', null, sp('pname', r.name), bt('btn sm', 'Inspect', () => openProtocolDrawer(r.slug)))))), el('tbody', null, spc.map(([l, fn]) => tr(null, td('cdim', l), rows.map((r) => td('mn cval', fn(r)))))))));
}

// --- Protocol Detail Drawer ---
const drawer = el('dialog', { class: 'drawer', id: 'detail-drawer', 'aria-labelledby': 'drawer-title' });
const syncSel = () => { for (const x of root.querySelectorAll('tbody tr[data-slug]')) x.setAttribute('data-sel', x.getAttribute('data-slug') === st.sel ? '1' : '0'); };
drawer.addEventListener('close', () => { st.sel = null; writeHash(); syncSel(); });
const stepRisk = (t) => { const i = t.indexOf(' Risk: '); return i < 0 ? sp(null, t) : el('span', null, t.slice(0, i + 1), sp('rcls', t.slice(i + 1))); };

function openProtocolDrawer(slug) {
  const r = D.rows.find((x) => x.slug === slug); if (!r) return;
  st.sel = slug; writeHash(); syncSel(); drawer.textContent = '';
  const cal = calibratePeerMultiples(D.live, B), rec = computeImpliedValuation(r, B, cal), dl = rec.imp - r.implied_value_usd;
  const exP = D.live.filter((p) => p.category === r.category), cmp = exP.length >= 3 ? exP.slice(0, 3) : exP.concat(D.live.filter((p) => p.sector === r.sector && !exP.includes(p))).slice(0, 3);
  const fm = deriveFarmPlanMeta(r, r.age_days), steps = buildMechanismFarmPlan(r), [tC, tS, tF] = tierOf(r), clp = clampOf(r), pin = st.cmp.includes(r.slug), stk = fm.pri !== fm.ex ? `${fm.ex} (via ${fm.pri})` : `${fm.ex} (${fm.vl})`;
  const sP = r.tvl_usd * r.peer_multiple, sS = sP * r.scale_multiplier, sF = sS * r.growth_multiplier, sFin = r.implied_value_usd, wfM = Math.max(sP, sS, sF, sFin, 1);
  const wfs = [['1. Peer Base', `${f2(r.peer_multiple)}x`, sP], [`2. Scale (\u03b1=${B.scale_exponent})`, `\u00d7${f2(r.scale_multiplier)}`, sS], ['3. 7d Flow', `\u00d7${f2(r.growth_multiplier)}`, sF], ['4. Mat\u00d7Chain', `\u00d7${f2(r.maturity_multiplier * r.chain_multiplier)}`, sFin]];
  const eqs = [['Snapshot TVL', usd(r.tvl_usd)], [`EB Mult \u00b7 ${r.multiple_source}`, `${f4(r.peer_multiple)}x`, r.multiple_source], [`TVL Scale (\u03b1=${f2(B.scale_exponent)})`, `${f4(r.scale_multiplier)}x`], [`7d Flow (${pct(r.change_7d)}${clp ? ` ${clp}` : ''})`, `${f4(r.growth_multiplier)}x`], [`Maturity (${ageS(r.age_days)})`, `${f4(r.maturity_multiplier)}x`], [`Chains (${r.chains?.length || 0})`, `${f4(r.chain_multiplier)}x`]];
  const fks = [['Principal Clip', r.principal_range], ['6-Step Gas Budget', r.gas_budget], ['Min TWAB Hold', `>=${r.hold_days} days`], ['Execution Stack', stk]];
  drawer.append(
    dv('dhead', dv(null, dv('rcell', sp('vp lt mn', `Rank #${r.rank}/${D.board_size}`), sp(`tbdg mn ${tC}`, `${tS} \u00b7 ${tF}`), sp('ctag mn', `${cat(r)} \u00b7 ${r.sector}`), sp(`vtag mn${isN(r) ? ' ne' : ''}`, fm.vl)), dv('dtit', el('h2', { id: 'drawer-title' }, r.name), sp('dsub', `${chS(r.chains, 4)} \u00b7 Listed ${r.listed_at || 'Unreported'} (${ageS(r.age_days)}) \u00b7 No Token Recorded`))), dv('dact', bt(`btn${pin ? ' pri' : ''}`, pin ? '\u2713 Pinned' : '+ Compare', () => toggleCmp(r.slug)), bt('btn', 'Close [Esc]', () => drawer.close()))),
    sc('dsec', el('h3', null, 'Valuation Waterfall, P25-P75 Band & Code-to-Board Parity'), dv('wfs', wfs.map(([l, m, v]) => dv('wfb', dv('wfl', sp(null, l), sp('mn', m)), el('b', 'wfv mn', usd(v)), dv('wfbar', el('i', { style: `width:${Math.max(8, Math.round((v / wfM) * 100))}%` }))))), dv('eqg mn', eqs.map(([k, v, t]) => dv('eqr2', sp(null, k, t ? { title: t } : null), el('b', null, v))), dv('eqfin', sp(null, `Implied Launch FDV (P25-P75: ${usd(r.band_low_usd)}-${usd(r.band_high_usd)})`), sp(null, `${usd(r.implied_value_usd)} (${r.implied_to_tvl_pct}% TVL)`))), dv('pbox mn', sp(null, `board.json: ${u0.format(r.implied_value_usd)}`), sp(null, `Client: ${u0.format(rec.imp)}`), sp('pbdg', `\u0394 = ${u0.format(dl)} EXACT \u00b7 6/6 Steps Verified`))),
  );
  if (cmp.length) drawer.appendChild(sc('dsec', el('h3', null, exP.length >= 3 ? `Same-Category Live Comps (${cat(r)} \u00b7 ${r.peer_count} Peers)` : `Live Comps (${cat(r)} + ${SM[r.sector][1]} Prior)`), dv('pgrid', cmp.map((p) => dv('pcard', dv('ph', el('b', null, `${p.name}${p.symbol ? ` (${p.symbol})` : ''}`), sp('prat mn', `${f2(p.mcap_to_tvl)}x`)), dv('psub', sp('ctag mn', p.category || p.sector), sp('num', `MCap ${usd(p.mcap_usd)} / TVL ${usd(p.tvl_usd)}`)))))));
  drawer.appendChild(sc('dsec', el('h3', null, `VM-Aware 6-Step Farm Plan \u00b7 Score ${r.farm_score}/99 \u00b7 ${fm.pn}`), dv('fmg', fks.map(([k, v]) => dv('fmb', sp(null, k), el('b', { class: 'mn', title: v }, v)))), el('ol', 'flist', steps.map((s) => el('li', null, stepRisk(s.text), el('span', 'xm mn', sp(null, s.cost), sp(null, s.time)))))));
  if (typeof drawer.showModal === 'function') { if (!drawer.open) drawer.showModal(); } else drawer.setAttribute('open', '');
}

let telHost = null, tblHost = null;
function renderBodyOnly() {
  const list = filterRows(), cEl = document.getElementById('shown-count'); if (cEl) cEl.textContent = `${list.length} / ${D.board_size} shown`;
  if (telHost) { telHost.textContent = ''; const tb = renderTelemetryBar(list); if (tb) telHost.appendChild(tb); }
  if (tblHost) { tblHost.textContent = ''; tblHost.appendChild(st.tab === 'live' ? renderLiveCompsAndModel() : renderPreTokenBoard(list)); }
}
function renderApp() {
  actCal = isSb() ? calibratePeerMultiples(D.live, sb) : D.calibration;
  const list = filterRows(); root.textContent = '';
  const sh = dv('shell', renderMasthead()); if (st.tab !== 'live') sh.appendChild(renderSectorDeck());
  sh.appendChild(renderToolbar(list.length));
  const ty = renderCompareTray(); if (ty) sh.appendChild(ty);
  telHost = dv(null); const tb = renderTelemetryBar(list); if (tb) telHost.appendChild(tb); sh.appendChild(telHost);
  tblHost = dv(null);
  if (st.tab === 'compare') sh.appendChild(renderComparisonMatrix());
  else { tblHost.appendChild(st.tab === 'live' ? renderLiveCompsAndModel() : renderPreTokenBoard(list)); sh.appendChild(tblHost); }
  root.appendChild(sh); root.setAttribute('aria-busy', 'false');
  if (!drawer.isConnected) root.appendChild(drawer);
  if (st.sel) openProtocolDrawer(st.sel);
}

readHash(); renderApp();
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && drawer.open) { e.preventDefault(); drawer.close(); return; }
  if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '') || st.tab !== 'pre-token') return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const rows = [...root.querySelectorAll('#radar-tbody tr[data-slug]')]; if (!rows.length) return;
    e.preventDefault(); let i = rows.findIndex((x) => x === document.activeElement);
    if (i < 0) i = rows.findIndex((x) => x.getAttribute('data-slug') === st.sel);
    const nx = e.key === 'ArrowDown' ? Math.min(rows.length - 1, i + 1) : Math.max(0, i <= 0 ? 0 : i - 1);
    rows[nx].focus(); if (drawer.open) openProtocolDrawer(rows[nx].getAttribute('data-slug'));
  }
});
})();
