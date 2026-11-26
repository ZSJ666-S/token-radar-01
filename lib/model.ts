// Token Launch Radar valuation & farm-planning engine (Node 22 native TypeScript, standard library only).
//
// Reads a sealed DefiLlama protocol snapshot, calibrates two-level Hierarchical Empirical Bayes MCap/TVL
// multiples directly from the snapshot's own live-token cohort (shrinking granular categories toward four
// economic business-model archetypes and the global live median), scores every qualifying pre-token protocol
// (all watchlist protocols as the floor, plus clean off-watchlist & early below-floor pre-token protocols),
// and derives chain- and category-specific farm plans with explicit capital, gas, and holding windows.
//
// Zero protocol names are hardcoded: every valuation and farm step follows strictly from snapshot fields.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export type SectorKey = 'venue' | 'yield' | 'credit' | 'curator';

export interface ModelConstants {
  scale_exponent: number;
  scale_min: number;
  scale_max: number;
  sector_shrinkage: number;
  category_shrinkage: number;
  multiple_floor: number;
  multiple_cap: number;
  curator_multiple_cap: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  chain_bonus_step: number;
  chain_bonus_max_extra: number;
}

export const MODEL: ModelConstants = {
  scale_exponent: 0.82,
  scale_min: 0.32,
  scale_max: 2.2,
  sector_shrinkage: 5,
  category_shrinkage: 5,
  multiple_floor: 0.045,
  multiple_cap: 0.75,
  curator_multiple_cap: 0.18,
  growth_weight: 0.4,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.7,
  maturity_range: 0.35,
  maturity_days: 1095,
  unknown_age_days: 365,
  chain_bonus_step: 0.025,
  chain_bonus_max_extra: 5,
};

export const MODEL_VERSION = 'eb-radar-v2';

/** Maximum early/off-watchlist clean pre-token protocols to add alongside the mandatory watchlist. */
export const MAX_EXTRA_ROWS = 220;

/** Maximum live-token benchmark protocols carried into data.js for peer comparison & live view. */
export const LIVE_BENCH_ROWS = 48;

export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

export interface PeerCalibration {
  global_base_multiple: number;
  sector_multiples: Record<SectorKey, number>;
  category_multiples: Record<string, number>;
  category_peer_counts: Record<string, number>;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  sector: SectorKey;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  on_watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  implied_to_tvl_pct: number;
  farm_score: number;
  model: {
    peer_multiple: number;
    scale_multiplier: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    chain_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  sector: SectorKey;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  on_watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  implied_to_tvl_pct: number;
  farm_score: number;
  peer_multiple: number;
  scale_multiplier: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  chain_multiplier: number;
}

export interface LiveRow {
  slug: string;
  name: string;
  symbol: string | null;
  category: string | null;
  sector: SectorKey;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  mcap_to_tvl: number;
  change_7d: number | null;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  calibration: PeerCalibration;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  below_floor_size: number;
  live_size: number;
  live_calibrated_count: number;
  rows: RadarRow[];
  live: LiveRow[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const round2 = (n: number): number => Math.round(n * 100) / 100;

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : 0.5 * (sorted[mid - 1]! + sorted[mid]!);
}

/** Whole UTC days from `listedAt` to `asOf`, clamped at zero; null when absent or malformed. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/**
 * Maps any DefiLlama category string into one of four DeFi business-model archetypes based on
 * fee-velocity and balance-sheet pass-through structure. Purely structural; no protocol names used.
 */
export function sectorArchetype(category: string | null): SectorKey {
  const c = (category ?? '').toLowerCase();
  if (
    c.includes('derivative') ||
    c.includes('perpetual') ||
    c.includes('option') ||
    c.includes('prediction') ||
    c.includes('dex') ||
    c.includes('chain') ||
    c.includes('payment') ||
    c.includes('launchpad') ||
    c.includes('otc') ||
    c.includes('privacy')
  ) {
    return 'venue';
  }
  if (
    c.includes('basis') ||
    c.includes('yield') ||
    c.includes('farm') ||
    c.includes('liquidity manager') ||
    c.includes('index')
  ) {
    return 'yield';
  }
  if (
    c.includes('curator') ||
    c.includes('allocator') ||
    c.includes('staking') ||
    c.includes('restak') ||
    c.includes('wrapper') ||
    c.includes('incentive') ||
    c.includes('bridge')
  ) {
    return 'curator';
  }
  return 'credit';
}

const VERSIONED_NAME = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
const WRAPPER_WORDS = /\b(wrapped|staked|staking|bridged)\b/i;
const WRAPPER_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'Anchor BTC',
  'Decentralized BTC',
  'Stablecoin Wrapper',
  'CEX',
]);

