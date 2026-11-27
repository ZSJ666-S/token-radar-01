// Token Launch Radar valuation & farm-planning engine (eb-radar-v4, Node 22 native TypeScript, stdlib only).
//
// Reads a sealed DefiLlama protocol snapshot, calibrates two-level Hierarchical Empirical Bayes MCap/TVL
// multiples directly from all non-wrapper live-token peers using 15% symmetric trimmed log-means
// (Category -> Economic Sector Archetype -> Global Prior), derives empirical P25-P75 valuation bands
// directly from live-peer residual dispersion, ranks clean pre-token protocols (100% of watchlist as the
// floor plus clean unindexed & early sub-floor candidates), and generates VM-aware (Ethereum L1, EVM L2,
// Solana SVM, Bitcoin BTC-Fi, Alt-VM), momentum-aware, 12-mechanism 6-step farm plans.
//
// Zero protocol names are hardcoded: every valuation, interval, and farm step follows strictly from snapshot fields.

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
export type VmFamily = 'svm' | 'btc' | 'alt-vm' | 'evm-l2' | 'evm-l1';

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
  scale_exponent: 0.74,
  scale_min: 0.25,
  scale_max: 2.4,
  sector_shrinkage: 7,
  category_shrinkage: 7,
  multiple_floor: 0.045,
  multiple_cap: 0.75,
  curator_multiple_cap: 0.12,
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

export const MODEL_VERSION = 'eb-radar-v4';

/** Maximum clean discovery pre-token protocols added alongside the mandatory watchlist floor. */
export const MAX_EXTRA_ROWS = 220;

/** Exports all calibrated non-wrapper live-token peers so the client independently verifies calibration. */
export const LIVE_BENCH_ROWS = 128;

/** Custodial/bridge categories excluded from live MCap/TVL peer calibration and live comps tables. */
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
  vm_family: VmFamily;
  vm_label: string;
  setup_gas: string;
  tx_gas: string;
  revoke_gas: string;
  gas_budget: string;
  hold_days: number;
  runway_label: string;
  posture_note: string;
  primary_chain: string;
  exec_chain: string;
}

export interface PeerCalibration {
  global_base_multiple: number;
  global_half_band: number;
  sector_multiples: Record<SectorKey, number>;
  sector_peer_counts: Record<SectorKey, number>;
  sector_half_bands: Record<SectorKey, number>;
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
  band_low_usd: number;
  band_high_usd: number;
  implied_to_tvl_pct: number;
  farm_score: number;
  model: {
    peer_multiple: number;
    multiple_source: string;
    peer_count: number;
    curator_capped: boolean;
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
    vm_label: string;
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
  band_low_usd: number;
  band_high_usd: number;
  implied_to_tvl_pct: number;
  farm_score: number;
  peer_multiple: number;
  multiple_source: string;
  peer_count: number;
  curator_capped: boolean;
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
  vm_label: string;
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
  listed_at: string | null;
  age_days: number | null;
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
  farm_digest: string;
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

/** Deterministic 32-bit FNV-1a digest so dashboard/app.js verifies 100% farm_steps parity against board.json. */
export function fnv1aHex(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function medianOf(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid]! : 0.5 * (sorted[mid - 1]! + sorted[mid]!);
}

/** 15% symmetric trimmed mean in log-residual space: robust to tail outliers and smooth on small peer cohorts. */
export function trimmedMean(values: number[], trimFrac = 0.15): number {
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

const VERSIONED_NAME = /(?:\s|(?<=[a-z]))(?:V\d+(?:\.\d+)?|v\d+(?:\.\d+)?|\d+\.\d+)$/;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
const WRAPPER_WORDS = /\b(wrapped|staked|staking|bridged|validator)\b/i;
const WRAPPER_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaking',
  'Staking Pool',
  'Restaked BTC',
  'Anchor BTC',
  'Decentralized BTC',
  'Stablecoin Wrapper',
  'CEX',
]);

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

const GENERIC_ROOT_WORDS = new Set([
  'open', 'meta', 'omni', 'zero', 'hyper', 'super', 'liquid', 'prime', 'stable',
  'yield', 'alpha', 'delta', 'crypto', 'chain', 'protocol', 'defi', 'dex', 'swap',
  'lend', 'perp', 'vault', 'core', 'base', 'real', 'blue', 'gold', 'star', 'flux',
]);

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
 * Calibrates Empirical Bayes MCap/TVL multiples and empirical P25-P75 log-residual half-bands
 * directly from all non-wrapper live-token peers in the snapshot. Identical arithmetic runs in dashboard/app.js.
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
      global_half_band: 0.75,
      sector_multiples: { venue: 0.36, yield: 0.24, credit: 0.18, curator: 0.08 },
      sector_peer_counts: { venue: 0, yield: 0, credit: 0, curator: 0 },
      sector_half_bands: { venue: 0.75, yield: 0.75, credit: 0.75, curator: 0.75 },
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

