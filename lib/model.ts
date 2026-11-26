// Token Launch Radar valuation & farm-planning engine (Node 22 native TypeScript, standard library only).
//
// Reads a sealed DefiLlama protocol snapshot, calibrates two-level Hierarchical Empirical Bayes MCap/TVL
// multiples directly from the snapshot's non-wrapper live-token cohort using 15% symmetric trimmed log-means
// (shrinking granular categories toward four economic business-model archetypes and the global live prior),
// scores every qualifying pre-token protocol (all watchlist protocols as the floor, plus clean off-watchlist
// & early below-floor pre-token protocols), emits explicit multiple provenance & clamp telemetry, and derives
// deeply differentiated 6-step farm plans across mechanism, chain gas tier, TVL crowding, and tokenless age.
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
export type GasTier = 'ultra' | 'moderate' | 'l1';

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
  sector_shrinkage: 7,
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

export const MODEL_VERSION = 'eb-radar-v2.1';

/** Maximum early/off-watchlist clean pre-token protocols to add alongside the mandatory watchlist. */
export const MAX_EXTRA_ROWS = 220;

/** Maximum live-token benchmark protocols carried into data.js for peer comparison & live view. */
export const LIVE_BENCH_ROWS = 48;

/** Wrapper/custodial categories excluded from live MCap/TVL peer calibration and benchmark tables. */
export const EXCLUDED_LIVE_CATEGORIES: ReadonlySet<string> = new Set([
  'CEX',
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
]);

export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

export interface FarmPlanMeta {
  principal_range: string;
  rebalance_amount: string;
  crowd_label: string;
  gas_tier: GasTier;
  setup_gas: string;
  tx_gas: string;
  revoke_gas: string;
  gas_budget: string;
  hold_days: number;
  runway_label: string;
  primary_chain: string;
  exec_chain: string;
}

