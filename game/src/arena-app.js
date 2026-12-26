// BotArena screens: live duel, replay, leaderboard, version comparison, developer page.
import { playDuel, runLeague, compareVersions, hashDuelLog, ORDERS_PER_LEG } from './duel-engine.js';
import { ALL_BOTS, botById } from './reference-bots.js';
import { exportDuelLogJson, importDuelLogJson, downloadText } from './duel-log-io.js';

const app = document.getElementById('app');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const botOptions = sel => ALL_BOTS.map(b =>
  `<option value="${b.id}"${b.id === sel ? ' selected' : ''}>${b.name} — ${b.tagline}</option>`).join('');

// Flatten a duel log into 60 steps with running totals per bot.
function duelSteps(log) {
  const steps = [];
  let tot = [0, 0];
  log.legs.forEach((leg, li) => {
    leg.rounds.forEach(r => {
      const seatOfBot = li === 0 ? [0, 1] : [1, 0];
      if (r.winner !== null) tot[seatOfBot.indexOf(r.winner)] += r.profit;
      steps.push({ leg: li + 1, round: r, totalsAfter: [...tot], seatOfBot });
    });
  });
  return steps;
}

function botCard(bot, seat, score, capacity, bid) {
  return `<div class="botcard seat${seat}">
    <h2>${esc(bot.name)}</h2><div class="tag">Seat ${seat} · ${esc(bot.tagline)}</div>
    <div class="mid">Score <span class="big">${score}</span> · Bid <span class="big">${bid ?? 'pass'}</span></div>
    <div class="capbar"><i style="width:${capacity / 24 * 100}%"></i></div>
    <div class="mid">Capacity left: <b>${capacity}</b> / 24</div></div>`;
}

function duelView(log, stepIdx) {
  const steps = duelSteps(log);
  const step = steps[Math.max(0, Math.min(stepIdx, steps.length - 1))];
  const r = step.round;
  const botA = botById(log.bots[step.seatOfBot[0]]), botB = botById(log.bots[step.seatOfBot[1]]);
  const scoreSeat = [0, 0], capSeat = r.capacityAfter;
  steps.slice(0, stepIdx + 1).forEach(s => {
    if (s.round.winner !== null && s.leg === step.leg) scoreSeat[s.round.winner] += s.round.profit;
  });
  const rows = steps.map((s, i) => {
    const rr = s.round;
    const cls = [rr.winner === 0 ? 'winA' : rr.winner === 1 ? 'winB' : '', i === stepIdx ? 'current' : ''].join(' ');
    return `<tr class="${cls}"><td>Leg ${s.leg} · #${rr.index + 1}</td><td>${rr.order.size}</td><td>${rr.order.ceiling}</td>
      <td>${rr.bids[0] ?? '—'}</td><td>${rr.bids[1] ?? '—'}</td>
      <td>${rr.winner === null ? 'unfilled' : 'Seat ' + 'AB'[rr.winner] + ' +' + rr.profit}</td>
      <td>${s.totalsAfter[0]} : ${s.totalsAfter[1]}</td></tr>`;
  }).join('');
  return `
  <div class="seedhash">Seed ${log.seed} <small>· log hash ${log.hash} · leg ${step.leg} of 2 · order ${r.index + 1}/${ORDERS_PER_LEG}</small></div>
  <div class="progress"><i style="width:${(stepIdx + 1) / steps.length * 100}%"></i></div>
  <div class="vs">
    ${botCard(botA, 'A', scoreSeat[0], capSeat[0], r.bids[0])}
    <div class="vsmid"><div class="orderbox">ORDER<div class="big">${r.order.size} units</div>
      <div>ceiling ${r.order.ceiling} pts<br>cost ${3 * r.order.size} pts</div></div>
      <div>Totals ${step.totalsAfter[0]} : ${step.totalsAfter[1]}</div></div>
    ${botCard(botB, 'B', scoreSeat[1], capSeat[1], r.bids[1])}
  </div>
  <div class="why">${esc(r.why)}</div>
  <div class="scroll"><table><tr><th>Order</th><th>Size</th><th>Ceiling</th><th>Bid A</th><th>Bid B</th><th>Result</th><th>Totals</th></tr>${rows}</table></div>`;
}

