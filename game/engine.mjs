export const RULES = Object.freeze({
  deliveries: 30,
  capacity: 24,
  costPerUnit: 3,
  minSize: 1,
  maxSize: 5,
  minCeiling: 8,
  maxCeiling: 28,
});

export const BOTS = Object.freeze([
  { id: "pacer-v1", name: "Pacer", version: "01", style: "Measured bids" },
  { id: "pacer-v2", name: "Pacer", version: "02", style: "Adaptive bids" },
  { id: "undercut", name: "Undercut", version: "01", style: "Price pressure" },
  { id: "highwire", name: "Highwire", version: "01", style: "Ceiling hunter" },
  { id: "selective", name: "Selective", version: "01", style: "Margin first" },
]);

const BOT_IDS = new Set(BOTS.map(({ id }) => id));

export function hashText(value) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function randomFor(seed) {
  let state = Number.parseInt(hashText(String(seed)), 16) >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateOrders(seed, changed = false) {
  const random = randomFor(`${String(seed)}${changed ? ":changed-orders" : ""}`);
  return Array.from({ length: RULES.deliveries }, (_, index) => ({
    id: index + 1,
    size: 1 + Math.floor(random() * 5),
    ceiling: 8 + Math.floor(random() * 21),
  }));
}

export function bidFor(botId, { order, remainingCapacity, round, history }) {
  if (!BOT_IDS.has(botId)) throw new Error(`Unknown bot: ${botId}`);
  const cost = RULES.costPerUnit * order.size;
  if (remainingCapacity < order.size || order.ceiling <= cost) return null;
  const { ceiling, size } = order;
  const room = ceiling - cost;
  const occupancy = (RULES.capacity - remainingCapacity) / RULES.capacity;
  const wins = history.filter((entry) => entry.winner !== null && entry.bots[entry.winner] === botId).length;
  let bid;

  switch (botId) {
    case "pacer-v1":
      bid = cost + Math.round(room * 0.43);
      break;
    case "pacer-v2":
      bid = cost + Math.round(room * (0.34 + occupancy * 0.2));
      break;
    case "undercut":
      bid = cost + 1 + ((round + size) % room);
      break;
    case "highwire":
      bid = ceiling - ((round + size * 2) % Math.min(4, room + 1));
      break;
    case "selective":
      bid = cost + Math.round(room * (0.68 - Math.min(wins, 5) * 0.025));
      break;
    default:
      throw new Error(`Unknown bot: ${botId}`);
  }
  return Math.max(cost + 1, Math.min(ceiling, Math.round(bid)));
}

function runLeg(botOne, botTwo, orders, legNumber) {
  const bots = legNumber === 1 ? [botOne, botTwo] : [botTwo, botOne];
  const capacity = [RULES.capacity, RULES.capacity];
  const score = [0, 0];
  const rounds = [];

  for (const order of orders) {
    const bids = bots.map((bot, seat) => bidFor(bot, {
      order,
      remainingCapacity: capacity[seat],
      round: order.id,
      history: rounds,
    }));
    const totalCost = RULES.costPerUnit * order.size;
    const valid = bids.map((bid) => Number.isInteger(bid) && bid > totalCost && bid <= order.ceiling);
    let winner = null;
    if (valid[0] && valid[1]) winner = bids[0] <= bids[1] ? 0 : 1;
    else if (valid[0]) winner = 0;
    else if (valid[1]) winner = 1;

    if (winner !== null) {
      capacity[winner] -= order.size;
      score[winner] += bids[winner] - totalCost;
    }
    rounds.push({
      order: { ...order },
      bots: bots.slice(),
      bids,
      valid,
      winner,
      capacity: [...capacity],
      score: [...score],
    });
  }

  return { leg: legNumber, bots, rounds, score, capacity };
}

export function createMatch({ botOne = "pacer-v1", botTwo = "undercut", seed = "ARENA-042", orders } = {}) {
  if (!BOT_IDS.has(botOne) || !BOT_IDS.has(botTwo) || botOne === botTwo) {
    throw new Error("Choose two different bots from the roster.");
  }
  const orderList = orders ?? generateOrders(seed);
  validateOrders(orderList);
  const legs = [runLeg(botOne, botTwo, orderList, 1), runLeg(botOne, botTwo, orderList, 2)];
  const scores = Object.fromEntries([[botOne, 0], [botTwo, 0]]);
  for (const leg of legs) {
    leg.bots.forEach((id, seat) => { scores[id] += leg.score[seat]; });
  }
  const orderHash = hashText(JSON.stringify(orderList));
  return {
    schema: "botarena-match/v1",
    botOne,
    botTwo,
    seed: String(seed),
    orderHash,
    orders: orderList.map((order) => ({ ...order })),
    legs,
    scores,
    winner: scores[botOne] === scores[botTwo] ? null : scores[botOne] > scores[botTwo] ? botOne : botTwo,
  };
}

export function validateOrders(orders) {
  if (!Array.isArray(orders) || orders.length !== RULES.deliveries) {
    throw new Error(`A match must contain exactly ${RULES.deliveries} delivery orders.`);
  }
  orders.forEach((order, index) => {
    if (!order || order.id !== index + 1 || !Number.isInteger(order.size) ||
      order.size < RULES.minSize || order.size > RULES.maxSize ||
      !Number.isInteger(order.ceiling) || order.ceiling < RULES.minCeiling ||
      order.ceiling > RULES.maxCeiling) {
      throw new Error(`Order ${index + 1} is invalid. IDs must be sequential; sizes 1–5 and ceilings 8–28.`);
    }
  });
  return true;
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function exportMatch(match) {
  return `${JSON.stringify(match, null, 2)}\n`;
}

export function importMatch(json) {
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error("This file is not valid JSON.");
  }
  if (!data || data.schema !== "botarena-match/v1" || typeof data.seed !== "string" ||
    !BOT_IDS.has(data.botOne) || !BOT_IDS.has(data.botTwo) || data.botOne === data.botTwo) {
    throw new Error("Unsupported match file. Choose a BotArena v1 export.");
  }
  validateOrders(data.orders);
  const recomputed = createMatch(data);
  if (canonical(data) !== canonical(recomputed)) {
    throw new Error("Match data does not agree with its orders, bids, or scores.");
  }
  return recomputed;
}

export function roundRobin(seed = "LEAGUE-2026") {
  const rows = Object.fromEntries(BOTS.map(({ id }) => [id, {
    id, played: 0, wins: 0, draws: 0, losses: 0, points: 0, profit: 0,
  }]));
  const fixtures = [];
  for (let i = 0; i < BOTS.length; i += 1) {
    for (let j = i + 1; j < BOTS.length; j += 1) {
      const match = createMatch({ botOne: BOTS[i].id, botTwo: BOTS[j].id, seed: `${seed}:${i}:${j}` });
      const [a, b] = [rows[BOTS[i].id], rows[BOTS[j].id]];
      a.played += 1; b.played += 1;
      a.profit += match.scores[a.id]; b.profit += match.scores[b.id];
      if (match.scores[a.id] === match.scores[b.id]) {
        a.draws += 1; b.draws += 1; a.points += 1; b.points += 1;
      } else {
        const winner = match.scores[a.id] > match.scores[b.id] ? a : b;
        const loser = winner === a ? b : a;
        winner.wins += 1; loser.losses += 1; winner.points += 3;
      }
      fixtures.push({ botOne: a.id, botTwo: b.id, scores: match.scores, seed: match.seed });
    }
  }
  return {
    seed: String(seed),
    hash: hashText(fixtures.map(({ seed: fixtureSeed }) => fixtureSeed).join("|")),
    standings: Object.values(rows).sort((a, b) =>
      b.points - a.points || b.profit - a.profit || a.id.localeCompare(b.id)),
    fixtures,
  };
}

export function compareVersions({ seeds = ["PAIR-01", "PAIR-02", "PAIR-03"] } = {}) {
  if (!Array.isArray(seeds) || seeds.length !== 3 || seeds.some((seed) => typeof seed !== "string" || !seed.trim())) {
    throw new Error("Comparison requires exactly three non-empty seed strings.");
  }
  const opponents = BOTS.filter(({ id }) => !id.startsWith("pacer-"));
  const results = [];
  for (const opponent of opponents) {
    for (const seed of seeds) {
      for (const changedOrders of [false, true]) {
        const orders = generateOrders(seed, changedOrders);
        const v1 = createMatch({ botOne: "pacer-v1", botTwo: opponent.id, seed, orders });
        const v2 = createMatch({ botOne: "pacer-v2", botTwo: opponent.id, seed, orders });
        results.push({
          opponent: opponent.id, seed, changedOrders, orders,
          v1: v1.scores["pacer-v1"], v2: v2.scores["pacer-v2"],
          delta: v2.scores["pacer-v2"] - v1.scores["pacer-v1"],
          orderHash: v1.orderHash,
        });
      }
    }
  }
  return results;
}
