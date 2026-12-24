# BotArena

An original, offline-first sealed-bid delivery duel. The game is a static browser app under `game/`, with a deterministic simulation engine and no runtime dependencies, remote calls, or external assets.

[![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/OldMoloko/botarena-recorded/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/OldMoloko/botarena-recorded/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

## Run

Serve this directory with any local static HTTP server, then open `game/` (for example, `python -m http.server 8080` and visit `http://localhost:8080/game/`). The browser must be able to load ES modules; opening the HTML directly as a `file:` URL is not supported.

Run the independent engine tests with `node --test tests/engine.test.mjs`.

## Rules

- Five deterministic bots, including Pacer v1 and v2.
- Every match has exactly 30 deterministic deliveries. Each order has a load of 1–5 and a bid ceiling of $8–$28.
- Each bot starts each leg with 24 capacity units. A bot unable to fulfill an order cannot submit a valid bid for it.
- Bids are sealed integer **total prices per delivery**, strictly above the total cost (`$3 × order size`) and no higher than the order ceiling. If the ceiling is at or below total cost, the bot must pass. The lowest valid bid wins; seat 1 wins equal bids.
- The winner consumes the order's full load and earns `total bid − (3 × order size)` profit. The other bot pays nothing.
- The second leg uses the identical order sequence with seats swapped. Match score aggregates both legs.

## Features

Arena provides play, pause, step, rewind, and seat-swapped legs. Replay exposes each bid, validity, capacity, winner, profit explanation, seed, and order hash. Leaderboard runs the complete 10-fixture round robin. Compare pairs Pacer v1/v2 against the same three opponents, three seeds, and both original and independently changed order sets.

The developer view generates seeded matches and exports/imports the complete match record as JSON. Imports are schema checked and recomputed; changes to bids, capacity, score, order hash, or order validity are rejected. The compact order hash is FNV-1a 32-bit, intended as a reproducibility fingerprint rather than a cryptographic signature.

## Dossier

`main.ts` uses the supplied `vendor/makefun-game.ts` helper to package `game/`, `screenshots/`, and `dossier.json`. Set `MAKEFUN_OUTPUT_DIR` to a destination directory to build locally; screenshots are 1280×720 JPEGs and each is at most 256 KiB. `python tests/capture.py` runs the standalone local browser capture and page checks.
