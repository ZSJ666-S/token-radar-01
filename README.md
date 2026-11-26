# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/ZSJ666-S/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/ZSJ666-S/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Empirical Bayes pre-token protocol launch valuation engine and actionable airdrop farm planner (`eb-radar-v2.1`). Reads a sealed DefiLlama protocol snapshot, calibrates two-level hierarchical `MCap / TVL` multiples via 15% symmetric trimmed log-means directly from clean non-wrapper live-token peers in the snapshot (`Category -> Sector Archetype -> Global Prior`), adjusts for sub-linear TVL scale elasticity (`α = 0.82`), winsorized 7-day capital momentum, tokenless operating maturity, and multi-chain breadth, and renders a zero-network interactive radar with deeply differentiated 6-step farm plans.

## Architecture

- **`main.ts`** — Deterministic Node 22+ TypeScript entrypoint (standard library only). Reads `/input/snapshot.json` (or `--input`), validates output invariants, writes `/output/board.json`, `/output/data.js`, `/output/dashboard/`, `/output/screenshots/`, and `/output/dossier.json`.
- **`lib/model.ts`** — Two-level Hierarchical Empirical Bayes peer-multiple calibration (`calibratePeerMultiples`), wrapper/live-root hygiene filtering (`isCleanPreTokenCandidate`), implied launch valuation (`impliedValue`), and chain-aware 6-step farm plan synthesis (`farmSteps`).
- **`dashboard/`** — Self-contained offline static web application (`index.html`, `app.css`, `app.js`) that independently recomputes and verifies 100% of `board.json` valuations in-browser, provides instant multi-axis filtering/sorting, displays live-token peer comps, and includes an interactive sensitivity sandbox.
- **`vendor/makefun-board.ts`** — Unmodified official `make.fun` dossier builder.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
