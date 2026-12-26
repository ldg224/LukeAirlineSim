// The liveries the airline's aircraft wear. What this can plug into is listed at the top of sim/systems.js.
// save.brand is { liveries, next, fleet, own, pictures, art }. fleet is the id the whole fleet wears, or null. own is { aircraft id: livery id } for those that wear something else.
//   liveries  [{ id, name, painted, paint, pieces, registration }]. An aircraft with no livery is plain white with its registration.
//   painted   { drawing: { picture, dark, tones, whole } } for each kind of aircraft the player has painted. The pictures are in art, where two liveries can share one. dark says if the registration should be white on it, tones are its colours along the tail and the body, and whole means it is shown just as it was painted. The first ones, from earlier on 27 December 2026, may not be: they go under the plane's windows and shading.
//   registration { show, colour }, or left out for one that shows in whichever colour can be read.
//   paint and pieces are what a kind that isn't painted wears: plain white, or a design made in the game before 27 December 2026. Such a design also has lettering and symbol, and may use pictures.
const HEX = /^#[0-9a-f]{6}$/i, PICTURE = /^data:image\/(png|webp);base64,[A-Za-z0-9+/=]+$/, KINDS = ['name', 'logo', 'pattern', 'picture'], FREIGHTER = '-freighter', has = (list, id) => list.some((x) => x.id === id), maybe = (x, test) => x === undefined || test(x);
// The old designs could call a colour main, second or third.
const NAMES = ['main', 'second', 'third'], colourOk = (x) => NAMES.includes(x) || (typeof x === 'string' && HEX.test(x)), within = (x, [least, most]) => Number.isFinite(x) && x >= least && x <= most;
const symbolOk = ({ liveries: rules }, x) => x === rules.letterSymbol.id || has(rules.symbols, x), letteringOk = ({ liveries: rules }, x) => has(rules.letterings, x);
const pieceOk = ({ liveries: rules }, mine, p) => KINDS.includes(p.kind) && rules.places.includes(p.on) && Object.entries(rules.limits).every(([key, limits]) => within(p[key], limits)) && colourOk(p.colour)
  && (p.kind !== 'pattern' || has(rules.patterns, p.shape) || has(rules.symbols, p.shape)) && (p.kind !== 'picture' || Object.hasOwn(mine.pictures, p.picture));
// A freighter has a drawing of its own, without cabin windows.
export const freighterDrawing = (type) => `${type}${FREIGHTER}`;
const drawn = (world, id) => has(world.aircraftTypes.types, id) || (id.endsWith(FREIGHTER) && Object.hasOwn(world.freighters.types, id.slice(0, -FREIGHTER.length)));
const paintedOk = (world, mine, [id, p]) => drawn(world, id) && Object.hasOwn(mine.art, p.picture) && [true, false, null].includes(p.dark) && Array.isArray(p.tones) && p.tones.length > 0 && p.tones.every((c) => HEX.test(c)) && maybe(p.whole, (x) => typeof x === 'boolean');
const liveryOk = (world, mine, l) => Number.isInteger(l.id) && typeof l.name === 'string' && l.name.length <= world.liveries.most.name && world.liveries.parts.every((id) => colourOk(l.paint?.[id])) && Array.isArray(l.pieces) && l.pieces.length <= world.liveries.most.pieces && l.pieces.every((p) => pieceOk(world, mine, p))
  && maybe(l.painted, (x) => Object.entries(x).every((p) => paintedOk(world, mine, p))) && maybe(l.registration, (r) => typeof r.show === 'boolean' && (r.colour === null || HEX.test(r.colour))) && maybe(l.lettering, (x) => letteringOk(world, x)) && maybe(l.symbol, (x) => symbolOk(world, x));
const picturesOk = (list, most, letters) => Object.keys(list).length <= most && Object.values(list).every((x) => typeof x === 'string' && x.length <= letters && PICTURE.test(x)), room = (art) => Object.values(art).reduce((n, x) => n + x.length, 0);

// The airline used to have three colours, a lettering and a logo of its own making, and every livery changed with them. Each livery now keeps the ones it was wearing.
function settle(l, colours, lettering, symbol) {
  const as = (c) => (Object.hasOwn(colours, c) ? colours[c] : c), kept = { ...l, painted: l.painted ?? {}, paint: Object.fromEntries(Object.entries(l.paint).map(([part, c]) => [part, as(c)])), pieces: l.pieces.map((p) => ({ ...p, colour: as(p.colour) })) };
  if (kept.pieces.length) { kept.lettering ??= lettering; if (symbol) kept.symbol ??= symbol; } return kept;
}
export const brand = {
  data: ['liveries'],
  fill(world, save, mine = {}) {
    const { liveries = [], next = 1, fleet = null, own = {}, pictures = {}, art = {}, lettering = world.liveries.letterings[0].id, mark } = mine, colours = { main: save.airline.colour, ...world.liveries.colours, ...(mine.second && { second: mine.second }), ...(mine.third && { third: mine.third }) };
    return { liveries: liveries.map((l) => settle(l, colours, lettering, mark?.symbol)), next, fleet, own, pictures, art };
  },
  usable: (world, mine) => { const { most } = world.liveries, { liveries, own, fleet, pictures, art } = { liveries: [], own: {}, fleet: null, pictures: {}, art: {}, ...mine }, known = (id) => has(liveries, id);
    return [mine.second, mine.third].every((c) => maybe(c, (x) => HEX.test(x))) && maybe(mine.lettering, (x) => letteringOk(world, x)) && (!mine.mark || symbolOk(world, mine.mark.symbol)) && picturesOk(pictures, most.pictures, most.pictureLetters) && picturesOk(art, most.art, most.artLetters) && room(art) <= most.artAll
      && Array.isArray(liveries) && liveries.length <= most.liveries && liveries.every((l) => liveryOk(world, { pictures, art }, l)) && (fleet === null || known(fleet)) && Object.values(own).every(known); },
  changed(world, save, { kind, aircraft }) { if (kind === 'aircraft-left' && save.brand) delete save.brand.own[aircraft.id]; },
};