/** Whether DefiLlama records no live token on this protocol entry. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

const GENERIC_ROOT_WORDS = new Set([
  'open', 'meta', 'omni', 'zero', 'hyper', 'super', 'liquid', 'prime', 'stable',
  'yield', 'alpha', 'delta', 'crypto', 'chain', 'protocol', 'defi', 'dex', 'swap',
  'lend', 'perp', 'vault', 'core', 'base', 'real', 'blue', 'gold', 'star', 'flux',
]);

/**
 * Structural filter for non-watchlist pre-token candidates: applies the house watchlist's wrapper,
 * staked-asset, bridge, CEX, and version-suffix exclusions, plus filters child strategy pools whose
 * leading slug/brand token already belongs to a live-token protocol in the same snapshot.
 */
export function isCleanPreTokenCandidate(p: SnapshotProtocol, liveRootTokens: ReadonlySet<string>): boolean {
  if (!isPreToken(p)) return false;
  if (WRAPPER_CATEGORIES.has(p.category ?? '')) return false;
  if (VERSIONED_NAME.test(p.name)) return false;
  if (EXCHANGE_PREFIX.test(p.name)) return false;
  if (WRAPPER_WORDS.test(p.name)) return false;
  const leadSlug = (p.slug.split('-')[0] ?? '').toLowerCase();
  if (leadSlug.length >= 3 && !GENERIC_ROOT_WORDS.has(leadSlug) && liveRootTokens.has(leadSlug)) return false;
  const leadName = (p.name.split(/\s+/)[0] ?? '').toLowerCase();
  if (leadName.length >= 3 && !GENERIC_ROOT_WORDS.has(leadName) && liveRootTokens.has(leadName)) return false;
  return true;
}

/** Structural multipliers shared across live peer normalization and pre-token valuation. */
export function structuralMultipliers(
  p: Pick<SnapshotProtocol, 'tvl_usd' | 'change_7d' | 'chains'>,
  age: number | null,
  floorUsd: number,
  model: ModelConstants,
): {
  scaleMult: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  chainMult: number;
  combined: number;
} {
  const refFloor = Math.max(1, floorUsd);
  const scaleMult = clamp(Math.pow(Math.max(1, p.tvl_usd) / refFloor, model.scale_exponent - 1), model.scale_min, model.scale_max);
  const growthPct = clamp(finite(p.change_7d, 0), model.growth_floor, model.growth_cap);
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (clamp(ageForModel, 0, model.maturity_days) / model.maturity_days) * model.maturity_range;
  const extraChains = clamp((p.chains?.length ?? 1) - 1, 0, model.chain_bonus_max_extra);
  const chainMult = 1 + extraChains * model.chain_bonus_step;
  return {
    scaleMult,
    growthPct,
    growthMult,
    maturityMult,
    chainMult,
    combined: scaleMult * growthMult * maturityMult * chainMult,
  };
}

/**
 * Calibrates Empirical Bayes MCap/TVL multiples directly from the snapshot's own live-token protocols:
 *   Level 0: Global log-median of residual MCap / (TVL x structuralFactors)
 *   Level 1: Sector archetype prior shrunk toward Global log-median (pseudocount = sector_shrinkage)
 *   Level 2: Category multiple shrunk toward Sector prior (pseudocount = category_shrinkage)
 */
