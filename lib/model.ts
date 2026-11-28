// Token Launch Radar valuation & farm-planning engine (Node 22 native TypeScript, standard library only).
//
// Reads a sealed DefiLlama protocol snapshot, calibrates two-level Hierarchical Empirical Bayes MCap/TVL
// multiples directly from all non-wrapper live-token peers using 15% symmetric trimmed log-means
// (shrinking granular categories toward four economic business-model archetypes and the global live prior),
// scores every qualifying protocol that records no token in DefiLlama (100% of watchlist protocols as the
// mandatory floor, plus clean standalone below-floor <$50M protocols with no wrapped/staked/bridged or
// parent-protocol token), emits full calibration provenance & winsorization telemetry, and derives
// VM-aware (EVM-L1, EVM-L2, Solana SVM, Bitcoin/BTC-Fi, Alt-VM), momentum-aware, mechanism-differentiated
// 6-step farm plans with quantified principal clips, gas budgets, TWAB windows, and risk circuit-breakers.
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
  scale_exponent: 0.8,
  scale_min: 0.32,
  scale_max: 2.2,
  sector_shrinkage: 7,
  category_shrinkage: 5,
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

export const MODEL_VERSION = 'eb-radar-v7';

/** Maximum clean standalone below-floor (<floor_usd) protocols to add alongside the mandatory watchlist. */
export const MAX_EARLY_ROWS = 200;

/** Exports all calibrated non-wrapper live-token peers so the client independently verifies calibration. */
export const LIVE_BENCH_ROWS = 128;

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

export interface PlaybookSpec {
  pattern: string;
  steps: [string, string, string, string, string, string];
}

export interface FarmSpec {
  ultra_chains: string[];
  mod_chains: string[];
  svm_chains: string[];
  btc_chains: string[];
  alt_chains: string[];
  vm_hygiene: Record<VmFamily, [string, string, string]>;
  gas_tiers: Record<'svm' | 'btc' | GasTier, [string, string, string, string]>;
  playbooks: PlaybookSpec[];
  default_steps: [string, string, string, string, string, string];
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
  farm_spec: FarmSpec;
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
    c.includes('card') ||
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
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini|Crypto\.com)\b/i;
const WRAPPER_WORDS = /\b(wrapped|staked|staking|restaking|bridged|validator|lst|lrt)\b/i;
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
  'Staking Pool',
  'Restaking',
  'CEX',
]);

/** Whether a protocol's DefiLlama index entry records no token (no market cap, no CoinGecko id, no symbol). */
export function recordsNoToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

const GENERIC_ROOT_WORDS = new Set([
  'open', 'meta', 'omni', 'zero', 'hyper', 'super', 'liquid', 'prime', 'stable',
  'yield', 'alpha', 'delta', 'crypto', 'chain', 'protocol', 'defi', 'dex', 'swap',
  'lend', 'perp', 'vault', 'core', 'base', 'real', 'blue', 'gold', 'star', 'flux',
  'set', 'one', 'ark', 'sun', 'sky', 'ton', 'sui', 'sei', 'ink', 'bob', 'tao', 'usd', 'btc', 'eth', 'sol',
]);