export const liveryOf = ({ brand: mine }, aircraft) => mine?.liveries.find((l) => l.id === (mine.own[aircraft] ?? mine.fleet)) ?? null;
// Which of the player's aircraft wear a livery.
export const wearing = (save, id) => save.fleet.filter((a) => liveryOf(save, a.id)?.id === id);
// A livery nothing has been painted for yet.
export const plainLivery = ({ liveries: rules }) => ({ painted: {}, paint: Object.fromEntries(rules.parts.map((id) => [id, rules.white])), pieces: [] });

const used = (list, ids) => Object.fromEntries(Object.entries(list).filter(([id]) => ids.includes(id)));
const tidy = (mine) => { mine.pictures = used(mine.pictures, mine.liveries.flatMap((l) => l.pieces.map((p) => p.picture))); mine.art = used(mine.art, mine.liveries.flatMap((l) => Object.values(l.painted).map((p) => p.picture))); };
const nameProblem = ({ liveries: { most } }, mine, name, own) => (!name || name.length > most.name ? { problem: { kind: 'name' } } : mine.liveries.some((l) => l !== own && l.name.toLowerCase() === name.toLowerCase()) ? { problem: { kind: 'taken' } } : null);
const freeName = ({ liveries: { most } }, mine, name) => { for (let n = 1; ; n++) { const x = `${name.slice(0, most.name - ` ${n}`.length)} ${n}`; if (!mine.liveries.some((l) => l.name.toLowerCase() === x.toLowerCase())) return x; } };
// A new livery, all white or a copy of another. The airline's first one goes on the whole fleet.
export function addLivery(world, mine, name, from = null) {
  const { most } = world.liveries, old = mine.liveries.find((l) => l.id === from); if (mine.liveries.length >= most.liveries) return { problem: { kind: 'full' } };
  const id = mine.next++; mine.liveries.push({ ...structuredClone(old ?? plainLivery(world)), id, name: freeName(world, mine, name) }); mine.fleet ??= id; return { id };
}
export function nameLivery(world, mine, id, name) { const l = mine.liveries.find((x) => x.id === id), called = name.trim(), wrong = nameProblem(world, mine, called, l); if (wrong) return wrong; l.name = called; return {}; }
// Puts a painting on one kind of aircraft in a livery, in place of any it had, and shows it just as it was painted.
export function paintPlane(world, mine, id, drawing, { data, ...facts }) {
  const { most } = world.liveries, l = mine.liveries.find((x) => x.id === id), picture = `a${Math.max(0, ...Object.keys(mine.art).map((x) => Number(x.slice(1)))) + 1}`;
  mine.art = { ...mine.art, [picture]: data }; l.painted = { ...l.painted, [drawing]: { picture, ...facts, whole: true } }; tidy(mine);
  if (!liveryOk(world, mine, l)) return { problem: { kind: 'design' } }; return Object.keys(mine.art).length > most.art || room(mine.art) > most.artAll ? { problem: { kind: 'art' } } : {};
}
export function cleanPlane(mine, id, drawing) { const l = mine.liveries.find((x) => x.id === id), { [drawing]: gone, ...rest } = l.painted; l.painted = rest; tidy(mine); }
export function dropLivery(mine, id) {
  mine.liveries = mine.liveries.filter((l) => l.id !== id); mine.own = Object.fromEntries(Object.entries(mine.own).filter(([, l]) => l !== id)); if (mine.fleet === id) mine.fleet = mine.liveries[0]?.id ?? null; tidy(mine);
}
// Puts a livery on the whole fleet, new aircraft included, or on one aircraft.
export function wear(mine, id, aircraft = null) {
  if (!has(mine.liveries, id)) return { problem: { kind: 'gone' } };
  if (aircraft === null) { mine.fleet = id; mine.own = {}; } else if (id === mine.fleet) delete mine.own[aircraft]; else mine.own[aircraft] = id; return {};
}
// The colour that stands for the airline in lists: the first strong one on the fleet's paintings, looking at the tail before the body. Without one it stays as it was.
const strength = (hex) => { const parts = hex.match(/[0-9a-f]{2}/gi).map((x) => Number(`0x${x}`)); return Math.max(...parts) - Math.min(...parts); };
export function colourFrom({ liveries: rules }, { airline, brand: mine }) { const worn = mine.liveries.find((l) => l.id === mine.fleet); return Object.values(worn?.painted ?? {}).flatMap((p) => p.tones).find((c) => strength(c) >= rules.colourLeast) ?? airline.colour; }