export function calibratePeerMultiples(snapshot: Snapshot, model: ModelConstants = MODEL): { calibration: PeerCalibration; liveCount: number } {
  const livePeers = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && p.category !== 'CEX',
  );

  if (livePeers.length === 0) {
    const fallback: PeerCalibration = {
      global_base_multiple: 0.22,
      sector_multiples: { venue: 0.36, yield: 0.24, credit: 0.18, curator: 0.12 },
      category_multiples: {},
      category_peer_counts: {},
    };
    return { calibration: fallback, liveCount: 0 };
  }

  const residuals = livePeers.map((p) => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    const f = structuralMultipliers(p, age, snapshot.floor_usd, model);
    const ratio = clamp((p.mcap_usd ?? 0) / (p.tvl_usd * f.combined), 0.015, 4.0);
    return Math.log(ratio);
  });

  const globalLogMed = median(residuals);
  const bySector: Record<SectorKey, number[]> = { venue: [], yield: [], credit: [], curator: [] };
  const byCat = new Map<string, number[]>();

  livePeers.forEach((p, idx) => {
    const r = residuals[idx]!;
    const sec = sectorArchetype(p.category);
    bySector[sec].push(r);
    const catKey = p.category ?? 'Other';
    const list = byCat.get(catKey);
    if (list !== undefined) list.push(r);
    else byCat.set(catKey, [r]);
  });

  const sectorLogPriors = {} as Record<SectorKey, number>;
  const sectorMultiples = {} as Record<SectorKey, number>;
  for (const sec of ['venue', 'yield', 'credit', 'curator'] as const) {
    const arr = bySector[sec];
    const med = arr.length > 0 ? median(arr) : globalLogMed;
    const shrunkLog = (arr.length * med + model.sector_shrinkage * globalLogMed) / (arr.length + model.sector_shrinkage);
    sectorLogPriors[sec] = shrunkLog;
    const cap = sec === 'curator' ? Math.min(model.multiple_cap, model.curator_multiple_cap) : model.multiple_cap;
    sectorMultiples[sec] = round4(clamp(Math.exp(shrunkLog), model.multiple_floor, cap));
  }

  const categoryMultiples: Record<string, number> = {};
  const categoryPeerCounts: Record<string, number> = {};
  for (const [catKey, arr] of [...byCat.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
    const sec = sectorArchetype(catKey === 'Other' ? null : catKey);
    const prior = sectorLogPriors[sec];
    const shrunkLog = (arr.length * median(arr) + model.category_shrinkage * prior) / (arr.length + model.category_shrinkage);
    const cap = sec === 'curator' ? Math.min(model.multiple_cap, model.curator_multiple_cap) : model.multiple_cap;
    categoryMultiples[catKey] = round4(clamp(Math.exp(shrunkLog), model.multiple_floor, cap));
    categoryPeerCounts[catKey] = arr.length;
  }

  return {
    calibration: {
      global_base_multiple: round4(clamp(Math.exp(globalLogMed), model.multiple_floor, model.multiple_cap)),
      sector_multiples: sectorMultiples,
      category_multiples: categoryMultiples,
      category_peer_counts: categoryPeerCounts,
    },
    liveCount: livePeers.length,
  };
}

/** Resolves a protocol's rounded 4-decimal peer multiple from the snapshot calibration. */
export function peerMultipleFor(category: string | null, calibration: PeerCalibration): number {
  const catKey = category ?? 'Other';
  const direct = calibration.category_multiples[catKey];
  if (direct !== undefined) return direct;
  return calibration.sector_multiples[sectorArchetype(category)];
}

