import { readFileSync } from 'node:fs'; import test from 'node:test'; import assert from 'node:assert/strict';
import { world } from './load.js'; import { drawPlan } from '../app/plan.js'; import { airlinesIn } from '../sim/airlines.js'; import { cabinOf } from '../sim/rival-planes.js'; import { quoteFitting } from '../sim/fitting.js';
import { decksOf, deckOf, find, planCabin, rowsThatFit, shareRoom, spacesFor, withInch, withSpace } from '../sim/cabin.js';
const cat = world.cabin, drawing = JSON.parse(readFileSync(new URL('../config/settings.json', import.meta.url))).drawing, U = drawing.unitsPerM, near = 0.02, WAY_IN = 0.6;
// Everything in the picture itself: what stands in line with a door, read off the drawing. A toilet or food space on the far side, or between two aisles, is fine when it leaves a way in.
function inTheWay(design, body, plan = planCabin(design, body, cat)) {
  const found = [], pictures = drawPlan(plan, design, body, cat, drawing, { label: 'x' }).split('<svg').slice(1), decks = plan.decks.filter((d) => d.front); assert.equal(pictures.length, decks.length);
  pictures.forEach((svg, k) => {
    const { craft } = decks[k], wide = craft.bodyWidthM, boxes = (pattern) => [...svg.matchAll(pattern)].map((m) => { const at = (key) => Number(m[0].match(new RegExp(` ${key}="([-\\d.]+)"`))[1]) / U; return { what: m[1], from: at('x'), to: at('x') + at('width'), top: at('y'), bottom: at('y') + at('height') }; });
    const doors = boxes(/<rect [^>]*class="(door)"/g), things = [...boxes(/<g class="block (block-[\w-]+)"><rect [^>]*>/g), ...boxes(/<rect [^>]*class="(seat)"/g)]; assert.equal(doors.length, craft.doors.reduce((n, d) => n + (d.side ? 1 : 2), 0), body.id); assert.ok(things.length);
    const besides = craft.doors.filter((d) => d.beside).map((d) => craft.cabinStartM + d.atM);
    for (const door of doors) for (const t of things) {
      if (Math.min(door.to, t.to) - Math.max(door.from, t.from) <= near) continue; const wall = (wide - craft.cabinWidthM) / 2, wayIn = door.top < wide / 2 ? t.top - wall : wide - wall - t.bottom;
      if (t.what === 'seat' ? besides.some((x) => Math.abs(x - door.from) < near) : wayIn >= WAY_IN) continue;
      found.push(`${t.what} at ${t.from.toFixed(2)} by the door at ${door.from.toFixed(2)}`);
    }
  });
  return found;
}
const bodyOf = (d) => find(world.aircraft, d.aircraft);

test('every aircraft shows its doors, in order, inside the cabin or just ahead of it', () => {
  for (const a of world.aircraft) for (const deck of decksOf(a)) {
    const { doors, exits, cabinLengthM, aisles } = deckOf(a, deck); assert.ok(doors.length > 0, a.id); for (const d of [...doors, ...exits]) assert.ok(d.atM > -1 && d.atM < cabinLengthM, `${a.id} ${d.atM}`); for (const d of doors) assert.ok(d.widthM > 0.6 && d.widthM < 1.2, a.id);
    doors.slice(1).forEach((d, i) => assert.ok(d.atM > doors[i].atM + doors[i].widthM, a.id)); if (aisles > 1) assert.ok(doors.length + exits.length >= 3, `${a.id} has ${doors.length} doors a side`);
  }
});
test('nothing stands in front of a door in a ready layout', () => {
  const bad = cat.starts.flatMap((s) => { assert.equal(s.doorsClear, true, s.id); assert.deepEqual(planCabin(s, bodyOf(s), cat).problems, [], s.id); return inTheWay(s, bodyOf(s)).slice(0, 2).map((x) => `${s.id}: ${x}`); }); assert.deepEqual(bad, []);
});
test('nothing stands in front of a door in any airline’s cabins, as their pages draw them', () => {
  let looked = 0; const bad = airlinesIn(world).flatMap((x) => x.types.flatMap((t) => { const c = cabinOf(world, x, t); if (!c) return []; looked++; assert.deepEqual(c.plan.problems, [], `${x.id} ${t}`); return inTheWay(c.design, c.body, c.plan).slice(0, 2).map((y) => `${x.id} ${t}: ${y}`); })); assert.ok(looked > 0); assert.deepEqual(bad, []);
});
test('only small aircraft known for it have seats beside a door', () => {
  for (const a of world.aircraft) for (const d of a.doors) if (d.beside) assert.ok(a.maxSeats < 20 && a.estimate.includes('doors'), a.id);
});
test('no change in the builder puts something at a door', () => {
  const bad = []; for (const s of cat.starts.filter((x, i, all) => all.findIndex((y) => y.aircraft === x.aircraft) === i)) {
    const a = bodyOf(s), tries = [shareRoom(s, a, cat), withInch(s, 0, 1, a, cat), withInch(s, 0, -1, a, cat)]; for (const key of ['front', 'rear']) for (const x of spacesFor(cat[key], a)) tries.push(withSpace(s, key, 0, x.id, a, cat));
    if (s.cabins.length > 1 && !s.cabins[1].deck) for (const x of spacesFor(cat.between, a)) tries.push(withSpace(s, 'before', 1, x.id, a, cat));
    for (const d of tries.filter(Boolean)) if (planCabin(d, a, cat).problems.every((p) => p.kind !== 'length')) for (const y of inTheWay(d, a).slice(0, 1)) bad.push(`${s.id}: ${y}`);
  } assert.deepEqual(bad, []);
});
test('a design saved with something at a door keeps every seat and is not called a fault', () => {
  let kept = 0; for (const s of cat.starts) {
    const a = bodyOf(s), { doorsClear: _, ...saved } = structuredClone(s), i = saved.cabins.reduce((best, c, k) => (!c.deck && c.rows > saved.cabins[best].rows ? k : best), 0); saved.cabins[i].rows = rowsThatFit(s, i, a, cat) + 1; const p = planCabin(saved, a, cat); if (p.problems.length || !p.decks.some((d) => d.blocked)) continue;
    kept++; assert.equal(p.rows.filter((r) => r.cabin === i).length, saved.cabins[i].rows); assert.equal(quoteFitting(world, [], s, saved).plan.problems.length, 0); assert.ok(planCabin({ ...saved, doorsClear: true }, a, cat).problems.length > 0, s.id);
  } assert.ok(kept > 5, `${kept} designs tried`);
});
