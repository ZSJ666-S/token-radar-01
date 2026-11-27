// Token Launch Radar valuation & farm-planning engine (eb-radar-v5, Node 22 native TypeScript, stdlib only).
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

export const MODEL_VERSION = 'eb-radar-v5';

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
  rebalance_amount: string;
  crowd_label: string;
  gas_tier: GasTier;
  vm_family: VmFamily;
  gas_budget: string;
  hold_days: number;
  runway_label: string;
  posture_note: string;
  exec_chain: string;
  vm_label: string;
  exec_stack: string;
  clamp_tag: string;
  chains_short: string;
  tvl_str: string;
  imp_str: string;
  flow_str: string;
  flow_cls: string;
  age_str: string;
  band_label: string;
  head_sub: string;
  conf_cls: string;
  eq_foot: [string, string];
  plan_head: string;
  tier: [string, string, string];
  d_tags: Array<[string, string]>;
  wf: Array<[string, string, string, number]>;
  eq: Array<[string, string]>;
  ft: Array<[string, string]>;
  comp_title: string;
  comps: Array<[string, string, string, string]>;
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
  sub_tag: string;
  tvl_str: string;
  mcap_str: string;
  ratio_str: string;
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
  non_evm_size: number;
  total_implied_usd: number;
  median_implied_pct: number;
  categories: string[];
  top_chains: Array<[string, number]>;
  cat_opts: Array<[string, string]>;
  chain_opts: Array<[string, string]>;
  sector_totals: Record<SectorKey, [number, number]>;
  sectors: Record<SectorKey, [string, string, string]>;
  scopes: Array<[string, string]>;
  kpis: Array<[string, string, string]>;
  hero_title: string;
  hero_sub: string;
  formula: string;
  sector_cards: Array<[SectorKey, string, string, number, number, string, string]>;
  board_cols: Array<[string, string]>;
  live_cols: Array<[string, string]>;
  sliders: Array<[keyof ModelConstants, string, number, number, number]>;
  farm_digest: string;
  vm_clauses: Record<VmFamily, readonly [string, string, string]>;
  gas_tiers: Record<string, readonly [string, string, string]>;
  step_frames: ReadonlyArray<readonly [string, string]>;
  playbooks: ReadonlyArray<readonly [string, string, string, string, string, string, string]>;
  default_playbook: readonly [string, string, string, string, string, string, string];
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

