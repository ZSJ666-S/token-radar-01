# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/ZSJ666-S/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/ZSJ666-S/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Hierarchical Empirical Bayes pre-token protocol launch valuation engine and VM-aware 12-mechanism airdrop farm planner (`eb-radar-v5`). Reads a sealed DefiLlama protocol snapshot, calibrates two-level `MCap / TVL` multiples and empirical `P25–P75` valuation bands via 15% symmetric trimmed log-means directly from all 101 non-wrapper live-token peers in the snapshot (`Category (k=7) -> Sector Archetype (k=7) -> Global Prior`), adjusts for sub-linear TVL scale elasticity (`α = 0.74`, Dev-CV tuned), curator pass-through ceiling (`0.12x`), winsorized 7-day capital momentum (`[-60%, +120%]`), tokenless operating maturity, and multi-chain breadth, and renders a zero-network interactive desk with 5-point live client parity verification, an embedded inline SVG log-log calibration fit, 3-way protocol comparison, live sensitivity sandbox, and VM-differentiated (`Ethereum L1`, `EVM L2`, `Solana SVM`, `BTC-Fi`, `Alt-VM`) 6-step farm plans.

## Architecture

- **`main.ts`** — Deterministic Node 22+ TypeScript entrypoint (standard library only, zero external packages, zero network calls). Reads `/input/snapshot.json` (or `--input`), enforces strict gate invariants (`40/40` watchlist coverage, pure sub-floor early discovery, zero live-token leakage onto the pre-token board, zero `http(s)://` in `dashboard/`, 100% uncut `app.js` + `index.html` inside `dossier-view/v1` and `whole` fit inside `dossier-view/v2`, `dossier.json <= 1,572,864` bytes), and writes `/output/board.json`, `/output/data.js`, `/output/dashboard/`, `/output/screenshots/`, and `/output/dossier.json`.
- **`lib/model.ts`** — Two-level Hierarchical Empirical Bayes peer-multiple and `P25–P75` band calibration (`calibratePeerMultiples`), standalone watchlist floor + clean sub-floor discovery hygiene (`isCleanPreTokenCandidate`), implied launch valuation (`impliedValue`), and VM/momentum-differentiated 12-mechanism 6-step farm plan synthesis (`farmSteps`).
- **`dashboard/`** — Self-contained offline web application (`app.js`, `index.html`, `styles.css`) that independently re-runs live peer calibration in-browser, verifies 5/5 runtime invariants (`40/40` watchlist, `0` live leaks, `0.0000x` calibration drift, `165/165` valuations & `P25–P75` bands `$0 Δ`, `990/990` farm steps exact FNV-1a match), embeds an inline SVG `Actual MCap vs Implied FDV` scatter plot directly in the top analytical deck alongside `Live Comps`, `Compare (0/3)`, and `Sandbox` views, and provides multi-axis cohort filtering, keyboard navigation, and a protocol detail drawer.
- **`screenshots/`** — Three `1440×900` visual views (`1-board.png` cover, `2-detail.png` OnRe Solana SVM valuation waterfall & farm plan drawer, `3-filtered.png` Ethereum early-stage `<$50M` cohort).
- **`vendor/makefun-board.ts`** — Unmodified official `make.fun` dossier builder.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
