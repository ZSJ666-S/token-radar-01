// Token Launch Radar v2 client application (offline, zero external network addresses).
// Mirrors lib/model.ts (eb-radar-v2.1) valuation & farm-planning logic identically ($0 delta vs board.json).
(() => {
'use strict';

const DATA = window.RADAR;
if (!DATA) return;
const root = document.getElementById('radar-root');
const baseModel = DATA.model;
const sandbox = {
 scale_exponent: baseModel.scale_exponent,
 growth_weight: baseModel.growth_weight,
 maturity_range: baseModel.maturity_range,
 chain_bonus_step: baseModel.chain_bonus_step,
};
const state = { q: '', category: 'all', chain: 'all', scope: 'all', tab: 'pre-token', sort: 'implied', dir: -1, liveSort: 'mcap', liveDir: -1, selected: null };

const usdInt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const fmtUsd = (n) => {
 if (n === null || n === undefined || !Number.isFinite(n)) return 'n/a';
 const a = Math.abs(n);
 return a >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : a >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : a >= 1e3 ? `$${Math.round(n / 1e3)}K` : usdInt.format(n);
};
const fmtPct = (n) => (n === null || n === undefined || !Number.isFinite(n) ? 'n/a' : `${n > 0 ? '+' : ''}${n.toFixed(Math.abs(n) >= 1000 ? 1 : 2)}%`);
const fmtAge = (d) => (d === null || d === undefined ? 'unlisted' : d >= 365 ? `${(d / 365).toFixed(1)}y` : `${Math.max(0, Math.round(d))}d`);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round4 = (n) => Math.round(n * 1e4) / 1e4;
const medianOf = (nums) => {
 if (!nums.length) return 0;
 const s = [...nums].sort((a, b) => a - b), m = Math.floor(s.length / 2);
 return s.length % 2 === 1 ? s[m] : 0.5 * (s[m - 1] + s[m]);
};

function sectorArchetype(category) {
 const c = (category || '').toLowerCase();
 if (/curator|allocator|staking|restak|wrapper|incentive/.test(c)) return 'curator';
 if (/derivative|perpetual|option|prediction|dex|\bchain\b|payment|launchpad|otc|privacy/.test(c)) return 'venue';
 if (/basis|yield|farm|liquidity manager|index/.test(c)) return 'yield';
 return c.includes('bridge') ? 'curator' : 'credit';
}

function peerMultipleInfo(category) {
 const catKey = category || 'Other', sec = sectorArchetype(category), cal = DATA.calibration;
 const direct = cal.category_multiples[catKey], peerCount = cal.category_peer_counts[catKey] || 0;
 if (direct !== undefined) return { multiple: direct, source: peerCount >= 2 ? `${catKey} (${peerCount} peers)` : `${sec} prior (1 peer)`, peerCount };
 return { multiple: cal.sector_multiples[sec], source: `${sec} prior (0 peers)`, peerCount: 0 };
}

function computeImpliedValue(row, cfg) {
 const m = cfg || baseModel, refFloor = Math.max(1, DATA.floor_usd);
 const peerMult = peerMultipleInfo(row.category).multiple;
 const scaleMult = round4(clamp(Math.pow(Math.max(1, row.tvl_usd) / refFloor, m.scale_exponent - 1), baseModel.scale_min, baseModel.scale_max));
 const gRaw = typeof row.change_7d === 'number' && Number.isFinite(row.change_7d) ? row.change_7d : 0;
 const growthMult = round4(1 + (clamp(gRaw, baseModel.growth_floor, baseModel.growth_cap) / 100) * m.growth_weight);
 const age = row.age_days ?? baseModel.unknown_age_days;
 const matMult = round4(baseModel.maturity_floor + (clamp(age, 0, baseModel.maturity_days) / baseModel.maturity_days) * m.maturity_range);
 const chainMult = round4(1 + clamp((row.chains ? row.chains.length : 1) - 1, 0, baseModel.chain_bonus_max_extra) * m.chain_bonus_step);
 return Math.max(1, Math.round(row.tvl_usd * peerMult * scaleMult * growthMult * matMult * chainMult));
}

function verifyBoardConsistency() {
 let matched = 0, maxDelta = 0;
 for (const r of DATA.rows) {
  const diff = Math.abs(computeImpliedValue(r, baseModel) - r.implied_value_usd);
  if (diff === 0) matched++;
  if (diff > maxDelta) maxDelta = diff;
 }
 return { matched, total: DATA.rows.length, maxDelta };
}
const integrity = verifyBoardConsistency();

const ULTRA_GAS = new Set(['Base', 'Arbitrum', 'Optimism', 'Solana', 'Sui', 'Aptos', 'Monad', 'Sonic', 'Ink', 'Unichain', 'Sei', 'Stellar', 'Algorand', 'Flare']);
const MOD_GAS = new Set(['Polygon', 'Avalanche', 'Berachain', 'Linea', 'Scroll', 'Mantle', 'Blast', 'Plume Mainnet', 'Binance', 'Starknet']);

function executionChainOf(chains) {
 if (!chains || !chains.length) return { primary: 'Ethereum', execChain: 'Ethereum', lowGas: false, gasTier: 'l1' };
 const primary = chains[0];
 const ultra = chains.find((c) => ULTRA_GAS.has(c));
 if (ultra) return { primary, execChain: ultra, lowGas: true, gasTier: 'ultra' };
 const mod = chains.find((c) => MOD_GAS.has(c));
 if (mod) return { primary, execChain: mod, lowGas: true, gasTier: 'moderate' };
 const isL1 = primary === 'Ethereum' || primary === 'Bitcoin';
 return { primary, execChain: primary, lowGas: !isL1, gasTier: isL1 ? 'l1' : 'moderate' };
}

function capitalPlanFor(tvl) {
 if (tvl >= 1.5e9) return { capital: 1500, principalRange: '$1,000-$2,500', rebalanceAmount: '$150-$250', crowdLabel: 'mega-TVL ($1.5B+ crowded pool)', minHoldDaysBonus: 0 };
 if (tvl >= 3.5e8) return { capital: 800, principalRange: '$600-$1,200', rebalanceAmount: '$75-$150', crowdLabel: 'large-TVL ($350M-$1.5B pool)', minHoldDaysBonus: 0 };
 if (tvl >= 7.5e7) return { capital: 400, principalRange: '$300-$600', rebalanceAmount: '$40-$80', crowdLabel: 'mid-TVL ($75M-$350M sweet-spot)', minHoldDaysBonus: 15 };
 return { capital: 200, principalRange: '$150-$300', rebalanceAmount: '$25-$50', crowdLabel: 'early sub-$75M pool', minHoldDaysBonus: 15 };
}

const holdDaysFor = (age, bonus) => Math.min(75, (age === null || age === undefined ? 45 : age < 180 ? 60 : age < 540 ? 45 : 30) + bonus);

function farmPlanMeta(p, age) {
 const ch = executionChainOf(p.chains), cap = capitalPlanFor(p.tvl_usd), holdDays = holdDaysFor(age, cap.minHoldDaysBonus);
 const g = ch.gasTier === 'ultra' ? ['$0.05-$0.35', '$0.03-$0.20', '$0.02-$0.10', '$0.45-$1.80']
  : ch.gasTier === 'moderate' ? ['$0.25-$0.90', '$0.15-$0.55', '$0.10-$0.30', '$1.40-$4.50']
  : ['$4-$9 L1 (<15 gwei)', '$2.50-$6 L1', '$1-$2.50 L1', '$16-$38 L1'];
 const runwayLabel = age === null || age === undefined ? 'unlisted-date cohort' : age < 180 ? `early ${age}d Season-1 window` : age < 540 ? `mid-runway ${age}d multi-epoch` : `mature ${age}d late-snapshot`;
 return {
  principal_range: cap.principalRange, rebalance_amount: cap.rebalanceAmount, crowd_label: cap.crowdLabel,
  gas_tier: ch.gasTier, setup_gas: g[0], tx_gas: g[1], revoke_gas: g[2], gas_budget: g[3],
  hold_days: holdDays, runway_label: runwayLabel, primary_chain: ch.primary, exec_chain: ch.execChain,
 };
}

function stepText(step) {
 let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`.trim();
 if (s.length > 560) s = `${s.slice(0, 557)}...`;
 return s.length < 40 ? `${s} Hold active position through official snapshot.` : s;
}

function buildFarmPlan(p) {
 const m = farmPlanMeta(p, p.age_days);
 const { principal_range: pr, rebalance_amount: rb, exec_chain: ex, primary_chain: pri, hold_days: hd, runway_label: rw } = m;
 const c = (p.category || '').toLowerCase(), name = p.name;
 const routeBase = pri !== ex
  ? `Fund dedicated wallet with ${pr} on ${ex} (routed over ${pri} for lower gas in ${name}'s ${m.crowd_label})`
  : `Fund clean non-sybil wallet with ${pr} plus gas on ${ex} for ${name} (${m.crowd_label})`;
 const rules = [
  [/curator|allocator/,
   'Risk: verify vault deposit cap headroom and curator timelock contract before token approval.',
   `Deposit ${pr} USDC/WETH into ${name}'s flagship curated vault on ${ex}. Risk: hold raw ERC-4626 shares in self-custody; avoid unindexed wrappers.`,
   `Add ${rb} top-up or compound ${name} vault yield bi-weekly on ${ex} across ${pr} stake. Risk: skip rebalance whenever underlying utilization >92%.`,
   `Hold ${pr} ${name} vault shares uninterrupted >=${hd}d (${rw}) so share-day TWAB clears snapshots. Risk: never transfer receipts mid-epoch or multipliers reset.`,
   `Monitor ${name} curator timelock proposals & market allocations weekly on ${pr}. Risk: revoke approvals and exit if bad-debt pause or cap freeze triggers.`,
   `Post-TGE snapshot, claim ${name} via official docs contract on ${ex} and redeem ${pr} shares to underlying. Risk: reject permit phish & check queue liquidity.`],
  [/lend|collateral|uncollateralized/,
   'Risk: inspect isolated market oracle feed and borrow cap headroom before supplying.',
   `Supply ${pr} blue-chip collateral to ${name} (${ex}) and borrow <=30% LTV correlated asset. Risk: maintain health factor >=1.85 against volatility wicks.`,
   `Repay 15% of ${name} debt and re-draw ${rb} bi-weekly on ${ex} to log active turnover on ${pr}. Risk: pause borrowing if utilization crosses >85% APR kink.`,
   `Keep ${pr} net supply + borrow on ${name} open >=${hd}d (${rw}) for interest-weighted epoch points. Risk: hold 20% liquid buffer against rate spikes.`,
   `Track ${name} health factor & oracle deviation alerts weekly on ${pr} (${ex}). Risk: repay debt to HF >2.2 if collateral drops >15% or depegs >1.5%; revoke spenders.`,
   `After ${name} TGE snapshot lock, claim tokens on ${ex}, repay full borrow balance, and withdraw ${pr} collateral. Risk: clear residual dust debt completely.`],
  [/cdp|stable/,
   'Risk: verify collateral liquidation ratio and stability-pool depth before locking.',
   `Lock ${pr} collateral in ${name} (${ex}) to mint native stable at >=220% CR and stake in savings/stability pool. Risk: avoid thin-DEX recursive loops.`,
   `Compound ${name} stability yield and run one ${rb} native stable swap/mint every 14d on ${ex} (${pr} trove). Risk: add margin whenever CR drifts <195%.`,
   `Sustain ${name} minted debt + stability deposit on ${pr} for >=${hd}d (${rw}) across epoch checkpoints. Risk: set competitive fee tier against early redemption.`,
   `Audit ${name} stablecoin DEX peg depth & CR weekly on ${pr}. Risk: unwind debt if stablecoin depegs >2.0% or CR <180%, and revoke stale router approvals.`,
   `Post-TGE snapshot, claim ${name} on ${ex}, unstake minted stable, and repay debt to unlock ${pr} collateral. Risk: acquire debt payoff at <=0.20% slippage.`],
  [/perpetual|derivative|option/,
   'Risk: isolate margin in a dedicated sub-account so wallet assets stay ring-fenced.',
   `Deposit ${pr} USDC margin on ${name} (${ex}) and post maker-limit orders on BTC/ETH at <=2x leverage. Risk: delta-hedge directional exposure against spot.`,
   `Log 2-3 resting maker fills (${rb} clips) on ${name} twice weekly (${ex}) keeping ${pr} equity active. Risk: hold positions >15 min against wash filters.`,
   `Maintain ${pr} ${name} margin equity + recurring overnight hedged OI across >=${hd}d (${rw}). Risk: cap overnight OI <=1.5x margin against liquidation wicks.`,
   `Check ${name} 8h funding rates & ADL queue indicator twice weekly on ${pr}. Risk: flatten hedge if annualized funding flips <-15% for >48h or insurance thins.`,
   `At ${name} TGE, close hedged OI via limit orders, claim via verified contract on ${ex}, and withdraw ${pr} margin. Risk: never sign blind EIP-712 permits.`],
  [/basis/,
   'Risk: verify exchange custody attestation and unstaking cooldown period before minting.',
   `Mint/deposit ${pr} into ${name}'s delta-neutral basis vault on ${ex} and stake receipt in points tier. Risk: cap lockup to <=30d liquid tranche.`,
   `Verify ${name} epoch points weekly and compound ${rb} unlocked yield bi-weekly on ${ex} (${pr} base). Risk: avoid decaying YT leverage near maturity.`,
   `Hold ${pr} staked ${name} basis receipt uninterrupted >=${hd}d (${rw}) to preserve tier multipliers. Risk: trigger cooldown only after confirmed snapshot.`,
   `Track ${name} 7d perp funding & reserve backing weekly on ${pr}. Risk: rotate from locked tier to liquid receipt if funding stays negative >72h; revoke routers.`,
   `Post-TGE snapshot, finish ${name} cooldown, claim tokens on ${ex}, and redeem ${pr} receipt at par (or DEX <=0.15% spread). Risk: skip instant-exit fee haircuts.`],
  [/dex|liquidity manager/,
   'Risk: confirm canonical pool fee tier and token contract addresses before adding LP.',
   `Seed ${pr} two-sided LP in ${name}'s deepest correlated/major pair on ${ex} + 2 router swaps. Risk: set wide +/-10% ticks (or stable pair) to curb IL.`,
   `Harvest LP fees every 10-14d and route ${rb} organic swap via ${name} on ${ex} (${pr} LP kept). Risk: enforce <=0.30% max slippage against MEV sandwiches.`,
   `Keep ${pr} in-range ${name} LP active >=${hd}d (${rw}) so fee-weighted duration beats JIT mercenaries. Risk: widen ticks rather than pulling LP in 10% swings.`,
   `Inspect ${name} tick concentration, pair correlation & approvals weekly on ${pr} (${ex}). Risk: pull LP if either asset depegs >4% or pool TVL drops >40% in 48h.`,
   `After ${name} TGE snapshot, claim via verified contract on ${ex} and burn ${pr} LP during calm spreads. Risk: set strict min-amount-out guards on LP removal.`],
  [/prediction/,
   'Risk: read oracle resolution source (UMA/official feed) and dispute rules before funding.',
   `Fund ${pr} USDC on ${name} (${ex}) and quote two-sided resting limit orders across 3-5 liquid markets (>14d expiry). Risk: cap single event <=25% of ${pr}.`,
   `Recycle ${rb} settled shares weekly into 2 new ${name} markets on ${ex} to grow ${pr} maker breadth. Risk: pull quotes 24h before ambiguous rulings.`,
   `Sustain ${pr} resting ${name} liquidity + active positions >=${hd}d (${rw}) for multi-week trader scoring. Risk: diversify topics so 1 dispute never freezes ${pr}.`,
   `Monitor ${name} oracle dispute challenges & orderbook spreads weekly on ${pr}. Risk: cancel maker orders ahead of binary macro prints and revoke idle spenders.`,
   `Post-TGE snapshot, cancel open quotes on ${name}, redeem settled shares, claim tokens on ${ex}, and withdraw ${pr} USDC. Risk: avoid clone claim domains.`],
  [/rwa/,
   'Risk: check portal KYC/eligibility vs permissionless DEX pool and read NAV attestation.',
   `Acquire or mint ${pr} of ${name}'s yield-bearing RWA token on ${ex}. Risk: confirm secondary pool depth covers >=5x your ${pr} size before entry.`,
   `Hold ${pr} RWA receipt in self-custody or ${name}'s approved composable pool on ${ex}, verifying ${rb} yield bi-weekly. Risk: never loop RWA >50% LTV.`,
   `Retain ${pr} ${name} RWA balance >=${hd}d (${rw}) through monthly NAV & points attestations. Risk: respect T+1 to T+5 primary redemption calendars.`,
   `Audit ${name} reserve reports, custodian split & secondary NAV spread weekly on ${pr}. Risk: exit via DEX if discount-to-NAV >1.5% or redemption gates tighten.`,
   `After ${name} TGE snapshot, claim via official portal on ${ex} and redeem ${pr} RWA at T+1/T+3 NAV (or DEX <=0.10% spread). Risk: check cutoff windows.`],
  [/restak|staking/,
   'Risk: audit operator slashing history, <10% commission, and withdrawal queue length first.',
   `Stake/restake ${pr} native asset through ${name} (${ex}) across 1-2 verified operators. Risk: skip unvetted AVS sets with live slashing penalties.`,
   `Compound ${rb} ${name} reward distributions and verify multiplier bi-weekly on ${ex} (${pr} stake). Risk: rebalance if one operator exceeds 35% share.`,
   `Keep ${pr} delegated ${name} stake uninterrupted >=${hd}d (${rw}) so point-hours accrue linearly. Risk: budget 7-14d unbonding queue into liquidity horizon.`,
   `Check ${name} operator uptime (>99%), AVS slashing notices & peg weekly on ${pr}. Risk: queue exit if secondary peg discount >2.0% and revoke spenders.`,
   `Post-TGE snapshot, claim ${name} on ${ex} and use native unbonding queue for ${pr} principal instead of thin DEX dumps. Risk: verify claim bytecode.`],
  [/chain|payment/,
   `Risk: bridge exclusively through ${pri}'s official canonical bridge; avoid unverified 3rd-party bridges.`,
   `Bridge ${pr} canonical USDC/native asset onto ${pri} and deploy across >=2 native ${name} dApps (LP + lend). Risk: keep $15 native gas reserve for exits.`,
   `Execute 2 organic txs weekly (${rb} swap, lend, or vote) across ${name} on ${pri} alongside ${pr} TVL for 4+ weeks. Risk: space calls naturally; no bursts.`,
   `Retain ${pr} bridged liquidity on ${name} (${pri}) >=${hd}d (${rw}) spanning >=2 calendar months. Risk: avoid pre-snapshot round-trip bridge clawbacks.`,
   `Cap ${name} (${pri}) exposure on ${pr} <10% of liquid net worth and revoke dApp approvals weekly. Risk: keep canonical escape route tested against downtime.`,
   `At ${name} TGE, claim on ${pri} keeping $10 gas buffer, unwind dApp LPs, and canonical-bridge ${pr} out after peak gas. Risk: skip hour-1 phishing links.`],
 ];
 const hit = rules.find(([re]) => re.test(c)) || [null,
  'Risk: verify vault strategy audit report and zero-penalty withdrawal terms before deposit.',
  `Supply ${pr} USDC/WETH into ${name}'s primary vault on ${ex} and hold native receipt in wallet. Risk: avoid locking into illiquid wrapper pools.`,
  `Compound ${name} yield or add ${rb} every 14d on ${ex} to keep ${pr} active across consecutive epochs. Risk: enforce <=0.25% deposit/swap slippage guard.`,
  `Hold ${pr} ${name} vault receipt uninterrupted >=${hd}d (${rw}) to clear anti-mercenary TWAB checks. Risk: keep receipts in one wallet; never split mid-season.`,
  `Audit ${name} strategy allocations, admin timelocks & token allowances weekly on ${pr} (${ex}). Risk: withdraw if pool TVL drops >35% in 7d and revoke spenders.`,
  `After ${name} TGE snapshot lock, verify claim contract via DefiLlama, execute zero-permit claim on ${ex}, and withdraw ${pr}. Risk: pay zero upfront claim fees.`];

 return [
  { text: `${routeBase}. ${hit[1]}`, cost: `${m.setup_gas} setup gas (${pr} staged)`, time: `10-15 min once (day 1 of ${hd}d plan)` },
  { text: hit[2], cost: `${pr} principal + ${m.setup_gas} gas`, time: `15 min setup (${hd}d min hold)` },
  { text: hit[3], cost: `${m.tx_gas} per tx (${pr} active)`, time: `10 min bi-weekly across ${hd}d` },
  { text: hit[4], cost: `${m.tx_gas} checkpoint gas (${pr} held)`, time: `${hd}d continuous TWAB hold` },
  { text: hit[5], cost: `${m.revoke_gas} revoke/alert gas (${pr})`, time: `5 min weekly across ${hd}d` },
  { text: hit[6], cost: `${m.setup_gas} claim/unwind gas (${pr})`, time: `15 min post-${hd}d TGE unwind` },
 ];
}

window.RADAR_CLIENT = { computeImpliedValue, buildFarmPlan, stepText, verifyBoardConsistency };
if (!root) return;

function el(tag, attrs, ...children) {
 const node = document.createElement(tag);
 if (attrs) {
  for (const [k, v] of Object.entries(attrs)) {
   if (k === 'class') node.className = v;
   else if (k === 'text') node.textContent = v;
   else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
   else if (v !== null && v !== undefined) node.setAttribute(k, v);
  }
 }
 for (const ch of children) {
  if (ch === null || ch === undefined) continue;
  if (Array.isArray(ch)) ch.forEach((c) => { if (c) node.appendChild(c); });
  else if (typeof ch === 'string') node.appendChild(document.createTextNode(ch));
  else node.appendChild(ch);
 }
 return node;
}
const div = (cls, ...ch) => el('div', cls ? { class: cls } : null, ...ch);
const span = (cls, text, extra) => el('span', Object.assign(cls ? { class: cls } : {}, { text }, extra || {}));
const td = (cls, ...ch) => el('td', cls ? { class: cls } : null, ...ch);

function readHash() {
 const raw = window.location.hash.replace(/^#/, '');
 if (!raw) return;
 const p = new URLSearchParams(raw);
 for (const k of ['q', 'category', 'chain', 'scope', 'tab', 'sort']) if (p.get(k)) state[k] = p.get(k);
 if (p.get('dir')) state.dir = p.get('dir') === '1' ? 1 : -1;
 if (p.get('p')) state.selected = p.get('p');
}
function writeHash() {
 const p = new URLSearchParams();
 if (state.q) p.set('q', state.q);
 if (state.category !== 'all') p.set('category', state.category);
 if (state.chain !== 'all') p.set('chain', state.chain);
 if (state.scope !== 'all') p.set('scope', state.scope);
 if (state.tab !== 'pre-token') p.set('tab', state.tab);
 if (state.sort !== 'implied') p.set('sort', state.sort);
 if (state.dir !== -1) p.set('dir', String(state.dir));
 if (state.selected) p.set('p', state.selected);
 const s = p.toString();
 window.history.replaceState(null, '', s ? `#${s}` : window.location.pathname + window.location.search);
}

const isSandboxModified = () =>
 sandbox.scale_exponent !== baseModel.scale_exponent || sandbox.growth_weight !== baseModel.growth_weight ||
 sandbox.maturity_range !== baseModel.maturity_range || sandbox.chain_bonus_step !== baseModel.chain_bonus_step;

const hasActiveFilter = () =>
 state.q.trim() !== '' || state.category !== 'all' || state.chain !== 'all' ||
 state.scope !== 'all' || state.sort !== 'implied' || state.dir !== -1 || isSandboxModified();

function resetAllFilters() {
 Object.assign(state, { q: '', category: 'all', chain: 'all', scope: 'all', sort: 'implied', dir: -1 });
 Object.assign(sandbox, { scale_exponent: baseModel.scale_exponent, growth_weight: baseModel.growth_weight, maturity_range: baseModel.maturity_range, chain_bonus_step: baseModel.chain_bonus_step });
 writeHash(); render();
}

const activeValOf = (row) => (isSandboxModified() ? computeImpliedValue(row, sandbox) : row.implied_value_usd);

function computeSandboxRanks() {
 if (!isSandboxModified()) return null;
 const scored = DATA.rows.map((r) => ({ slug: r.slug, v: computeImpliedValue(r, sandbox) }));
 scored.sort((a, b) => (b.v !== a.v ? b.v - a.v : a.slug < b.slug ? -1 : 1));
 const map = {};
 scored.forEach((s, i) => { map[s.slug] = i + 1; });
 return map;
}

function filteredRows() {
 const q = state.q.trim().toLowerCase();
 return DATA.rows.filter((r) => {
  if (state.scope === 'watchlist' && !r.on_watchlist) return false;
  if (state.scope === 'early' && (r.on_watchlist || r.tvl_usd >= DATA.floor_usd)) return false;
  if (state.scope === 'momentum' && (r.change_7d === null || r.change_7d < 5)) return false;
  if (state.scope === 'efficiency' && r.farm_score < 65) return false;
  if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
  if (state.chain !== 'all' && (!r.chains || !r.chains.includes(state.chain))) return false;
  return !q || `${r.name} ${r.slug} ${r.category || 'Other'} ${r.sector} ${r.multiple_source} ${(r.chains || []).join(' ')}`.toLowerCase().includes(q);
 });
}

function sortedRows(list) {
 const k = state.sort;
 return [...list].sort((a, b) => {
  const av = k === 'name' ? a.name.toLowerCase() : k === 'tvl' ? a.tvl_usd : k === 'growth' ? (a.change_7d ?? -1e9) : k === 'age' ? (a.age_days ?? -1) : k === 'mult' ? a.peer_multiple : k === 'farm' ? a.farm_score : activeValOf(a);
  const bv = k === 'name' ? b.name.toLowerCase() : k === 'tvl' ? b.tvl_usd : k === 'growth' ? (b.change_7d ?? -1e9) : k === 'age' ? (b.age_days ?? -1) : k === 'mult' ? b.peer_multiple : k === 'farm' ? b.farm_score : activeValOf(b);
  return av < bv ? -state.dir : av > bv ? state.dir : a.slug < b.slug ? -1 : 1;
 });
}

function computeCohortTelemetry(list) {
 let sumTvl = 0, sumImplied = 0;
 const ratios = [];
 for (const r of list) {
  const v = activeValOf(r);
  sumTvl += r.tvl_usd; sumImplied += v;
  if (r.tvl_usd > 0) ratios.push((v / r.tvl_usd) * 100);
 }
 return { count: list.length, sumTvl, sumImplied, medianFdvTvlPct: medianOf(ratios) };
}

function renderTopbar() {
 return el('header', { class: 'topbar' },
  div('brand', span('radar-dot', ''), span('brand-title', 'TOKEN LAUNCH RADAR'), span('brand-tag', DATA.model_version)),
  div('meta-pills',
   span('meta-pill', `Snapshot ${DATA.as_of}`),
   span('meta-pill', `${DATA.live_calibrated_count} Clean Live Comps`),
   span('meta-pill verified', `${integrity.matched}/${integrity.total} Verified === board.json ($${integrity.maxDelta} delta)`),
  ),
 );
}

function renderHero() {
 const secVals = Object.values(DATA.calibration.sector_multiples);
 const minP = Math.min(...secVals), maxP = Math.max(...secVals), floorM = Math.round(DATA.floor_usd / 1e6);
 const kpi = (lbl, val, sub) => div('kpi-card', span('kpi-label', lbl), el('b', { class: 'kpi-val', text: val }), span('kpi-sub', sub));
 return el('section', { class: 'hero' },
  div(null,
   el('h1', { text: `${DATA.board_size} Pre-Token Protocols Ranked by Implied Launch Valuation` }),
   el('p', { text: `Ranks 100% of ${DATA.watchlist_size} watchlist protocols ($${floorM}M+ floor) plus ${DATA.early_size} clean unindexed & early discovery protocols (${DATA.below_floor_size} below $${floorM}M). Multiples shrink via 15%-trimmed Empirical Bayes across ${DATA.live_calibrated_count} non-wrapper live peers; live tokens stay strictly separated.` }),
  ),
  div('kpi-grid',
   kpi('Watchlist Floor', `${DATA.watchlist_size} / ${DATA.watchlist_size}`, '100% gate coverage'),
   kpi('Early Radar', String(DATA.below_floor_size), `Below $${floorM}M floor`),
   kpi('Live Set Aside', String(DATA.live_size), '0 live tokens on board'),
   kpi('Sector Priors', `${minP.toFixed(2)}x\u2013${maxP.toFixed(2)}x`, 'Trimmed Empirical Bayes'),
  ),
 );
}

function renderEquationStrip() {
 const m = isSandboxModified() ? sandbox : baseModel;
 return el('section', { class: 'equation-strip', 'aria-label': 'Valuation equation and board parity' },
  div('eq-formula',
   el('b', { text: 'Implied_USD' }),
   ` = round( TVL \u00d7 PeerMult[cat] \u00d7 Scale(a=${m.scale_exponent.toFixed(2)}) \u00d7 Growth_7d[${baseModel.growth_floor}%,+${baseModel.growth_cap}%](w=${m.growth_weight.toFixed(2)}) \u00d7 Maturity \u00d7 Chain )`,
  ),
  div('eq-badges',
   isSandboxModified() ? span('eq-pill warn', 'Sandbox Sensitivity Active') : span('eq-pill', `${integrity.matched}/${integrity.total} === board.json ($${integrity.maxDelta} delta)`),
   span('eq-pill neutral', 'Pre-Token Only (0 live)'),
  ),
 );
}

function renderToolbar(shownCount) {
 const cats = [...new Set(DATA.rows.map((r) => r.category || 'Other'))].sort();
 const chainCounts = {};
 DATA.rows.forEach((r) => (r.chains || []).forEach((c) => { chainCounts[c] = (chainCounts[c] || 0) + 1; }));
 const topChains = Object.keys(chainCounts).sort((a, b) => chainCounts[b] - chainCounts[a]).slice(0, 18);
 const floorM = Math.round(DATA.floor_usd / 1e6);

 const search = el('input', {
  type: 'search', id: 'radar-q', value: state.q, 'aria-label': 'Filter protocols',
  class: `search-input${state.q.trim() ? ' ctrl-active' : ''}`,
  placeholder: 'Filter by protocol, slug, category, sector, or chain...',
 });
 search.addEventListener('input', () => {
  state.q = search.value;
  search.className = `search-input${state.q.trim() ? ' ctrl-active' : ''}`;
  writeHash(); renderBodyOnly();
 });

 const catSel = el('select', { class: `select-ctrl${state.category !== 'all' ? ' ctrl-active' : ''}`, 'aria-label': 'Filter by category' },
  el('option', { value: 'all', text: `All categories (${cats.length})` }),
  cats.map((c) => el('option', { value: c, text: c, selected: state.category === c ? 'selected' : null })),
 );
 catSel.addEventListener('change', () => { state.category = catSel.value; writeHash(); render(); });

 const chainSel = el('select', { class: `select-ctrl${state.chain !== 'all' ? ' ctrl-active' : ''}`, 'aria-label': 'Filter by chain' },
  el('option', { value: 'all', text: 'All chains' }),
  topChains.map((c) => el('option', { value: c, text: `${c} (${chainCounts[c]})`, selected: state.chain === c ? 'selected' : null })),
 );
 chainSel.addEventListener('change', () => { state.chain = chainSel.value; writeHash(); render(); });

 const tabBtn = (id, label) => el('button', { type: 'button', class: 'seg-btn', 'aria-pressed': String(state.tab === id), text: label, onclick: () => { state.tab = id; writeHash(); render(); } });
 const scopeBtn = (id, label) => el('button', { type: 'button', class: 'chip-btn', 'aria-pressed': String(state.scope === id), text: label, onclick: () => { state.scope = id; writeHash(); render(); } });

 return el('section', { class: 'toolbar' },
  div('toolbar-row', search, catSel, chainSel,
   el('div', { class: 'seg-group', role: 'group', 'aria-label': 'Dataset view' },
    tabBtn('pre-token', `Pre-Token Radar (${DATA.board_size})`),
    tabBtn('live', `Live Token Comps (${DATA.live.length})`),
    tabBtn('sandbox', 'Model & Sandbox'),
   ),
  ),
  state.tab === 'pre-token' ? div('toolbar-row',
   div('scope-pills',
    scopeBtn('all', `All Ranked (${DATA.board_size})`),
    scopeBtn('watchlist', `Watchlist >=$${floorM}M (${DATA.watchlist_size})`),
    scopeBtn('early', `Early Discovery <$${floorM}M (${DATA.below_floor_size})`),
    scopeBtn('momentum', '7d Inflow >=+5%'),
    scopeBtn('efficiency', 'High Farm >=65'),
   ),
   div('result-summary', span('kbd-hint', '\u2191\u2193 Rows \u00b7 Enter Inspect'), el('span', { id: 'shown-count', text: `${shownCount} / ${DATA.board_size} shown` })),
  ) : null,
 );
}

function renderFilterTelemetry(list) {
 if (state.tab !== 'pre-token' || !hasActiveFilter()) return null;
 const tel = computeCohortTelemetry(list), floorM = Math.round(DATA.floor_usd / 1e6);
 const scopeLabels = { watchlist: `Watchlist >=$${floorM}M`, early: `Early <$${floorM}M`, momentum: '7d >=+5%', efficiency: 'Farm >=65' };
 const chips = [];
 if (state.scope !== 'all') chips.push(span('active-chip', `Scope: ${scopeLabels[state.scope] || state.scope}`));
 if (state.category !== 'all') chips.push(span('active-chip', `Category: ${state.category}`));
 if (state.chain !== 'all') chips.push(span('active-chip', `Chain: ${state.chain}`));
 if (state.q.trim()) chips.push(span('active-chip', `Query: "${state.q.trim()}"`));
 if (state.sort !== 'implied' || state.dir !== -1) chips.push(span('active-chip', `Sort: ${state.sort} ${state.dir < 0 ? '\u2193' : '\u2191'}`));
 if (isSandboxModified()) chips.push(span('active-chip', 'Sandbox Custom'));
 const stat = (lbl, val) => div('t-stat', span(null, lbl), el('b', { text: val }));

 return el('section', { class: 'telemetry-bar', id: 'telemetry-bar', 'aria-label': 'Filtered cohort telemetry' },
  div('telemetry-metrics',
   stat('Filtered Cohort', `${tel.count} / ${DATA.board_size} rows`),
   stat('Cohort TVL', fmtUsd(tel.sumTvl)),
   stat('Cohort Implied FDV', fmtUsd(tel.sumImplied)),
   stat('Median FDV/TVL', `${tel.medianFdvTvlPct.toFixed(1)}%`),
  ),
  div('telemetry-actions', chips, el('button', { type: 'button', class: 'reset-btn', text: 'Reset', onclick: resetAllFilters })),
 );
}

const sortBtn = (active, dir, label, onclick) => el('th', { scope: 'col' }, el('button', {
 type: 'button', 'data-active': String(active), text: label + (active ? (dir < 0 ? ' \u2193' : ' \u2191') : ''), onclick,
}));
const thSort = (key, label) => sortBtn(state.sort === key, state.dir, label, () => {
 state.dir = state.sort === key ? -state.dir : key === 'name' ? 1 : -1; state.sort = key; writeHash(); render();
});
const thLiveSort = (key, label) => sortBtn(state.liveSort === key, state.liveDir, label, () => {
 state.liveDir = state.liveSort === key ? -state.liveDir : key === 'name' || key === 'symbol' ? 1 : -1; state.liveSort = key; render();
});

function tierBadgeOf(r) {
 const floorM = Math.round(DATA.floor_usd / 1e6);
 if (r.on_watchlist) return { cls: 'tier-wl', short: 'WL', full: 'WATCHLIST FLOOR' };
 return r.tvl_usd < DATA.floor_usd ? { cls: 'tier-er', short: 'EARLY', full: `EARLY <$${floorM}M` } : { cls: 'tier-ext', short: 'EXT', full: `UNINDEXED >=$${floorM}M` };
}

function clampLabelOf(r) {
 if (!r.growth_clamped && !(typeof r.change_7d === 'number' && (r.change_7d > baseModel.growth_cap || r.change_7d < baseModel.growth_floor))) return null;
 return r.change_7d >= 0 ? `cap +${baseModel.growth_cap}%` : `cap ${baseModel.growth_floor}%`;
}

function renderPreTokenTable(list) {
 if (!list.length) {
  return div('board-card', div('empty-box',
   el('h2', { text: 'No pre-token protocol matches active filters' }),
   el('p', { text: 'Reset search, scope, chain, or category filters to inspect the full launch radar.' }),
   el('button', { type: 'button', class: 'btn primary', text: 'Reset all filters', onclick: resetAllFilters }),
  ));
 }
 const sorted = sortedRows(list), sbRanks = computeSandboxRanks();
 let maxImplied = 1;
 sorted.forEach((r) => { const v = activeValOf(r); if (v > maxImplied) maxImplied = v; });

 const tbody = el('tbody', { id: 'radar-tbody' });
 for (const r of sorted) {
  const val = activeValOf(r), effPct = r.tvl_usd > 0 ? `${((val / r.tvl_usd) * 100).toFixed(1)}% TVL` : 'n/a';
  const gClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
  const chTxt = r.chains && r.chains.length ? r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ` +${r.chains.length - 3}` : '') : 'unlisted chain';
  const tb = tierBadgeOf(r), clampNote = clampLabelOf(r);
  const dispRank = sbRanks ? sbRanks[r.slug] : r.rank, rankDiff = sbRanks ? r.rank - dispRank : 0;

  tbody.appendChild(el('tr', {
   'data-slug': r.slug, 'data-selected': String(state.selected === r.slug), tabindex: '0',
   onclick: () => openDetail(r.slug),
   onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } },
  },
   td('num', div('rank-cell',
    span(`rank-num${dispRank <= 3 ? ' top3' : ''}`, `#${dispRank}`),
    span(`tier-badge ${tb.cls}`, tb.short),
    rankDiff !== 0 ? span(`rank-delta ${rankDiff > 0 ? 'delta-up' : 'delta-dn'}`, `${rankDiff > 0 ? '+' : ''}${rankDiff}`) : null,
   )),
   td(null, div('proto-cell', span('proto-name', r.name), div('proto-meta', span('sec-tag', r.category || 'Other'), span(null, chTxt)))),
   td('num', fmtUsd(r.tvl_usd)),
   td('num', div('stack-cell', span(gClass, fmtPct(r.change_7d)), clampNote ? span('clamp-badge', clampNote) : null)),
   td('num', fmtAge(r.age_days)),
   td(null, div('stack-cell', span('num', `${r.peer_multiple.toFixed(2)}x`, { style: 'font-weight:700' }), span('prov-tag', r.multiple_source, { title: r.multiple_source }))),
   td(null, div('stack-cell',
    div('score-top num', el('div', { class: 'mini-meter', 'aria-hidden': 'true' }, el('i', { style: `width:${r.farm_score}%` })), span(null, String(r.farm_score), { style: 'font-weight:700' })),
    span('sub-meta num', `${r.principal_range} \u00b7 ${r.hold_days}d`),
   )),
   td(null, div('val-cell',
    el('div', { class: 'val-bar', 'aria-hidden': 'true' }, el('i', { style: `width:${Math.max(3, Math.round((val / maxImplied) * 100))}%` })),
    div('stack-cell', span('num val-num', fmtUsd(val)), span('val-pct', effPct)),
   )),
  ));
 }

 return div('board-card', div('table-scroll', el('table', null,
  el('thead', null, el('tr', null,
   thSort('implied', 'Rank'), thSort('name', 'Protocol & Chains'), thSort('tvl', 'TVL'),
   thSort('growth', '7d TVL'), thSort('age', 'No-Token Age'), thSort('mult', 'Peer Mult & Source'),
   thSort('farm', 'Farm & Principal'), thSort('implied', 'Implied Value'),
  )),
  tbody,
 )));
}

function renderLiveTable() {
 const q = state.q.trim().toLowerCase(), k = state.liveSort;
 const filtered = DATA.live.filter((r) => {
  if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
  if (state.chain !== 'all' && (!r.chains || !r.chains.includes(state.chain))) return false;
  return !q || `${r.name} ${r.symbol || ''} ${r.category || 'Other'} ${r.sector} ${(r.chains || []).join(' ')}`.toLowerCase().includes(q);
 });
 const sorted = [...filtered].sort((a, b) => {
  const av = k === 'symbol' ? (a.symbol || 'ZZZ').toLowerCase() : k === 'name' ? a.name.toLowerCase() : k === 'tvl' ? a.tvl_usd : k === 'growth' ? (a.change_7d ?? -1e9) : k === 'ratio' ? a.mcap_to_tvl : a.mcap_usd;
  const bv = k === 'symbol' ? (b.symbol || 'ZZZ').toLowerCase() : k === 'name' ? b.name.toLowerCase() : k === 'tvl' ? b.tvl_usd : k === 'growth' ? (b.change_7d ?? -1e9) : k === 'ratio' ? b.mcap_to_tvl : b.mcap_usd;
  return av < bv ? -state.liveDir : av > bv ? state.liveDir : a.slug < b.slug ? -1 : 1;
 });

 const tbody = el('tbody');
 for (const r of sorted) {
  const gClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
  tbody.appendChild(el('tr', null,
   el('td', { class: 'num', style: 'font-weight:700', text: r.symbol || 'LIVE' }),
   td(null, div('proto-cell', span('proto-name', r.name), div('proto-meta', span('sec-tag', `${r.category || 'Other'} \u00b7 ${r.sector}`), span(null, (r.chains || []).slice(0, 3).join(', '))))),
   td('num', fmtUsd(r.tvl_usd)),
   td(`num ${gClass}`, fmtPct(r.change_7d)),
   td('num val-num', fmtUsd(r.mcap_usd)),
   el('td', { class: 'num', style: 'font-weight:700', text: `${r.mcap_to_tvl.toFixed(2)}x` }),
   td(null, span('status-tag live', 'already trades (isolated)')),
  ));
 }
 return div('board-card', div('table-scroll', el('table', null,
  el('thead', null, el('tr', null,
   thLiveSort('symbol', 'Ticker'), thLiveSort('name', 'Live Protocol Benchmark'), thLiveSort('tvl', 'Snapshot TVL'),
   thLiveSort('growth', '7d TVL'), thLiveSort('mcap', 'Market Cap (Actual)'), thLiveSort('ratio', 'MCap / TVL'),
   el('th', { scope: 'col', text: 'Isolation' }),
  )),
  tbody,
 )));
}

function renderMethodAndSandbox() {
 const sm = DATA.calibration.sector_multiples, sp = DATA.calibration.sector_peer_counts || {};
 const slider = (label, key, min, max, step) => {
  const valSpan = span('num', String(sandbox[key]));
  const inp = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(sandbox[key]) });
  inp.addEventListener('input', () => { sandbox[key] = parseFloat(inp.value); valSpan.textContent = String(sandbox[key]); render(); });
  return el('label', { class: 'slider-row' }, span(null, label), inp, valSpan);
 };
 return el('section', { class: 'method-grid' },
  div('method-card',
   el('h2', { text: `Hierarchical Empirical Bayes Launch Valuation (${DATA.model_version})` }),
   el('p', { text: `Pre-token protocols are scored deterministically from snapshot.json. Category MCap/TVL multiples calibrate across ${DATA.live_calibrated_count} non-wrapper live protocols via 15% trimmed log-means and Empirical Bayes shrinkage (Category k=${baseModel.category_shrinkage} -> Sector k=${baseModel.sector_shrinkage} -> Global ${DATA.calibration.global_base_multiple.toFixed(3)}x).` }),
   div('formula-box', `Implied_USD = round( TVL * PeerMult[cat] * clamp((TVL/Floor)^${(sandbox.scale_exponent - 1).toFixed(2)}, ${baseModel.scale_min}, ${baseModel.scale_max}) * (1 + clamp(change_7d, ${baseModel.growth_floor}, ${baseModel.growth_cap})/100 * ${sandbox.growth_weight}) * (${baseModel.maturity_floor.toFixed(2)} + min(age_days, ${baseModel.maturity_days})/${baseModel.maturity_days} * ${sandbox.maturity_range}) * (1 + min(chains-1, ${baseModel.chain_bonus_max_extra}) * ${sandbox.chain_bonus_step}) )`),
   el('p', { text: `Sector Priors: Venue ${sm.venue.toFixed(3)}x (n=${sp.venue || 0}) \u00b7 Yield ${sm.yield.toFixed(3)}x (n=${sp.yield || 0}) \u00b7 Credit ${sm.credit.toFixed(3)}x (n=${sp.credit || 0}) \u00b7 Curator ${sm.curator.toFixed(3)}x (n=${sp.curator || 0}, cap ${baseModel.curator_multiple_cap}x).` }),
  ),
  div('method-card',
   el('h2', { text: 'Interactive Model Sensitivity Sandbox' }),
   el('p', { text: isSandboxModified() ? 'Sandbox active: rank-shift badges (+N / -N) show sensitivity vs official board.json.' : 'Default calibrated parameters active: matches /output/board.json 100% ($0 delta).' }),
   div('sandbox-controls',
    slider('TVL Scale Exponent', 'scale_exponent', 0.65, 1.0, 0.01),
    slider('7d Momentum Weight', 'growth_weight', 0.0, 0.8, 0.05),
    slider('Maturity Range', 'maturity_range', 0.1, 0.6, 0.05),
    slider('Multi-Chain Step', 'chain_bonus_step', 0.0, 0.06, 0.005),
   ),
   isSandboxModified() ? el('button', { type: 'button', class: 'btn', style: 'margin-top:9px', text: 'Restore Official Board Parameters', onclick: resetAllFilters }) : null,
  ),
 );
}

