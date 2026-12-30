// Small copies of the player's paintings, for the card other players' games read (sim/players.js): the ones on the airline's own aircraft, and the ones others' aircraft wear when they fly for one of its regional brands (sim/regional-brands.js). Each is made once.
import { drawnAs, planeOf } from '../plane.js';
import { paintedByOthers } from '../../sim/regional-brands.js';
import { wearsToTell } from '../../sim/systems/brand.js';

// Makes a painting small enough to be at most letters long, the best of tries that fits.
function maker(tries) {
  const made = new Map();
  return async (data, letters) => {
    const known = made.get(data); if (known?.letters === letters) return known.found; const img = new Image(); img.src = data; await img.decode(); let found = null;
    for (const [width, quality] of tries) { const canvas = Object.assign(document.createElement('canvas'), { width, height: Math.round((width * img.naturalHeight) / img.naturalWidth) }), c = canvas.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(img, 0, 0, canvas.width, canvas.height); const small = canvas.toDataURL('image/webp', quality); if (small.length <= letters) { found = small; break; } }
    made.set(data, { letters, found }); return found;
  };
}
const short = (p) => ({ picture: p.picture, dark: p.dark === true, whole: p.whole === true }), registered = (l) => (l.registration ? { registration: l.registration } : {});

export function makeCardArt({ world, load }) {
  const forBrands = maker(world.regionalBrands.art.tries), forOwn = maker(world.players.paint.tries);
  // The paintings on the airline's own aircraft, the ones most of them wear first. One that can't be made is left off, and those aircraft are white with the airline's name.
  async function own(save, card) {
    if (!save.brand?.liveries.some((l) => Object.keys(l.painted).length)) return card; await load('planes'); const { pictures, letters, total } = world.players.paint, worn = new Map();
    for (const plane of save.fleet) { const livery = save.brand.liveries.find((l) => l.id === wearsToTell(save, plane)), drawing = planeOf(world, drawnAs(world, plane))?.id, p = livery?.painted[drawing]; if (!p) continue; const key = `${livery.id} ${drawing}`, x = worn.get(key) ?? { livery, drawing, p, aircraft: 0 }; x.aircraft += 1; worn.set(key, x); }
    const list = [...worn.values()].sort((a, b) => b.aircraft - a.aircraft), wanted = [...new Set(list.map((x) => x.p.picture))].slice(0, pictures), each = Math.min(letters, Math.floor(total / Math.max(1, wanted.length))), art = {}, liveries = new Map();
    for (const id of wanted) { const picture = await forOwn(save.brand.art[id], each).catch(() => null); if (picture) art[id] = picture; }
    for (const { livery, drawing, p } of list) if (art[p.picture]) { const l = liveries.get(livery.id) ?? { id: livery.id, painted: {}, ...registered(livery) }; l.painted[drawing] = short(p); liveries.set(livery.id, l); }
    return liveries.size ? { ...card, paint: { liveries: [...liveries.values()], art } } : card;
  }
  // The same on its brands, only for the kinds of aircraft in a contract that isn't over. Without one the aircraft is white with the brand's name.
  async function brands(save, card, day) {
    const wanted = card.brands ? paintedByOthers(world, save, day) : []; if (!wanted.length) return card; await load('planes'); const { letters, pictures } = world.regionalBrands.art, out = []; let left = pictures;
    for (const b of card.brands) {
      const { livery: id } = save.regionalBrands.list.find((x) => x.id === b.id), worn = save.brand.liveries.find((l) => l.id === id), painted = {}, art = {};
      for (const { type } of wanted.filter((x) => x.brand === b.id)) { const drawing = planeOf(world, type)?.id, p = worn?.painted[drawing]; if (!p || painted[drawing] || !left) continue; const picture = await forBrands(save.brand.art[p.picture], letters).catch(() => null); if (!picture) continue; left -= 1; painted[drawing] = short(p); art[p.picture] = picture; }
      out.push(Object.keys(painted).length ? { ...b, livery: { painted, ...registered(worn) }, art } : b);
    }
    return { ...card, brands: out };
  }
  // Whatever goes wrong with a painting, the rest of the card still goes: without it nobody would hear of the airline at all.
  const orWithout = async (make, card) => { try { return await make(card); } catch (error) { console.error(error); return card; } };
  return async (save, card, day) => orWithout((x) => own(save, x), await orWithout((x) => brands(save, x, day), card));
}
