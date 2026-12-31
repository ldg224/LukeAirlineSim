// The liveries the airline's aircraft wear. What this can plug into is listed at the top of sim/systems.js.
// save.brand is { liveries, next, fleet, own, art }. fleet is the id the whole fleet wears, or null. own is { aircraft id: livery id } for those that wear something else.
//   liveries  [{ id, name, painted, registration }]. An aircraft with no livery, or of a kind its livery has no painting for, is plain white with its registration.
//   painted   { drawing: { picture, dark, tones, whole } } for each kind of aircraft the player has painted. The pictures are in art, where two liveries can share one. dark says if the registration should be white on it, tones are its colours along the tail and the body, and whole means it is shown just as it was painted. The first ones, from earlier on 27 December 2026, may not be: they go under the plane's windows and shading.
//   ally      the alliance whose livery it is, or left out.
//   registration { show, colour }, or left out for one that shows in whichever colour can be read.
const HEX = /^#[0-9a-f]{6}$/i, PICTURE = /^data:image\/(png|webp);base64,[A-Za-z0-9+/=]+$/, FREIGHTER = '-freighter', has = (list, id) => list.some((x) => x.id === id), maybe = (x, test) => x === undefined || test(x);
// A freighter has a drawing of its own, without cabin windows.
export const freighterDrawing = (type) => `${type}${FREIGHTER}`;
export const isDrawing = (world, id) => has(world.aircraftTypes.types, id) || (id.endsWith(FREIGHTER) && Object.hasOwn(world.freighters.types, id.slice(0, -FREIGHTER.length)));
const paintedOk = (world, mine, [id, p]) => isDrawing(world, id) && Object.hasOwn(mine.art, p.picture) && [true, false, null].includes(p.dark) && Array.isArray(p.tones) && p.tones.length > 0 && p.tones.every((c) => HEX.test(c)) && maybe(p.whole, (x) => typeof x === 'boolean');
const liveryOk = (world, mine, l) => Number.isInteger(l.id) && typeof l.name === 'string' && l.name.length <= world.liveries.most.name
  && maybe(l.painted, (x) => Object.entries(x).every((p) => paintedOk(world, mine, p))) && maybe(l.registration, (r) => typeof r.show === 'boolean' && (r.colour === null || HEX.test(r.colour))) && maybe(l.ally, (x) => typeof x === 'string');
export const isColour = (x) => typeof x === 'string' && HEX.test(x);
export const isPainting = (x, most) => typeof x === 'string' && x.length <= most && PICTURE.test(x);
const artOk = (list, { art, artLetters }) => Object.keys(list).length <= art && Object.values(list).every((x) => isPainting(x, artLetters)), room = (art) => Object.values(art).reduce((n, x) => n + x.length, 0);

// Until 27 December 2026 a livery could be designed in the game, from part colours (paint) and shapes, letters and pictures (pieces). The player chose to be rid of those. A livery that was nothing else goes, and one with paintings keeps only them.
const wasDesign = ({ liveries: { white } }, { painted = {}, pieces, paint }) => !Object.keys(painted).length && Boolean(pieces?.length || Object.values(paint ?? {}).some((c) => c !== white));
export const brand = {
  data: ['liveries'],
  fill(world, save, { liveries = [], next = 1, fleet = null, own = {}, art = {} } = {}) {
    const kept = liveries.filter((l) => !wasDesign(world, l)).map(({ id, name, painted = {}, registration, ally }) => ({ id, name, painted, ...(registration && { registration }), ...(ally && { ally }) }));
    return { liveries: kept, next, fleet: has(kept, fleet) ? fleet : null, own: Object.fromEntries(Object.entries(own).filter(([, id]) => has(kept, id))), art };
  },
  usable: (world, mine) => { const { most } = world.liveries, { liveries, own, fleet, art } = { liveries: [], own: {}, fleet: null, art: {}, ...mine }, known = (id) => has(liveries, id);
    return artOk(art, most) && room(art) <= most.artAll && Array.isArray(liveries) && liveries.length <= most.liveries && liveries.every((l) => liveryOk(world, { art }, l)) && (fleet === null || known(fleet)) && Object.values(own).every(known); },
  changed(world, save, { kind, aircraft }) { if (kind === 'aircraft-left' && save.brand) delete save.brand.own[aircraft.id]; },
};