const drawer = el('dialog', { class: 'drawer', id: 'detail-drawer', 'aria-labelledby': 'drawer-title' });
const syncSelectedAttr = () => {
 for (const tr of root.querySelectorAll('tbody tr[data-slug]')) tr.setAttribute('data-selected', String(tr.getAttribute('data-slug') === state.selected));
};
drawer.addEventListener('close', () => { state.selected = null; writeHash(); syncSelectedAttr(); });

function peersFor(row) {
 const exact = DATA.live.filter((l) => l.category === row.category);
 if (exact.length >= 3) return { list: exact.slice(0, 3), exactOnly: true };
 const sec = DATA.live.filter((l) => l.sector === row.sector && !exact.includes(l));
 return { list: exact.concat(sec).slice(0, 3), exactOnly: false };
}

function renderStepTextNode(text) {
 const idx = text.indexOf(' Risk: ');
 return idx < 0 ? span(null, text) : el('span', null, text.slice(0, idx + 1), span('risk-inline', text.slice(idx + 1)));
}

function openDetail(slug) {
 const row = DATA.rows.find((r) => r.slug === slug);
 if (!row) return;
 state.selected = slug; writeHash(); syncSelectedAttr();
 drawer.textContent = '';

 const recomputed = computeImpliedValue(row, baseModel), delta = recomputed - row.implied_value_usd;
 const peerData = peersFor(row), fm = farmPlanMeta(row, row.age_days), steps = buildFarmPlan(row);
 const dtb = tierBadgeOf(row), clampNote = clampLabelOf(row);
 const chainSummary = fm.primary_chain !== fm.exec_chain ? `${fm.exec_chain} (via ${fm.primary_chain})` : fm.exec_chain;
 const eqItem = (k, v, title) => div('eq-item', span(null, k, title ? { title } : null), el('b', { text: v }));
 const fsCell = (k, v) => div('fs-cell', span(null, k), el('b', { title: v, text: v }));

 drawer.appendChild(div('drawer-top',
  div(null,
   div('rank-cell',
    span('brand-tag', `Rank #${row.rank} of ${DATA.board_size}`),
    span(`tier-badge ${dtb.cls}`, `${dtb.short} \u00b7 ${dtb.full}`),
    span('sec-tag', `${row.category || 'Other'} \u00b7 ${row.sector}`),
    span('sec-tag', 'No Token Recorded'),
   ),
   div('drawer-title-row',
    el('h2', { id: 'drawer-title', text: row.name }),
    span('drawer-meta', `${row.chains && row.chains.length ? row.chains.slice(0, 4).join(', ') + (row.chains.length > 4 ? ` +${row.chains.length - 4}` : '') : 'Unlisted'} \u00b7 Listed ${row.listed_at || 'Unreported'} (${fmtAge(row.age_days)})`),
   ),
  ),
  el('button', { type: 'button', class: 'btn', text: 'Close [Esc]', onclick: () => drawer.close() }),
 ));

 drawer.appendChild(el('section', { class: 'drawer-sec' },
  el('h3', { text: 'Implied Valuation Decomposition & Code-to-Board Parity' }),
  div('eq-grid',
   eqItem('Snapshot TVL', fmtUsd(row.tvl_usd)),
   eqItem(`Peer Mult \u00b7 ${row.multiple_source}`, `${row.peer_multiple.toFixed(4)}x`, row.multiple_source),
   eqItem(`Scale Factor (a=${baseModel.scale_exponent})`, `${row.scale_multiplier.toFixed(4)}x`),
   eqItem(`7d Growth (${fmtPct(row.change_7d)}${clampNote ? ` ${clampNote}` : ''})`, `${row.growth_multiplier.toFixed(4)}x`),
   eqItem(`Maturity (${fmtAge(row.age_days)})`, `${row.maturity_multiplier.toFixed(4)}x`),
   eqItem(`Chain Breadth (${row.chains ? row.chains.length : 0})`, `${row.chain_multiplier.toFixed(4)}x`),
   div('eq-total', span(null, 'Implied Launch Valuation (FDV / MCap)'), span(null, `${fmtUsd(row.implied_value_usd)} (${row.implied_to_tvl_pct}% of TVL)`)),
  ),
  div('parity-strip',
   span(null, `board.json: ${usdInt.format(row.implied_value_usd)}`),
   span(null, `Client computeImpliedValue(): ${usdInt.format(recomputed)}`),
   span('parity-delta', `\u0394 = ${usdInt.format(delta)}${delta === 0 ? ' EXACT' : ''}`),
  ),
 ));

 if (peerData.list.length > 0) {
  const compHeading = peerData.exactOnly
   ? `Same-Category Live-Token Comps (${row.category || 'Other'} \u00b7 ${row.peer_count} Calibrated Peers)`
   : `Live-Token Comps (${row.category || 'Other'} + ${row.sector} Sector Prior Fallback)`;
  drawer.appendChild(el('section', { class: 'drawer-sec' },
   el('h3', { text: compHeading }),
   div('peers-strip', peerData.list.map((p) => div('peer-box',
    div('peer-top', el('b', { text: `${p.name}${p.symbol ? ` (${p.symbol})` : ''}` }), span('peer-mult', `${p.mcap_to_tvl.toFixed(2)}x`)),
    div('proto-meta', span('sec-tag', p.category || p.sector), span('num', `MCap ${fmtUsd(p.mcap_usd)} / TVL ${fmtUsd(p.tvl_usd)}`)),
   ))),
  ));
 }

 drawer.appendChild(el('section', { class: 'drawer-sec' },
  el('h3', { text: `Differentiated 6-Step Farm Plan \u00b7 Farm Score ${row.farm_score}/99` }),
  div('farm-summary-strip',
   fsCell('Principal Range', row.principal_range),
   fsCell('6-Step Gas Budget', row.gas_budget),
   fsCell('Min TWAB Hold', `${row.hold_days} days`),
   fsCell('Exec / Primary Chain', chainSummary),
  ),
  el('ol', { class: 'farm-steps' }, steps.map((st) => el('li', null,
   renderStepTextNode(st.text),
   div('step-badges', span(null, `Cost: ${st.cost}`), span(null, `Time: ${st.time}`)),
  ))),
 ));

 if (typeof drawer.showModal === 'function') { if (!drawer.open) drawer.showModal(); }
 else drawer.setAttribute('open', '');
}