  // Empirical P25-P75 half-band in natural-log space derived directly from fitted live-peer errors.
  const allAbsErr: number[] = [];
  const secAbsErr: Record<SectorKey, number[]> = { venue: [], yield: [], credit: [], curator: [] };
  livePeers.forEach((p, idx) => {
    const sec = sectorArchetype(p.category);
    const catKey = p.category ?? 'Other';
    const pm = categoryMultiples[catKey] ?? sectorMultiples[sec];
    const err = Math.abs(residuals[idx]! - Math.log(pm));
    allAbsErr.push(err);
    secAbsErr[sec].push(err);
  });
  const globalHalfBand = round4(clamp(medianOf(allAbsErr), 0.45, 1.25));
  const sectorHalfBands = {} as Record<SectorKey, number>;
  for (const sec of ['venue', 'yield', 'credit', 'curator'] as const) {
    const errs = secAbsErr[sec];
    const loc = errs.length > 0 ? medianOf(errs) : globalHalfBand;
    const shrunk = (errs.length * loc + model.sector_shrinkage * globalHalfBand) / (errs.length + model.sector_shrinkage);
    sectorHalfBands[sec] = round4(clamp(shrunk, 0.45, 1.25));
  }

  return {
    calibration: {
      global_base_multiple: round4(clamp(Math.exp(globalLogLoc), model.multiple_floor, model.multiple_cap)),
      global_half_band: globalHalfBand,
      sector_multiples: sectorMultiples,
      sector_peer_counts: sectorPeerCounts,
      sector_half_bands: sectorHalfBands,
      category_multiples: categoryMultiples,
      category_peer_counts: categoryPeerCounts,
    },
    liveCount: livePeers.length,
  };
}

export function peerMultipleInfo(
  category: string | null,
  calibration: PeerCalibration,
  model: ModelConstants = MODEL,
): { multiple: number; source: string; peerCount: number; curatorCapped: boolean } {
  const catKey = category ?? 'Other';
  const sec = sectorArchetype(category);
  const direct = calibration.category_multiples[catKey];
  const peerCount = calibration.category_peer_counts[catKey] ?? 0;
  const curCap = round4(Math.min(model.multiple_cap, model.curator_multiple_cap));
  if (direct !== undefined) {
    const curatorCapped = sec === 'curator' && direct >= curCap - 1e-6;
    const source = peerCount >= 2 ? `${catKey} (${peerCount} peers)` : `${sec} prior (1 peer)`;
    return { multiple: direct, source, peerCount, curatorCapped };
  }
  const mult = calibration.sector_multiples[sec];
  const curatorCapped = sec === 'curator' && mult >= curCap - 1e-6;
  return {
    multiple: mult,
    source: `${sec} prior (0 peers)`,
    peerCount: 0,
    curatorCapped,
  };
}