// ---------- Arena (live duel) ----------
let arena = { a: 'taktik-v2', b: 'sprint', seed: 42, step: 17, timer: null };
function renderArena() {
  const log = playDuel(botById(arena.a), botById(arena.b), arena.seed);
  app.innerHTML = `<h1>Arena — live duel</h1>
  <div class="card controls">
    <label>Bot A<select id="selA">${botOptions(arena.a)}</select></label>
    <label>Bot B<select id="selB">${botOptions(arena.b)}</select></label>
    <label>Seed<input id="seed" type="number" value="${arena.seed}" style="width:120px"></label>
    <button class="act" id="play">${arena.timer ? '⏸ Pause' : '▶ Play'}</button>
    <button class="ghost" id="back">◀ Step back</button>
    <button class="ghost" id="fwd">Step forward ▶</button>
    <button class="ghost" id="restart">↺ Restart</button>
  </div>
  <div class="card">${duelView(log, arena.step)}</div>`;
  const upd = () => { arena.a = selA.value; arena.b = selB.value; arena.seed = +seed.value || 1; arena.step = 0; stop(); renderArena(); };
  selA.onchange = upd; selB.onchange = upd; seed.onchange = upd;
  back.onclick = () => { arena.step = Math.max(0, arena.step - 1); renderArena(); };
  fwd.onclick = () => { arena.step = Math.min(59, arena.step + 1); renderArena(); };
  restart.onclick = () => { arena.step = 0; renderArena(); };
  play.onclick = () => {
    if (arena.timer) { stop(); renderArena(); return; }
    arena.timer = setInterval(() => {
      arena.step++;
      if (arena.step >= 59) { arena.step = 59; stop(); }
      renderArena();
    }, 650);
    renderArena();
  };
  function stop() { if (arena.timer) { clearInterval(arena.timer); arena.timer = null; } }
}

// ---------- Replay ----------
let replay = { a: 'taktik-v2', b: 'marge', seed: 7, step: 23, imported: null };
function renderReplay() {
  const log = replay.imported || playDuel(botById(replay.a), botById(replay.b), replay.seed);
  const winnerText = log.winner === null ? 'Draw' : `${botById(log.bots[log.winner]).name} wins ${log.totals[log.winner]} : ${log.totals[1 - log.winner]}`;
  app.innerHTML = `<h1>Replay — step through a finished duel</h1>
  <div class="card controls">
    <label>Bot A<select id="rA">${botOptions(replay.a)}</select></label>
    <label>Bot B<select id="rB">${botOptions(replay.b)}</select></label>
    <label>Seed<input id="rSeed" type="number" value="${replay.seed}" style="width:120px"></label>
    <button class="ghost" id="rBack">◀ Prev order</button>
    <button class="ghost" id="rFwd">Next order ▶</button>
    <span class="mid"><b>${esc(winnerText)}</b> · same seed + same bots = same log, hash <b>${log.hash}</b></span>
  </div>
  <div class="card">${duelView(log, replay.step)}</div>`;
  const upd = () => { replay.a = rA.value; replay.b = rB.value; replay.seed = +rSeed.value || 1; replay.imported = null; replay.step = 0; renderReplay(); };
  rA.onchange = upd; rB.onchange = upd; rSeed.onchange = upd;
  rBack.onclick = () => { replay.step = Math.max(0, replay.step - 1); renderReplay(); };
  rFwd.onclick = () => { replay.step = Math.min(59, replay.step + 1); renderReplay(); };
}

// ---------- Leaderboard ----------
function renderLeaderboard() {
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const { rows } = runLeague(ALL_BOTS, seeds);
  const trs = rows.map((r, i) => `<tr><td><b>${i + 1}. ${esc(r.bot.name)}</b><br><small>${esc(r.bot.tagline)}</small></td>
    <td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td>
    <td><b>${r.points}</b></td><td>${r.avgScore.toFixed(1)}</td></tr>`).join('');
  app.innerHTML = `<h1>Leaderboard — round-robin league</h1>
  <div class="card"><p class="mid">Every pair plays both seat orders (each duel is two legs with seats swapped) on seeds ${seeds[0]}–${seeds[seeds.length - 1]}.
  League points: 3 per win, 1 per draw.</p>
  <table><tr><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th><th>Points</th><th>Avg score</th></tr>${trs}</table></div>`;
}

