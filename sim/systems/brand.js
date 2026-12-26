// How the airline looks: its colours, the lettering of its name, its logo, and the liveries its aircraft wear. What this can plug into is listed at the top of sim/systems.js.
// save.brand is { second, third, lettering, mark, liveries, next, fleet, own, pictures, art, kits }. The main colour and the finished logo sit with the name in save.airline, because every list of airlines shows them.
//   mark      { symbol, colour, back, backColour } if the logo was made in the game, so it can be changed later.
//   liveries  [{ id, name, paint: { body, belly, fin, engine, tips }, pieces }]. fleet is the id the whole fleet wears, or null. own is { aircraft id: livery id } for those that wear something else.
//   pieces    from back to front: { kind: 'name', 'logo', 'pattern' or 'picture', on, x, y, size, turn, colour }, and shape or picture for the last two. A colour is main, second, third or one of its own.
//   painted   on a livery, { type: { picture, dark, tones } } for types that wear a picture the player painted in another program instead. The pictures are in art.
//   kits      whole looks to swap between: [{ id, name, main, second, third, lettering, mark, logo, livery }].
const HEX = /^#[0-9a-f]{6}$/i, PICTURE = /^data:image\/(png|webp);base64,[A-Za-z0-9+/=]+$/, KINDS = ['name', 'logo', 'pattern', 'picture'], has = (list, id) => list.some((x) => x.id === id);
const colourOk = (world, x) => has(world.liveries.colours, x) || (typeof x === 'string' && HEX.test(x)), within = (x, [least, most]) => Number.isFinite(x) && x >= least && x <= most;
const pieceOk = (world, mine, p) => KINDS.includes(p.kind) && p.on in world.liveries.places && Object.entries(world.liveries.limits).every(([key, limits]) => within(p[key], limits)) && colourOk(world, p.colour)
  && (p.kind !== 'pattern' || has(world.liveries.patterns, p.shape) || has(world.liveries.symbols, p.shape)) && (p.kind !== 'picture' || Object.hasOwn(mine.pictures, p.picture));
const looksOk = (world, mine, { paint, pieces, painted }) => world.liveries.parts.every(({ id }) => colourOk(world, paint?.[id])) && Array.isArray(pieces) && pieces.length <= world.liveries.most.pieces && pieces.every((p) => pieceOk(world, mine, p))
  && (painted === undefined || Object.entries(painted).every(([type, p]) => has(world.aircraftTypes.types, type) && Object.hasOwn(mine.art, p.picture) && [true, false, null].includes(p.dark) && Array.isArray(p.tones) && p.tones.length > 0 && p.tones.every((c) => HEX.test(c))));
const markOk = ({ liveries: rules }, { symbol, back, colour, backColour }) => (symbol === rules.letterSymbol.id || has(rules.symbols, symbol)) && has(rules.backs, back) && [colour, backColour].every((c) => colourOk({ liveries: rules }, c));
const picturesOk = (list, most, letters) => Object.keys(list).length <= most && Object.values(list).every((x) => typeof x === 'string' && x.length <= letters && PICTURE.test(x)), named = (x, most) => Number.isInteger(x.id) && typeof x.name === 'string' && x.name.length <= most.name;
const kitOk = (world, k) => named(k, world.liveries.most) && [k.main, k.second, k.third].every((c) => HEX.test(c)) && has(world.liveries.letterings, k.lettering) && (!k.mark || markOk(world, k.mark)) && (k.logo === undefined || (k.logo.length <= world.airlineRules.logoMost && PICTURE.test(k.logo))) && (k.livery === null || Number.isInteger(k.livery));

export const brand = {
  data: ['liveries'],
  fill(world, save, mine) { const start = Object.fromEntries(world.liveries.colours.filter((c) => c.start).map((c) => [c.id, c.start])); return { ...start, lettering: world.liveries.letterings[0].id, mark: null, liveries: [], next: 1, fleet: null, own: {}, pictures: {}, art: {}, kits: [], ...mine }; },
  usable: (world, mine) => { const { most, letterings } = world.liveries, { liveries, own, fleet, pictures, mark, art, kits } = { liveries: [], own: {}, fleet: null, pictures: {}, mark: null, art: {}, kits: [], ...mine }, known = (id) => has(liveries, id);
    return [mine.second, mine.third].every((c) => c === undefined || HEX.test(c)) && (mine.lettering === undefined || has(letterings, mine.lettering)) && (!mark || markOk(world, mark)) && picturesOk(pictures, most.pictures, most.pictureLetters) && picturesOk(art, most.art, most.artLetters) && Array.isArray(kits) && kits.length <= most.kits && kits.every((k) => kitOk(world, k))
      && Array.isArray(liveries) && liveries.length <= most.liveries && liveries.every((l) => named(l, most) && looksOk(world, { pictures, art }, l)) && (fleet === null || known(fleet)) && Object.values(own).every(known); },
  changed(world, save, { kind, aircraft }) { if (kind === 'aircraft-left' && save.brand) delete save.brand.own[aircraft.id]; },
};

