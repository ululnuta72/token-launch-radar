# Token Launch Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/ululnuta72/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/ululnuta72/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A radar for protocols that record no token yet. It reads one sealed snapshot
of DeFi protocols, ranks the pre-token ones by an implied launch value, and
gives each a concrete farm plan with costs and times.

## The model

```
implied value = TVL × category ratio × growth × age
```

- **Category ratio** is measured from the snapshot itself: the median
  market-cap-to-TVL ratio of protocols in the same category whose token
  already trades. Categories with fewer than three trading samples use the
  global median, and every ratio is clamped to 0.02–3.00.
- **Growth** follows the recorded seven-day TVL change, damped so a hot
  week helps but cannot dominate.
- **Age** rewards a protocol that has run longer with no token recorded,
  up to six years.
- Wrapped, staked and bridged products of tokens that already trade are
  left off the board — the radar ranks protocols still to launch.

The board covers the snapshot's whole watchlist and ranks 200 protocols.
Implied values are this entry's own estimates, not a prediction that any
token will launch.

## Run

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Then open `out/dashboard/index.html` in a browser. The dashboard is static
and works offline: sortable, filterable, with a detail view and farm plan
for every protocol.