/**
 * Exact integer USD implied token valuation. Uses rounded 4-decimal intermediate multipliers so
 * client-side recomputation in dashboard/app.js reproduces board.json to the exact dollar.
 */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  floorUsd: number,
  calibration: PeerCalibration,
  model: ModelConstants = MODEL,
): {
  implied: number;
  peerMult: number;
  scaleMult: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  chainMult: number;
  age: number | null;
  impliedToTvlPct: number;
  farmScore: number;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const raw = structuralMultipliers(protocol, age, floorUsd, model);
  const peerMult = peerMultipleFor(protocol.category, calibration);
  const scaleMult = round4(raw.scaleMult);
  const growthMult = round4(raw.growthMult);
  const maturityMult = round4(raw.maturityMult);
  const chainMult = round4(raw.chainMult);
  const implied = Math.max(1, Math.round(protocol.tvl_usd * peerMult * scaleMult * growthMult * maturityMult * chainMult));
  const impliedToTvlPct = protocol.tvl_usd > 0 ? round2((implied / protocol.tvl_usd) * 100) : 0;
  // Farm opportunity score (15..98): rewards high implied FDV/TVL share, non-diluted sweet-spot TVL ($10M-$350M), and positive 7d inflow
  const effNorm = clamp(impliedToTvlPct / 36, 0, 1);
  const tvlMillions = Math.max(1, protocol.tvl_usd / 1e6);
  const sweetSpot = tvlMillions <= 350 ? clamp(Math.log10(tvlMillions / 4) / 1.95, 0.25, 1) : clamp(1 - Math.log10(tvlMillions / 350) * 0.45, 0.25, 1);
  const momNorm = clamp((raw.growthPct + 20) / 60, 0, 1);
  const farmScore = Math.round(clamp((0.50 * effNorm + 0.28 * sweetSpot + 0.22 * momNorm) * 100, 15, 98));
  return {
    implied,
    peerMult,
    scaleMult,
    growthPct: round2(raw.growthPct),
    growthMult,
    maturityMult,
    chainMult,
    age,
    impliedToTvlPct,
    farmScore,
  };
}

/** Selects the lowest-gas execution chain when a protocol deploys across multiple chains, else its primary chain. */
export function executionChainOf(chains: string[]): { primary: string; execChain: string; lowGas: boolean } {
  if (chains.length === 0) return { primary: 'its main chain', execChain: 'its main chain', lowGas: false };
  const primary = chains[0]!;
  const lowGasSet = new Set([
    'Base', 'Arbitrum', 'Optimism', 'Solana', 'Sui', 'Aptos', 'Monad', 'Sonic', 'Ink',
    'Unichain', 'Polygon', 'Avalanche', 'Stellar', 'Algorand', 'Flare', 'Berachain',
    'Linea', 'Scroll', 'Mantle', 'Blast', 'Plume Mainnet', 'Binance', 'Sei', 'Starknet',
  ]);
  const preferred = chains.find((c) => lowGasSet.has(c)) ?? primary;
  const isL1Heavy = preferred === 'Ethereum' || preferred === 'Bitcoin';
  return { primary, execChain: preferred, lowGas: !isL1Heavy };
}

export function capitalPlanFor(tvlUsd: number): { capital: number; minHoldDaysBonus: number } {
  if (tvlUsd >= 1_500_000_000) return { capital: 1000, minHoldDaysBonus: 0 };
  if (tvlUsd >= 350_000_000) return { capital: 500, minHoldDaysBonus: 0 };
  if (tvlUsd >= 75_000_000) return { capital: 250, minHoldDaysBonus: 15 };
  return { capital: 150, minHoldDaysBonus: 15 };
}

export function holdDaysFor(age: number | null, bonus: number): number {
  const base = age === null ? 45 : age < 180 ? 60 : age < 540 ? 45 : 30;
  return Math.min(75, base + bonus);
}

/** Formats a single farm step within the gate's strict 20..600 character rule. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`.trim();
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Maintain active position through snapshot.`;
  return s;
}

/**
 * Generates six concrete, non-slogan farm steps tailored to the protocol's category, chains, TVL,
 * tokenless runway, and gas environment. Identical logic runs in dashboard/app.js.
 */
