// Bidding for aircraft, and selling your own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { fillAll, wordsFor } from '../sim/systems.js';
import { act, advance } from '../sim/live.js';
import { placeBid, putUp, takeBack } from '../sim/systems/auctions.js';
import { dayAt, openLots, saleOf, standing, worthToOthers } from '../sim/auctions.js';

const DAY = 24 * 60 * 60 * 1000, now = Date.UTC(2026, 11, 28, 2), rules = world.auctions;
const start = (seed = 'one', cash = 2e9) => { const save = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, now, { economy: { ...world.economy, startingCash: cash }, version: 1 }), world); return fillAll(world, { ...save, seed }); };
const bid = (save, id, most, at = now) => act(save, at, world, 'auctions', (mine, copy, out) => placeBid(world, copy, mine, out, id, most, at)), sell = (save, aircraft, lowest, days = rules.sellUsual, at = now) => act(save, at, world, 'auctions', (mine, copy, out) => putUp(world, copy, mine, out, aircraft, lowest, days, at));
const notes = (save, kind) => save.notes.filter((n) => n.system === 'auctions' && n.kind === kind), after = (save, days) => advance(save, now + days * DAY, world), dear = (lot) => lot.value * 2, owned = () => { const s = start(); return after(bid(s, openLots(world, s, now)[0].id, dear(openLots(world, s, now)[0])).save, 5); };