export interface PeerCalibration {
  global_base_multiple: number;
  sector_multiples: Record<SectorKey, number>;
  sector_peer_counts: Record<SectorKey, number>;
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
    multiple_source: string;
    peer_count: number;
    scale_multiplier: number;
    growth_pct: number;
    growth_clamped: boolean;
    growth_multiplier: number;
    maturity_multiplier: number;
    chain_multiplier: number;
    age_days: number | null;
    principal_range: string;
    gas_budget: string;
    hold_days: number;
    exec_chain: string;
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
  multiple_source: string;
  peer_count: number;
  scale_multiplier: number;
  growth_pct: number;
  growth_clamped: boolean;
  growth_multiplier: number;
  maturity_multiplier: number;
  chain_multiplier: number;
  principal_range: string;
  gas_budget: string;
  hold_days: number;
  exec_chain: string;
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

/** 15% symmetric trimmed mean in log-residual space: robust to tail outliers and smooth on small peer cohorts. */
function trimmedMean(values: number[], trimFrac = 0.15): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const k = Math.floor(sorted.length * trimFrac);
  const slice = k > 0 && sorted.length - 2 * k >= 1 ? sorted.slice(k, sorted.length - k) : sorted;
  let sum = 0;
  for (const v of slice) sum += v;
  return sum / slice.length;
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
 * fee-velocity and balance-sheet pass-through structure. Curator/allocator checks precede word-bounded
 * `chain` matching so categories like `Onchain Capital Allocator` map to `curator`, never `venue`.
 */
export function sectorArchetype(category: string | null): SectorKey {
  const c = (category ?? '').toLowerCase();
  if (
    c.includes('curator') ||
    c.includes('allocator') ||
    c.includes('staking') ||
    c.includes('restak') ||
    c.includes('wrapper') ||
    c.includes('incentive')
  ) {
    return 'curator';
  }
  if (
    c.includes('derivative') ||
    c.includes('perpetual') ||
    c.includes('option') ||
    c.includes('prediction') ||
    c.includes('dex') ||
    /\bchain\b/.test(c) ||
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
  if (c.includes('bridge')) {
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
  growthClamped: boolean;
  growthMult: number;
  maturityMult: number;
  chainMult: number;
  combined: number;
} {
  const refFloor = Math.max(1, floorUsd);
  const scaleMult = clamp(Math.pow(Math.max(1, p.tvl_usd) / refFloor, model.scale_exponent - 1), model.scale_min, model.scale_max);
  const rawGrowth = finite(p.change_7d, 0);
  const growthPct = clamp(rawGrowth, model.growth_floor, model.growth_cap);
  const growthClamped =
    typeof p.change_7d === 'number' &&
    Number.isFinite(p.change_7d) &&
    (p.change_7d < model.growth_floor || p.change_7d > model.growth_cap);
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (clamp(ageForModel, 0, model.maturity_days) / model.maturity_days) * model.maturity_range;
  const extraChains = clamp((p.chains?.length ?? 1) - 1, 0, model.chain_bonus_max_extra);
  const chainMult = 1 + extraChains * model.chain_bonus_step;
  return {
    scaleMult,
    growthPct,
    growthClamped,
    growthMult,
    maturityMult,
    chainMult,
    combined: scaleMult * growthMult * maturityMult * chainMult,
  };
}

/**
 * Calibrates Empirical Bayes MCap/TVL multiples directly from the snapshot's non-bridge, non-CEX
 * live-token protocols using 15% symmetric trimmed log-means:
 *   Level 0: Global trimmed log-mean of residual MCap / (TVL x structuralFactors)
 *   Level 1: Sector archetype prior shrunk toward Global prior (pseudocount = sector_shrinkage)
 *   Level 2: Category multiple shrunk toward Sector prior (pseudocount = category_shrinkage)
 */
export function calibratePeerMultiples(snapshot: Snapshot, model: ModelConstants = MODEL): { calibration: PeerCalibration; liveCount: number } {
  const livePeers = snapshot.protocols.filter(
    (p) =>
      !isPreToken(p) &&
      p.mcap_usd !== null &&
      p.mcap_usd > 0 &&
      p.tvl_usd > 0 &&
      !EXCLUDED_LIVE_CATEGORIES.has(p.category ?? ''),
  );

  if (livePeers.length === 0) {
    const fallback: PeerCalibration = {
      global_base_multiple: 0.22,
      sector_multiples: { venue: 0.36, yield: 0.24, credit: 0.18, curator: 0.12 },
      sector_peer_counts: { venue: 0, yield: 0, credit: 0, curator: 0 },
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

  const globalLogLoc = trimmedMean(residuals, 0.15);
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
  const sectorPeerCounts = {} as Record<SectorKey, number>;
  for (const sec of ['venue', 'yield', 'credit', 'curator'] as const) {
    const arr = bySector[sec];
    const loc = arr.length > 0 ? trimmedMean(arr, 0.15) : globalLogLoc;
    const shrunkLog = (arr.length * loc + model.sector_shrinkage * globalLogLoc) / (arr.length + model.sector_shrinkage);
    sectorLogPriors[sec] = shrunkLog;
    const cap = sec === 'curator' ? Math.min(model.multiple_cap, model.curator_multiple_cap) : model.multiple_cap;
    sectorMultiples[sec] = round4(clamp(Math.exp(shrunkLog), model.multiple_floor, cap));
    sectorPeerCounts[sec] = arr.length;
  }

  const categoryMultiples: Record<string, number> = {};
  const categoryPeerCounts: Record<string, number> = {};
  for (const [catKey, arr] of [...byCat.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
    const sec = sectorArchetype(catKey === 'Other' ? null : catKey);
    const prior = sectorLogPriors[sec];
    const shrunkLog = (arr.length * trimmedMean(arr, 0.15) + model.category_shrinkage * prior) / (arr.length + model.category_shrinkage);
    const cap = sec === 'curator' ? Math.min(model.multiple_cap, model.curator_multiple_cap) : model.multiple_cap;
    categoryMultiples[catKey] = round4(clamp(Math.exp(shrunkLog), model.multiple_floor, cap));
    categoryPeerCounts[catKey] = arr.length;
  }

  return {
    calibration: {
      global_base_multiple: round4(clamp(Math.exp(globalLogLoc), model.multiple_floor, model.multiple_cap)),
      sector_multiples: sectorMultiples,
      sector_peer_counts: sectorPeerCounts,
      category_multiples: categoryMultiples,
      category_peer_counts: categoryPeerCounts,
    },
    liveCount: livePeers.length,
  };
}

/** Resolves a protocol's rounded 4-decimal peer multiple plus explicit calibration provenance. */
export function peerMultipleInfo(
  category: string | null,
  calibration: PeerCalibration,
): { multiple: number; source: string; peerCount: number } {
  const catKey = category ?? 'Other';
  const sec = sectorArchetype(category);
  const direct = calibration.category_multiples[catKey];
  const peerCount = calibration.category_peer_counts[catKey] ?? 0;
  if (direct !== undefined) {
    const source = peerCount >= 2 ? `${catKey} (${peerCount} peers)` : `${sec} prior (1 peer)`;
    return { multiple: direct, source, peerCount };
  }
  return {
    multiple: calibration.sector_multiples[sec],
    source: `${sec} prior (0 peers)`,
    peerCount: 0,
  };
}

/** Resolves a protocol's rounded 4-decimal peer multiple from the snapshot calibration. */
export function peerMultipleFor(category: string | null, calibration: PeerCalibration): number {
  return peerMultipleInfo(category, calibration).multiple;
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
  multipleSource: string;
  peerCount: number;
  scaleMult: number;
  growthPct: number;
  growthClamped: boolean;
  growthMult: number;
  maturityMult: number;
  chainMult: number;
  age: number | null;
  impliedToTvlPct: number;
  farmScore: number;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const raw = structuralMultipliers(protocol, age, floorUsd, model);
  const peerInfo = peerMultipleInfo(protocol.category, calibration);
  const peerMult = peerInfo.multiple;
  const scaleMult = round4(raw.scaleMult);
  const growthMult = round4(raw.growthMult);
  const maturityMult = round4(raw.maturityMult);
  const chainMult = round4(raw.chainMult);
  const implied = Math.max(1, Math.round(protocol.tvl_usd * peerMult * scaleMult * growthMult * maturityMult * chainMult));
  const impliedToTvlPct = protocol.tvl_usd > 0 ? round2((implied / protocol.tvl_usd) * 100) : 0;
  // Farm opportunity score (15..98): rewards high implied FDV/TVL share, non-diluted sweet-spot TVL ($10M-$350M), and positive 7d inflow
  const effNorm = clamp(impliedToTvlPct / 36, 0, 1);
  const tvlMillions = Math.max(1, protocol.tvl_usd / 1e6);
  const sweetSpot =
    tvlMillions <= 350 ? clamp(Math.log10(tvlMillions / 4) / 1.95, 0.25, 1) : clamp(1 - Math.log10(tvlMillions / 350) * 0.45, 0.25, 1);
  const momNorm = clamp((raw.growthPct + 20) / 60, 0, 1);
  const farmScore = Math.round(clamp((0.5 * effNorm + 0.28 * sweetSpot + 0.22 * momNorm) * 100, 15, 98));
  return {
    implied,
    peerMult,
    multipleSource: peerInfo.source,
    peerCount: peerInfo.peerCount,
    scaleMult,
    growthPct: round2(raw.growthPct),
    growthClamped: raw.growthClamped,
    growthMult,
    maturityMult,
    chainMult,
    age,
    impliedToTvlPct,
    farmScore,
  };
}

const ULTRA_GAS_CHAINS = new Set([
  'Base', 'Arbitrum', 'Optimism', 'Solana', 'Sui', 'Aptos', 'Monad', 'Sonic', 'Ink',
  'Unichain', 'Sei', 'Stellar', 'Algorand', 'Flare',
]);

const MODERATE_GAS_CHAINS = new Set([
  'Polygon', 'Avalanche', 'Berachain', 'Linea', 'Scroll', 'Mantle', 'Blast',
  'Plume Mainnet', 'Binance', 'Starknet',
]);

/** Selects the lowest-gas execution chain across 3 fee regimes when multi-chain, else its primary chain. */
export function executionChainOf(chains: string[]): {
  primary: string;
  execChain: string;
  lowGas: boolean;
  gasTier: GasTier;
} {
  if (chains.length === 0) {
    return { primary: 'Ethereum', execChain: 'Ethereum', lowGas: false, gasTier: 'l1' };
  }
  const primary = chains[0]!;
  const ultra = chains.find((c) => ULTRA_GAS_CHAINS.has(c));
  if (ultra !== undefined) {
    return { primary, execChain: ultra, lowGas: true, gasTier: 'ultra' };
  }
  const mod = chains.find((c) => MODERATE_GAS_CHAINS.has(c));
  if (mod !== undefined) {
    return { primary, execChain: mod, lowGas: true, gasTier: 'moderate' };
  }
  const isHeavyL1 = primary === 'Ethereum' || primary === 'Bitcoin';
  return {
    primary,
    execChain: primary,
    lowGas: !isHeavyL1,
    gasTier: isHeavyL1 ? 'l1' : 'moderate',
  };
}

export function capitalPlanFor(tvlUsd: number): {
  capital: number;
  principalRange: string;
  rebalanceAmount: string;
  crowdLabel: string;
  minHoldDaysBonus: number;
} {
  if (tvlUsd >= 1_500_000_000) {
    return {
      capital: 1500,
      principalRange: '$1,000-$2,500',
      rebalanceAmount: '$150-$250',
      crowdLabel: 'mega-TVL ($1.5B+ crowded pool)',
      minHoldDaysBonus: 0,
    };
  }
  if (tvlUsd >= 350_000_000) {
    return {
      capital: 800,
      principalRange: '$600-$1,200',
      rebalanceAmount: '$75-$150',
      crowdLabel: 'large-TVL ($350M-$1.5B pool)',
      minHoldDaysBonus: 0,
    };
  }
  if (tvlUsd >= 75_000_000) {
    return {
      capital: 400,
      principalRange: '$300-$600',
      rebalanceAmount: '$40-$80',
      crowdLabel: 'mid-TVL ($75M-$350M sweet-spot)',
      minHoldDaysBonus: 15,
    };
  }
  return {
    capital: 200,
    principalRange: '$150-$300',
    rebalanceAmount: '$25-$50',
    crowdLabel: 'early sub-$75M pool',
    minHoldDaysBonus: 15,
  };
}

export function holdDaysFor(age: number | null, bonus: number): number {
  const base = age === null ? 45 : age < 180 ? 60 : age < 540 ? 45 : 30;
  return Math.min(75, base + bonus);
}

/** Co-generated farm summary figures shared by BoardRow.model, RadarRow, and farmSteps(). */
export function farmPlanMeta(p: Pick<SnapshotProtocol, 'chains' | 'tvl_usd'>, age: number | null): FarmPlanMeta {
  const ch = executionChainOf(p.chains);
  const cap = capitalPlanFor(p.tvl_usd);
  const holdDays = holdDaysFor(age, cap.minHoldDaysBonus);
  const setupGas =
    ch.gasTier === 'ultra' ? '$0.05-$0.35' : ch.gasTier === 'moderate' ? '$0.25-$0.90' : '$4-$9 L1 (<15 gwei)';
  const txGas = ch.gasTier === 'ultra' ? '$0.03-$0.20' : ch.gasTier === 'moderate' ? '$0.15-$0.55' : '$2.50-$6 L1';
  const revokeGas = ch.gasTier === 'ultra' ? '$0.02-$0.10' : ch.gasTier === 'moderate' ? '$0.10-$0.30' : '$1-$2.50 L1';
  const gasBudget = ch.gasTier === 'ultra' ? '$0.45-$1.80' : ch.gasTier === 'moderate' ? '$1.40-$4.50' : '$16-$38 L1';
  const runwayLabel =
    age === null
      ? 'unlisted-date cohort'
      : age < 180
        ? `early ${age}d Season-1 window`
        : age < 540
          ? `mid-runway ${age}d multi-epoch`
          : `mature ${age}d late-snapshot`;
  return {
    principal_range: cap.principalRange,
    rebalance_amount: cap.rebalanceAmount,
    crowd_label: cap.crowdLabel,
    gas_tier: ch.gasTier,
    setup_gas: setupGas,
    tx_gas: txGas,
    revoke_gas: revokeGas,
    gas_budget: gasBudget,
    hold_days: holdDays,
    runway_label: runwayLabel,
    primary_chain: ch.primary,
    exec_chain: ch.execChain,
  };
}

/** Formats a single farm step within the strict 40..560 character window (gate allows 20..600). */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`.trim();
  if (s.length > 560) s = `${s.slice(0, 557)}...`;
  if (s.length < 40) s = `${s} Hold active position through official snapshot.`;
  return s;
}

/**
 * Generates six deeply differentiated farm steps tailored to mechanism archetype, chain gas regime,
 * TVL crowding tier, and tokenless runway age. Every step states concrete Principal Range, Gas Budget,
 * Minimum Hold / Frequency Time, and Risk Action. Identical logic runs in dashboard/app.js.
 */
export function farmSteps(p: Pick<SnapshotProtocol, 'name' | 'category' | 'chains' | 'tvl_usd'>, age: number | null): FarmStep[] {
  const m = farmPlanMeta(p, age);
  const pr = m.principal_range;
  const rb = m.rebalance_amount;
  const ex = m.exec_chain;
  const pri = m.primary_chain;
  const hd = m.hold_days;
  const rw = m.runway_label;
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;

  const routeBase =
    pri !== ex
      ? `Fund dedicated wallet with ${pr} on ${ex} (routed over ${pri} for lower gas in ${name}'s ${m.crowd_label})`
      : `Fund clean non-sybil wallet with ${pr} plus gas on ${ex} for ${name} (${m.crowd_label})`;

  let preRisk: string;
  let core: string;
  let cadence: string;
  let twab: string;
  let risk: string;
  let tge: string;

  if (c.includes('curator') || c.includes('allocator')) {
    preRisk = 'Risk: verify vault deposit cap headroom and curator timelock contract before token approval.';
    core = `Deposit ${pr} USDC/WETH into ${name}'s flagship curated vault on ${ex}. Risk: hold raw ERC-4626 shares in self-custody; avoid unindexed wrappers.`;
    cadence = `Add ${rb} top-up or compound ${name} vault yield bi-weekly on ${ex} across ${pr} stake. Risk: skip rebalance whenever underlying utilization >92%.`;
    twab = `Hold ${pr} ${name} vault shares uninterrupted >=${hd}d (${rw}) so share-day TWAB clears snapshots. Risk: never transfer receipts mid-epoch or multipliers reset.`;
    risk = `Monitor ${name} curator timelock proposals & market allocations weekly on ${pr}. Risk: revoke approvals and exit if bad-debt pause or cap freeze triggers.`;
    tge = `Post-TGE snapshot, claim ${name} via official docs contract on ${ex} and redeem ${pr} shares to underlying. Risk: reject permit phish & check queue liquidity.`;
  } else if (c.includes('lend') || c.includes('collateral') || c.includes('uncollateralized')) {
    preRisk = 'Risk: inspect isolated market oracle feed and borrow cap headroom before supplying.';
    core = `Supply ${pr} blue-chip collateral to ${name} (${ex}) and borrow <=30% LTV correlated asset. Risk: maintain health factor >=1.85 against volatility wicks.`;
    cadence = `Repay 15% of ${name} debt and re-draw ${rb} bi-weekly on ${ex} to log active turnover on ${pr}. Risk: pause borrowing if utilization crosses >85% APR kink.`;
    twab = `Keep ${pr} net supply + borrow on ${name} open >=${hd}d (${rw}) for interest-weighted epoch points. Risk: hold 20% liquid buffer against rate spikes.`;
    risk = `Track ${name} health factor & oracle deviation alerts weekly on ${pr} (${ex}). Risk: repay debt to HF >2.2 if collateral drops >15% or depegs >1.5%; revoke spenders.`;
    tge = `After ${name} TGE snapshot lock, claim tokens on ${ex}, repay full borrow balance, and withdraw ${pr} collateral. Risk: clear residual dust debt completely.`;
  } else if (c.includes('cdp') || c.includes('stable')) {
    preRisk = 'Risk: verify collateral liquidation ratio and stability-pool depth before locking.';
    core = `Lock ${pr} collateral in ${name} (${ex}) to mint native stable at >=220% CR and stake in savings/stability pool. Risk: avoid thin-DEX recursive loops.`;
    cadence = `Compound ${name} stability yield and run one ${rb} native stable swap/mint every 14d on ${ex} (${pr} trove). Risk: add margin whenever CR drifts <195%.`;
    twab = `Sustain ${name} minted debt + stability deposit on ${pr} for >=${hd}d (${rw}) across epoch checkpoints. Risk: set competitive fee tier against early redemption.`;
    risk = `Audit ${name} stablecoin DEX peg depth & CR weekly on ${pr}. Risk: unwind debt if stablecoin depegs >2.0% or CR <180%, and revoke stale router approvals.`;
    tge = `Post-TGE snapshot, claim ${name} on ${ex}, unstake minted stable, and repay debt to unlock ${pr} collateral. Risk: acquire debt payoff at <=0.20% slippage.`;
  } else if (c.includes('perpetual') || c.includes('derivative') || c.includes('option')) {
    preRisk = 'Risk: isolate margin in a dedicated sub-account so wallet assets stay ring-fenced.';
    core = `Deposit ${pr} USDC margin on ${name} (${ex}) and post maker-limit orders on BTC/ETH at <=2x leverage. Risk: delta-hedge directional exposure against spot.`;
    cadence = `Log 2-3 resting maker fills (${rb} clips) on ${name} twice weekly (${ex}) keeping ${pr} equity active. Risk: hold positions >15 min against wash filters.`;
    twab = `Maintain ${pr} ${name} margin equity + recurring overnight hedged OI across >=${hd}d (${rw}). Risk: cap overnight OI <=1.5x margin against liquidation wicks.`;
    risk = `Check ${name} 8h funding rates & ADL queue indicator twice weekly on ${pr}. Risk: flatten hedge if annualized funding flips <-15% for >48h or insurance thins.`;
    tge = `At ${name} TGE, close hedged OI via limit orders, claim via verified contract on ${ex}, and withdraw ${pr} margin. Risk: never sign blind EIP-712 permits.`;
  } else if (c.includes('basis')) {
    preRisk = 'Risk: verify exchange custody attestation and unstaking cooldown period before minting.';
    core = `Mint/deposit ${pr} into ${name}'s delta-neutral basis vault on ${ex} and stake receipt in points tier. Risk: cap lockup to <=30d liquid tranche.`;
    cadence = `Verify ${name} epoch points weekly and compound ${rb} unlocked yield bi-weekly on ${ex} (${pr} base). Risk: avoid decaying YT leverage near maturity.`;
    twab = `Hold ${pr} staked ${name} basis receipt uninterrupted >=${hd}d (${rw}) to preserve tier multipliers. Risk: trigger cooldown only after confirmed snapshot.`;
    risk = `Track ${name} 7d perp funding & reserve backing weekly on ${pr}. Risk: rotate from locked tier to liquid receipt if funding stays negative >72h; revoke routers.`;
    tge = `Post-TGE snapshot, finish ${name} cooldown, claim tokens on ${ex}, and redeem ${pr} receipt at par (or DEX <=0.15% spread). Risk: skip instant-exit fee haircuts.`;
  } else if (c.includes('dex') || c.includes('liquidity manager')) {
    preRisk = 'Risk: confirm canonical pool fee tier and token contract addresses before adding LP.';
    core = `Seed ${pr} two-sided LP in ${name}'s deepest correlated/major pair on ${ex} + 2 router swaps. Risk: set wide +/-10% ticks (or stable pair) to curb IL.`;
    cadence = `Harvest LP fees every 10-14d and route ${rb} organic swap via ${name} on ${ex} (${pr} LP kept). Risk: enforce <=0.30% max slippage against MEV sandwiches.`;
    twab = `Keep ${pr} in-range ${name} LP active >=${hd}d (${rw}) so fee-weighted duration beats JIT mercenaries. Risk: widen ticks rather than pulling LP in 10% swings.`;
    risk = `Inspect ${name} tick concentration, pair correlation & approvals weekly on ${pr} (${ex}). Risk: pull LP if either asset depegs >4% or pool TVL drops >40% in 48h.`;
    tge = `After ${name} TGE snapshot, claim via verified contract on ${ex} and burn ${pr} LP during calm spreads. Risk: set strict min-amount-out guards on LP removal.`;
  } else if (c.includes('prediction')) {
    preRisk = 'Risk: read oracle resolution source (UMA/official feed) and dispute rules before funding.';
    core = `Fund ${pr} USDC on ${name} (${ex}) and quote two-sided resting limit orders across 3-5 liquid markets (>14d expiry). Risk: cap single event <=25% of ${pr}.`;
    cadence = `Recycle ${rb} settled shares weekly into 2 new ${name} markets on ${ex} to grow ${pr} maker breadth. Risk: pull quotes 24h before ambiguous rulings.`;
    twab = `Sustain ${pr} resting ${name} liquidity + active positions >=${hd}d (${rw}) for multi-week trader scoring. Risk: diversify topics so 1 dispute never freezes ${pr}.`;
    risk = `Monitor ${name} oracle dispute challenges & orderbook spreads weekly on ${pr}. Risk: cancel maker orders ahead of binary macro prints and revoke idle spenders.`;
    tge = `Post-TGE snapshot, cancel open quotes on ${name}, redeem settled shares, claim tokens on ${ex}, and withdraw ${pr} USDC. Risk: avoid clone claim domains.`;
  } else if (c.includes('rwa')) {
    preRisk = 'Risk: check portal KYC/eligibility vs permissionless DEX pool and read NAV attestation.';
    core = `Acquire or mint ${pr} of ${name}'s yield-bearing RWA token on ${ex}. Risk: confirm secondary pool depth covers >=5x your ${pr} size before entry.`;
    cadence = `Hold ${pr} RWA receipt in self-custody or ${name}'s approved composable pool on ${ex}, verifying ${rb} yield bi-weekly. Risk: never loop RWA >50% LTV.`;
    twab = `Retain ${pr} ${name} RWA balance >=${hd}d (${rw}) through monthly NAV & points attestations. Risk: respect T+1 to T+5 primary redemption calendars.`;
    risk = `Audit ${name} reserve reports, custodian split & secondary NAV spread weekly on ${pr}. Risk: exit via DEX if discount-to-NAV >1.5% or redemption gates tighten.`;
    tge = `After ${name} TGE snapshot, claim via official portal on ${ex} and redeem ${pr} RWA at T+1/T+3 NAV (or DEX <=0.10% spread). Risk: check cutoff windows.`;
  } else if (c.includes('restak') || c.includes('staking')) {
    preRisk = 'Risk: audit operator slashing history, <10% commission, and withdrawal queue length first.';
    core = `Stake/restake ${pr} native asset through ${name} (${ex}) across 1-2 verified operators. Risk: skip unvetted AVS sets with live slashing penalties.`;
    cadence = `Compound ${rb} ${name} reward distributions and verify multiplier bi-weekly on ${ex} (${pr} stake). Risk: rebalance if one operator exceeds 35% share.`;
    twab = `Keep ${pr} delegated ${name} stake uninterrupted >=${hd}d (${rw}) so point-hours accrue linearly. Risk: budget 7-14d unbonding queue into liquidity horizon.`;
    risk = `Check ${name} operator uptime (>99%), AVS slashing notices & peg weekly on ${pr}. Risk: queue exit if secondary peg discount >2.0% and revoke spenders.`;
    tge = `Post-TGE snapshot, claim ${name} on ${ex} and use native unbonding queue for ${pr} principal instead of thin DEX dumps. Risk: verify claim bytecode.`;
  } else if (c.includes('chain') || c.includes('payment')) {
    const net = pri;
    preRisk = `Risk: bridge exclusively through ${net}'s official canonical bridge; avoid unverified 3rd-party bridges.`;
    core = `Bridge ${pr} canonical USDC/native asset onto ${net} and deploy across >=2 native ${name} dApps (LP + lend). Risk: keep $15 native gas reserve for exits.`;
    cadence = `Execute 2 organic txs weekly (${rb} swap, lend, or vote) across ${name} on ${net} alongside ${pr} TVL for 4+ weeks. Risk: space calls naturally; no bursts.`;
    twab = `Retain ${pr} bridged liquidity on ${name} (${net}) >=${hd}d (${rw}) spanning >=2 calendar months. Risk: avoid pre-snapshot round-trip bridge clawbacks.`;
    risk = `Cap ${name} (${net}) exposure on ${pr} <10% of liquid net worth and revoke dApp approvals weekly. Risk: keep canonical escape route tested against downtime.`;
    tge = `At ${name} TGE, claim on ${net} keeping $10 gas buffer, unwind dApp LPs, and canonical-bridge ${pr} out after peak gas. Risk: skip hour-1 phishing links.`;
  } else {
    preRisk = 'Risk: verify vault strategy audit report and zero-penalty withdrawal terms before deposit.';
    core = `Supply ${pr} USDC/WETH into ${name}'s primary vault on ${ex} and hold native receipt in wallet. Risk: avoid locking into illiquid wrapper pools.`;
    cadence = `Compound ${name} yield or add ${rb} every 14d on ${ex} to keep ${pr} active across consecutive epochs. Risk: enforce <=0.25% deposit/swap slippage guard.`;
    twab = `Hold ${pr} ${name} vault receipt uninterrupted >=${hd}d (${rw}) to clear anti-mercenary TWAB checks. Risk: keep receipts in one wallet; never split mid-season.`;
    risk = `Audit ${name} strategy allocations, admin timelocks & token allowances weekly on ${pr} (${ex}). Risk: withdraw if pool TVL drops >35% in 7d and revoke spenders.`;
    tge = `After ${name} TGE snapshot lock, verify claim contract via DefiLlama, execute zero-permit claim on ${ex}, and withdraw ${pr}. Risk: pay zero upfront claim fees.`;
  }

  return [
    {
      text: `${routeBase}. ${preRisk}`,
      cost: `${m.setup_gas} setup gas (${pr} staged)`,
      time: `10-15 min once (day 1 of ${hd}d plan)`,
    },
    {
      text: core,
      cost: `${pr} principal + ${m.setup_gas} gas`,
      time: `15 min setup (${hd}d min hold)`,
    },
    {
      text: cadence,
      cost: `${m.tx_gas} per tx (${pr} active)`,
      time: `10 min bi-weekly across ${hd}d`,
    },
    {
      text: twab,
      cost: `${m.tx_gas} checkpoint gas (${pr} held)`,
      time: `${hd}d continuous TWAB hold`,
    },
    {
      text: risk,
      cost: `${m.revoke_gas} revoke/alert gas (${pr})`,
      time: `5 min weekly across ${hd}d`,
    },
    {
      text: tge,
      cost: `${m.setup_gas} claim/unwind gas (${pr})`,
      time: `15 min post-${hd}d TGE unwind`,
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
    const fm = farmPlanMeta(p, v.age);
    return { p, ...v, fm };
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
      multiple_source: s.multipleSource,
      peer_count: s.peerCount,
      scale_multiplier: s.scaleMult,
      growth_pct: s.growthPct,
      growth_clamped: s.growthClamped,
      growth_multiplier: s.growthMult,
      maturity_multiplier: s.maturityMult,
      chain_multiplier: s.chainMult,
      age_days: s.age,
      principal_range: s.fm.principal_range,
      gas_budget: s.fm.gas_budget,
      hold_days: s.fm.hold_days,
      exec_chain: s.fm.exec_chain,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && !EXCLUDED_LIVE_CATEGORIES.has(p.category ?? ''))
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
    multiple_source: row.model.multiple_source,
    peer_count: row.model.peer_count,
    scale_multiplier: row.model.scale_multiplier,
    growth_pct: row.model.growth_pct,
    growth_clamped: row.model.growth_clamped,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    chain_multiplier: row.model.chain_multiplier,
    principal_range: row.model.principal_range,
    gas_budget: row.model.gas_budget,
    hold_days: row.model.hold_days,
    exec_chain: row.model.exec_chain,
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
    if (!r.model.multiple_source || !r.model.principal_range || !r.model.gas_budget || r.model.hold_days <= 0) {
      return `${r.slug} lacks co-generated provenance or farm metadata`;
    }
    if (r.farm_steps.length !== 6) return `${r.slug} has ${r.farm_steps.length} farm_steps (expected 6)`;
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 40 || t.length > 560) return `${r.slug} has farm step of trimmed length ${t.length} (expected 40..560)`;
      if (!t.includes('$') || !t.includes('Risk:') || !t.includes('Cost:') || !t.includes('Time:')) {
        return `${r.slug} farm step lacks quantified cost, time, or risk clause`;
      }
    }
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