export function farmSteps(p: Pick<SnapshotProtocol, 'name' | 'category' | 'chains' | 'tvl_usd'>, age: number | null): FarmStep[] {
  const { primary, execChain, lowGas } = executionChainOf(p.chains);
  const { capital, minHoldDaysBonus } = capitalPlanFor(p.tvl_usd);
  const holdDays = holdDaysFor(age, minHoldDaysBonus);
  const setupGas = lowGas ? '$0.15-$0.80 in L2/alt-L1 gas' : '$4-$10 in L1 gas (execute during sub-15 gwei UTC off-peak)';
  const weeklyGas = lowGas ? '$0.10-$0.40 per interaction' : '$2-$5 per on-chain interaction';
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;

  let coreAction: string;
  let cadenceAction: string;

  if (c.includes('curator') || c.includes('allocator')) {
    coreAction = `Deposit $${capital} of USDC or WETH directly into ${name}'s flagship curated vault on ${execChain} and hold the native vault share receipt in your wallet without transferring it to unindexed third-party wrappers.`;
    cadenceAction = `Rebalance or add a $${Math.max(25, Math.round(capital * 0.1))} top-up once every two weeks on ${execChain} and check vault utilization so points or share-days accrue across consecutive epoch snapshots.`;
  } else if (c.includes('lend') || c.includes('collateral') || c.includes('uncollateralized')) {
    coreAction = `Supply $${capital} of blue-chip collateral (USDC or WETH) to ${name} on ${execChain} and open a conservative 30% LTV borrow loop so both supply and borrow volume register, keeping health factor above 1.85.`;
    cadenceAction = `Repay 10% of borrowed balance and re-borrow bi-weekly on ${execChain} while claiming any accrued base yield to establish recurring active-borrower history.`;
  } else if (c.includes('cdp') || c.includes('stable')) {
    coreAction = `Lock $${capital} of collateral in ${name} on ${execChain} to mint its native stable asset at a 220%+ collateralization ratio, then stake or LP the minted stable in ${name}'s native stability or savings module.`;
    cadenceAction = `Adjust collateral buffer if asset volatility exceeds 15% and complete one native mint, swap, or stability-pool compound every 14 days on ${execChain}.`;
  } else if (c.includes('perpetual') || c.includes('derivative') || c.includes('option')) {
    coreAction = `Deposit $${capital} of USDC margin into ${name} on ${execChain} and place maker-limit orders on liquid BTC or ETH contracts at <=2x effective leverage, offsetting directional delta rather than holding naked leverage.`;
    cadenceAction = `Generate 2-3 resting maker fills and hold an overnight low-leverage hedged position twice per week so both maker volume and open-interest duration are scored.`;
  } else if (c.includes('basis')) {
    coreAction = `Mint or deposit $${capital} into ${name}'s delta-neutral basis vault on ${execChain} and lock or stake the yield-bearing receipt in the protocol's longest non-penalized points tier.`;
    cadenceAction = `Verify funding-rate regime weekly; when 7-day funding turns negative for >72 hours, rotate to ${name}'s liquid unstaked receipt tier rather than force-exiting early.`;
  } else if (c.includes('dex') || c.includes('liquidity manager')) {
    coreAction = `Provide $${capital} of two-sided liquidity into ${name}'s deepest fee-generating pair (USDC/native or correlated pair) on ${execChain} and route 2-3 organic swaps through ${name}'s own router.`;
    cadenceAction = `Collect accrued LP fees and execute one organic swap on ${execChain} every 7-10 days, keeping range width wide enough to avoid frequent impermanent-loss rebalancing.`;
  } else if (c.includes('prediction')) {
    coreAction = `Fund $${capital} of USDC on ${name} (${execChain}) and place resting two-sided limit orders near mid-price across 3-5 high-volume markets with clear resolution criteria and >14 days to expiry.`;
    cadenceAction = `Rotate resolved market proceeds into 2 new active markets each week to build distinct-market count, maker liquidity score, and cumulative notional volume.`;
  } else if (c.includes('rwa')) {
    coreAction = `Confirm wallet eligibility on ${name}'s official portal (permissionless secondary pool vs KYC primary mint), then acquire or mint $${capital} of ${name}'s yield-bearing RWA token on ${execChain}.`;
    cadenceAction = `Hold the RWA receipt continuously in self-custody or supply it to ${name}'s designated composable liquidity pool on ${execChain}, verifying NAV redemption liquidity bi-weekly.`;
  } else if (c.includes('restak') || c.includes('staking')) {
    coreAction = `Stake or restake $${capital} worth of the underlying native asset through ${name} on ${execChain}, delegating to an active verified operator with <10% commission.`;
    cadenceAction = `Check operator uptime and restaking points multiplier every two weeks, compounding any liquid reward distributions on ${execChain}.`;
  } else if (c.includes('chain') || c.includes('payment')) {
    coreAction = `Bridge $${capital} of canonical USDC or native gas onto ${primary} via its official canonical bridge and deploy liquidity across at least two native ecosystem contracts tracked under ${name}.`;
    cadenceAction = `Maintain active wallet cadence across 4+ distinct weeks on ${primary} (1-2 native transfers, swaps, or contract calls per week) with at least $20 of resting balance.`;
  } else {
    coreAction = `Supply $${capital} of USDC into ${name}'s primary liquidity vault or pool on ${execChain} and retain the protocol receipt token directly in your farming wallet.`;
    cadenceAction = `Complete one qualifying contract interaction (compound, rebalance, or governance/gauge vote) on ${execChain} every 10-14 days to sustain multi-week activity.`;
  }

  const routeNote =
    primary !== execChain
      ? `Provision a dedicated hardware-backed wallet and fund $${capital + 15} on ${execChain} (chosen over ${primary} for lower execution gas while still counted in ${name}'s multi-chain TVL).`
      : `Provision a dedicated hardware-backed wallet with clean funding history (no shared sybil dust transfers) and bridge $${capital + 15} plus native gas onto ${execChain}.`;

  return [
    {
      text: routeNote,
      cost: setupGas,
      time: '10 minutes once',
    },
    {
      text: coreAction,
      cost: `$${capital} principal committed + ${setupGas}`,
      time: '15 minutes setup',
    },
    {
      text: cadenceAction,
      cost: weeklyGas,
      time: '10 minutes bi-weekly',
    },
    {
      text: `Keep the $${capital} core position uninterrupted for at least ${holdDays} days so time-weighted average balance (TWAB) clears multi-epoch anti-mercenary snapshots.`,
      cost: `opportunity cost on $${capital} principal (offset by native base yield)`,
      time: `${holdDays} days passive hold`,
    },
    {
      text: `Audit smart-contract exposure weekly: cap single-protocol allocation below 10% of liquid net worth and revoke unused token allowances after setup.`,
      cost: lowGas ? 'under $0.10 to revoke allowances' : '$1-$3 to revoke allowances',
      time: '5 minutes weekly',
    },
    {
      text: `At TGE announcement, verify the claim contract solely from ${name}'s official docs and DefiLlama listing, execute a read-only/zero-permit claim, and stage principal withdrawal after snapshot lock.`,
      cost: `${setupGas} at claim/unwind; never pay upfront claim fees`,
      time: '15 minutes at TGE',
    },
  ];
}

