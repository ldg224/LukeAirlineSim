// Small copies of the paintings that other players' aircraft wear when they fly for one of the player's regional brands (sim/regional-brands.js). They go on the player's card, only for the kinds of aircraft in a contract that isn't over, and each is made once.
import { planeOf } from '../plane.js';
import { paintedByOthers } from '../../sim/regional-brands.js';

export function makeBrandArt({ world, load }) {
  const { tries, letters, pictures } = world.regionalBrands.art, made = new Map();
  async function smaller(data) {
    if (made.has(data)) return made.get(data); const img = new Image(); img.src = data; await img.decode(); let found = null;
    for (const [width, quality] of tries) { const canvas = Object.assign(document.createElement('canvas'), { width, height: Math.round((width * img.naturalHeight) / img.naturalWidth) }), c = canvas.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(img, 0, 0, canvas.width, canvas.height); const small = canvas.toDataURL('image/webp', quality); if (small.length <= letters) { found = small; break; } }
    made.set(data, found); return found;
  }
  // The card with the paintings on its brands. A painting that can't be made is left off, and the aircraft is white with the brand's name.
  return async (save, card, day) => {
    const wanted = card.brands ? paintedByOthers(world, save, day) : []; if (!wanted.length) return card; await load('planes'); let left = pictures; const brands = [];
    for (const b of card.brands) {
      const { livery: id } = save.regionalBrands.list.find((x) => x.id === b.id), worn = save.brand.liveries.find((l) => l.id === id), painted = {}, art = {};
      for (const { type } of wanted.filter((x) => x.brand === b.id)) { const drawing = planeOf(world, type)?.id, p = worn?.painted[drawing]; if (!p || painted[drawing] || !left) continue; const picture = await smaller(save.brand.art[p.picture]).catch(() => null); if (!picture) continue; left -= 1; painted[drawing] = { picture: p.picture, dark: p.dark === true, whole: p.whole === true }; art[p.picture] = picture; }
      brands.push(Object.keys(painted).length ? { ...b, livery: { painted, ...(worn.registration && { registration: worn.registration }) }, art } : b);
    }
    return { ...card, brands };
  };
}