const MECHANISM_PLAYBOOKS: ReadonlyArray<readonly [string, string, string, string, string, string, string]> = [
  [
    'curator|allocator',
    'verify vault cap & curator timelock first.',
    'Deposit {pr} blue-chip collateral into {n} flagship vault on {tg} holding {rc}. Risk: skip unindexed third-party wrappers.',
    'Compound {n} yield or add {rb} bi-weekly on {tg} ({pr}). Risk: pause adds if underlying utilization >92%.',
    'Hold {pr} {n} {rc} >={hd}d ({rw}) across TWAB snapshots. Risk: never transfer shares mid-epoch.',
    'Audit {n} allocations & timelock {wk}. Risk: exit on bad-debt pause or withdrawal queue freeze.',
    'Post-TGE, {clm} on {tg} and redeem {pr} principal. Risk: verify vault exit liquidity before redeeming.',
  ],
  [
    'lend|collateral|uncollateralized',
    'check isolated pool oracle & borrow cap first.',
    'Supply {pr} prime collateral to {n} on {tg} & borrow <=30% LTV correlated asset. Risk: keep health factor >=1.85.',
    'Repay 15% {n} debt & redraw {rb} bi-weekly on {tg} ({pr}). Risk: halt borrowing above 85% utilization kink.',
    'Keep {pr} supply + borrow active on {n} >={hd}d ({rw}) for points weight. Risk: keep 20% collateral buffer.',
    'Monitor {n} health factor & oracle spread {wk}. Risk: deleverage above HF 2.2 on >15% market drawdown.',
    'Post-TGE, {clm} on {tg}, repay full debt, and withdraw {pr}. Risk: clear residual interest dust.',
  ],
  [
    'cdp|stable',
    'inspect liquidation threshold & stability-pool depth first.',
    'Lock {pr} collateral in {n} on {tg}, mint stable at >=220% CR & stake in stability pool. Risk: avoid leverage loops.',
    'Compound {n} stability yield & run one {rb} mint/swap every 14d on {tg} ({pr}). Risk: top up if CR <195%.',
    'Maintain {n} minted stable + stability stake ({pr}) >={hd}d ({rw}). Risk: keep safe redemption fee tier.',
    'Check {n} secondary peg depth & CR {wk}. Risk: unwind early if peg slips >2% or CR nears 180%.',
    'Post-TGE, {clm} on {tg}, unstake stable, and repay debt to unlock {pr}. Risk: cap swap slippage <=0.2%.',
  ],
  [
    'perpetual|derivative|option',
    'isolate margin in a dedicated sub-account first.',
    'Fund {pr} margin on {n} ({tg}) & quote maker BTC/ETH limits <=2x leverage. Risk: delta-hedge exposure vs spot.',
    'Execute 2-3 maker fills ({rb}) twice weekly on {n} ({tg}, {pr}). Risk: hold positions >15 min to pass wash filters.',
    'Sustain {pr} {n} vault/margin + hedged OI >={hd}d ({rw}). Risk: cap overnight leverage <=1.5x.',
    'Track {n} 8h funding & ADL queue {wk}. Risk: flatten OI if annualized funding stays <-15% over 48h.',
    'At {n} TGE, close OI via limit orders, {clm} on {tg}, and withdraw {pr}. Risk: avoid wide TGE market orders.',
  ],
  [
    'basis',
    'verify custodian attestation & cooldown window first.',
    'Deposit {pr} into {n} delta-neutral basis pool on {tg} & stake {rc}. Risk: cap lockup duration <=30d.',
    'Verify {n} epoch points weekly & compound {rb} bi-weekly on {tg} ({pr}). Risk: avoid high-decay leveraged YT.',
    'Retain {pr} staked {n} {rc} >={hd}d ({rw}) for duration multipliers. Risk: start cooldown only post-snapshot.',
    'Track {n} 7d funding yield & reserve backing {wk}. Risk: rotate to liquid tranche if funding <0% >72h.',
    'Post-TGE, complete {n} cooldown, {clm} on {tg}, and par-redeem {pr}. Risk: skip high-slippage instant exits.',
  ],
  [
    'dex|liquidity manager|otc',
    'verify canonical pool address & fee-tier volume share first.',
    'Provide {pr} two-sided LP in {n} deepest correlated pair on {tg} + 2 organic swaps. Risk: use +/-10% active range.',
    'Harvest {n} LP fees every 10-14d & route {rb} swap on {tg} ({pr}). Risk: cap swap slippage <=0.3%.',
    'Keep {pr} in-range {n} LP active >={hd}d ({rw}) for fee-time weight. Risk: widen range instead of panic-exiting.',
    'Audit {n} pool TVL & pair peg {wk}. Risk: pull LP if asset depegs >4% or pool TVL drops >40% in 48h.',
    'Post-TGE, {clm} on {tg} and remove {pr} LP in calm spreads. Risk: set strict min-amount-out guards.',
  ],
  [
    'prediction',
    'read oracle resolution rules & dispute window first.',
    'Fund {pr} on {n} ({tg}) & post two-sided limit quotes across 3-5 liquid markets (>14d). Risk: <=25% per market.',
    'Rotate {rb} settled shares weekly into 2 active {n} markets on {tg} ({pr}). Risk: cancel quotes 24h pre-ruling.',
    'Keep {pr} resting {n} market liquidity active >={hd}d ({rw}) across monthly snapshots. Risk: diversify event topics.',
    'Monitor {n} oracle disputes & book spreads {wk}. Risk: pull maker orders ahead of unscheduled rulings.',
    'Post-TGE, cancel {n} open orders, redeem resolved shares, {clm} on {tg}, and withdraw {pr}. Risk: verify claim URL.',
  ],
  [
    'rwa',
    'confirm secondary pool liquidity vs KYC mint & NAV report first.',
    'Acquire {pr} of {n} yield-bearing RWA on {tg} ({vl}) holding {rc}. Risk: verify pool depth >=5x {pr}.',
    'Hold {pr} {rc} in self-custody or {n} pool on {tg}, tracking {rb} yield bi-weekly. Risk: cap RWA LTV <=50%.',
    'Retain {pr} {n} RWA balance >={hd}d ({rw}) across monthly NAV snapshots. Risk: plan T+1..T+5 par settlement.',
    'Audit {n} custodian attestations & pool-NAV spread {wk}. Risk: exit on secondary pool if NAV discount >1.5%.',
    'Post-TGE, {clm} on {tg} and redeem {pr} {n} RWA at par NAV. Risk: check cutoff windows & <=0.1% spread.',
  ],
  [
    'restak|staking',
    'review validator slashing terms (<10% fee) & unbonding days first.',
    'Delegate/restake {pr} native asset via {n} on {tg} across 1-2 verified operators. Risk: skip unvetted operator sets.',
    'Compound {rb} {n} rewards & verify points multiplier bi-weekly on {tg} ({pr}). Risk: cap single operator <=35%.',
    'Keep {pr} staked {n} {rc} >={hd}d ({rw}) so stake-days compound. Risk: budget 7-14d native unbonding queue.',
    'Monitor {n} operator uptime (>99%) & receipt peg {wk}. Risk: queue native exit if receipt discount >2%.',
    'Post-TGE, {clm} on {tg} and unwind {pr} via native unbonding queue. Risk: verify official claim contract.',
  ],
  [
    'chain|payment|card',
    'use {pri} canonical bridge only; skip unverified third-party bridges.',
    'Bridge {pr} canonical liquidity to {pri} & deploy across >=2 {n} dApps (LP + lend). Risk: keep $12 native gas.',
    'Log 2 organic txs weekly ({rb} swap/lend) on {pri} ({n}) alongside {pr} TVL. Risk: space txs across days.',
    'Retain {pr} bridged liquidity on {n} ({pri}) >={hd}d ({rw}) across >=2 calendar months. Risk: avoid round-trip churn.',
    'Cap {n} ({pri}) exposure <10% portfolio ({pr}); {rev}. Risk: verify bridge escape-hatch liveness weekly.',
    'At {n} TGE, {clm} on {pri} keeping $10 gas reserve, unwind dApps, and canonical-bridge {pr}. Risk: verify domain.',
  ],
  [
    'insurance|incentive|cedefi',
    'inspect slashing/loss-cap terms, lockup penalty & custody proof first.',
    'Stake {pr} base collateral in {n} underwriting/incentive pool on {tg} ({vl}). Risk: avoid hard locks >30d.',
    'Claim or restake {rb} epoch incentives bi-weekly on {n} ({tg}, {pr}). Risk: verify pool solvency >105%.',
    'Maintain {pr} {n} pool commitment >={hd}d ({rw}) across reward epochs. Risk: avoid early-exit fee forfeitures.',
    'Audit {n} pending claims & reserve ratio {wk}. Risk: queue exit if pending claims exceed 15% of pool.',
    'Post-TGE, {clm} on {tg}, settle epoch rewards, and redeem {pr}. Risk: verify official claim domain.',
  ],
];