// ---------- Version comparison ----------
let compare = { x: 'taktik-v1', y: 'taktik-v2' };
function renderCompare() {
  const opponents = ALL_BOTS.filter(b => b.id !== compare.x && b.id !== compare.y).slice(0, 3);
  const seeds = Array.from({ length: 20 }, (_, i) => i + 1);
  const res = compareVersions(botById(compare.x), botById(compare.y), opponents, seeds);
  const rows = res.perOpponent.map(p => `<tr><td><b>${esc(p.opponent.name)}</b></td>
    <td>${p.xScore}</td><td>${p.yScore}</td>
    <td class="${p.diff >= 0 ? 'pos' : 'neg'}">${p.diff >= 0 ? '+' : ''}${p.diff}</td>
    <td>${p.xWins} / 20</td><td>${p.yWins} / 20</td><td>${p.changedOrders.length}</td></tr>`).join('');
  const changed = res.perOpponent.flatMap(p => p.changedOrders.slice(0, 8).map(c =>
    `<tr><td>${esc(p.opponent.name)}</td><td>${c.seed}</td><td>Leg ${c.leg} #${c.index + 1}</td>
     <td>${c.size} units, ceiling ${c.ceiling}</td><td>${c.xBid ?? 'pass'}${c.xWon ? ' ✓' : ''}</td>
     <td>${c.yBid ?? 'pass'}${c.yWon ? ' ✓' : ''}</td></tr>`)).join('');
  app.innerHTML = `<h1>Version comparison — same opponents, same seeds</h1>
  <div class="card controls">
    <label>Version X<select id="cX">${botOptions(compare.x)}</select></label>
    <label>Version Y<select id="cY">${botOptions(compare.y)}</select></label>
    <span class="mid">vs ${opponents.map(o => esc(o.name)).join(', ')} · seeds 1–20</span>
  </div>
  <div class="card"><table><tr><th>Opponent</th><th>${esc(res.botX.name)} score</th><th>${esc(res.botY.name)} score</th>
    <th>Difference (Y−X)</th><th>X duel wins</th><th>Y duel wins</th><th>Orders changed</th></tr>${rows}</table></div>
  <div class="card"><h3>Orders where the result changed (first 8 per opponent, ✓ = won the order)</h3>
  <div class="scroll"><table><tr><th>Opponent</th><th>Seed</th><th>Order</th><th>Order terms</th>
    <th>${esc(res.botX.name)} bid</th><th>${esc(res.botY.name)} bid</th></tr>${changed}</table></div></div>`;
  cX.onchange = () => { compare.x = cX.value; renderCompare(); };
  cY.onchange = () => { compare.y = cY.value; renderCompare(); };
}

// ---------- Developer page ----------
function renderDeveloper() {
  const sample = playDuel(botById('taktik-v2'), botById('sprint'), 42);
  app.innerHTML = `<h1>Developer — bot interface &amp; duel logs</h1>
  <div class="grid2">
    <div class="card"><h3>A bot is one function</h3>
<pre>// bid(state) -&gt; integer bid, or null to pass.
// A bid is valid only if: cost &lt; bid &lt;= ceiling
// and you still have capacity for the order.
// Lowest valid bid wins; equal bids go to seat A.
// Winner earns bid - cost (cost = 3 x size).
export const myBot = {
  id: 'my-bot', name: 'MyBot',
  bid(state) {
    // state: { seed, leg, seat, orderIndex,
    //   ordersLeft, size, ceiling, cost,
    //   myCapacity, oppCapacity,
    //   myScore, oppScore, history }
    const headroom = state.ceiling - state.cost;
    if (headroom &lt; 2) return null;      // pass
    if (state.myCapacity &lt; state.size) return null;
    return state.cost + Math.ceil(headroom / 2);
  }
};
// Add it to ALL_BOTS in reference-bots.js and it
// appears in Arena, Replay, League and Compare.</pre></div>
    <div class="card"><h3>Export / import a full duel log (JSON)</h3>
      <p class="mid">Sample: Taktik v2 vs Sprint, seed 42, hash <b>${sample.hash}</b>.
      Export is byte-stable: re-importing and re-hashing gives the same hash.</p>
      <div class="controls">
        <button class="act" id="exp">⬇ Export duel log JSON</button>
        <label>Import log<input id="imp" type="file" accept=".json,application/json"></label>
      </div>
      <p id="impMsg" class="mid"></p>
      <textarea id="logText" rows="9" style="width:100%">${esc(exportDuelLogJson(sample).slice(0, 1200))}…</textarea>
    </div>
  </div>`;
  exp.onclick = () => downloadText(`botarena-duel-seed42-${sample.hash}.json`, exportDuelLogJson(sample));
  imp.onchange = async () => {
    try {
      const log = importDuelLogJson(await imp.files[0].text());
      replay.imported = log; replay.step = 0;
      impMsg.textContent = `Imported seed ${log.seed}, hash ${log.hash} — open the Replay tab to step through it.`;
    } catch (e) { impMsg.textContent = 'Import failed: ' + e.message; }
  };
}

const screens = { arena: renderArena, replay: renderReplay, leaderboard: renderLeaderboard, compare: renderCompare, developer: renderDeveloper };
function show(name) {
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.screen === name));
  screens[name]();
}
document.getElementById('tabs').addEventListener('click', e => {
  if (e.target.dataset.screen) show(e.target.dataset.screen);
});

// Screenshot / deep-link modes: ?shot=arena|replay|leaderboard|compare
const shot = new URLSearchParams(location.search).get('shot');
show(screens[shot] ? shot : 'arena');
export { hashDuelLog };