function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

export function buildBoard(snapshot: Snapshot, calibration: PeerCalibration, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const watchlistSet = new Set(snapshot.watchlist);
  const liveRootTokens = new Set<string>();
  for (const p of snapshot.protocols) {
    if (isPreToken(p)) continue;
    const s0 = (p.slug.split('-')[0] ?? '').toLowerCase();
    if (s0.length >= 3 && !GENERIC_ROOT_WORDS.has(s0)) liveRootTokens.add(s0);
    const n0 = (p.name.split(/\s+/)[0] ?? '').toLowerCase();
    if (n0.length >= 3 && !GENERIC_ROOT_WORDS.has(n0) && p.name.trim().split(/\s+/).length === 1) {
      liveRootTokens.add(n0);
    }
  }

  const chosen = new Map<string, SnapshotProtocol>();
  // Mandatory gate floor: 100% of snapshot.watchlist
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }

  // Clean pre-token discovery: early (< floor) and unindexed pre-token protocols passing full wrapper hygiene
  const extras = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isCleanPreTokenCandidate(p, liveRootTokens))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, MAX_EXTRA_ROWS);
  for (const p of extras) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, snapshot.floor_usd, calibration, model);
    return { p, ...v };
  });

  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));

  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    sector: sectorArchetype(s.p.category),
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    on_watchlist: watchlistSet.has(s.p.slug),
    age_days: s.age,
    implied_value_usd: s.implied,
    implied_to_tvl_pct: s.impliedToTvlPct,
    farm_score: s.farmScore,
    model: {
      peer_multiple: s.peerMult,
      scale_multiplier: s.scaleMult,
      growth_pct: s.growthPct,
      growth_multiplier: s.growthMult,
      maturity_multiplier: s.maturityMult,
      chain_multiplier: s.chainMult,
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

export function liveRows(snapshot: Snapshot): LiveRow[] {
  const excludedLiveCats = new Set(['CEX', 'Bridge', 'Canonical Bridge', 'Cross Chain Bridge']);
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && !excludedLiveCats.has(p.category ?? ''))
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, LIVE_BENCH_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      symbol: p.symbol,
      category: p.category,
      sector: sectorArchetype(p.category),
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd!,
      mcap_to_tvl: round4(p.mcap_usd! / p.tvl_usd),
      change_7d: p.change_7d,
    }));
}