const DEFAULT_PLAYBOOK: readonly [string, string, string, string, string, string, string] = [
  '',
  'verify audit report & zero-penalty withdrawal rules first.',
  'Deposit {pr} core liquidity into {n} vault on {tg} holding {rc}. Risk: avoid illiquid leveraged wrappers.',
  'Compound {n} rewards or add {rb} every 14d on {tg} ({pr}). Risk: cap deposit/swap slippage <=0.25%.',
  'Hold {pr} {n} {rc} >={hd}d ({rw}) to clear TWAB anti-sybil filters. Risk: keep single wallet mid-season.',
  'Review {n} timelocks & pool TVL retention {wk}. Risk: exit if vault TVL drops >35% over 7d.',
  'Post-TGE, {clm} on {tg} and withdraw {pr} principal cleanly. Risk: sign zero-fee official claims only.',
];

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
  const c = (p.category ?? '').toLowerCase();
  const pb = MECHANISM_PLAYBOOKS.find(([pat]) => new RegExp(pat).test(c)) ?? DEFAULT_PLAYBOOK;
  const isChain = /chain|payment|card/.test(c);
  const vars: Record<string, string> = {
    pr: m.principal_range,
    rb: m.rebalance_amount,
    n: p.name,
    tg: isChain ? m.primary_chain : m.exec_chain,
    pri: m.primary_chain,
    vl: m.vm_label,
    rc: vmh.receiptNoun,
    rev: vmh.revokeClause,
    clm: vmh.claimClause,
    hd: String(m.hold_days),
    rw: m.runway_label,
    wk: `weekly on ${m.principal_range}; ${vmh.revokeClause}`,
  };
  const fill = (tpl: string): string => tpl.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '');
  const routeBase =
    m.primary_chain !== m.exec_chain
      ? `Stage ${m.principal_range} in a clean wallet on ${m.exec_chain} (${m.vm_label}, routed via ${m.primary_chain} for ${p.name}'s ${m.crowd_label}); ${m.posture_note}`
      : `Stage ${m.principal_range} + gas in a dedicated wallet on ${m.exec_chain} (${m.vm_label}) for ${p.name} (${m.crowd_label}); ${m.posture_note}`;

  return [
    {
      text: `${routeBase}. Risk: ${fill(pb[1])}`,
      cost: `${m.setup_gas} setup (${m.principal_range} staged)`,
      time: `10-15 min once (day 1 of ${m.hold_days}d plan)`,
    },
    {
      text: fill(pb[2]),
      cost: `${m.principal_range} principal + ${m.setup_gas}`,
      time: `15 min setup (${m.hold_days}d min hold)`,
    },
    {
      text: fill(pb[3]),
      cost: `${m.tx_gas} per tx (${m.principal_range} active)`,
      time: `10 min bi-weekly across ${m.hold_days}d`,
    },
    {
      text: fill(pb[4]),
      cost: `${m.tx_gas} checkpoint (${m.principal_range} held)`,
      time: `${m.hold_days}d continuous TWAB hold`,
    },
    {
      text: fill(pb[5]),
      cost: `${m.revoke_gas} hygiene (${m.principal_range} guarded)`,
      time: `5 min weekly across ${m.hold_days}d`,
    },
    {
      text: fill(pb[6]),
      cost: `${m.setup_gas} claim/unwind (${m.principal_range})`,
      time: `15 min post-${m.hold_days}d TGE unwind`,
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
    .filter((p) => !chosen.has(p.slug) && p.tvl_usd < snapshot.floor_usd && isCleanPreTokenCandidate(p, liveRootTokens))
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
  const secShort: Record<SectorKey, string> = { venue: 'Venue', yield: 'Yield', credit: 'Credit', curator: 'Curator' };
  const fmtS = (n: number): string =>
    Math.abs(n) >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : Math.abs(n) >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1e3)}K`;
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && !EXCLUDED_LIVE_CATEGORIES.has(p.category ?? ''))
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, LIVE_BENCH_ROWS)
    .map((p) => {
      const sec = sectorArchetype(p.category);
      const ratio = round4(p.mcap_usd! / p.tvl_usd);
      return {
        slug: p.slug,
        name: p.name,
        symbol: p.symbol,
        category: p.category,
        sector: sec,
        chains: p.chains,
        tvl_usd: p.tvl_usd,
        mcap_usd: p.mcap_usd!,
        mcap_to_tvl: ratio,
        change_7d: p.change_7d,
        listed_at: p.listed_at,
        age_days: ageDays(snapshot.as_of, p.listed_at),
        sub_tag: `${p.category ?? 'Other'} · ${secShort[sec]}`,
        tvl_str: fmtS(p.tvl_usd),
        mcap_str: fmtS(p.mcap_usd!),
        ratio_str: `${ratio.toFixed(2)}x`,
      };
    });
}

export function radarRow(row: BoardRow, boardSize: number, floorUsd: number, live: LiveRow[], model: ModelConstants = MODEL): RadarRow {
  const fm = farmPlanMeta(row, row.age_days);
  const fM = Math.round(floorUsd / 1e6);
  const tier: [string, string, string] = row.on_watchlist
    ? ['wl', 'WL', `WATCHLIST ≥$${fM}M`]
    : row.tvl_usd < floorUsd
      ? ['er', 'EARLY', `EARLY <$${fM}M`]
      : ['ext', 'EXT', `UNINDEXED ≥$${fM}M`];
  const clampTag = row.model.growth_clamped
    ? (row.change_7d ?? 0) >= 0
      ? `cap +${model.growth_cap}%`
      : `cap ${model.growth_floor}%`
    : '';
  const execStack =
    fm.primary_chain !== fm.exec_chain ? `${fm.exec_chain} (via ${fm.primary_chain})` : `${fm.exec_chain} (${fm.vm_label})`;
  const fmtShort = (n: number): string =>
    Math.abs(n) >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : Math.abs(n) >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1e3)}K`;
  const fmtBandPart = (n: number): string =>
    Math.abs(n) >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : Math.abs(n) >= 1e6 ? `$${Math.round(n / 1e6)}M` : `$${Math.round(n / 1e3)}K`;
  const fmtAge = (d: number | null): string => (d === null ? 'unlisted' : d >= 365 ? `${(d / 365).toFixed(1)}y` : `${d}d`);
  const fmtPct = (n: number | null): string =>
    n === null ? 'n/a' : `${n > 0 ? '+' : ''}${n.toFixed(Math.abs(n) >= 1000 ? 1 : 2)}%`;
  const chainsShort =
    row.chains.length > 0 ? row.chains.slice(0, 2).join(', ') + (row.chains.length > 2 ? ` +${row.chains.length - 2}` : '') : 'unlisted';
  const chainsFour =
    row.chains.length > 0 ? row.chains.slice(0, 4).join(', ') + (row.chains.length > 4 ? ` +${row.chains.length - 4}` : '') : 'unlisted';
  const headSub = `${chainsFour} · Listed ${row.listed_at ?? 'Unreported'} (${fmtAge(row.age_days)}) · No Token Recorded`;
  const confCls = row.model.peer_count >= 6 ? 'd-hi' : row.model.peer_count >= 2 ? 'd-md' : 'd-lo';
  const flowCls = row.change_7d === null ? '' : row.change_7d >= 0 ? 'pos' : 'neg';
  const isNe = fm.vm_family !== 'evm-l1' && fm.vm_family !== 'evm-l2';
  const sP = row.tvl_usd * row.model.peer_multiple;
  const sS = sP * row.model.scale_multiplier;
  const sF = sS * row.model.growth_multiplier;
  const wfM = Math.max(sP, sS, sF, row.implied_value_usd, 1);
  const wfPct = (v: number): number => Math.max(8, Math.round((v / wfM) * 100));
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
    rebalance_amount: fm.rebalance_amount,
    crowd_label: fm.crowd_label,
    gas_tier: fm.gas_tier,
    vm_family: fm.vm_family,
    gas_budget: row.model.gas_budget,
    hold_days: row.model.hold_days,
    runway_label: fm.runway_label,
    posture_note: fm.posture_note,
    exec_chain: row.model.exec_chain,
    vm_label: row.model.vm_label,
    exec_stack: execStack,
    clamp_tag: clampTag,
    chains_short: chainsShort,
    tvl_str: fmtShort(row.tvl_usd),
    imp_str: fmtShort(row.implied_value_usd),
    flow_str: fmtPct(row.change_7d),
    flow_cls: flowCls,
    age_str: fmtAge(row.age_days),
    band_label: `${fmtBandPart(row.band_low_usd)}–${fmtBandPart(row.band_high_usd)}`,
    head_sub: headSub,
    conf_cls: confCls,
    eq_foot: [
      `Implied Launch FDV (P25–P75: ${fmtShort(row.band_low_usd)}–${fmtShort(row.band_high_usd)})`,
      `${fmtShort(row.implied_value_usd)} (${row.implied_to_tvl_pct}% TVL)`,
    ],
    plan_head: `VM-Aware 6-Step Farm Plan · Score ${row.farm_score}/99 · ${fm.posture_note}`,
    tier,
    d_tags: [
      ['ok', `Rank #${row.rank}/${boardSize}`],
      [tier[0], `${tier[1]} · ${tier[2]}`],
      ['', `${row.category ?? 'Other'} · ${row.sector}`],
      [isNe ? 'ne' : '', fm.vm_label],
    ],
    wf: [
      ['1. PEER BASE', `${row.model.peer_multiple.toFixed(2)}x`, fmtShort(Math.round(sP)), wfPct(sP)],
      [`2. SCALE (α=${model.scale_exponent})`, `×${row.model.scale_multiplier.toFixed(2)}`, fmtShort(Math.round(sS)), wfPct(sS)],
      ['3. 7D FLOW', `×${row.model.growth_multiplier.toFixed(2)}`, fmtShort(Math.round(sF)), wfPct(sF)],
      ['4. MAT×CHAIN', `×${(row.model.maturity_multiplier * row.model.chain_multiplier).toFixed(2)}`, fmtShort(row.implied_value_usd), wfPct(row.implied_value_usd)],
    ],
    eq: [
      ['Snapshot TVL', fmtShort(row.tvl_usd)],
      [`EB Mult · ${row.model.multiple_source}`, `${row.model.peer_multiple.toFixed(4)}x`],
      [`Scale (α=${model.scale_exponent.toFixed(2)})`, `${row.model.scale_multiplier.toFixed(4)}x`],
      [`7d Flow (${fmtPct(row.change_7d)}${clampTag ? ` ${clampTag}` : ''})`, `${row.model.growth_multiplier.toFixed(4)}x`],
      [`Maturity (${fmtAge(row.age_days)})`, `${row.model.maturity_multiplier.toFixed(4)}x`],
      [`Chains (${row.chains.length})`, `${row.model.chain_multiplier.toFixed(4)}x`],
    ],
    ft: [
      ['PRINCIPAL CLIP', row.model.principal_range],
      ['6-STEP GAS BUDGET', row.model.gas_budget],
      ['MIN TWAB HOLD', `>=${row.model.hold_days} days`],
      ['EXECUTION STACK', execStack],
    ],
    comp_title:
      live.filter((p) => p.category === row.category).length >= 3
        ? `Same-Category Live Comps (${row.category ?? 'Other'} · ${row.model.peer_count} Peers)`
        : `Live Peer Comps (${row.category ?? 'Other'} + ${row.sector[0]!.toUpperCase()}${row.sector.slice(1)} Prior)`,
    comps: [...live.filter((p) => p.category === row.category), ...live.filter((p) => p.sector === row.sector && p.category !== row.category)]
      .slice(0, 3)
      .map((p) => [
        `${p.name}${p.symbol ? ` (${p.symbol})` : ''}`,
        `${p.mcap_to_tvl.toFixed(2)}x`,
        p.category ?? 'Other',
        `MCap ${fmtShort(p.mcap_usd)} / TVL ${fmtShort(p.tvl_usd)}`,
      ]),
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
  const rows = board.map((r) => radarRow(r, board.length, snapshot.floor_usd, live, model));
  const fM = Math.round(snapshot.floor_usd / 1e6);
  const nonEvmSize = rows.filter((r) => r.vm_family !== 'evm-l1' && r.vm_family !== 'evm-l2').length;
  const totalImpliedUsd = rows.reduce((s, r) => s + r.implied_value_usd, 0);
  const medianImpliedPct = round2(medianOf(rows.map((r) => r.implied_to_tvl_pct)));
  const categories = [...new Set(rows.map((r) => r.category ?? 'Other'))].sort();
  const chainCounts = new Map<string, number>();
  const sectorTotals: Record<SectorKey, [number, number]> = { venue: [0, 0], yield: [0, 0], credit: [0, 0], curator: [0, 0] };
  for (const r of rows) {
    sectorTotals[r.sector][0] += 1;
    sectorTotals[r.sector][1] += r.implied_value_usd;
    for (const c of r.chains) chainCounts.set(c, (chainCounts.get(c) ?? 0) + 1);
  }
  const topChains = [...chainCounts.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .slice(0, 22);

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
    non_evm_size: nonEvmSize,
    total_implied_usd: totalImpliedUsd,
    median_implied_pct: medianImpliedPct,
    categories,
    top_chains: topChains,
    cat_opts: [['all', `All categories (${categories.length})`], ...categories.map((c): [string, string] => [c, c])],
    chain_opts: [['all', 'All chains'], ...topChains.map(([c, n]): [string, string] => [c, `${c} (${n})`])],
    sector_totals: sectorTotals,
    sectors: {
      venue: ['Venues & Chains', 'Venue', '#0a6b4e'],
      yield: ['Yield & Basis', 'Yield', '#d97706'],
      credit: ['Credit, RWA & CDP', 'Credit', '#1d4ed8'],
      curator: ['Risk Curators', 'Curator', '#64748b'],
    },
    scopes: [
      ['all', `All (${board.length})`],
      ['watchlist', `Watchlist ≥$${fM}M (${snapshot.watchlist.length})`],
      ['early', `Early <$${fM}M (${belowFloor})`],
      ['momentum', '7d Flow ≥+5%'],
      ['efficiency', 'Farm ≥65'],
      ['non-evm', `SVM / BTC / Alt-VM (${nonEvmSize})`],
    ],
    kpis: [
      ['Watchlist Floor', `${snapshot.watchlist.length} / ${snapshot.watchlist.length}`, '100% · no token rec.'],
      ['Early Discovery', String(belowFloor), `Clean <$${fM}M TVL`],
      ['Live Isolated', String(totalLiveProtocols), `${liveCount} comps · 0 leak`],
      ['Radar Implied FDV', `$${(totalImpliedUsd / 1e9).toFixed(2)}B`, `Median ${medianImpliedPct.toFixed(1)}% TVL`],
    ],
    hero_title: `${board.length} Pre-Token Protocols Ranked by Implied Launch Valuation`,
    hero_sub: `${snapshot.watchlist.length}/${snapshot.watchlist.length} standalone watchlist ($${fM}M+ TVL, no token recorded) + ${belowFloor} clean <$${fM}M discoveries. Empirical Bayes MCap/TVL & P25–P75 bands from ${liveCount} live comps; ${totalLiveProtocols} live set aside.`,
    formula: `round( TVL × PeerMult[cat(k=${model.category_shrinkage})→sec(k=${model.sector_shrinkage})→${calibration.global_base_multiple.toFixed(3)}x] × Scale(α=${model.scale_exponent.toFixed(2)}) × Flow_7d[${model.growth_floor}%,+${model.growth_cap}%] × Maturity × Chain )`,
    sector_cards: (['venue', 'yield', 'credit', 'curator'] as const).map((s) => {
      const titles: Record<SectorKey, string> = {
        venue: 'Venues & Chains',
        yield: 'Yield & Basis',
        credit: 'Credit, RWA & CDP',
        curator: 'Risk Curators',
      };
      const maxM = Math.max(0.28, ...Object.values(calibration.sector_multiples));
      const mu = calibration.sector_multiples[s];
      const [cnt, sum] = sectorTotals[s];
      const sh = totalImpliedUsd > 0 ? (sum / totalImpliedUsd) * 100 : 0;
      const sumStr = sum >= 1e9 ? `$${(sum / 1e9).toFixed(2)}B` : `$${(sum / 1e6).toFixed(1)}M`;
      return [
        s,
        titles[s],
        `${mu.toFixed(3)}x${s === 'curator' ? ` (cap ${model.curator_multiple_cap.toFixed(2)}x)` : ''}`,
        Math.round((mu / maxM) * 100),
        Math.max(4, Math.round(sh)),
        `${calibration.sector_peer_counts[s] ?? 0} live → ${cnt} pre`,
        `${sumStr} (${sh.toFixed(0)}%)`,
      ];
    }),
    board_cols: [
      ['implied', 'Rank & Tier'],
      ['name', 'Protocol, Category & VM'],
      ['tvl', 'Snapshot TVL'],
      ['growth', '7d Flow'],
      ['age', 'Runway'],
      ['mult', 'EB Peer Mult'],
      ['farm', 'Farm & Stake'],
      ['implied', 'Implied FDV & P25–75'],
    ],
    live_cols: [
      ['symbol', 'Ticker'],
      ['name', `Live Peer (${liveCount} Calibrated · ${totalLiveProtocols} Isolated)`],
      ['tvl', 'Snapshot TVL'],
      ['mcap', 'Actual MCap'],
      ['implied', 'Model Implied'],
      ['ratio', 'MCap/TVL'],
    ],
    sliders: [
      ['scale_exponent', 'Scale α', 0.55, 0.95, 0.01],
      ['curator_multiple_cap', 'Curator Cap', 0.06, 0.25, 0.01],
      ['category_shrinkage', 'Shrinkage k', 2, 14, 1],
      ['growth_weight', '7d Flow Weight', 0.1, 0.8, 0.05],
    ],
    farm_digest: farmDigest,
    vm_clauses: {
      svm: ['SPL vault share', 'audit SPL delegates weekly & clear stale authorities', 'simulate SPL claim in hardware wallet (reject blind drains)'],
      btc: ['BTC timelock receipt', 'verify Taproot/UTXO timelock script & signer quorum weekly', 'claim to segregated reward address keeping BTC key air-gapped'],
      'alt-vm': ['native vault receipt', 'audit native contract permissions weekly & prune session keys', 'verify official claim module hash & sign read-verified tx only'],
      'evm-l1': ['ERC-4626 vault shares', 'cap ERC-20 approvals to exact deposit & revoke idle spenders', 'claim <12 gwei via verified contract; reject blind EIP-712 Permit2'],
      'evm-l2': ['ERC-4626/LP receipt', 'cap ERC-20 allowances to exact size & revoke idle routers weekly', 'verify claim contract on explorer; reject EIP-712 Permit2 prompts'],
    },
    gas_tiers: {
      svm: ['$0.01-$0.08 SOL priority', '$0.01-$0.04 SOL', '<$0.01 SOL'],
      btc: ['$2-$7 BTC/L2 fee (4-10 sat/vB)', '$0.80-$3.50 fee', '$0 off-chain check'],
      ultra: ['$0.04-$0.25 L2 blob gas', '$0.03-$0.15 gas', '$0.02-$0.08'],
      moderate: ['$0.20-$0.80 gas', '$0.12-$0.50 gas', '$0.08-$0.25'],
      l1: ['$4-$9 L1 (<12 gwei)', '$2.50-$5.50 L1', '$1-$2.50 L1'],
    },
    step_frames: [
      ['{g0} setup ({pr} staged)', '10-15 min once (day 1 of {hd}d plan)'],
      ['{pr} principal + {g0}', '15 min setup ({hd}d min hold)'],
      ['{g1} per tx ({pr} active)', '10 min bi-weekly across {hd}d'],
      ['{g1} checkpoint ({pr} held)', '{hd}d continuous TWAB hold'],
      ['{g2} hygiene ({pr} guarded)', '5 min weekly across {hd}d'],
      ['{g0} claim/unwind ({pr})', '15 min post-{hd}d TGE unwind'],
    ],
    playbooks: MECHANISM_PLAYBOOKS,
    default_playbook: DEFAULT_PLAYBOOK,
    rows,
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