test('the price is one raise over the next highest, and never more than the winner said', () => {
  const lot = { start: 100, raise: 10, rivals: [{ airline: 'a', most: 200, at: 1 }, { airline: 'b', most: 150, at: 2 }, { airline: 'c', most: 90, at: 0 }] };
  assert.deepEqual(standing(lot, null, 0), { price: 100, bidders: 0, leader: null, next: 100 }); assert.deepEqual(standing(lot, null, 1), { price: 100, bidders: 1, leader: 'a', next: 110 }); assert.deepEqual(standing(lot, null, 5), { price: 160, bidders: 2, leader: 'a', next: 170 });
  assert.equal(standing(lot, { most: 205, at: 3 }, 5).price, 205); assert.equal(standing(lot, { most: 900, at: 3 }, 5).price, 210); assert.equal(standing(lot, { most: 200, at: 3 }, 5).leader, 'a');
});
test('there is always a full set of different aircraft, the same each time it is asked', () => {
  const save = start(); for (let d = 0; d < 60; d++) { const at = now + d * DAY, lots = openLots(world, save, at); assert.equal(new Set(lots.map((x) => x.id)).size, rules.lots); for (const x of lots) { assert.ok(x.opens <= at && x.closes > at && x.rivals.length >= rules.bidders.buying[0] && x.start < x.value, x.id); } assert.deepEqual(openLots(world, structuredClone(save), at), lots); }
});
test('a high bid wins, pays the auction price and gets the aircraft, live or closed', () => {
  const save = start(), lot = openLots(world, save, now)[0], placed = bid(save, lot.id, dear(lot)).save; assert.equal(placed.cash, save.cash); const once = after(placed, 6); let live = placed; for (let d = 0; d < 6; d += 0.3) live = after(live, d); live = after(live, 6);
  const [plane] = once.fleet, [won] = notes(once, 'won'); assert.equal(plane.bought.price, won.price); assert.ok(won.price < dear(lot)); assert.equal(plane.at, lot.at); assert.equal(once.auctions.bids.length, 0); assert.deepEqual(live.fleet, once.fleet); assert.equal(live.cash, once.cash); assert.ok(isUsableSave(JSON.parse(JSON.stringify(once)), 1, world));
});
test('bids can go up but not down, never past the cash in the bank, and a low one loses', () => {
  const save = start('two', 4e8), [a, b] = openLots(world, save, now), first = bid(save, a.id, a.start + 40 * a.raise).save; assert.equal(bid(first, a.id, a.start).problem.kind, 'low'); assert.equal(bid(save, a.id, 1).problem.kind, 'low'); assert.equal(bid(first, b.id, 4e8).problem.kind, 'cash'); assert.equal(bid(save, 'gone', 1e6).problem.kind, 'closed');
  let lost = 0; for (let i = 0; i < 12; i++) { const s = start(`low${i}`), lot = openLots(world, s, now)[0], done = bid(s, lot.id, standing(lot, null, now).next); if (!done.problem) lost += notes(after(done.save, 6), 'lost').length; } assert.ok(lost > 6, `${lost}`);
});
test('an aircraft put up for auction sells for its lowest price or more, or stays', () => {
  const save = owned(), at = save.advancedTo, plane = save.fleet[0], worth = worthToOthers(world, save, plane, at); const cheap = sell(save, plane.id, Math.round(worth / 2), 1, at).save, gone = advance(cheap, at + 4 * DAY, world), [note] = notes(gone, 'sold');
  assert.equal(gone.fleet.length, 0); assert.ok(note.price >= worth / 2 && note.gets < note.price); assert.equal(gone.ledger.filter((x) => x.bill === 'aircraft-sold').length, 1);
  const kept = advance(sell(save, plane.id, worth * 3, 1, at).save, at + 4 * DAY, world); assert.equal(kept.fleet.length, 1); assert.equal(notes(kept, 'unsold').length, 1); assert.equal(sell(kept, plane.id, 1e6, 1, kept.advancedTo).problem.kind, 'again');
});
test('a sale can be called off until there is a bid, and leased or listed aircraft can\'t be put up', () => {
  const save = owned(), at = save.advancedTo, { id } = save.fleet[0], up = sell(save, id, 9e9, 1, at).save; assert.equal(sell(up, id, 1e6, 1, at).problem.kind, 'selling'); assert.equal(act(up, at, world, 'auctions', (mine, copy) => takeBack(world, copy, mine, id, at)).save.auctions.selling.length, 0);
  const soon = sell(save, id, 1, 6, at).save, later = soon.advancedTo + 6 * DAY; const s = saleOf(world, soon, soon.auctions.selling[0]); assert.ok(standing(s, null, s.closes).leader); assert.equal(act(soon, later, world, 'auctions', (mine, copy) => takeBack(world, copy, mine, id, later)).problem.kind, 'bids');
  assert.equal(sell({ ...save, fleet: [{ ...save.fleet[0], bought: undefined }] }, id, 1, 1, at).problem.kind, 'leased');
});
test('buying at auction and selling again always loses money, however it is sold', () => {
  let paid = 0, back = 0, worst = 0, wins = 0, below = 0;
  for (let i = 0; i < 40; i++) { const s = start(`loop${i}`); for (const lot of openLots(world, s, now)) { const end = standing(lot, { most: lot.value, at: now }, lot.closes); if (end.leader !== 'you') continue; wins++; below += end.price < lot.value * world.orders.sellingShare ? 1 : 0;
    const plane = { id: 1, type: lot.type, built: lot.built, checkedAt: lot.checkedAt, hours: lot.hours, cycles: lot.cycles, came: lot.came, leasedAt: lot.closes, bought: { price: end.price } }, save = { ...s, fleet: [plane] }, worth = worthToOthers(world, save, plane, lot.closes), from = dayAt(world, save, lot.closes), sale = saleOf(world, save, { aircraft: 1, lowest: 1, worth, from, until: from + 7, at: lot.closes }), sold = standing(sale, null, sale.closes).price * (1 - rules.sellerFee); paid += end.price; back += sold; worst = Math.max(worst, sold / end.price); } }
  assert.ok(wins > 50 && below > 0 && back < paid); assert.ok(worst < 1, `${worst}`);
});
test('a save from before auctions opens with none, and plays on the same every time', () => {
  const { auctions: _, ...old } = start(); assert.ok(isUsableSave(JSON.parse(JSON.stringify(old)), 1, world)); const opened = fillAll(world, structuredClone(old)); assert.deepEqual(opened.auctions, { bids: [], selling: [], tried: {} });
  const lot = openLots(world, opened, now)[2], go = () => after(bid(fillAll(world, structuredClone(old)), lot.id, dear(lot)).save, 9); assert.deepEqual(go(), go()); assert.equal(after(structuredClone(old), 3).cash, after(opened, 3).cash);
});
test('a longer sale has more bidders and sells more often', () => {
  const save = owned(), at = save.advancedTo, sold = rules.sellDays.map((days) => { let n = 0; for (let i = 0; i < 200; i++) { const s = { ...save, seed: `long${i}` }, plane = s.fleet[0], worth = worthToOthers(world, s, plane, at), from = dayAt(world, s, at), sale = saleOf(world, s, { aircraft: plane.id, lowest: Math.round(worth * world.orders.sellingShare), worth, from, until: from + days + 1, at }); if (standing(sale, null, sale.closes).leader) n++; } return n / 200; });
  console.log('sold at about today\'s selling price', sold.join(' ')); assert.ok(sold[0] < sold.at(-1) && sold[0] > 0.1 && sold.at(-1) < 0.95);
});
test('after every kind of auction message the airline still opens, and the message leads to a real page', () => {
  const kinds = new Set(), opens = (save) => isUsableSave(JSON.parse(JSON.stringify(save)), 1, world), fmt = { money: String };
  const check = (save) => { assert.ok(opens(save)); assert.equal(new Set(save.notes.map((n) => n.id)).size, save.notes.length); for (const n of save.notes.filter((x) => x.system === 'auctions')) { kinds.add(n.kind); const { page, title, text } = wordsFor(world, save, n, fmt); assert.ok(title && !/undefined|null/.test(text), text); assert.match(page, /^(used-market\/auctions(\/\d+\.\d+)?|aircraft(\/\d+)?)$/); } };
  for (let i = 0; i < 12; i++) { let s = start(`all${i}`); for (const lot of openLots(world, s, now)) { const done = bid(s, lot.id, i % 2 ? dear(lot) : standing(lot, null, now).next); if (!done.problem) s = done.save; } if (i === 1) s = { ...s, cash: 0 }; for (const days of [1, 2, 3, 5]) check(after(s, days)); }
  const mine = owned(), at = mine.advancedTo, { id } = mine.fleet[0]; for (const lowest of [1, 9e9]) check(advance(sell(mine, id, lowest, 6, at).save, at + 8 * DAY, world));
  assert.deepEqual([...kinds].sort(), ['lost', 'no-money', 'outbid', 'sold', 'unsold', 'won']);
});
test('being outbid leaves an airline that opens again, and one already stuck is mended', () => {
  const save = start(), lot = openLots(world, save, now).find((x) => x.closes > now + 2 * DAY) ?? openLots(world, save, now)[0], low = bid(save, lot.id, standing(lot, null, now).next), later = after(low.save ?? low, 8);
  const reload = (s) => JSON.parse(JSON.stringify(s)); assert.ok(notes(later, 'outbid').length || notes(later, 'lost').length || notes(later, 'won').length); assert.ok(later.notes.every((n) => Number.isInteger(n.id))); assert.ok(isUsableSave(reload(later), 1, world));
  const stuck = reload(later); stuck.notes.push({ id: lot.id, at: now, system: 'auctions', kind: 'outbid', type: lot.type, price: 1, most: 1 }); assert.ok(isUsableSave(stuck, 1, world));
  const mended = bringForward(stuck, world).notes; assert.ok(mended.every((n) => Number.isInteger(n.id))); assert.equal(new Set(mended.map((n) => n.id)).size, mended.length); assert.equal(mended.at(-1).lot, lot.id);
});