export const coloursOf = ({ airline, brand: mine }) => ({ main: airline.colour, second: mine.second, third: mine.third });
export const liveryOf = ({ brand: mine }, aircraft) => (mine ? mine.liveries.find((l) => l.id === (mine.own[aircraft] ?? mine.fleet)) ?? null : null);
// Which of the player's aircraft wear a livery.
export const wearing = (save, id) => save.fleet.filter((a) => liveryOf(save, a.id)?.id === id);
// Saves a design, over an old one or as a new one. The airline's first livery goes on the whole fleet. Pictures nothing uses any more are thrown away.
export function saveLivery(world, mine, { id, name, paint, pieces, painted = {} }, { pictures = {}, art = {} } = {}) {
  const { most } = world.liveries, called = name.trim(), old = mine.liveries.find((l) => l.id === id), design = structuredClone({ paint, pieces, painted }); mine.pictures = { ...mine.pictures, ...pictures }; mine.art = { ...mine.art, ...art };
  if (!called || called.length > most.name) return { problem: { kind: 'name' } };
  if (mine.liveries.some((l) => l !== old && l.name.toLowerCase() === called.toLowerCase())) return { problem: { kind: 'taken' } };
  if (!old && mine.liveries.length >= most.liveries) return { problem: { kind: 'full' } };
  if (!looksOk(world, mine, design)) return { problem: { kind: 'design' } };
  const kept = old ? Object.assign(old, { name: called, ...design }) : { id: mine.next++, name: called, ...design }; if (!old) mine.liveries.push(kept); mine.fleet ??= kept.id; tidy(mine);
  if (Object.keys(mine.pictures).length > most.pictures) return { problem: { kind: 'pictures' } };
  if (Object.keys(mine.art).length > most.art) return { problem: { kind: 'art' } };
  return { id: kept.id };
}
const only = (list, used) => Object.fromEntries(Object.entries(list).filter(([id]) => used.includes(id)));
const tidy = (mine) => { mine.pictures = only(mine.pictures, mine.liveries.flatMap((l) => l.pieces.map((p) => p.picture))); mine.art = only(mine.art, mine.liveries.flatMap((l) => Object.values(l.painted ?? {}).map((p) => p.picture))); };
export function dropLivery(mine, id) {
  mine.liveries = mine.liveries.filter((l) => l.id !== id); mine.own = Object.fromEntries(Object.entries(mine.own).filter(([, l]) => l !== id)); if (mine.fleet === id) mine.fleet = mine.liveries[0]?.id ?? null; tidy(mine);
}
// Puts a livery on the whole fleet, new aircraft included, or on one aircraft.
export function wear(mine, id, aircraft = null) {
  if (!has(mine.liveries, id)) return { problem: { kind: 'gone' } };
  if (aircraft === null) { mine.fleet = id; mine.own = {}; } else if (id === mine.fleet) delete mine.own[aircraft]; else mine.own[aircraft] = id; return {};
}

// A kit is the whole look as it is now: colours, lettering, logo and the fleet's livery. A logo made in the game is made again from its mark, so only the player's own picture is kept.
export function saveKit(world, mine, airline, name) {
  const { most } = world.liveries, called = name.trim(); if (!called || called.length > most.name) return { problem: { kind: 'name' } };
  if (mine.kits.some((k) => k.name.toLowerCase() === called.toLowerCase())) return { problem: { kind: 'taken' } }; if (mine.kits.length >= most.kits) return { problem: { kind: 'full' } };
  mine.kits.push({ id: mine.next++, name: called, main: airline.colour, second: mine.second, third: mine.third, lettering: mine.lettering, mark: structuredClone(mine.mark), ...(airline.logo && !mine.mark ? { logo: airline.logo } : {}), livery: mine.fleet }); return {};
}
// Puts a kit on. Aircraft with a livery of their own keep it, and a kit whose livery has been deleted leaves the fleet as it is.
export function useKit(mine, airline, id) {
  const { main, second, third, lettering, mark, logo, livery } = mine.kits.find((k) => k.id === id); airline.colour = main; Object.assign(mine, { second, third, lettering, mark: structuredClone(mark) });
  if (logo) airline.logo = logo; else delete airline.logo; if (has(mine.liveries, livery)) mine.fleet = livery;
}
export const wearsKit = ({ airline, brand: mine }, k) => k.main === airline.colour && ['second', 'third', 'lettering'].every((key) => k[key] === mine[key]) && ['symbol', 'back', 'colour', 'backColour'].every((key) => k.mark?.[key] === mine.mark?.[key]) && (Boolean(mine.mark) || k.logo === airline.logo) && (k.livery === mine.fleet || !has(mine.liveries, k.livery));
