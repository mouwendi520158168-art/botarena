# BotArena

![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)

![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/mouwendi520158168-art/botarena/rank.svg)

![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/mouwendi520158168-art/botarena/reward.svg)

[make.fun bounty](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

A complete, playable browser app where autonomous bot strategies duel over
sealed-bid delivery orders, with deterministic replays, a round-robin
leaderboard and a version comparison. Static files, no network requests,
no build step.

## Open it

Serve this folder with any static HTTP server and open `game/index.html`,
or run `node serve.ts` and open http://localhost:8080. (ES modules do not
load from a double-clicked file in Chrome.)

## The discipline: sealed-bid delivery orders

- A duel has exactly 30 delivery orders. Each needs 1–5 capacity units and
  pays at most 8–28 points (the price ceiling).
- Each bot starts with 24 capacity units.
- On every order both bots see the size, the ceiling and their own remaining
  capacity, then submit one hidden integer bid, or pass.
- A bid is valid only above cost (3 points per capacity unit), at or below
  the ceiling, with enough capacity left. The lowest valid bid wins; equal
  bids go to the fixed seat priority (seat A).
- The winner spends the capacity and earns its bid minus its cost.
- Every order sequence is played twice with the seats swapped. The higher
  total score wins the duel; equal totals are a draw.

## Screens

1. **Arena** — pick bot A, bot B and a seed; play, pause, step forward/back
   order by order with bids, winner, capacity and running score visible.
2. **Replay** — reopen any finished duel from its seed and step through every
   order, with a plain-language reason each order was won or lost. The seed
   and the duel-log hash are shown large.
3. **Leaderboard** — round-robin of all built-in bots (each pair, both seat
   orders, seeds 1–12), wins/draws/losses, league points (3/1/0), average score.
4. **Version compare** — run version X and version Y against the same three
   opponents on the same 20 seeds; see score differences and the orders
   where the result changed.
5. **Developer** — the bot interface, plus JSON export/import of a full duel
   log (import verifies the log hash).

## Bot interface

A bot is a JavaScript object with `bid(state)` returning an integer bid or
`null` to pass:

```js
export const myBot = {
  id: 'my-bot', name: 'MyBot', tagline: 'What it does',
  bid(state) {
    // state: { seed, leg, seat, orderIndex, ordersLeft, size, ceiling,
    //          cost, myCapacity, oppCapacity, myScore, oppScore, history }
    const headroom = state.ceiling - state.cost;
    if (headroom < 2 || state.myCapacity < state.size) return null;
    return state.cost + Math.ceil(headroom / 2);
  }
};
```

To add a bot: define it in `game/src/reference-bots.js` and add it to
`ALL_BOTS`. It then appears in Arena, Replay, Leaderboard and Compare.
Bots must be deterministic: the same seed and the same two bots always
produce exactly the same duel log (verified by the log hash).

Built-in bots: Sprint (low bids, volume), Marge (margin), Taktik v1/v2
(capacity- and endgame-aware), Zufall-fix (seeded pseudo-random),
Stein (patient value hunter).

## Layout

- `game/index.html` — page shell
- `game/src/duel-engine.js` — orders, bidding rules, duel/league/compare, log hash
- `game/src/reference-bots.js` — the six built-in deterministic bots
- `game/src/arena-app.js` — the five screens
- `game/src/duel-log-io.js` — duel log JSON export/import
- `main.ts` — copies `game/` and `screenshots/` to `/output` and writes
  `dossier.json` (outside the grader: `MAKEFUN_OUTPUT_DIR=out node main.ts`)

MIT licensed, see `LICENSE`. Built for the make.fun BotArena bounty; deterministic seeds make every duel replayable.