export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    sector: row.sector,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    on_watchlist: row.on_watchlist,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    implied_to_tvl_pct: row.implied_to_tvl_pct,
    farm_score: row.farm_score,
    peer_multiple: row.model.peer_multiple,
    scale_multiplier: row.model.scale_multiplier,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    chain_multiplier: row.model.chain_multiplier,
  };
}

export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const { calibration, liveCount } = calibratePeerMultiples(snapshot, model);
  const board = buildBoard(snapshot, calibration, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !r.on_watchlist).length;
  const belowFloor = board.filter((r) => r.tvl_usd < snapshot.floor_usd).length;
  const totalLiveProtocols = snapshot.protocols.filter((p) => !isPreToken(p) && p.category !== 'CEX').length;

  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    calibration,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    below_floor_size: belowFloor,
    live_size: totalLiveProtocols,
    live_calibrated_count: liveCount,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json protocol ${i} lacks slug, name or tvl_usd`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board has ${board.length} rows (expected 100..4000)`;
  const validSlugs = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  for (const r of board) {
    if (!validSlugs.has(r.slug)) return `unknown slug ${r.slug}`;
    if (seen.has(r.slug)) return `duplicate slug ${r.slug}`;
    seen.add(r.slug);
  }
  const missing = snapshot.watchlist.filter((s) => !seen.has(s));
  if (missing.length > 0) return `missing ${missing.length} watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  for (let i = 0; i < board.length; i++) {
    if (board[i]!.rank !== i + 1) return `row ${i} has rank ${board[i]!.rank}, expected ${i + 1}`;
    if (i > 0 && board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) {
      return `row ${i + 1} implied_value_usd exceeds row ${i}`;
    }
  }
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return 'all rows share identical implied_value_usd';
  }
  for (const r of board) {
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) {
      return `${r.slug} has out-of-range implied_value_usd ${r.implied_value_usd}`;
    }
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm_steps`;
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} has farm step of trimmed length ${t.length}`;
    }
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
