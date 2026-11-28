# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/ZSJ666-S/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/ZSJ666-S/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Hierarchical Empirical Bayes pre-token launch valuation engine and VM-differentiated airdrop farm planner (`eb-radar-v8`). Reads a sealed DefiLlama protocol snapshot, calibrates two-level `MCap / TVL` multiples via 15% symmetric trimmed log-means directly from clean non-wrapper live-token peers in the snapshot (`Category -> Sector Archetype -> Global Prior`), adjusts for sub-linear TVL scale elasticity (`α = 0.80`), curator pass-through ceiling (`0.12x`), winsorized 7-day capital momentum (`[-60%, +120%]`), tokenless operating runway, and multi-chain breadth, separates live-token protocols from pre-token protocols with no token on record (`40/40` mandatory watchlist floor plus `114` deduplicated standalone `<$50M` early discovery protocols), and renders a zero-network interactive desk whose complete source (`app.js`, `index.html`, `styles.css`) fits uncut inside `buildDossier(65536)` with all 12 literal mechanism farm playbooks, VM hygiene profiles, calibration, parity verification, board rendering, and detail drawer preserved at the head of `app.js`.

## Architecture

- **`main.ts`** — Deterministic Node 22+ TypeScript entrypoint (standard library only). Reads `/input/snapshot.json` (or `--input`), enforces strict gate invariants (`40/40` watchlist coverage, zero `http(s)://` in `dashboard/`, `dossier.text <= 62,000` UTF-8 bytes with zero truncation), and writes `/output/board.json`, `/output/data.js`, `/output/dashboard/`, `/output/screenshots/`, and `/output/dossier.json`.
- **`lib/model.ts`** — Two-level Hierarchical Empirical Bayes peer-multiple calibration (`calibratePeerMultiples`), below-floor standalone candidate hygiene & root deduplication (`isCleanBelowFloorCandidate`), implied launch valuation (`impliedValue`), and 12-mechanism VM/momentum-differentiated 6-step farm plan synthesis (`farmSteps`).
- **`dashboard/`** — Self-contained offline web application (`app.js`, `index.html`, `styles.css`) that independently re-runs live peer calibration and literal 12-mechanism farm step synthesis in-browser, verifies `154/154` valuations (`$0` delta) and `924/924` farm steps against `board.json`, and provides clickable sector cards, multi-axis filtering, 3-protocol side-by-side comparison, and live Empirical Bayes sensitivity analysis.
- **`screenshots/`** — Three `1440×900` zero-sliced views (`1-board.png` cover, `2-detail.png` OnRe Solana SVM valuation waterfall & farm drawer, `3-filtered.png` Ethereum `<$50M` early discovery cohort).
- **`vendor/makefun-board.ts`** — Unmodified official `make.fun` dossier builder.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
