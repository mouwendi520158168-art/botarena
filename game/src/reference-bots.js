// Built-in reference bots. Every bot is deterministic: same state, same bid.
// Bot interface: bid(state) -> integer bid, or null to pass.
// state: {seed, leg, seat, orderIndex, ordersLeft, size, ceiling, cost,
//         myCapacity, oppCapacity, myScore, oppScore, history}
import { makeRng } from './duel-engine.js';

const clampBid = (bid, s) => {
  if (s.myCapacity < s.size) return null;
  const b = Math.round(bid);
  if (b <= s.cost || b > s.ceiling) return null;
  return b;
};

// Sprint: bids just above cost to win volume early.
export const sprintBot = {
  id: 'sprint', name: 'Sprint', tagline: 'Bids low, wins volume',
  bid(s) { return clampBid(s.cost + 1 + (s.size >= 4 ? 1 : 0), s); },
};

// Marge: holds out for margin, only takes orders with real headroom.
export const margeBot = {
  id: 'marge', name: 'Marge', tagline: 'Bids for margin',
  bid(s) {
    const headroom = s.ceiling - s.cost;
    if (headroom < 4) return null;
    return clampBid(s.cost + Math.ceil(headroom * 0.55), s);
  },
};

// Taktik v1: adapts to remaining capacity and orders left.
export const taktikV1Bot = {
  id: 'taktik-v1', name: 'Taktik v1', tagline: 'Capacity-aware (v1)',
  bid(s) {
    const pressure = s.myCapacity / Math.max(1, s.ordersLeft); // capacity per order left
    const headroom = s.ceiling - s.cost;
    if (headroom < 2) return null;
    const share = pressure > 1.2 ? 0.25 : pressure > 0.7 ? 0.45 : 0.7;
    return clampBid(s.cost + Math.max(1, Math.ceil(headroom * share)), s);
  },
};

// Taktik v2: v1 plus endgame urgency and opponent-capacity awareness.
export const taktikV2Bot = {
  id: 'taktik-v2', name: 'Taktik v2', tagline: 'Capacity + endgame aware (v2)',
  bid(s) {
    const headroom = s.ceiling - s.cost;
    if (headroom < 2 || s.myCapacity < s.size) return null;
    const pressure = s.myCapacity / Math.max(1, s.ordersLeft);
    let share = pressure > 1.2 ? 0.2 : pressure > 0.7 ? 0.4 : 0.65;
    if (s.ordersLeft <= 6 && s.myCapacity >= s.size * 2) share *= 0.6; // spend capacity late
    if (s.oppCapacity < s.size) share = 0.9; // opponent cannot serve: take full margin
    if (s.myScore < s.oppScore && s.ordersLeft <= 10) share *= 0.75; // chase when behind
    return clampBid(s.cost + Math.max(1, Math.ceil(headroom * share)), s);
  },
};

// Zufall-fix: seeded pseudo-random bids, reproducible from the duel seed.
export const zufallFixBot = {
  id: 'zufall-fix', name: 'Zufall-fix', tagline: 'Seeded pseudo-random',
  bid(s) {
    const rng = makeRng((s.seed * 2654435761 + s.leg * 97 + s.orderIndex * 13 + s.seat * 7) >>> 0);
    const headroom = s.ceiling - s.cost;
    if (headroom < 1 || rng() < 0.15) return null;
    return clampBid(s.cost + 1 + Math.floor(rng() * headroom), s);
  },
};

// Stein: patient value bot — small orders cheap, big orders only at a premium.
export const steinBot = {
  id: 'stein', name: 'Stein', tagline: 'Patient value hunter',
  bid(s) {
    const headroom = s.ceiling - s.cost;
    const perUnit = headroom / s.size;
    if (perUnit < 1.2) return null;
    return clampBid(s.cost + Math.ceil(headroom * (s.size <= 2 ? 0.35 : 0.6)), s);
  },
};

export const ALL_BOTS = [sprintBot, margeBot, taktikV1Bot, taktikV2Bot, zufallFixBot, steinBot];
export const botById = id => ALL_BOTS.find(b => b.id === id) || ALL_BOTS[0];
