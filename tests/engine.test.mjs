import test from "node:test";
import assert from "node:assert/strict";
import {
  BOTS, RULES, bidFor, compareVersions, createMatch, exportMatch, generateOrders,
  importMatch, roundRobin,
} from "../game/engine.mjs";

test("seeded order books are stable, bounded, and exactly thirty orders", () => {
  const orders = generateOrders("same-seed");
  assert.deepEqual(orders, generateOrders("same-seed"));
  assert.equal(orders.length, 30);
  orders.forEach((order, index) => {
    assert.equal(order.id, index + 1);
    assert.ok(order.size >= 1 && order.size <= 5);
    assert.ok(order.ceiling >= 8 && order.ceiling <= 28);
  });
  assert.notDeepEqual(orders, generateOrders("different-seed"));
  assert.notDeepEqual(orders, generateOrders("same-seed", true));
});

test("two legs replay identical orders with seats swapped and account profit/capacity", () => {
  const match = createMatch({ botOne: "pacer-v1", botTwo: "undercut", seed: "audit" });
  assert.equal(match.legs.length, 2);
  assert.deepEqual(match.legs[0].rounds.map((round) => round.order), match.legs[1].rounds.map((round) => round.order));
  assert.deepEqual(match.legs[0].bots, ["pacer-v1", "undercut"]);
  assert.deepEqual(match.legs[1].bots, ["undercut", "pacer-v1"]);
  for (const leg of match.legs) {
    assert.equal(leg.rounds.length, 30);
    leg.rounds.forEach((round) => {
      round.bids.forEach((bid, seat) => {
        if (bid !== null) assert.ok(Number.isInteger(bid) && bid > RULES.costPerUnit * round.order.size && bid <= round.order.ceiling);
        if (round.winner === seat) assert.equal(round.capacity[seat], (round === leg.rounds[0] ? 24 : leg.rounds[leg.rounds.indexOf(round) - 1].capacity[seat]) - round.order.size);
      });
    });
    const recomputed = [0, 1].map((seat) => leg.rounds.reduce((sum, round) =>
      sum + (round.winner === seat ? round.bids[seat] - RULES.costPerUnit * round.order.size : 0), 0));
    assert.deepEqual(leg.score, recomputed);
  }
  assert.equal(match.scores["pacer-v1"], match.legs[0].score[0] + match.legs[1].score[1]);
});

test("ceiling no higher than total cost forces every bot to pass", () => {
  for (let size = 1; size <= 5; size += 1) {
    const order = { id: 1, size, ceiling: RULES.costPerUnit * size };
    for (const { id } of BOTS) {
      assert.equal(bidFor(id, { order, remainingCapacity: RULES.capacity, round: 1, history: [] }), null);
    }
  }
  for (let size = 3; size <= 5; size += 1) {
    for (const ceiling of [8, RULES.costPerUnit * size]) {
      const orders = Array.from({ length: RULES.deliveries }, (_, index) => ({
        id: index + 1, size, ceiling: index === 0 ? ceiling : 28,
      }));
      const match = createMatch({ botOne: "pacer-v1", botTwo: "undercut", orders });
      for (const leg of match.legs) {
        assert.deepEqual(leg.rounds[0].bids, [null, null]);
        assert.equal(leg.rounds[0].winner, null);
      }
    }
  }
});

test("bids are total delivery prices above total cost and at or below ceiling", () => {
  for (let size = 1; size <= 5; size += 1) {
    const order = { id: 1, size, ceiling: 28 };
    for (const { id } of BOTS) {
      const bid = bidFor(id, { order, remainingCapacity: RULES.capacity, round: 1, history: [] });
      assert.ok(Number.isInteger(bid));
      assert.ok(bid > RULES.costPerUnit * size && bid <= order.ceiling);
    }
  }
});

test("seat 1 wins equal valid bids in both seat assignments", () => {
  const orders = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, size: 1, ceiling: 8 }));
  const match = createMatch({ botOne: "pacer-v1", botTwo: "pacer-v2", orders });
  for (const leg of match.legs) {
    const tiedRound = leg.rounds.find((round) => round.valid[0] && round.valid[1] && round.bids[0] === round.bids[1]);
    assert.ok(tiedRound);
    assert.equal(tiedRound.winner, 0);
  }
});

test("full JSON export round-trips and rejects inconsistent or invalid data", () => {
  const match = createMatch({ botOne: "selective", botTwo: "highwire", seed: "portable" });
  assert.deepEqual(importMatch(exportMatch(match)), match);
  const changedScore = structuredClone(match);
  changedScore.legs[0].score[0] += 1;
  assert.throws(() => importMatch(JSON.stringify(changedScore)), /does not agree/);
  const invalidOrders = structuredClone(match);
  invalidOrders.orders.pop();
  assert.throws(() => importMatch(JSON.stringify(invalidOrders)), /exactly 30/);
  assert.throws(() => importMatch("{"), /valid JSON/);
});

test("round robin includes each pairing and gives each bot four fixtures", () => {
  const league = roundRobin("fixed-league");
  assert.equal(BOTS.length, 5);
  assert.equal(league.fixtures.length, 10);
  assert.deepEqual(league.standings.map((row) => row.played), [4, 4, 4, 4, 4]);
  assert.equal(new Set(league.fixtures.map((fixture) => [fixture.botOne, fixture.botTwo].sort().join("|")).values()).size, 10);
  assert.deepEqual(league, roundRobin("fixed-league"));
});

test("paired comparison uses identical orders per version across three opponents and both order sets", () => {
  const results = compareVersions();
  assert.equal(results.length, 18);
  assert.equal(new Set(results.map((result) => result.opponent)).size, 3);
  for (const result of results) {
    assert.equal(result.orders.length, 30);
    assert.equal(result.orderHash, createMatch({
      botOne: "pacer-v1", botTwo: result.opponent, seed: result.seed, orders: result.orders,
    }).orderHash);
  }
  for (const opponent of new Set(results.map((result) => result.opponent))) {
    for (const seed of ["PAIR-01", "PAIR-02", "PAIR-03"]) {
      const pair = results.filter((row) => row.opponent === opponent && row.seed === seed);
      assert.equal(pair.length, 2);
      assert.notEqual(pair[0].orderHash, pair[1].orderHash);
    }
  }
});