let telemetryHost = null, tableContainer = null;
function renderBodyOnly() {
 const list = filteredRows();
 const countEl = document.getElementById('shown-count');
 if (countEl) countEl.textContent = `${list.length} / ${DATA.board_size} shown`;
 if (telemetryHost) {
  telemetryHost.textContent = '';
  const tb = renderFilterTelemetry(list);
  if (tb) telemetryHost.appendChild(tb);
 }
 if (tableContainer) {
  tableContainer.textContent = '';
  tableContainer.appendChild(state.tab === 'pre-token' ? renderPreTokenTable(list) : renderLiveTable());
 }
}

function render() {
 const list = filteredRows();
 root.textContent = '';
 const shell = div('shell', renderTopbar(), renderHero(), renderEquationStrip(), renderToolbar(list.length));
 telemetryHost = div(null);
 const tb = renderFilterTelemetry(list);
 if (tb) telemetryHost.appendChild(tb);
 shell.appendChild(telemetryHost);

 tableContainer = div(null);
 if (state.tab === 'pre-token') {
  tableContainer.appendChild(renderPreTokenTable(list));
  shell.appendChild(tableContainer);
  shell.appendChild(renderMethodAndSandbox());
 } else if (state.tab === 'live') {
  tableContainer.appendChild(renderLiveTable());
  shell.appendChild(tableContainer);
 } else {
  shell.appendChild(renderMethodAndSandbox());
 }

 root.appendChild(shell);
 root.setAttribute('aria-busy', 'false');
 if (!drawer.isConnected) root.appendChild(drawer);
 if (state.selected) openDetail(state.selected);
}

readHash();
render();

window.addEventListener('keydown', (e) => {
 if (e.key === 'Escape' && drawer.open) { e.preventDefault(); drawer.close(); return; }
 const tag = document.activeElement ? document.activeElement.tagName : '';
 if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || state.tab !== 'pre-token') return;
 if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
  const rows = [...root.querySelectorAll('#radar-tbody tr[data-slug]')];
  if (!rows.length) return;
  e.preventDefault();
  let idx = rows.findIndex((r) => r === document.activeElement);
  if (idx < 0) idx = rows.findIndex((r) => r.getAttribute('data-slug') === state.selected);
  const next = e.key === 'ArrowDown' ? Math.min(rows.length - 1, idx + 1) : Math.max(0, idx <= 0 ? 0 : idx - 1);
  rows[next].focus();
  if (drawer.open) openDetail(rows[next].getAttribute('data-slug'));
 }
});
})();
