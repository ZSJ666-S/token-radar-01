# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/ZSJ666-S/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/ZSJ666-S/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Hierarchical Empirical Bayes pre-token protocol launch valuation engine and VM-differentiated airdrop farm planner (`eb-radar-v3`). Reads a sealed DefiLlama protocol snapshot, calibrates two-level `MCap / TVL` multiples via 15% symmetric trimmed log-means directly from clean non-wrapper live-token peers in the snapshot (`Category -> Sector Archetype -> Global Prior`), adjusts for sub-linear TVL scale elasticity (`α = 0.80`), curator pass-through ceiling (`0.12x`), winsorized 7-day capital momentum (`[-60%, +120%]`), tokenless operating maturity, and multi-chain breadth, and renders a zero-network interactive desk with end-to-end client parity proof and VM-aware (EVM-L1, EVM-L2, Solana SVM, BTC-Fi, Alt-VM) 6-step farm plans.

## Architecture

- **`main.ts`** — Deterministic Node 22+ TypeScript entrypoint (standard library only). Reads `/input/snapshot.json` (or `--input`), enforces strict gate invariants (`40/40` watchlist coverage, zero `http(s)://` in `dashboard/`, `dossier.text <= 62,000` UTF-8 bytes with zero truncation), and writes `/output/board.json`, `/output/data.js`, `/output/dashboard/`, `/output/screenshots/`, and `/output/dossier.json`.
- **`lib/model.ts`** — Two-level Hierarchical Empirical Bayes peer-multiple calibration (`calibratePeerMultiples`), wrapper/live-root hygiene filtering (`isCleanPreTokenCandidate`), implied launch valuation (`impliedValue`), and VM/momentum-differentiated 6-step farm plan synthesis (`farmSteps`).
- **`dashboard/`** — Self-contained offline web application (`index.html`, `styles.css`, `app.js`) that independently re-runs live peer calibration in-browser, verifies `186/186` valuations (`$0` delta) and `1,116/1,116` farm steps against `board.json`, and provides clickable sector distribution charts, multi-axis filtering, 3-protocol side-by-side comparison, and live Empirical Bayes sensitivity analysis.
- **`vendor/makefun-board.ts`** — Unmodified official `make.fun` dossier builder.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
