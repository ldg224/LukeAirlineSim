// Choosing seats: how comfortable each one is and why, which aircraft it fits, and how several compare.
import { layoutsFor } from './cabin.js';

const add = (list) => list.reduce((total, n) => total + n, 0), clamp = (n, low, high) => Math.min(high, Math.max(low, n));

// Comfort out of 10 from the seat's own facts, with every part that made it. rules is seatComfort in data/cabin.json.
export function seatParts(seat, rules) {
  const kind = rules.kinds[seat.kind], more = Object.entries(rules.extras).filter(([key]) => seat[key]).map(([key, value]) => ({ id: key, name: rules.features[key].name, value }));
  return [
    { id: 'kind', name: kind.name, value: kind.start },
    { id: 'width', name: 'Width', value: Math.min(seat.cushionWidthM - kind.widthM, rules.mostWidthM) * rules.perWidthM },
    { id: 'recline', name: 'Recline', value: seat.reclineM ? Math.min(seat.reclineM, rules.mostReclineM) * rules.perReclineM : 0 },
    ...(seat.bedLengthM ? [{ id: 'bed', name: 'Bed Length', value: (seat.bedLengthM - rules.bedM) * rules.perBedM }] : []),
    ...more,
  ];
}
export const seatComfort = (seat, rules) => clamp(add(seatParts(seat, rules).map((p) => p.value)), rules.min, rules.max);

// What a passenger would say about the seat, each out of 10. Comfort is the score that counts. The others explain it: where each starts for this kind of seat, what every extra metre adds, and what each feature adds. They are seatComfort.ratings in data/cabin.json.
const rate = (seat, { start, per, extras }, rules) => clamp(start[seat.kind] + add(Object.entries(per).map(([size, x]) => (seat[size] ? (seat[size] - x.from[seat.kind]) * x.each : 0))) + add(Object.entries(extras).map(([key, more]) => (seat[key] ? more : 0))), rules.min, rules.max);
export const ratingsOf = (seat, rules) => [{ id: 'comfort', name: 'Comfort', value: seat.comfort }, ...rules.ratings.map((r) => ({ id: r.id, name: r.name, value: rate(seat, r, rules) }))];

// Airlines fit the same seat in different ways. Each way is a seat of its own that says which one it is a version of, so it can be fitted, stored and sold like any other.
export const familyOf = (seat, catalog) => (seat.of ? catalog.seats.find((s) => s.id === seat.of) : seat);
export const versionsOf = (seat, catalog) => { const first = familyOf(seat, catalog); return [first, ...catalog.seats.filter((s) => s.of === first.id)]; };

// Where a seat goes, for each size of aircraft: the aircraft it can be leased in, or a usual one while there are none, with those that have the same seats across together.
export function placesFor(seat, aircraft, catalog) {
  return catalog.bodies.map((body) => {
    const own = aircraft.filter((a) => a.body === body.id), craft = own.length ? own : body.usual.map((u) => ({ ...u, body: body.id })), found = new Map();
    for (const a of craft) { const best = acrossFor(seat, a, catalog); if (best) found.set(best.id, { layout: best, names: [...(found.get(best.id)?.names ?? []), a.short] }); }
    return { id: body.id, name: body.name, places: [...found.values()] };
  });
}

// The most seats across that leave the aisles clear, or null when it doesn't fit this aircraft at all.
export function acrossFor(seat, aircraft, catalog) {
  const fits = layoutsFor(seat, aircraft, catalog); if (!fits.length) return null;
  const count = (l) => add(l.letters.map((group) => group.length)); return fits.reduce((top, l) => (count(l) > count(top) ? l : top));
}
// Rows of this seat in one metre of cabin, times seats across: how many people a metre of floor carries.
export const seatsPerMetre = (seat, layout) => add(layout.letters.map((group) => group.length)) / seat.standardPitchM;

export const SORTS = {
  simple: (a, b) => a.price - b.price || a.comfort - b.comfort,
  comfort: (a, b) => b.comfort - a.comfort || a.price - b.price,
  width: (a, b) => b.cushionWidthM - a.cushionWidthM || a.price - b.price,
  spacing: (a, b) => b.standardPitchM - a.standardPitchM || a.price - b.price,
  dearest: (a, b) => b.price - a.price || b.comfort - a.comfort,
  name: (a, b) => a.name.localeCompare(b.name) || a.price - b.price,
};
// What the player asked to see. Words match the seat, its maker and the airlines that fly it.
export function seatsShown(seats, { classes = null, kind = null, words = '', fits = null, sort = 'simple', order = SORTS[sort] }) {
  const parts = words.toLowerCase().split(/\s+/).filter(Boolean), text = (s) => [s.name, s.maker, ...(s.usedBy ?? [])].join(' ').toLowerCase();
  return seats.filter((s) => (!classes || classes.includes(s.id)) && (!kind || s.kind === kind) && parts.every((w) => text(s).includes(w)) && (!fits || fits(s))).sort(order);
}

// A few good seats to start from, each with why: the cheapest, the most comfortable of the cheaper ones, the most comfortable of all, and the best to sleep in. One seat can win for more than one reason.
export function suggested(seats, rules, cheaperShare) {
  if (!seats.length) return [];
  const all = [...seats].sort(SORTS.simple), top = (list, value) => list.reduce((best, s) => (value(s) > value(best) ? s : best)), sleep = (s) => ratingsOf(s, rules).find((r) => r.id === 'sleep').value;
  const picks = [['price', all[0]], ['value', top(all.slice(0, Math.ceil(all.length * cheaperShare)), (s) => s.comfort)], ['comfort', top(all, (s) => s.comfort)], ['sleep', top(all, sleep)]];
  return [...Map.groupBy(picks, ([, seat]) => seat)].map(([seat, why]) => ({ seat, why: why.map(([id]) => id) }));
}

// Which of the seats being compared wins each line, going by the figures as shown: a hidden decimal never picks a winner. Nobody wins a line where they are all the same, and a figure nobody published can't win.
export function winners(seats, lines) {
  return new Map(lines.map(({ id, value, low, say = value }) => {
    const known = seats.map((s) => ({ id: s.id, v: value(s), words: say(s) })).filter((x) => Number.isFinite(x.v)), all = known.map((x) => x.v), best = low ? Math.min(...all) : Math.max(...all), top = known.find((x) => x.v === best)?.words;
    return [id, new Set(known.map((x) => x.words)).size < 2 ? [] : known.filter((x) => x.words === top).map((x) => x.id)];
  }));
}