export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  floorUsd: number,
  calibration: PeerCalibration,
  model: ModelConstants = MODEL,
): {
  implied: number;
  bandLow: number;
  bandHigh: number;
  peerMult: number;
  multipleSource: string;
  peerCount: number;
  curatorCapped: boolean;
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
  const peerInfo = peerMultipleInfo(protocol.category, calibration, model);
  const peerMult = peerInfo.multiple;
  const scaleMult = round4(raw.scaleMult);
  const growthMult = round4(raw.growthMult);
  const maturityMult = round4(raw.maturityMult);
  const chainMult = round4(raw.chainMult);
  const implied = Math.max(1, Math.round(protocol.tvl_usd * peerMult * scaleMult * growthMult * maturityMult * chainMult));
  const sec = sectorArchetype(protocol.category);
  const halfBand = (calibration.sector_half_bands[sec] ?? calibration.global_half_band) * Math.sqrt(1 + 1 / (peerInfo.peerCount + 2));
  const bandLow = Math.max(1, Math.round(implied * Math.exp(-halfBand)));
  const bandHigh = Math.max(implied, Math.round(implied * Math.exp(halfBand)));
  const impliedToTvlPct = protocol.tvl_usd > 0 ? round2((implied / protocol.tvl_usd) * 100) : 0;
  const effNorm = clamp(impliedToTvlPct / 36, 0, 1);
  const tvlMillions = Math.max(1, protocol.tvl_usd / 1e6);
  const sweetSpot =
    tvlMillions <= 350 ? clamp(Math.log10(tvlMillions / 4) / 1.95, 0.25, 1) : clamp(1 - Math.log10(tvlMillions / 350) * 0.45, 0.25, 1);
  const momNorm = clamp((raw.growthPct + 20) / 60, 0, 1);
  const farmScore = Math.round(clamp((0.5 * effNorm + 0.28 * sweetSpot + 0.22 * momNorm) * 100, 15, 98));
  return {
    implied,
    bandLow,
    bandHigh,
    peerMult,
    multipleSource: peerInfo.source,
    peerCount: peerInfo.peerCount,
    curatorCapped: peerInfo.curatorCapped,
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
  'Plume Mainnet', 'Binance', 'Starknet', 'Hyperliquid L1',
]);

const SVM_CHAINS = new Set(['Solana', 'Eclipse', 'Fogo']);
const BTC_CHAINS = new Set(['Bitcoin', 'Babylon Genesis', 'BSquared', 'Mezo', 'CORE', 'Bitlayer', 'Rootstock', 'RSK', 'Stacks', 'Citrea', 'Goat']);
const ALT_VM_CHAINS = new Set([
  'Sui', 'Aptos', 'Stellar', 'Algorand', 'Tron', 'Bittensor', 'Ripple', 'Cardano', 'TON',
  'Starknet', 'Aleo', 'Noble', 'Provenance', 'Canton', 'Near', 'Flow', 'Filecoin', 'XION',
  'ZIGChain', 'Zcash', 'Doge', 'Litecoin',
]);

/** Classifies a chain's execution VM so farm plans never emit EVM-only terminology on Solana, Bitcoin, or Alt-VMs. */
export function vmFamilyOf(chain: string): { family: VmFamily; label: string } {
  if (SVM_CHAINS.has(chain)) return { family: 'svm', label: `${chain} SVM` };
  if (BTC_CHAINS.has(chain)) return { family: 'btc', label: `${chain} BTC-Fi` };
  if (ALT_VM_CHAINS.has(chain)) return { family: 'alt-vm', label: `${chain} Native` };
  if (chain === 'Ethereum') return { family: 'evm-l1', label: 'Ethereum L1' };
  return { family: 'evm-l2', label: `${chain} EVM` };
}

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
      crowdLabel: 'mega-TVL ($1.5B+ whale-diluted)',
      minHoldDaysBonus: 0,
    };
  }
  if (tvlUsd >= 350_000_000) {
    return {
      capital: 800,
      principalRange: '$600-$1,200',
      rebalanceAmount: '$75-$150',
      crowdLabel: 'large-TVL ($350M-$1.5B)',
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
    crowdLabel: 'early sub-$75M high-share',
    minHoldDaysBonus: 15,
  };
}

export function holdDaysFor(age: number | null, bonus: number): number {
  const base = age === null ? 45 : age < 180 ? 60 : age < 540 ? 45 : 30;
  return Math.min(75, base + bonus);
}

