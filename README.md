# Sharpe-ratio climb — strategy work (not submitted)

Local work product only. No make.fun account was created, no entry joined,
nothing submitted, no money spent.

## Rules as publicly documented (checked 2026-12-26)

- The campaign improves one shared JS trading strategy (`strategy/`) one
  pull request at a time; each change is run against the current head on
  256 freshly generated synthetic paths and credited only if it raises
  Sharpe by more than a margin, net of venue fee, modelled slippage and
  price impact. $250 USDC over 50 places. Current round opened
  2026-12-24 12:00 UTC, closes 2026-12-31 12:00 UTC (20:00 Beijing).
  Source: make.fun bounty page for the previous round (same campaign)
  and public campaign guides.
- Eight symbols on hourly bars, modelled on Solana pools:
  cbBTC, SOL, WETH, JITOSOL, RAY, WIF, POPCAT, FARTCOIN.
- Interface per public guide: `strategy/index.js` exports
  `createStrategy()` returning `{ onBar(hour) }`; `hour[symbol]` is the
  hourly bar; return target weights per symbol within [-1, 1]. A fresh
  strategy instance is created per path.
- Publicly described gates: deterministic (no clock/RNG/eval/timers),
  ≤300 lines/file, mean gross exposure ≥ 0.5, must stay positive with
  costs doubled, paired statistical test vs head. 672 hours/path with
  168 warm-up + 504 scored (per campaign README as reported publicly).

### Uncertainties / assumptions

- The exact bar fields beyond `close`, the current head strategy's code,
  and the precise cost model were not available without joining the desk,
  so this strategy uses only `close` and was tuned against a local
  simulator, not the desk generator or its public sample paths.
- Beating the head by the required margin cannot be verified locally;
  the head's Sharpe on public sample paths was reported around 6.7,
  which is far above anything this local simulator produces. Treat this
  as a candidate change, not a proven improvement.

## Strategy (`strategy/index.js`, 140 lines)

Cross-sectional multi-horizon momentum with a long-biased tilt:

1. 24h/72h/144h log-momentum, sqrt-time scaled, normalised by EWMA
   volatility (48h half-life), squashed with tanh.
2. Scores standardised cross-sectionally (relative strength only).
3. Target = base long exposure (0.4) + clamped z-score tilt, normalised
   to gross exposure 1.2, per-symbol cap 0.35.
4. Turnover smoothing: move 12% of the way to target each hour, cutting
   fee/slippage drag. Warm-up holds equal weight.
5. Deterministic, no clock/RNG, weights always within [-1, 1].

Iteration note: a pure long-short version and a faster 6h/24h/72h version
both lost money in local simulation (fee bleed + short-side drift); the
long-biased, slower version below was kept.

## Local backtest (`backtest.mjs`)

Simulated regime-switching paths (own generator, seeded): 64 paths,
168h warm-up + 504h scored, 5bp cost per unit turnover.

| cost | mean Sharpe (hourly) | annualised | mean return | profitable | mean gross | turnover/h |
|---|---|---|---|---|---|---|
| 1x | 0.0123 | 1.15 | +4.87% | 40/64 | 1.090 | 0.0468 |
| 2x | 0.0095 | 0.89 | +3.69% | 37/64 | 1.090 | 0.0468 |

Run: `node backtest.mjs` (Node 22+; verified on Node 24, no errors).
These numbers describe the local simulator only — not the desk's
generator, costs, or head strategy.

[![make.fun · desk-sharpe-climb-20261224](https://make.fun/badge/desk-sharpe-climb-20261224.svg)](https://make.fun/bounty/desk-sharpe-climb-20261224?utm_source=github&utm_medium=readme&utm_campaign=desk-sharpe-climb-20261224)
[![rank](https://make.fun/badge/desk-sharpe-climb-20261224/jack77882009-a11y/sharpe-strategy/rank.svg)](https://make.fun/bounty/desk-sharpe-climb-20261224/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=desk-sharpe-climb-20261224)
[![reward](https://make.fun/badge/desk-sharpe-climb-20261224/jack77882009-a11y/sharpe-strategy/reward.svg)](https://make.fun/bounty/desk-sharpe-climb-20261224?utm_source=github&utm_medium=readme&utm_campaign=desk-sharpe-climb-20261224)
