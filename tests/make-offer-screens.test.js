// Finding another player's aircraft by its registration, its page, and the offer for it.
import test from 'node:test'; import assert from 'node:assert/strict'; import { json, world as raw } from './load.js'; import { startWeek, takeListing } from './players-help.js';
import { bringForward, foundAirline } from '../sim/airline.js'; import { act } from '../sim/live.js'; import { DAY, HOUR } from '../sim/clock.js'; import { onlyThoseIn } from '../sim/living.js'; import { worldFor } from '../sim/faces.js'; import { cardOf, meet, metBy, readCard } from '../sim/players.js'; import { searchAll } from '../app/picker.js';

const base = onlyThoseIn({ ...raw, region: json('data/region.json'), settings: json('config/settings.json'), version: 1, living: { ...raw.living, on: true }, players: { ...raw.players, on: true }, agreements: { ...raw.agreements, on: true } }), T = Date.parse(base.market.shared.from) + 5 * DAY, at = (save) => worldFor(base, save);
const founded = (name, iata, home, to, me) => { const w = at(null); let s = bringForward(foundAirline({ name, iata, icao: `${iata[0]}XQ`, home, colour: '#07402f' }, T, w), w); s = startWeek(base, takeListing(base, s, T + HOUR), to, 100); s.living.me = me; return s; };
const a = founded('Ay Air', 'A1', 'MEL', 'SYD', 'a-17'), b = founded('Bee Air', 'B1', 'SYD', 'BNE', 'b-18'); b.fleet[0].registration = 'VH-SKS';
const sees = (change = (x) => x) => { const card = readCard(base, 'b-18', change(JSON.parse(JSON.stringify(cardOf(at(b), b, b.advancedTo))))), there = worldFor(base, metBy(base, a, [card])), x = act(a, a.advancedTo, there, 'living', (_, copy, out) => meet(there, copy, out, [card], { id: 'a-17', stamp: 'x' })); assert.equal(x.problem, undefined); return x.save; };
const save = sees(), GROUP = 'Other Airlines’ Aircraft', find = (text, s = save) => searchAll(at(s), s, text).filter((x) => x.group === GROUP);

test('another player’s aircraft is found by its registration, with or without the dash', () => {
  for (const text of ['VH-SKS', 'vh-sks', 'VHSKS', 'vhsk', 'vh sks', 'sks']) { const [x] = find(text); assert.equal(x?.title, 'VH-SKS', text); assert.equal(x.go, '#airlines/b-18/aircraft/VH-SKS'); assert.match(x.note, /, Bee Air$/); }
  assert.equal(searchAll(at(save), save, 'vhsks')[0].title, 'VH-SKS', 'the whole registration comes first');
});
test('an airline’s name finds the airline and not its whole fleet, and your own aircraft stay yours', () => {
  assert.equal(find('bee air').length, 0); assert.ok(searchAll(at(save), save, 'bee air').some((x) => x.group === 'Airlines')); const mine = save.fleet[0].registration, all = searchAll(at(save), save, mine.replace('-', '')); assert.equal(all[0].title, mine); assert.equal(all[0].group, 'Your Airline'); assert.equal(find(mine).length, 0);
});
test('a strange registration can’t break out of its address', () => { const odd = sees((x) => { x.planes[0].registration = 'A/%"><b>'; return x; }), [name] = odd.living.airlines['b-18'].planes.map((p) => p.registration), [x] = find('a', odd); assert.ok(x); assert.equal(x.go.split('/').length, 4); assert.equal(decodeURIComponent(x.go.split('/')[3]), name); assert.doesNotMatch(x.go, /["<>]/); });
test('nothing is found where there are no other players', () => { assert.deepEqual(find('vh', { ...a, living: { ...a.living, airlines: {} } }), []); assert.deepEqual(find('vh', { ...a, living: undefined }), []); });
