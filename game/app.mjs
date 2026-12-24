import {
  BOTS, RULES, compareVersions, createMatch, exportMatch, generateOrders,
  hashText, importMatch, roundRobin,
} from "./engine.mjs";

const $ = (selector, parent = document) => parent.querySelector(selector);
const app = $("#app");
const toast = $("#toast");
const state = {
  tab: "arena",
  match: createMatch(),
  leg: 0,
  cursor: 0,
  replayLeg: 0,
  replayRound: 1,
  league: roundRobin(),
  comparison: compareVersions(),
  playing: false,
  timer: null,
};
const BOT = Object.fromEntries(BOTS.map((bot) => [bot.id, bot]));
const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const money = (value) => `${value < 0 ? "−" : ""}${Math.abs(value).toLocaleString("en-US")}`;
const percent = (value, total) => total ? `${Math.round(value / total * 100)}%` : "0%";
let toastTimeout;

function notify(message, error = false) {
  toast.textContent = message;
  toast.classList.toggle("error", error);
  toast.classList.add("show");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toast.classList.remove("show"), 2700);
}
function resetMatch(match = state.match) {
  stopPlay();
  state.match = match;
  state.leg = 0;
  state.cursor = 0;
  state.replayLeg = 0;
  state.replayRound = 1;
  updateMini();
  render();
}
function updateMini() {
  $("#mini-one").textContent = BOT[state.match.botOne].name + " · " + BOT[state.match.botOne].version;
  $("#mini-two").textContent = BOT[state.match.botTwo].name + " · " + BOT[state.match.botTwo].version;
  $("#seed-pill").innerHTML = `<span>SEED</span> ${escapeHtml(state.match.seed)}`;
}
function header(kicker, title, description, actions = "") {
  return `<div class="page-head"><div><div class="eyebrow">${kicker}</div><h1>${title}</h1><p class="subhead">${description}</p></div><div class="head-actions">${actions}</div></div>`;
}
function tabs() {
  document.querySelectorAll(".nav-item").forEach((button) => {
    button.classList.toggle("active", button.dataset.tab === state.tab);
  });
}
function render() {
  tabs();
  const views = {
    arena: renderArena,
    replay: renderReplay,
    league: renderLeague,
    compare: renderCompare,
    developer: renderDeveloper,
  };
  app.innerHTML = views[state.tab]();
  bindView();
}
function legData() { return state.match.legs[state.leg]; }
function scorePct(score) {
  const total = legData().score.reduce((sum, value) => sum + value, 0);
  return total ? score / total * 100 : 50;
}
function renderArena() {
  const leg = legData();
  const round = state.cursor ? leg.rounds[state.cursor - 1] : null;
  const order = round?.order ?? leg.rounds[0].order;
  const [firstId, secondId] = leg.bots;
  const firstScore = round?.score[0] ?? 0;
  const secondScore = round?.score[1] ?? 0;
  const capacities = round?.capacity ?? [RULES.capacity, RULES.capacity];
  const eventRows = leg.rounds.slice(0, state.cursor).filter((entry) => entry.winner !== null).slice(-3).reverse();
  const action = state.playing ? "Ⅱ  Pause" : "▶  Play";
  const progress = Array.from({ length: RULES.deliveries }, (_, i) =>
    `<i class="${i < state.cursor ? "done" : i === state.cursor ? "current" : ""}"></i>`).join("");
  const bidCard = (id, bid, valid, winner, seat) => `<div class="bid-card ${winner ? "won" : bid === null ? "" : "lost"}">
    <div class="bid-bot">${escapeHtml(BOT[id].name)} <span class="seat">· ${id === firstId ? "S1" : "S2"}</span></div>
    ${bid === null ? `<span class="no-bid">${capacities[seat] < order.size ? "Capacity full" : order.ceiling <= RULES.costPerUnit * order.size ? "Ceiling ≤ cost · pass" : "Pass"}</span>` : valid ? `<div class="bid-value">$${bid}<small> / order</small></div>` : `<div class="bid-value">${bid}<small> invalid</small></div>`}
  </div>`;

  return `${header("LIVE SIMULATION", "The Arena", `Two legs. One order book. Every bid is sealed until the round closes.`, `<span class="tag mint-tag">SEED ${escapeHtml(state.match.seed)}</span>`)}
    <section class="stat-grid">
      <div class="card stat"><div class="stat-label">ORDERS THIS LEG</div><div class="stat-value">${String(state.cursor).padStart(2, "0")}<span class="stat-foot">/ 30 deliveries</span></div></div>
      <div class="card stat"><div class="stat-label">DUEL PROFIT</div><div class="stat-value mint-text">$${money(firstScore + secondScore)}</div></div>
      <div class="card stat"><div class="stat-label">CAPACITY USED</div><div class="stat-value">${RULES.capacity - capacities[0] + RULES.capacity - capacities[1]}<span class="stat-foot">/ 48 units</span></div></div>
      <div class="card stat"><div class="stat-label">ORDER HASH</div><div class="stat-value amber-text" style="font-size:15px">#${state.match.orderHash.slice(0, 8)}</div></div>
    </section>
    <section class="arena-grid">
      <div class="card arena-main">
        <div class="card-head"><div><div class="card-title">DUEL SCOREBOARD</div><div class="tiny-label" style="margin-top:5px">SCORES RESET EACH LEG · MATCH PROFIT IS AGGREGATED</div></div>
          <div class="leg-switch"><button data-leg="0" class="${state.leg === 0 ? "selected" : ""}">LEG 01</button><button data-leg="1" class="${state.leg === 1 ? "selected" : ""}">LEG 02 · SWAP</button></div>
        </div>
        <div class="scoreboard">
          <div class="score-player"><span class="bot-avatar mint">${BOT[firstId].name.slice(0, 1)}</span><div><div class="seat">SEAT 1</div><div class="score-name">${escapeHtml(BOT[firstId].name)} <span class="seat">v${BOT[firstId].version}</span></div><div class="score-number">$${money(firstScore)}</div></div></div>
          <div class="vs-stamp">VS</div>
          <div class="score-player"><div><div class="seat">SEAT 2</div><div class="score-name">${escapeHtml(BOT[secondId].name)} <span class="seat">v${BOT[secondId].version}</span></div><div class="score-number">$${money(secondScore)}</div></div><span class="bot-avatar violet">${BOT[secondId].name.slice(0, 1)}</span></div>
        </div>
        <div class="score-track"><span style="width:${scorePct(firstScore)}%"></span></div>
        <div class="order-focus"><div><div class="order-number">ORDER ${String(order.id).padStart(2, "0")} <span class="seat">/ 30</span></div><div class="order-meta"><span>LOAD <b>${order.size} units</b></span><span>TOTAL COST <b>$${RULES.costPerUnit * order.size}</b></span></div></div><div class="order-price"><strong>$${order.ceiling}</strong><span>maximum bid / order</span></div></div>
        <div class="bid-row">${bidCard(firstId, round?.bids[0] ?? null, round?.valid[0], round?.winner === 0, 0)}${bidCard(secondId, round?.bids[1] ?? null, round?.valid[1], round?.winner === 1, 1)}</div>
        <div class="progress-head"><span>DELIVERY SEQUENCE</span><span>${state.cursor} / 30 COMPLETE</span></div><div class="progress-rail">${progress}</div>
        <div class="controls">
          <button class="btn ghost compact" data-action="back" ${state.cursor === 0 ? "disabled" : ""}>↶ Back</button>
          <button class="btn primary compact" data-action="play">${action}</button>
          <button class="btn compact" data-action="step" ${state.cursor === 30 ? "disabled" : ""}>Step →</button>
          <span class="control-spacer"></span><span class="control-caption">Leg ${state.leg + 1} of 2</span>
          <button class="btn ghost compact" data-action="next-leg">Next leg →</button>
        </div>
      </div>
      <div class="arena-side">
        <div class="card panel">
          <div class="card-head"><div class="card-title">FLEET CAPACITY</div><span class="tiny-label">24 UNITS / BOT</span></div>
          <div class="capacity-row">${[0, 1].map((seat) => `<div class="capacity-person"><div class="capacity-title"><span>${escapeHtml(BOT[leg.bots[seat]].name)}</span><b>${capacities[seat]}<small class="seat"> / 24</small></b></div><div class="capacity-bar"><i style="width:${capacities[seat] / 24 * 100}%"></i></div></div>`).join("")}</div>
          <div class="tiny-label" style="margin-top:16px">CAPACITY IS SPENT ON A WIN — NO REFILLS.</div>
        </div>
        <div class="card panel activity">
          <div class="card-head"><div class="card-title">ROUND ACTIVITY</div><span class="tiny-label">${eventRows.length ? "LATEST WINS" : "AWAITING FIRST BID"}</span></div>
          <div class="activity-list">${eventRows.length ? eventRows.map((entry) => `<div class="activity-item"><span class="activity-n">#${String(entry.order.id).padStart(2, "0")}</span><span><b>${escapeHtml(BOT[entry.bots[entry.winner]].name)}</b> won · $${entry.bids[entry.winner]} total</span><span class="activity-profit">+$${entry.bids[entry.winner] - RULES.costPerUnit * entry.order.size}</span></div>`).join("") : `<div class="empty-state">Press play to reveal the first sealed bids.</div>`}</div>
        </div>
      </div>
    </section>
    <div class="card rules-strip"><div class="rule"><b>Sealed integer bids</b><br>Total price, above $3 × load</div><div class="rule"><b>Lowest valid wins</b><br>Seat 1 takes ties</div><div class="rule"><b>Capacity 24</b><br>Cannot bid when load won't fit</div><div class="rule"><b>Profit per order</b><br>Total bid − total cost</div></div>`;
}
function renderReplay() {
  const leg = state.match.legs[state.replayLeg];
  const selected = leg.rounds[state.replayRound - 1];
  const [botA, botB] = selected.bots;
  const winnerName = selected.winner === null ? "No valid bid" : BOT[selected.bots[selected.winner]].name;
  const totalCost = RULES.costPerUnit * selected.order.size;
  const noBidReason = selected.bots.map((botId, seat) => {
    const cause = selected.capacity[seat] < selected.order.size
      ? "insufficient capacity"
      : selected.order.ceiling <= totalCost ? "ceiling at or below total cost" : "passed";
    return `${BOT[botId].name}: ${cause}`;
  }).join("; ");
  const reason = selected.winner === null
    ? `No valid bid. ${noBidReason}.`
    : `Seat ${selected.winner + 1} (${winnerName}) won with a sealed total bid of $${selected.bids[selected.winner]}. ${selected.valid[0] && selected.valid[1] && selected.bids[0] === selected.bids[1] ? "The bids tied, so seat 1 won the tie-break." : "The lowest valid total bid takes the order."} Profit: $${selected.bids[selected.winner]} − ($${RULES.costPerUnit} × ${selected.order.size}) = $${selected.bids[selected.winner] - totalCost}.`;
  return `${header("AUDIT TRAIL", "Replay lab", "Inspect every sealed bid, capacity decision, and profit calculation.", `<button class="btn compact" data-action="export">↓ Export match JSON</button>`)}
    <div class="replay-layout">
      <section class="card content-card">
        <div class="card-head"><div><div class="card-title">ROUND-BY-ROUND</div><div class="card-note" style="margin-top:5px">Select a delivery to see its complete decision trace.</div></div><div class="leg-switch"><button data-replay-leg="0" class="${state.replayLeg === 0 ? "selected" : ""}">LEG 01</button><button data-replay-leg="1" class="${state.replayLeg === 1 ? "selected" : ""}">LEG 02 · SWAP</button></div></div>
        <div class="replay-summary"><div class="replay-metric"><small>REPLAY SEED</small><b>${escapeHtml(state.match.seed)}</b></div><div class="replay-metric"><small>ORDER SEQUENCE HASH</small><b>#${state.match.orderHash}</b></div><div class="replay-metric"><small>LEG / ROUNDS</small><b>${state.replayLeg + 1} / 30</b></div></div>
        <div class="round-list">${leg.rounds.map((round, index) => `<button class="round-row ${state.replayRound === index + 1 ? "selected" : ""}" data-round="${index + 1}"><span class="round-id">#${String(index + 1).padStart(2, "0")}</span><span>${round.order.size} units · ceiling $${round.order.ceiling}</span><span>${round.bids[0] === null ? "—" : "$" + round.bids[0]} <span class="seat">/</span> ${round.bids[1] === null ? "—" : "$" + round.bids[1]}</span><span class="round-winner">${round.winner === null ? "NO WIN" : escapeHtml(BOT[round.bots[round.winner]].name)}</span></button>`).join("")}</div>
      </section>
      <aside class="card content-card">
        <div class="card-title">DECISION TRACE <span class="tiny-label">· ORDER ${String(selected.order.id).padStart(2, "0")}</span></div>
        <div class="explain-box"><span class="tag mint-tag">WINNER · ${escapeHtml(winnerName)}</span><p>${reason}</p></div>
        <div class="replay-summary">
          <div class="replay-metric"><small>LOAD · COST · CEILING</small><b>${selected.order.size} · $${totalCost} · $${selected.order.ceiling}</b></div>
          <div class="replay-metric"><small>REMAINING CAPACITY</small><b>${selected.capacity[0]} / ${selected.capacity[1]}</b></div>
          <div class="replay-metric"><small>VALID BIDS</small><b>${selected.valid.filter(Boolean).length} of 2</b></div>
        </div>
        <div class="card-note">TOTAL SEALED BIDS · ${escapeHtml(BOT[botA].name)} (S1): ${selected.bids[0] === null ? "PASS" : "$" + selected.bids[0]} · ${escapeHtml(BOT[botB].name)} (S2): ${selected.bids[1] === null ? "PASS" : "$" + selected.bids[1]}</div>
        <div class="hash-box">seed:${escapeHtml(state.match.seed)}<br>orders:fnv1a32/${state.match.orderHash}<br>sequence:${state.match.orders.length} fixed orders · leg ${state.replayLeg + 1}</div>
        <div class="controls"><button class="btn compact" data-action="replay-prev" ${state.replayRound === 1 ? "disabled" : ""}>← Previous</button><button class="btn compact" data-action="replay-next" ${state.replayRound === 30 ? "disabled" : ""}>Next →</button></div>
      </aside>
    </div>`;
}
function renderLeague() {
  const league = state.league;
  const colors = ["", "purple", "orange", "blue", ""];
  return `${header("THE CIRCUIT", "Leaderboard", "Every bot faces every other bot. Two mirrored legs per fixture.", `<button class="btn compact" data-action="refresh-league">↻ New season</button>`)}
    <div class="card league-hero"><div><div class="card-title">ROUND ROBIN · ${league.fixtures.length} FIXTURES</div><div class="card-note" style="margin-top:5px">Each matchup uses the same 30-order sequence in both seat assignments.</div></div><div class="league-score"><div><div class="tiny-label">SEASON SEED</div><div class="big-hash">${escapeHtml(league.seed)}</div></div><div><div class="tiny-label">SCHEDULE HASH</div><div class="mono positive" style="margin-top:7px;font-size:10px">#${league.hash}</div></div></div></div>
    <section class="card content-card" style="margin-bottom:14px"><div class="card-head" style="margin-bottom:8px"><div class="card-title">OFFICIAL STANDINGS</div><div class="tiny-label">3 PTS WIN · 1 PT DRAW</div></div><div class="table-wrap"><table class="data-table"><thead><tr><th>RANK / BOT</th><th>W–D–L</th><th class="num">PTS</th><th class="num">TOTAL PROFIT</th><th class="num">PLAYED</th></tr></thead><tbody>${league.standings.map((row, index) => `<tr><td><div class="bot-cell"><span class="rank ${index === 0 ? "top" : ""}">${String(index + 1).padStart(2, "0")}</span><span class="bot-dot ${colors[BOTS.findIndex((bot) => bot.id === row.id)]}"></span><b>${escapeHtml(BOT[row.id].name)} <span class="seat">v${BOT[row.id].version}</span></b></div></td><td>${row.wins}–${row.draws}–${row.losses}</td><td class="num positive mono">${row.points}</td><td class="num mono">$${money(row.profit)}</td><td class="num mono">${row.played}</td></tr>`).join("")}</tbody></table></div></section>
    <section class="card content-card"><div class="card-head" style="margin-bottom:12px"><div class="card-title">FIXTURE CARD</div><div class="tiny-label">MIRRORED SEATS · 2 LEGS / FIXTURE</div></div><div class="fixture-grid">${league.fixtures.map((fixture, index) => `<div class="fixture"><div class="fixture-top"><span>FIXTURE ${String(index + 1).padStart(2, "0")}</span><span>#${hashText(fixture.seed).slice(0, 4)}</span></div><div class="fixture-result">${BOT[fixture.botOne].name} <small>vs</small> ${BOT[fixture.botTwo].name}</div><div class="card-note" style="margin-top:6px">$${money(fixture.scores[fixture.botOne])} <span class="seat">:</span> $${money(fixture.scores[fixture.botTwo])}</div></div>`).join("")}</div></section>`;
}
function renderCompare() {
  const results = state.comparison;
  const totals = results.reduce((sum, row) => {
    sum.v1 += row.v1; sum.v2 += row.v2; sum.delta += row.delta;
    if (row.delta > 0) sum.wins += 1;
    return sum;
  }, { v1: 0, v2: 0, delta: 0, wins: 0 });
  return `${header("PAIRED EXPERIMENT", "Version comparison", "Pacer v1 and v2 share opponents, seeds, and order sets. Only the bidding logic changes.", `<span class="tag">3 OPPONENTS · 3 SEEDS</span>`)}
    <div class="card compare-intro"><div class="version-pair"><span class="version-chip">PACER · v01</span><span class="pair-vs">PAIRED AGAINST</span><span class="version-chip">PACER · v02</span></div><div class="tiny-label">18 MATCHES · EACH MIRRORED TWICE</div></div>
    <div class="stat-grid">
      <div class="card stat"><div class="stat-label">V1 AGGREGATE PROFIT</div><div class="stat-value">$${money(totals.v1)}</div></div>
      <div class="card stat"><div class="stat-label">V2 AGGREGATE PROFIT</div><div class="stat-value mint-text">$${money(totals.v2)}</div></div>
      <div class="card stat"><div class="stat-label">PAIRED DELTA · V2 − V1</div><div class="stat-value ${totals.delta >= 0 ? "mint-text" : "amber-text"}">${totals.delta >= 0 ? "+" : "−"}$${money(totals.delta)}</div></div>
      <div class="card stat"><div class="stat-label">V2 PAIRS AHEAD</div><div class="stat-value amber-text">${totals.wins}<span class="stat-foot">/ 18</span></div></div>
    </div>
    <section class="card content-card"><div class="card-head" style="margin-bottom:7px"><div class="card-title">CONTROLLED RESULTS</div><div class="tiny-label">BASE + CHANGED ORDER SETS PER SEED</div></div><div class="table-wrap"><table class="data-table compare-table"><thead><tr><th>OPPONENT</th><th>SEED</th><th>ORDER SET</th><th class="num">ORDER HASH</th><th class="num">V1 PROFIT</th><th class="num">V2 PROFIT</th><th class="num">DELTA</th></tr></thead><tbody>${results.map((row) => `<tr><td><b>${escapeHtml(BOT[row.opponent].name)}</b></td><td class="mono">${escapeHtml(row.seed)}</td><td><span class="tag ${row.changedOrders ? "" : "mint-tag"}">${row.changedOrders ? "CHANGED" : "BASE"}</span></td><td class="num mono">${row.orderHash.slice(0, 8)}</td><td class="num mono">$${money(row.v1)}</td><td class="num mono">$${money(row.v2)}</td><td class="num delta-cell ${row.delta > 0 ? "positive" : row.delta < 0 ? "negative" : ""}">${row.delta > 0 ? "+" : row.delta < 0 ? "−" : ""}$${money(row.delta)}</td></tr>`).join("")}</tbody></table></div><div class="compare-foot">The changed set is generated from the same seed with an independent deterministic order stream. Both versions see the exact same orders within each pair.</div></section>`;
}
function renderDeveloper() {
  return `${header("TOOLING", "Developer interface", "Configure a reproducible duel, then move the complete match record as JSON.", `<span class="tag mint-tag">SCHEMA botarena-match/v1</span>`)}
    <div class="dev-grid">
      <section class="card form-card"><div class="card-title">MATCH CONFIGURATION</div><div class="card-note" style="margin-top:5px">All 30 orders are generated locally from the seed. No network or external assets.</div>
        <div class="field-grid"><div class="field"><label for="bot-one">SEAT 1 BOT</label><select id="bot-one">${BOTS.map((bot) => `<option value="${bot.id}" ${state.match.botOne === bot.id ? "selected" : ""}>${escapeHtml(bot.name)} · v${bot.version}</option>`).join("")}</select></div>
          <div class="field"><label for="bot-two">SEAT 2 BOT</label><select id="bot-two">${BOTS.map((bot) => `<option value="${bot.id}" ${state.match.botTwo === bot.id ? "selected" : ""}>${escapeHtml(bot.name)} · v${bot.version}</option>`).join("")}</select></div>
          <div class="field"><label for="seed-input">DETERMINISTIC SEED</label><input id="seed-input" maxlength="64" value="${escapeHtml(state.match.seed)}" autocomplete="off"></div>
          <div class="field"><label>DELIVERY ORDERS</label><input value="30 fixed orders · total cost $3 × load · bid cap $8–28" disabled></div></div>
        <div class="dev-actions"><button class="btn primary" data-action="new-match">Generate duel</button><button class="btn" data-action="export">↓ Export full JSON</button><button class="btn ghost" data-action="choose-import">↑ Import JSON</button><input class="import-file" type="file" id="import-file" accept=".json,application/json"></div><div class="validation" id="validation"></div>
        <p class="dev-note">Imports are strictly checked against the schema and recomputed bids, capacity, order hash, and aggregate score. An edited or inconsistent result is rejected.</p>
      </section>
      <aside class="card form-card"><div class="card-head"><div class="card-title">MATCH RECORD PREVIEW</div><span class="tiny-label">${state.match.orders.length} ORDERS · ${state.match.legs.length} LEGS</span></div><div class="replay-summary"><div class="replay-metric"><small>SEED</small><b>${escapeHtml(state.match.seed)}</b></div><div class="replay-metric"><small>ORDER HASH</small><b>#${state.match.orderHash}</b></div><div class="replay-metric"><small>AGGREGATE SCORE</small><b>$${money(state.match.scores[state.match.botOne] + state.match.scores[state.match.botTwo])}</b></div></div><div class="code-preview">${escapeHtml(JSON.stringify({ schema: state.match.schema, seed: state.match.seed, orderHash: state.match.orderHash, botOne: state.match.botOne, botTwo: state.match.botTwo, orders: state.match.orders.slice(0, 3).concat([{ omitted: "27 more orders" }]), legs: state.match.legs.map((leg) => ({ leg: leg.leg, rounds: "30 complete bid records", score: leg.score, capacity: leg.capacity })), scores: state.match.scores, winner: state.match.winner }, null, 2))}</div></aside>
    </div>`;
}
function stopPlay() {
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
  state.playing = false;
}
function setTab(tab) {
  stopPlay();
  state.tab = tab;
  render();
}
function stepForward() {
  if (state.cursor < RULES.deliveries) state.cursor += 1;
  if (state.cursor === RULES.deliveries) stopPlay();
  render();
}
function bindView() {
  app.querySelectorAll("[data-leg]").forEach((button) => button.addEventListener("click", () => {
    stopPlay(); state.leg = Number(button.dataset.leg); state.cursor = 0; render();
  }));
  app.querySelectorAll("[data-replay-leg]").forEach((button) => button.addEventListener("click", () => {
    state.replayLeg = Number(button.dataset.replayLeg); state.replayRound = 1; render();
  }));
  app.querySelectorAll("[data-round]").forEach((button) => button.addEventListener("click", () => {
    state.replayRound = Number(button.dataset.round); render();
  }));
  app.querySelectorAll("[data-action]").forEach((button) => button.addEventListener("click", () => {
    switch (button.dataset.action) {
      case "step": stepForward(); break;
      case "back":
        stopPlay(); state.cursor = Math.max(0, state.cursor - 1); render(); break;
      case "play":
        if (state.playing) { stopPlay(); render(); }
        else if (state.cursor < RULES.deliveries) {
          state.playing = true; render();
          state.timer = setInterval(() => stepForward(), 270);
        }
        break;
      case "next-leg": stopPlay(); state.leg = 1 - state.leg; state.cursor = 0; render(); break;
      case "replay-prev": state.replayRound = Math.max(1, state.replayRound - 1); render(); break;
      case "replay-next": state.replayRound = Math.min(30, state.replayRound + 1); render(); break;
      case "export": downloadMatch(); break;
      case "refresh-league":
        state.league = roundRobin(`LEAGUE-${Date.now().toString(36).toUpperCase()}`); render(); break;
      case "new-match": generateMatchFromForm(); break;
      case "choose-import": $("#import-file").click(); break;
    }
  }));
  const importInput = $("#import-file");
  if (importInput) importInput.addEventListener("change", async () => {
    const file = importInput.files?.[0];
    if (!file) return;
    try {
      if (file.size > 4 * 1024 * 1024) throw new Error("Match JSON must be under 4 MiB.");
      const match = importMatch(await file.text());
      resetMatch(match);
      notify("Validated match imported.");
    } catch (error) {
      $("#validation")?.replaceChildren(document.createTextNode(error.message));
      notify(error.message, true);
    } finally { importInput.value = ""; }
  });
}
function generateMatchFromForm() {
  const one = $("#bot-one").value;
  const two = $("#bot-two").value;
  const seed = $("#seed-input").value.trim();
  const validation = $("#validation");
  try {
    if (!seed || seed.length > 64) throw new Error("Seed must contain 1–64 characters.");
    if (one === two) throw new Error("Choose two different bots.");
    resetMatch(createMatch({ botOne: one, botTwo: two, seed }));
    notify("A new deterministic duel is ready.");
  } catch (error) {
    validation.textContent = error.message;
    notify(error.message, true);
  }
}
function downloadMatch() {
  const blob = new Blob([exportMatch(state.match)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `botarena-${state.match.orderHash}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
  notify("Full match JSON exported.");
}

document.querySelectorAll(".nav-item").forEach((button) => button.addEventListener("click", () => setTab(button.dataset.tab)));
$("#seed-pill").addEventListener("click", () => setTab("developer"));
updateMini();
render();
