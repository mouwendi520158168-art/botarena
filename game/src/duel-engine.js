// BotArena duel engine: sealed-bid delivery orders, fully deterministic.
// A duel is 30 orders played twice with seats swapped (60 order rounds total).

export const ORDERS_PER_LEG = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;

// mulberry32: small seeded PRNG, same seed -> same stream on every machine.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The 30 delivery orders for a seed: size 1..5 capacity units, ceiling 8..28 points.
export function generateOrders(seed) {
  const rng = makeRng(seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    orders.push({ size: 1 + Math.floor(rng() * 5), ceiling: 8 + Math.floor(rng() * 21) });
  }
  return orders;
}

// A bid is valid only above cost, at or below the ceiling, with capacity to serve it.
export function isValidBid(bid, order, capacityLeft) {
  return Number.isInteger(bid)
    && bid > COST_PER_UNIT * order.size
    && bid <= order.ceiling
    && capacityLeft >= order.size;
}

// Why an order was won or lost, in one plain sentence for the replay screen.
export function explainRound(round) {
  const { order, bids, winner } = round;
  const cost = COST_PER_UNIT * order.size;
  if (winner === null) return `No valid bid (cost ${cost}, ceiling ${order.ceiling}) — order unfilled.`;
  const w = bids[winner], l = bids[1 - winner];
  if (l === null) return `Seat ${'AB'[winner]} bid ${w}; the other bot passed or bid invalidly.`;
  if (w === l) return `Equal bids at ${w}; fixed seat priority gives it to seat ${'AB'[winner]}.`;
  return `Lowest valid bid wins: ${w} beats ${l} (cost ${cost}, ceiling ${order.ceiling}).`;
}

// Play one leg: botSeatA / botSeatB are bot objects {id, name, bid(state)}.
export function playLeg(botSeatA, botSeatB, orders, seed, leg) {
  const bots = [botSeatA, botSeatB];
  const capacity = [START_CAPACITY, START_CAPACITY];
  const score = [0, 0];
  const rounds = [];
  orders.forEach((order, i) => {
    const bids = bots.map((bot, seat) => {
      const state = {
        seed, leg, seat,
        orderIndex: i, ordersLeft: ORDERS_PER_LEG - i,
        size: order.size, ceiling: order.ceiling, cost: COST_PER_UNIT * order.size,
        myCapacity: capacity[seat], oppCapacity: capacity[1 - seat],
        myScore: score[seat], oppScore: score[1 - seat],
        history: rounds.map(r => ({ size: r.order.size, ceiling: r.order.ceiling, bids: r.bids, winner: r.winner })),
      };
      let bid = null;
      try { bid = bot.bid(state); } catch { bid = null; }
      return isValidBid(bid, order, capacity[seat]) ? bid : null;
    });
    let winner = null;
    if (bids[0] !== null && bids[1] !== null) winner = bids[0] <= bids[1] ? 0 : 1; // tie: seat A priority
    else if (bids[0] !== null) winner = 0;
    else if (bids[1] !== null) winner = 1;
    let profit = 0;
    if (winner !== null) {
      capacity[winner] -= order.size;
      profit = bids[winner] - COST_PER_UNIT * order.size;
      score[winner] += profit;
    }
    const round = {
      leg, index: i, order, bids, winner, profit,
      capacityAfter: [...capacity], scoreAfter: [...score],
    };
    round.why = explainRound(round);
    rounds.push(round);
  });
  return { rounds, score, capacityLeft: capacity };
}

// Full duel: same order sequence twice, seats swapped in leg 2. Higher total wins.
export function playDuel(botX, botY, seed) {
  const orders = generateOrders(seed);
  const leg1 = playLeg(botX, botY, orders, seed, 1);
  const leg2 = playLeg(botY, botX, orders, seed, 2);
  // Totals per bot (not per seat): X sits in seat A in leg 1, seat B in leg 2.
  const totalX = leg1.score[0] + leg2.score[1];
  const totalY = leg1.score[1] + leg2.score[0];
  const log = {
    format: 'botarena-duel/v1', seed,
    bots: [botX.id, botY.id], orders,
    legs: [leg1, leg2], totals: [totalX, totalY],
    winner: totalX === totalY ? null : (totalX > totalY ? 0 : 1),
  };
  log.hash = hashDuelLog(log);
  return log;
}

// Short stable hash of the duel log (FNV-1a over its canonical JSON).
export function hashDuelLog(log) {
  const { hash, ...rest } = log;
  const text = JSON.stringify(rest);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

// Round-robin league: every pair, both seat orders (playDuel already swaps seats),
// over a fixed seed set. 3 league points per win, 1 per draw.
export function runLeague(bots, seeds) {
  const table = new Map(bots.map(b => [b.id, {
    bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreSum: 0,
  }]));
  const duels = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        const log = playDuel(bots[i], bots[j], seed);
        duels.push(log);
        const a = table.get(bots[i].id), b = table.get(bots[j].id);
        a.played++; b.played++;
        a.scoreSum += log.totals[0]; b.scoreSum += log.totals[1];
        if (log.winner === null) { a.draws++; b.draws++; a.points++; b.points++; }
        else if (log.winner === 0) { a.wins++; b.losses++; a.points += 3; }
        else { b.wins++; a.losses++; b.points += 3; }
      }
    }
  }
  const rows = [...table.values()]
    .map(r => ({ ...r, avgScore: r.played ? r.scoreSum / r.played : 0 }))
    .sort((x, y) => y.points - x.points || y.avgScore - x.avgScore);
  return { rows, duels };
}

// Version comparison: X and Y face the same opponents on the same seeds;
// report per-opponent totals and every order whose outcome changed.
export function compareVersions(botX, botY, opponents, seeds) {
  const perOpponent = opponents.map(opp => {
    let xScore = 0, yScore = 0, xWins = 0, yWins = 0, draws = 0;
    const changedOrders = [];
    for (const seed of seeds) {
      const dx = playDuel(botX, opp, seed);
      const dy = playDuel(botY, opp, seed);
      xScore += dx.totals[0]; yScore += dy.totals[0];
      if (dx.winner === 0) xWins++; else if (dx.winner === 1) draws += 0; else draws++;
      if (dy.winner === 0) yWins++;
      for (let leg = 0; leg < 2; leg++) {
        for (let i = 0; i < ORDERS_PER_LEG; i++) {
          const rx = dx.legs[leg].rounds[i], ry = dy.legs[leg].rounds[i];
          // Compare from the version bot's seat: leg1 seat A, leg2 seat B.
          const seat = leg === 0 ? 0 : 1;
          const xWon = rx.winner === seat, yWon = ry.winner === seat;
          if (xWon !== yWon || rx.bids[seat] !== ry.bids[seat]) {
            changedOrders.push({
              seed, leg: leg + 1, index: i, size: rx.order.size, ceiling: rx.order.ceiling,
              xBid: rx.bids[seat], yBid: ry.bids[seat], xWon, yWon,
            });
          }
        }
      }
    }
    return { opponent: opp, xScore, yScore, diff: yScore - xScore, xWins, yWins, changedOrders };
  });
  return { botX, botY, seeds, perOpponent };
}