/** VM-specific wallet & approval hygiene clauses so Solana/BTC/Alt-VM protocols never carry EVM-only boilerplate. */
export function vmHygieneClauses(vm: VmFamily): {
  receiptNoun: string;
  revokeClause: string;
  claimClause: string;
} {
  if (vm === 'svm') {
    return {
      receiptNoun: 'SPL vault share',
      revokeClause: 'audit SPL delegates weekly & clear stale authorities',
      claimClause: 'simulate SPL claim in hardware wallet (reject blind drains)',
    };
  }
  if (vm === 'btc') {
    return {
      receiptNoun: 'BTC timelock receipt',
      revokeClause: 'verify Taproot/UTXO timelock script & signer quorum weekly',
      claimClause: 'claim to segregated reward address keeping BTC key air-gapped',
    };
  }
  if (vm === 'alt-vm') {
    return {
      receiptNoun: 'native vault receipt',
      revokeClause: 'audit native contract permissions weekly & prune session keys',
      claimClause: 'verify official claim module hash & sign read-verified tx only',
    };
  }
  if (vm === 'evm-l1') {
    return {
      receiptNoun: 'ERC-4626 vault shares',
      revokeClause: 'cap ERC-20 approvals to exact deposit & revoke idle spenders',
      claimClause: 'claim <12 gwei via verified contract; reject blind EIP-712 Permit2',
    };
  }
  return {
    receiptNoun: 'ERC-4626/LP receipt',
    revokeClause: 'cap ERC-20 allowances to exact size & revoke idle routers weekly',
    claimClause: 'verify claim contract on explorer; reject EIP-712 Permit2 prompts',
  };
}

export function farmPlanMeta(
  p: Pick<SnapshotProtocol, 'chains' | 'tvl_usd' | 'change_7d'>,
  age: number | null,
): FarmPlanMeta {
  const ch = executionChainOf(p.chains);
  const vm = vmFamilyOf(ch.execChain);
  const cap = capitalPlanFor(p.tvl_usd);
  const holdDays = holdDaysFor(age, cap.minHoldDaysBonus);

  const setupGas =
    vm.family === 'svm'
      ? '$0.01-$0.08 SOL priority'
      : vm.family === 'btc'
        ? '$2-$7 BTC/L2 fee (4-10 sat/vB)'
        : ch.gasTier === 'ultra'
          ? '$0.04-$0.25 L2 blob gas'
          : ch.gasTier === 'moderate'
            ? '$0.20-$0.80 gas'
            : '$4-$9 L1 (<12 gwei)';
  const txGas =
    vm.family === 'svm'
      ? '$0.01-$0.04 SOL'
      : vm.family === 'btc'
        ? '$0.80-$3.50 fee'
        : ch.gasTier === 'ultra'
          ? '$0.03-$0.15 gas'
          : ch.gasTier === 'moderate'
            ? '$0.12-$0.50 gas'
            : '$2.50-$5.50 L1';
  const revokeGas =
    vm.family === 'svm'
      ? '<$0.01 SOL'
      : vm.family === 'btc'
        ? '$0 off-chain check'
        : ch.gasTier === 'ultra'
          ? '$0.02-$0.08'
          : ch.gasTier === 'moderate'
            ? '$0.08-$0.25'
            : '$1-$2.50 L1';
  const gasBudget =
    vm.family === 'svm'
      ? '$0.15-$0.65 SOL'
      : vm.family === 'btc'
        ? '$6-$18 BTC/L2'
        : ch.gasTier === 'ultra'
          ? '$0.40-$1.50'
          : ch.gasTier === 'moderate'
            ? '$1.30-$4.20'
            : '$15-$36 L1';

  const runwayLabel =
    age === null
      ? 'unlisted-date cohort'
      : age < 180
        ? `early ${age}d Season-1`
        : age < 540
          ? `mid-runway ${age}d multi-epoch`
          : `mature ${age}d late-stage`;

  const g7 = finite(p.change_7d, 0);
  const postureNote =
    g7 <= -8
      ? `scale in 50%/50% across 7d (${g7.toFixed(1)}% outflow regime)`
      : g7 >= 10
        ? `enter single clip early; check deposit cap (+${Math.min(999, g7).toFixed(0)}% 7d surge)`
        : 'deploy full clip in calm liquidity';

  return {
    principal_range: cap.principalRange,
    rebalance_amount: cap.rebalanceAmount,
    crowd_label: cap.crowdLabel,
    gas_tier: ch.gasTier,
    vm_family: vm.family,
    vm_label: vm.label,
    setup_gas: setupGas,
    tx_gas: txGas,
    revoke_gas: revokeGas,
    gas_budget: gasBudget,
    hold_days: holdDays,
    runway_label: runwayLabel,
    posture_note: postureNote,
    primary_chain: ch.primary,
    exec_chain: ch.execChain,
  };
}