export const liveryOf = ({ brand: mine }, aircraft) => mine?.liveries.find((l) => l.id === (mine.own[aircraft] ?? mine.fleet)) ?? null;
// What others are told an aircraft wears: the number of one of the player's liveries, the airline whose old paint it is still in, or nothing for plain white.
export const wearsToTell = (save, p) => (p.wears === undefined ? liveryOf(save, p.id)?.id : p.wears === 'you' ? p.wearsDesign : p.wears) ?? undefined;
// The alliance the player is in, and how many aircraft wear a painted livery marked as its own: { group, aircraft }, or null.
export function alliedOn(save) { const group = save.alliance?.members?.find((m) => m.airline === save.alliance.me && m.state === 'member')?.group, its = new Set(save.brand?.liveries.filter((l) => l.ally === group && Object.keys(l.painted).length).map((l) => l.id)); return group ? { group, aircraft: save.fleet.filter((p) => its.has(wearsToTell(save, p))).length } : null; }
// Which of the player's aircraft wear a livery.
export const wearing = (save, id) => save.fleet.filter((a) => liveryOf(save, a.id)?.id === id);
const tidy = (mine) => { const used = mine.liveries.flatMap((l) => Object.values(l.painted).map((p) => p.picture)); mine.art = Object.fromEntries(Object.entries(mine.art).filter(([id]) => used.includes(id))); };
const nameProblem = ({ liveries: { most } }, mine, name, own) => (!name || name.length > most.name ? { problem: { kind: 'name' } } : mine.liveries.some((l) => l !== own && l.name.toLowerCase() === name.toLowerCase()) ? { problem: { kind: 'taken' } } : null);
const freeName = ({ liveries: { most } }, mine, name) => { for (let n = 1; ; n++) { const x = `${name.slice(0, most.name - ` ${n}`.length)} ${n}`; if (!mine.liveries.some((l) => l.name.toLowerCase() === x.toLowerCase())) return x; } };
// A new livery, with nothing painted yet or a copy of another. The airline's first one goes on the whole fleet.
export function addLivery(world, mine, name, from = null) {
  const { most } = world.liveries, old = mine.liveries.find((l) => l.id === from); if (mine.liveries.length >= most.liveries) return { problem: { kind: 'full' } };
  const id = mine.next++; mine.liveries.push({ painted: {}, ...structuredClone(old), id, name: freeName(world, mine, name) }); mine.fleet ??= id; return { id };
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
// Puts a livery on the whole fleet, new aircraft included, or on one aircraft. One aircraft given the fleet's own id, or null when the fleet has none, goes back to whatever the fleet wears.
export function wear(mine, id, aircraft = null) {
  if (aircraft !== null && id === mine.fleet) { delete mine.own[aircraft]; return {}; } if (!has(mine.liveries, id)) return { problem: { kind: 'gone' } };
  if (aircraft === null) { mine.fleet = id; mine.own = {}; } else mine.own[aircraft] = id; return {};
}
// The colour that stands for the airline on maps and in lists. A logo has already given one (sim/airline-colour.js). Without a logo it is the first strong one on the fleet's paintings, looking at the tail before the body. Without one it stays as it was.
const strength = (hex) => { const parts = hex.match(/[0-9a-f]{2}/gi).map((x) => Number(`0x${x}`)); return Math.max(...parts) - Math.min(...parts); };
export function colourFrom({ liveries: rules, founding }, { airline, brand: mine }) { if (airline.logo && airline.colour !== founding.colour) return airline.colour; const worn = mine.liveries.find((l) => l.id === mine.fleet); return Object.values(worn?.painted ?? {}).flatMap((p) => p.tones).find((c) => strength(c) >= rules.colourLeast) ?? airline.colour; }
