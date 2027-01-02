---
title: "Hindsight"
status: active
summary: "Hindsight is my trading research platform. It takes a strategy from idea to backtest to validation, and only then to execution against a broker."
links: []
updated: 2027-01-02
brainId: "4bj5n4z2"
---

```mermaid
---
title: A strategy's path to paper trading
---
flowchart TD
  A([An idea]) --> B[Written in Python or HSL]
  B --> C[Backtest on years of history]
  C --> D[Validation tests]
  D --> E{Does it clear the bar?}
  E -->|no| F[Not promoted]
  E -->|yes| G[Promoted, runs every market day]
  G --> H([Broker's paper account])
  G --> I([Simulation])
```

Strategies are written in Python or in HSL, a small rule language I added so that both agents and I can write strategies that are checked before they run. Backtests run in a Rust engine: Python precomputes the signals, and Rust runs the bar-by-bar loop.

Validation is the point of the project. Strategies face walk-forward, robustness, Monte Carlo and permutation tests, and the bar for promotion is defined in one place. The interface should never show more confidence than the evidence supports.

A dozen strategies now run every market day, some on a broker's paper account and the rest in simulation. Most of the recent work went into the dull parts that matter: recovering when the broker connection drops, repairing a bad price before the market opens, and catching up on a missed rebalance.

The stack is Python (FastAPI, SQLAlchemy), Postgres plus DuckDB over Parquet for market data, the Rust engine, and a server-rendered htmx web app.
