// Choosing seats: how comfortable each one is and why, which aircraft it fits, and how several compare.
import { layoutsFor } from './cabin.js';

const add = (list) => list.reduce((total, n) => total + n, 0), clamp = (n, low, high) => Math.min(high, Math.max(low, n));

// Comfort out of 10 from the seat's own facts, with every part that made it. rules is seatComfort in data/seats.json.
export function seatParts(seat, rules) {
  const kind = rules.kinds[seat.kind], more = Object.entries(rules.extras).filter(([key]) => seat[key]).map(([key, x]) => ({ id: key, name: x.name, value: x.value }));
  return [
    { id: 'kind', name: kind.name, value: kind.start },
    { id: 'width', name: 'Width', value: (seat.cushionWidthM - kind.widthM) * rules.perWidthM },
    { id: 'recline', name: 'Recline', value: seat.reclineM ? Math.min(seat.reclineM, rules.mostReclineM) * rules.perReclineM : 0 },
    ...(seat.bedLengthM ? [{ id: 'bed', name: 'Bed Length', value: (seat.bedLengthM - rules.bedM) * rules.perBedM }] : []),
    ...more,
  ];
}
export const seatComfort = (seat, rules) => clamp(add(seatParts(seat, rules).map((p) => p.value)), rules.min, rules.max);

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
};
// What the player asked to see. Words match the seat, its maker and the airlines that fly it.
export function seatsShown(seats, { classes = null, kind = null, words = '', fits = null, sort = 'simple' }) {
  const parts = words.toLowerCase().split(/\s+/).filter(Boolean), text = (s) => [s.name, s.maker, ...(s.usedBy ?? [])].join(' ').toLowerCase();
  return seats.filter((s) => (!classes || classes.includes(s.id)) && (!kind || s.kind === kind) && parts.every((w) => text(s).includes(w)) && (!fits || fits(s))).sort(SORTS[sort]);
}

// Which of the seats being compared wins each line. Nobody wins a line where they are all the same, and a figure nobody published can't win.
export function winners(seats, lines) {
  return new Map(lines.map(({ id, value, low }) => {
    const known = seats.map((s) => ({ id: s.id, v: value(s) })).filter((x) => Number.isFinite(x.v)), all = known.map((x) => x.v), best = low ? Math.min(...all) : Math.max(...all);
    return [id, new Set(all).size < 2 ? [] : known.filter((x) => x.v === best).map((x) => x.id)];
  }));
}