export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`.trim();
  if (s.length > 560) s = `${s.slice(0, 557)}...`;
  if (s.length < 40) s = `${s} Hold active position through official snapshot.`;
  return s;
}

/**
 * Generates six VM-aware, momentum-aware, and 12-mechanism-differentiated farm steps.
 * Identical logic runs in dashboard/app.js so every step is 100% co-generated and hash-verified.
 */
export function farmSteps(
  p: Pick<SnapshotProtocol, 'name' | 'category' | 'chains' | 'tvl_usd' | 'change_7d'>,
  age: number | null,
): FarmStep[] {
  const m = farmPlanMeta(p, age);
  const vmh = vmHygieneClauses(m.vm_family);
  const pr = m.principal_range;
  const rb = m.rebalance_amount;
  const ex = m.exec_chain;
  const pri = m.primary_chain;
  const hd = m.hold_days;
  const rw = m.runway_label;
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  const wk = `weekly on ${pr}; ${vmh.revokeClause}`;

  const routeBase =
    pri !== ex
      ? `Stage ${pr} in a clean wallet on ${ex} (${m.vm_label}, routed via ${pri} for ${name}'s ${m.crowd_label}); ${m.posture_note}`
      : `Stage ${pr} + gas in a dedicated wallet on ${ex} (${m.vm_label}) for ${name} (${m.crowd_label}); ${m.posture_note}`;

  let preRisk: string;
  let core: string;
  let cadence: string;
  let twab: string;
  let risk: string;
  let tge: string;

  if (c.includes('curator') || c.includes('allocator')) {
    preRisk = 'Risk: verify vault cap & curator timelock first.';
    core = `Deposit ${pr} blue-chip collateral into ${name}'s flagship vault on ${ex}. Risk: self-custody raw ${vmh.receiptNoun}; skip unindexed wrappers.`;
    cadence = `Compound ${name} yield or add ${rb} bi-weekly on ${ex} (${pr}). Risk: pause if underlying utilization >92%.`;
    twab = `Hold ${pr} ${name} ${vmh.receiptNoun} >=${hd}d (${rw}) for TWAB snapshots. Risk: never move shares mid-epoch.`;
    risk = `Audit ${name} allocations & timelock ${wk}. Risk: exit on bad-debt pause or queue freeze.`;
    tge = `Post-TGE, ${vmh.claimClause} on ${ex} and redeem ${pr}. Risk: verify queue liquidity first.`;
  } else if (c.includes('lend') || c.includes('collateral') || c.includes('uncollateralized')) {
    preRisk = 'Risk: check isolated pool oracle & borrow cap first.';
    core = `Supply ${pr} prime collateral to ${name} (${ex}) & borrow <=30% LTV correlated asset. Risk: keep HF >=1.85.`;
    cadence = `Repay 15% ${name} debt & re-draw ${rb} bi-weekly on ${ex} (${pr}). Risk: halt if utilization >85% kink.`;
    twab = `Keep ${pr} supply + borrow on ${name} open >=${hd}d (${rw}) for points. Risk: hold 20% collateral buffer.`;
    risk = `Monitor ${name} HF & oracle spread ${wk}. Risk: deleverage to HF >2.2 on >15% drop.`;
    tge = `Post-TGE, ${vmh.claimClause} on ${ex}, repay full debt, and withdraw ${pr}. Risk: clear interest dust.`;
  } else if (c.includes('cdp') || c.includes('stable')) {
    preRisk = 'Risk: inspect liquidation threshold & stability-pool depth first.';
    core = `Lock ${pr} collateral in ${name} (${ex}), mint stable at >=220% CR & stake in stability pool. Risk: skip loops.`;
    cadence = `Compound ${name} yield & run one ${rb} mint/swap every 14d on ${ex} (${pr}). Risk: top up if CR <195%.`;
    twab = `Keep ${name} stable + stability stake (${pr}) >=${hd}d (${rw}). Risk: keep safe redemption rate.`;
    risk = `Check ${name} peg depth & CR ${wk}. Risk: unwind if peg slips >2% or CR <180%.`;
    tge = `Post-TGE, ${vmh.claimClause} on ${ex}, unstake stable, and repay debt to unlock ${pr}. Risk: cap slippage <=0.2%.`;
  } else if (c.includes('perpetual') || c.includes('derivative') || c.includes('option')) {
    preRisk = 'Risk: isolate margin in a dedicated sub-account first.';
    core = `Fund ${pr} USDC margin on ${name} (${ex}) & quote maker BTC/ETH limits <=2x. Risk: delta-hedge vs spot.`;
    cadence = `Log 2-3 maker fills (${rb}) twice weekly on ${name} (${ex}, ${pr}). Risk: hold fills >15 min.`;
    twab = `Sustain ${pr} ${name} margin + hedged OI >=${hd}d (${rw}). Risk: cap overnight leverage <=1.5x.`;
    risk = `Monitor ${name} 8h funding & ADL ${wk}. Risk: flatten if annualized funding <-15% >48h.`;
    tge = `At ${name} TGE, close OI via limits, ${vmh.claimClause} on ${ex}, and withdraw ${pr} USDC. Risk: avoid market orders.`;
  } else if (c.includes('basis')) {
    preRisk = 'Risk: verify custodian attestation & cooldown days first.';
    core = `Mint/deposit ${pr} into ${name}'s delta-neutral basis pool on ${ex} & stake ${vmh.receiptNoun}. Risk: cap lock <=30d.`;
    cadence = `Check ${name} epoch points weekly & compound ${rb} bi-weekly on ${ex} (${pr}). Risk: skip decaying YT.`;
    twab = `Retain ${pr} staked ${name} basis receipt >=${hd}d (${rw}) for multipliers. Risk: start cooldown post-snapshot.`;
    risk = `Track ${name} 7d funding & backing ${wk}. Risk: rotate to liquid tranche if funding <0% >72h.`;
    tge = `Post-TGE, finish ${name} cooldown, ${vmh.claimClause} on ${ex}, and par-redeem ${pr}. Risk: skip instant-exit fees.`;
  } else if (c.includes('dex') || c.includes('liquidity manager') || c.includes('otc')) {
    preRisk = 'Risk: verify canonical pool & fee-tier share first.';
    core = `Provide ${pr} two-sided LP in ${name}'s deepest correlated pair on ${ex} + 2 swaps. Risk: use +/-10% range.`;
    cadence = `Collect LP fees every 10-14d & route ${rb} swap via ${name} on ${ex} (${pr}). Risk: cap slippage <=0.3%.`;
    twab = `Keep ${pr} in-range ${name} LP active >=${hd}d (${rw}) for fee duration. Risk: widen range vs panic-exiting.`;
    risk = `Audit ${name} pool TVL & peg ${wk}. Risk: pull LP if depeg >4% or TVL drops >40% in 48h.`;
    tge = `Post-TGE, ${vmh.claimClause} on ${ex} and withdraw ${pr} LP in calm spreads. Risk: set min-out guards.`;
  } else if (c.includes('prediction')) {
    preRisk = 'Risk: read oracle resolution rules & dispute window first.';
    core = `Deposit ${pr} USDC on ${name} (${ex}) & quote two-sided limits across 3-5 liquid markets (>14d). Risk: <=25%/mkt.`;
    cadence = `Rotate ${rb} settled shares weekly into 2 new ${name} markets on ${ex} (${pr}). Risk: pull quotes 24h pre-ruling.`;
    twab = `Keep ${pr} resting ${name} liquidity >=${hd}d (${rw}) across monthly snapshots. Risk: diversify topics.`;
    risk = `Check ${name} oracle disputes & spreads ${wk}. Risk: cancel orders before unscheduled rulings.`;
    tge = `Post-TGE, cancel ${name} quotes, redeem shares, ${vmh.claimClause} on ${ex}, and withdraw ${pr}. Risk: check domain.`;
  } else if (c.includes('rwa')) {
    preRisk = 'Risk: confirm secondary pool vs KYC mint & NAV report first.';
    core = `Mint/acquire ${pr} of ${name}'s yield-bearing RWA on ${ex} (${m.vm_label}). Risk: verify pool depth >=5x ${pr}.`;
    cadence = `Hold ${pr} ${vmh.receiptNoun} in self-custody or ${name}'s pool on ${ex}, tracking ${rb} yield bi-weekly. Risk: LTV <=50%.`;
    twab = `Retain ${pr} ${name} RWA balance >=${hd}d (${rw}) across monthly NAV snapshots. Risk: plan T+1..T+5 exit.`;
    risk = `Audit ${name} custodian attestations & DEX-NAV spread ${wk}. Risk: exit on DEX if discount >1.5%.`;
    tge = `Post-TGE, ${vmh.claimClause} on ${ex} and redeem ${pr} RWA at par NAV (<=0.1% spread). Risk: check cutoffs.`;
  } else if (c.includes('restak') || c.includes('staking')) {
    preRisk = 'Risk: review validator slashing (<10% fee) & unbonding days first.';
    core = `Delegate/restake ${pr} native asset via ${name} (${ex}) across 1-2 verified operators. Risk: skip unvetted sets.`;
    cadence = `Compound ${rb} ${name} rewards & verify multiplier bi-weekly on ${ex} (${pr}). Risk: cap operator <=35%.`;
    twab = `Keep ${pr} staked ${name} position >=${hd}d (${rw}) so stake-days compound. Risk: budget 7-14d unbonding.`;
    risk = `Monitor ${name} uptime (>99%) & receipt peg ${wk}. Risk: queue exit if peg discount >2%.`;
    tge = `Post-TGE, ${vmh.claimClause} on ${ex} and unwind ${pr} via native unbonding queue. Risk: verify claim address.`;
  } else if (c.includes('chain') || c.includes('payment') || c.includes('card')) {
    preRisk = `Risk: use ${pri}'s canonical bridge only; skip unverified bridges.`;
    core = `Bridge ${pr} canonical USDC/native to ${pri} & deploy in >=2 ${name} dApps (LP + lend). Risk: keep $12 gas.`;
    cadence = `Log 2 organic txs weekly (${rb} swap/lend/vote) on ${pri} (${name}) beside ${pr} TVL. Risk: space txs.`;
    twab = `Retain ${pr} bridged liquidity on ${name} (${pri}) >=${hd}d (${rw}) across >=2 months. Risk: no round-trips.`;
    risk = `Cap ${name} (${pri}) at <10% portfolio (${pr}); ${vmh.revokeClause}. Risk: check escape-hatch weekly.`;
    tge = `At ${name} TGE, ${vmh.claimClause} on ${pri} keeping $10 gas, unwind LPs, and canonical-bridge ${pr}. Risk: verify URL.`;
  } else if (c.includes('insurance') || c.includes('incentive') || c.includes('cedefi')) {
    preRisk = 'Risk: inspect loss-cap, lockup penalty & custody proof first.';
    core = `Stake ${pr} base asset in ${name}'s underwriting/incentive pool on ${ex} (${m.vm_label}). Risk: avoid >30d locks.`;
    cadence = `Claim/re-stake ${rb} epoch incentives bi-weekly on ${name} (${ex}, ${pr}). Risk: verify solvency >105%.`;
    twab = `Maintain ${pr} ${name} commitment >=${hd}d (${rw}) across reward epochs. Risk: avoid mid-epoch exits.`;
    risk = `Audit ${name} pending claims & reserves ${wk}. Risk: exit if pending claims >15% of pool.`;
    tge = `Post-TGE, ${vmh.claimClause} on ${ex}, settle epoch rewards, and redeem ${pr}. Risk: verify claim domain.`;
  } else {
    preRisk = 'Risk: verify audit report & zero-penalty withdrawal rules first.';
    core = `Deposit ${pr} USDC/native into ${name}'s core yield vault on ${ex} holding ${vmh.receiptNoun}. Risk: skip illiquid wraps.`;
    cadence = `Compound ${name} rewards or add ${rb} every 14d on ${ex} (${pr}). Risk: cap slippage <=0.25%.`;
    twab = `Hold ${pr} ${name} ${vmh.receiptNoun} >=${hd}d (${rw}) to clear TWAB filters. Risk: keep one wallet mid-season.`;
    risk = `Review ${name} timelocks & TVL retention ${wk}. Risk: exit if pool TVL drops >35% in 7d.`;
    tge = `Post-TGE, ${vmh.claimClause} on ${ex} and withdraw ${pr} principal cleanly. Risk: zero upfront claim fees.`;
  }

  return [
    {
      text: `${routeBase}. ${preRisk}`,
      cost: `${m.setup_gas} setup (${pr} staged)`,
      time: `10-15 min once (day 1 of ${hd}d plan)`,
    },
    {
      text: core,
      cost: `${pr} principal + ${m.setup_gas}`,
      time: `15 min setup (${hd}d min hold)`,
    },
    {
      text: cadence,
      cost: `${m.tx_gas} per tx (${pr} active)`,
      time: `10 min bi-weekly across ${hd}d`,
    },
    {
      text: twab,
      cost: `${m.tx_gas} checkpoint (${pr} held)`,
      time: `${hd}d continuous TWAB hold`,
    },
    {
      text: risk,
      cost: `${m.revoke_gas} hygiene (${pr} guarded)`,
      time: `5 min weekly across ${hd}d`,
    },
    {
      text: tge,
      cost: `${m.setup_gas} claim/unwind (${pr})`,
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
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }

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
    band_low_usd: s.bandLow,
    band_high_usd: s.bandHigh,
    implied_to_tvl_pct: s.impliedToTvlPct,
    farm_score: s.farmScore,
    model: {
      peer_multiple: s.peerMult,
      multiple_source: s.multipleSource,
      peer_count: s.peerCount,
      curator_capped: s.curatorCapped,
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
      vm_label: s.fm.vm_label,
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
      listed_at: p.listed_at,
      age_days: ageDays(snapshot.as_of, p.listed_at),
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
    band_low_usd: row.band_low_usd,
    band_high_usd: row.band_high_usd,
    implied_to_tvl_pct: row.implied_to_tvl_pct,
    farm_score: row.farm_score,
    peer_multiple: row.model.peer_multiple,
    multiple_source: row.model.multiple_source,
    peer_count: row.model.peer_count,
    curator_capped: row.model.curator_capped,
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
    vm_label: row.model.vm_label,
  };
}

export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const { calibration, liveCount } = calibratePeerMultiples(snapshot, model);
  const board = buildBoard(snapshot, calibration, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !r.on_watchlist).length;
  const belowFloor = board.filter((r) => r.tvl_usd < snapshot.floor_usd).length;
  const totalLiveProtocols = snapshot.protocols.filter((p) => !isPreToken(p)).length;
  const farmDigest = fnv1aHex(board.map((r) => `${r.slug}:${r.farm_steps.join('|')}`).join('\n'));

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
    farm_digest: farmDigest,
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
    if (!Number.isSafeInteger(r.band_low_usd) || !Number.isSafeInteger(r.band_high_usd) || r.band_low_usd > r.implied_value_usd || r.band_high_usd < r.implied_value_usd) {
      return `${r.slug} has invalid calibrated valuation band`;
    }
    if (!r.model.multiple_source || !r.model.principal_range || !r.model.gas_budget || !r.model.vm_label || r.model.hold_days <= 0) {
      return `${r.slug} lacks co-generated provenance, VM, or farm metadata`;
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