function rootTokenOf(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Filters below-floor (<floor_usd) discovery rows using structural rules from input/README.md:
 * records no token, not a bridge/wrapper/staking/restaking/CEX category, not a versioned pool (including
 * attached suffixes like CommunityV3), and shares no root brand with any live-token protocol or any
 * above-floor protocol that DefiLlama excluded from watchlist via parentProtocol != null.
 */
export function isCleanBelowFloorCandidate(
  p: SnapshotProtocol,
  floorUsd: number,
  liveRoots: ReadonlySet<string>,
  excludedParentRoots: ReadonlySet<string>,
): boolean {
  if (!recordsNoToken(p) || p.tvl_usd >= floorUsd) return false;
  if (WRAPPER_CATEGORIES.has(p.category ?? '')) return false;
  if (VERSIONED_NAME.test(p.name)) return false;
  if (EXCHANGE_PREFIX.test(p.name)) return false;
  if (WRAPPER_WORDS.test(p.name)) return false;
  const s0 = rootTokenOf(p.slug.split('-')[0] ?? '');
  const n0 = rootTokenOf(p.name.split(/[\s.-]+/)[0] ?? '');
  if (s0.length >= 3 && !GENERIC_ROOT_WORDS.has(s0) && liveRoots.has(s0)) return false;
  if (n0.length >= 3 && !GENERIC_ROOT_WORDS.has(n0) && liveRoots.has(n0)) return false;
  if (s0.length >= 4 && !GENERIC_ROOT_WORDS.has(s0) && excludedParentRoots.has(s0)) return false;
  if (n0.length >= 4 && !GENERIC_ROOT_WORDS.has(n0) && excludedParentRoots.has(n0)) return false;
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
 * Calibrates Empirical Bayes MCap/TVL multiples directly from the snapshot's non-bridge, non-CEX
 * live-token protocols using 15% symmetric trimmed log-means. Identical arithmetic runs in dashboard/app.js.
 */
export function calibratePeerMultiples(snapshot: Snapshot, model: ModelConstants = MODEL): { calibration: PeerCalibration; liveCount: number } {
  const livePeers = snapshot.protocols.filter(
    (p) =>
      !recordsNoToken(p) &&
      p.mcap_usd !== null &&
      p.mcap_usd > 0 &&
      p.tvl_usd > 0 &&
      !EXCLUDED_LIVE_CATEGORIES.has(p.category ?? ''),
  );

  if (livePeers.length === 0) {
    const fallback: PeerCalibration = {
      global_base_multiple: 0.22,
      sector_multiples: { venue: 0.36, yield: 0.24, credit: 0.18, curator: 0.08 },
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

const ULTRA_CHAIN_LIST = [
  'Base', 'Arbitrum', 'Optimism', 'Solana', 'Sui', 'Aptos', 'Monad', 'Sonic', 'Ink',
  'Unichain', 'Sei', 'Stellar', 'Algorand', 'Flare',
];
const MOD_CHAIN_LIST = [
  'Polygon', 'Avalanche', 'Berachain', 'Linea', 'Scroll', 'Mantle', 'Blast',
  'Plume Mainnet', 'Binance', 'Starknet', 'Hyperliquid L1', 'Near', 'Flow', 'Canton',
];
const SVM_CHAIN_LIST = ['Solana', 'Eclipse', 'Fogo'];
const BTC_CHAIN_LIST = [
  'Bitcoin', 'Babylon Genesis', 'BSquared', 'Mezo', 'CORE', 'Bitlayer', 'Rootstock',
  'RSK', 'Stacks', 'Citrea', 'BOB', 'Goat', 'Hemi', 'Corn',
];
const ALT_CHAIN_LIST = [
  'Sui', 'Aptos', 'Stellar', 'Algorand', 'Tron', 'Bittensor', 'Ripple', 'Cardano', 'TON',
  'Starknet', 'Aleo', 'Noble', 'Canton', 'Near', 'Flow', 'Filecoin', 'Provenance', 'Qubic',
  'XION', 'ZIGChain', 'Nibiru', 'Hibachi', 'Mixin', 'Proton', 'Doge', 'Litecoin', 'Zcash',
];

const ULTRA_GAS_CHAINS = new Set(ULTRA_CHAIN_LIST);
const MODERATE_GAS_CHAINS = new Set(MOD_CHAIN_LIST);
const SVM_CHAINS = new Set(SVM_CHAIN_LIST);
const BTC_CHAINS = new Set(BTC_CHAIN_LIST);
const ALT_VM_CHAINS = new Set(ALT_CHAIN_LIST);

const VM_HYGIENE_TABLE: Record<VmFamily, [string, string, string]> = {
  svm: [
    'SPL vault share account',
    'inspect SPL token delegates weekly and clear stale program authorities',
    'simulate the SPL claim instruction in hardware wallet (reject blind account-drain instructions)',
  ],
  btc: [
    'BTC staking/vault timelock receipt',
    'verify Taproot/UTXO timelock script parameters and bridge signer quorum weekly',
    'execute claim from segregated reward address while keeping BTC timelock key air-gapped',
  ],
  'alt-vm': [
    'native vault position receipt',
    'audit active contract permissions/trustlines weekly and prune unused session keys',
    'verify official claim module hash from docs and sign read-verified claim tx only',
  ],
  'evm-l1': [
    'ERC-4626 vault shares',
    'set exact-amount ERC-20 approvals (never infinite uint256) and revoke idle spenders off-peak',
    'claim during <12 gwei UTC window via verified contract; reject blind EIP-712 Permit2 signatures',
  ],
  'evm-l2': [
    'ERC-4626/LP receipt tokens',
    'cap ERC-20 allowances to exact deposit size and revoke idle router spenders weekly',
    'verify claim contract on explorer and reject any EIP-712 Permit2 or setApprovalForAll prompt',
  ],
};

const GAS_TIER_TABLE: Record<'svm' | 'btc' | GasTier, [string, string, string, string]> = {
  svm: ['$0.01-$0.08 SOL priority', '$0.01-$0.04 SOL', '<$0.01 SOL', '$0.15-$0.65 SOL'],
  btc: ['$2-$7 BTC/L2 fee (4-10 sat/vB)', '$0.80-$3.50 fee', '$0 off-chain check', '$6-$18 BTC/L2'],
  ultra: ['$0.04-$0.25 L2 blob gas', '$0.03-$0.15 gas', '$0.02-$0.08', '$0.40-$1.50'],
  moderate: ['$0.20-$0.80 gas', '$0.12-$0.50 gas', '$0.08-$0.25', '$1.30-$4.20'],
  l1: ['$4-$9 L1 (<12 gwei)', '$2.50-$5.50 L1', '$1-$2.50 L1', '$15-$36 L1'],
};

const PLAYBOOK_SPECS: PlaybookSpec[] = [
  {
    pattern: 'curator|allocator',
    steps: [
      'Risk: verify vault cap headroom and curator timelock delay first.',
      "Deposit {p} blue-chip collateral into {n}'s flagship curated vault on {x}. Risk: hold raw {t} in self-custody; skip unindexed wrappers.",
      'Compound {n} yield or add {r} bi-weekly on {x} ({p} stake). Risk: pause additions if underlying utilization >92%.',
      'Hold {p} {n} {t} {g} for share-day TWAB snapshots. Risk: never move shares mid-epoch.',
      'Audit {n} allocations & timelock queue {w}. Risk: exit on bad-debt pause or withdrawal queue freeze.',
      'Post-TGE snapshot, {c} on {x} and redeem {p} shares. Risk: verify queue liquidity before unwrap.',
    ],
  },
  {
    pattern: 'lend|collateral|uncollateralized',
    steps: [
      'Risk: check isolated pool oracle source and borrow cap headroom first.',
      'Supply {p} prime collateral to {n} ({x}) and borrow <=30% LTV correlated asset. Risk: keep health factor >=1.85.',
      'Repay 15% of {n} debt and re-draw {r} bi-weekly on {x} ({p} active). Risk: halt loop if utilization >85% kink.',
      'Keep {p} supply + borrow on {n} open {g} for interest-weighted points. Risk: hold 20% collateral buffer.',
      'Monitor {n} HF & oracle deviation {w}. Risk: deleverage to HF >2.2 if collateral drops >15%.',
      'Post-TGE snapshot, {c} on {x}, repay full debt, and withdraw {p}. Risk: clear residual interest dust.',
    ],
  },
  {
    pattern: 'cdp|stable',
    steps: [
      'Risk: inspect liquidation threshold and stability-pool depth first.',
      'Lock {p} collateral in {n} ({x}) to mint native stable at >=220% CR and stake in stability pool. Risk: skip recursive loops.',
      'Compound {n} stability yield and run one {r} mint/swap every 14d on {x} ({p} trove). Risk: top up if CR <195%.',
      'Keep {n} minted stable + stability stake on {p} {g} across epochs. Risk: maintain safe redemption rate.',
      'Check {n} secondary peg depth & CR {w}. Risk: unwind debt if peg slips >2.0% or CR <180%.',
      'Post-TGE snapshot, {c} on {x}, unstake stable, and repay debt to unlock {p}. Risk: cap payoff slippage <=0.20%.',
    ],
  },
  {
    pattern: 'perpetual|derivative|option',
    steps: [
      'Risk: isolate margin in a dedicated sub-account before funding.',
      'Fund {p} USDC margin on {n} ({x}) and quote maker-limit BTC/ETH orders <=2x leverage. Risk: delta-hedge vs spot.',
      'Log 2-3 resting maker fills ({r} clips) twice weekly on {n} ({x}, {p} equity). Risk: hold fills >15 min.',
      'Sustain {p} {n} margin equity + overnight hedged OI {g}. Risk: cap overnight leverage <=1.5x.',
      'Monitor {n} 8h funding & ADL indicator twice {w}. Risk: flatten hedge if annualized funding <-15% >48h.',
      'At {n} TGE, close hedged OI via limits, {c} on {x}, and withdraw {p} USDC. Risk: avoid market slippage.',
    ],
  },
  {
    pattern: 'basis',
    steps: [
      'Risk: verify custodian attestation and unstaking cooldown days first.',
      "Mint/deposit {p} into {n}'s delta-neutral basis pool on {x} and stake {t}. Risk: cap lockup <=30d.",
      'Verify {n} epoch points weekly and compound {r} yield bi-weekly on {x} ({p} base). Risk: skip decaying YT.',
      'Retain {p} staked {n} basis receipt {g} for tier multipliers. Risk: start cooldown only post-snapshot.',
      'Track {n} 7d funding & backing ratio {w}. Risk: rotate to liquid tranche if funding <0% >72h.',
      'Post-TGE snapshot, finish {n} cooldown, {c} on {x}, and par-redeem {p}. Risk: skip instant-exit fees.',
    ],
  },
  {
    pattern: 'dex|liquidity manager',
    steps: [
      'Risk: verify canonical pool contract and fee-tier volume share first.',
      "Provide {p} two-sided LP in {n}'s deepest correlated/major pair on {x} + 2 swaps. Risk: use +/-10% range or stable pair.",
      'Collect LP fees every 10-14d and route {r} swap via {n} on {x} ({p} LP). Risk: cap slippage <=0.30% vs MEV.',
      'Keep {p} in-range {n} LP active {g} for fee-weighted duration. Risk: widen range rather than panic-exiting.',
      'Audit {n} pool TVL & pair peg {w}. Risk: pull LP if asset depegs >4% or TVL drops >40% in 48h.',
      'Post-TGE snapshot, {c} on {x} and withdraw {p} LP in calm spreads. Risk: set min-amount-out guards.',
    ],
  },
  {
    pattern: 'prediction',
    steps: [
      'Risk: read market resolution oracle rules and dispute window first.',
      'Deposit {p} USDC on {n} ({x}) and post two-sided limit quotes across 3-5 liquid markets (>14d). Risk: cap market <=25% of {p}.',
      'Rotate {r} settled shares weekly into 2 new {n} markets on {x} ({p} active). Risk: pull quotes 24h pre-ruling.',
      'Keep {p} resting {n} liquidity + positions {g} across monthly snapshots. Risk: diversify event topics.',
      'Check {n} oracle disputes & spreads {w}. Risk: cancel maker orders before unscheduled rulings.',
      'Post-TGE snapshot, cancel quotes on {n}, redeem shares, {c} on {x}, and withdraw {p}. Risk: check domain.',
    ],
  },
  {
    pattern: 'rwa',
    steps: [
      'Risk: confirm permissionless secondary pool vs KYC mint and read NAV report.',
      "Mint or acquire {p} of {n}'s yield-bearing RWA asset on {x} ({v}). Risk: verify pool depth >=5x {p} first.",
      "Hold {p} {t} in self-custody or {n}'s approved pool on {x}, checking {r} yield bi-weekly. Risk: cap LTV <=50%.",
      'Retain {p} {n} RWA balance {g} across monthly NAV & points snapshots. Risk: plan T+1..T+5 settlement.',
      'Audit {n} custodian attestations & DEX-to-NAV spread {w}. Risk: exit on DEX if NAV discount >1.5%.',
      'Post-TGE snapshot, {c} on {x} and redeem {p} RWA at par NAV (or <=0.10% DEX spread). Risk: check cutoffs.',
    ],
  },
  {
    pattern: 'restak|staking',
    steps: [
      'Risk: review validator slashing history (<10% fee) and unbonding queue days.',
      'Delegate/restake {p} native asset via {n} ({x}) across 1-2 verified operators. Risk: skip unvetted slashing sets.',
      'Compound {r} {n} rewards and verify multiplier bi-weekly on {x} ({p} staked). Risk: cap single operator <=35%.',
      'Keep {p} staked {n} position {g} so stake-days compound linearly. Risk: budget 7-14d unbonding queue.',
      'Monitor {n} operator uptime (>99%) & receipt peg {w}. Risk: queue withdrawal if peg discount >2.0%.',
      'Post-TGE snapshot, {c} on {x} and unwind {p} via native unbonding queue. Risk: verify claim address.',
    ],
  },
  {
    pattern: 'insurance|incentive|cedefi',
    steps: [
      'Risk: verify underwriting/custody reserve terms and cooldown epoch length first.',
      "Commit {p} eligible collateral into {n}'s senior tranche or epoch vault on {x} ({v}). Risk: cap lockup <=30d.",
      'Claim or roll {r} epoch yield bi-weekly on {n} ({x}, {p} committed). Risk: skip junior first-loss tranches.',
      'Maintain {p} {n} {t} {g} across consecutive epoch checkpoints. Risk: queue cooldown only after snapshot.',
      'Review {n} reserve solvency & payout ratio {w}. Risk: exit tranche if reserve coverage drops <115%.',
      'Post-TGE snapshot, complete {n} epoch cooldown, {c} on {x}, and withdraw {p}. Risk: verify par settlement.',
    ],
  },
  {
    pattern: '\\bchain\\b|payment|card',
    steps: [
      "Risk: bridge strictly via {i}'s canonical bridge; skip unverified 3rd-party bridges.",
      'Bridge {p} canonical USDC/native onto {i} and deploy across >=2 native {n} modules (LP + lend). Risk: keep $12 gas reserve.',
      'Log 2 organic txs weekly ({r} swap, payment, or lend) on {i} ({n}) beside {p} TVL. Risk: space txs naturally.',
      'Retain {p} bridged liquidity on {n} ({i}) {g} spanning >=2 months. Risk: avoid round-trip bridge exits.',
      'Cap {n} ({i}) allocation on {p} <10% of liquid portfolio; {e}. Risk: check escape-hatch liveness weekly.',
      'At {n} TGE, {c} on {i} keeping $10 gas buffer, unwind positions, and canonical-bridge {p} out. Risk: skip phish links.',
    ],
  },
];

const DEFAULT_PLAYBOOK_STEPS: [string, string, string, string, string, string] = [
  'Risk: verify protocol audit report and zero-penalty withdrawal rules first.',
  "Deposit {p} USDC/native into {n}'s core vault on {x} and hold {t} directly. Risk: skip illiquid wrappers.",
  'Compound {n} rewards or add {r} every 14d on {x} keeping {p} active. Risk: cap slippage <=0.25%.',
  'Hold {p} {n} {t} {g} to clear anti-mercenary TWAB filters. Risk: keep one wallet mid-season.',
  'Review {n} timelocks & pool TVL retention {w}. Risk: exit if pool TVL drops >35% in 7d.',
  'Post-TGE snapshot, {c} on {x} and withdraw {p} principal cleanly. Risk: pay zero upfront claim fees.',
];

export const FARM_SPEC: FarmSpec = {
  ultra_chains: ULTRA_CHAIN_LIST,
  mod_chains: MOD_CHAIN_LIST,
  svm_chains: SVM_CHAIN_LIST,
  btc_chains: BTC_CHAIN_LIST,
  alt_chains: ALT_CHAIN_LIST,
  vm_hygiene: VM_HYGIENE_TABLE,
  gas_tiers: GAS_TIER_TABLE,
  playbooks: PLAYBOOK_SPECS,
  default_steps: DEFAULT_PLAYBOOK_STEPS,
};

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

export function farmPlanMeta(
  p: Pick<SnapshotProtocol, 'chains' | 'tvl_usd' | 'change_7d'>,
  age: number | null,
): FarmPlanMeta {
  const ch = executionChainOf(p.chains);
  const vm = vmFamilyOf(ch.execChain);
  const cap = capitalPlanFor(p.tvl_usd);
  const holdDays = holdDaysFor(age, cap.minHoldDaysBonus);
  const gasKey = vm.family === 'svm' || vm.family === 'btc' ? vm.family : ch.gasTier;
  const [setupGas, txGas, revokeGas, gasBudget] = GAS_TIER_TABLE[gasKey];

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

const COMPILED_PLAYBOOKS = PLAYBOOK_SPECS.map((spec) => ({
  re: new RegExp(spec.pattern),
  steps: spec.steps,
}));

/**
 * Generates six VM-aware, momentum-aware, and mechanism-differentiated farm steps.
 * Identical logic runs in dashboard/app.js over FARM_SPEC so every step is 100% co-generated.
 */
export function farmSteps(
  p: Pick<SnapshotProtocol, 'name' | 'category' | 'chains' | 'tvl_usd' | 'change_7d'>,
  age: number | null,
): FarmStep[] {
  const m = farmPlanMeta(p, age);
  const [rcpt, rev, clm] = VM_HYGIENE_TABLE[m.vm_family];
  const pr = m.principal_range;
  const hd = m.hold_days;
  const c = (p.category ?? '').toLowerCase();
  const vars: Record<string, string> = {
    p: pr,
    r: m.rebalance_amount,
    n: p.name,
    x: m.exec_chain,
    i: m.primary_chain,
    v: m.vm_label,
    t: rcpt,
    e: rev,
    c: clm,
    g: `>=${hd}d (${m.runway_label})`,
    w: `weekly on ${pr}; ${rev}`,
  };
  const fill = (tpl: string): string => tpl.replace(/\{([a-z])\}/g, (_, k: string) => vars[k] ?? '');
  const matched = COMPILED_PLAYBOOKS.find((pb) => pb.re.test(c))?.steps ?? DEFAULT_PLAYBOOK_STEPS;

  const routeBase =
    m.primary_chain !== m.exec_chain
      ? `Stage ${pr} in a clean wallet on ${m.exec_chain} (${m.vm_label}, routed via ${m.primary_chain} for ${p.name}'s ${m.crowd_label}); ${m.posture_note}`
      : `Stage ${pr} + gas in a dedicated wallet on ${m.exec_chain} (${m.vm_label}) for ${p.name} (${m.crowd_label}); ${m.posture_note}`;

  const frames: [string, string][] = [
    [`${m.setup_gas} setup (${pr} staged)`, `10-15 min once (day 1 of ${hd}d plan)`],
    [`${pr} principal + ${m.setup_gas}`, `15 min setup (${hd}d min hold)`],
    [`${m.tx_gas} per tx (${pr} active)`, `10 min bi-weekly across ${hd}d`],
    [`${m.tx_gas} checkpoint (${pr} held)`, `${hd}d continuous TWAB hold`],
    [`${m.revoke_gas} hygiene (${pr} guarded)`, `5 min weekly across ${hd}d`],
    [`${m.setup_gas} claim/unwind (${pr})`, `15 min post-${hd}d TGE unwind`],
  ];

  return frames.map(([cost, time], idx) => ({
    text: idx === 0 ? `${routeBase}. ${fill(matched[0])}` : fill(matched[idx]!),
    cost,
    time,
  }));
}

function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

export function buildBoard(snapshot: Snapshot, calibration: PeerCalibration, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const watchlistSet = new Set(snapshot.watchlist);
  const liveRoots = new Set<string>();
  const excludedParentRoots = new Set<string>();

  for (const p of snapshot.protocols) {
    if (!recordsNoToken(p)) {
      const s0 = rootTokenOf(p.slug.split('-')[0] ?? '');
      const n0 = rootTokenOf(p.name.split(/[\s.-]+/)[0] ?? '');
      const sym = rootTokenOf(p.symbol ?? '');
      if (s0.length >= 3 && !GENERIC_ROOT_WORDS.has(s0)) liveRoots.add(s0);
      if (n0.length >= 3 && !GENERIC_ROOT_WORDS.has(n0)) liveRoots.add(n0);
      if (sym.length >= 3 && !GENERIC_ROOT_WORDS.has(sym)) liveRoots.add(sym);
    } else if (p.tvl_usd >= snapshot.floor_usd && !watchlistSet.has(p.slug)) {
      const s0 = rootTokenOf(p.slug.split('-')[0] ?? '');
      const n0 = rootTokenOf(p.name.split(/[\s.-]+/)[0] ?? '');
      if (s0.length >= 4 && !GENERIC_ROOT_WORDS.has(s0)) excludedParentRoots.add(s0);
      if (n0.length >= 4 && !GENERIC_ROOT_WORDS.has(n0)) excludedParentRoots.add(n0);
    }
  }

  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }

  const extras = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isCleanBelowFloorCandidate(p, snapshot.floor_usd, liveRoots, excludedParentRoots))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, MAX_EARLY_ROWS);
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
      vm_label: s.fm.vm_label,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !recordsNoToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && !EXCLUDED_LIVE_CATEGORIES.has(p.category ?? ''))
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
    vm_label: row.model.vm_label,
  };
}

export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const { calibration, liveCount } = calibratePeerMultiples(snapshot, model);
  const board = buildBoard(snapshot, calibration, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !r.on_watchlist).length;
  const belowFloor = board.filter((r) => r.tvl_usd < snapshot.floor_usd).length;
  const totalLiveProtocols = snapshot.protocols.filter((p) => !recordsNoToken(p)).length;
  const farmDigest = fnv1aHex(board.map((r) => `${r.slug}:${r.farm_steps.join('|')}`).join('\n'));

  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    calibration,
    farm_spec: FARM_SPEC,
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
