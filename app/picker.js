// Search boxes: one finds an airport when starting out, the one in the top bar finds anything in the game.
import { esc, icon, placeName } from './dom.js';
import { offersLeft } from '../sim/fleet.js';

const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function searchAirports({ airports, region, settings }, text) {
  const q = plain(text.trim());
  if (!q) return [];
  const sizes = ['large', 'medium', 'small'];
  const exact = (a) => plain(a.iata) === q || plain(a.icao) === q;
  const rank = (a) => (exact(a) ? 0 : plain(a.city).startsWith(q) ? 1 : 2);
  return airports.filter((a) => exact(a) || plain(`${a.city} ${a.name} ${region.countries[a.country]}`).includes(q))
    .sort((a, b) => rank(a) - rank(b) || sizes.indexOf(a.size) - sizes.indexOf(b.size) || placeName(a).localeCompare(placeName(b))).slice(0, settings.ui.searchResults)
    .map((a) => ({ value: a, code: a.iata, title: placeName(a), note: `${a.name}, ${region.countries[a.country]}`, go: `#map/${a.iata}` }));
}

// The player's own aircraft and cabins first, then aircraft for lease, then airports.
export function searchAll(world, save, text) {
  const q = plain(text.trim());
  if (!q) return [];
  const offer = (id) => world.leases.offers.find((o) => o.id === id), has = (words) => plain(words).includes(q);
  return [
    ...save.fleet.map((a) => ({ mark: 'plane', title: a.registration, note: `Your ${offer(a.offer).name}`, go: `#aircraft/${a.id}` })),
    ...save.cabins.map((c) => ({ mark: 'armchair', title: c.name, note: 'Your cabin design', go: `#cabins/${c.id}` })),
    ...offersLeft(save, world.leases).map((o) => ({ mark: 'plane', title: o.name, note: 'Aircraft for lease', go: `#aircraft/${o.id}` })),
  ].filter((x) => has(`${x.title} ${x.note}`)).concat(searchAirports(world, text)).slice(0, world.settings.ui.searchResults);
}

export function bindPicker(box, list, { find, nothing, onPick, onType = () => {} }) {
  let results = [], active = -1;
  const close = () => { list.hidden = true; box.setAttribute('aria-expanded', 'false'); box.removeAttribute('aria-activedescendant'); };
  const show = () => {
    if (!box.value.trim()) { close(); return; }
    list.innerHTML = results.map((x, i) => `<li role="option" id="${list.id}-${i}" data-i="${i}" aria-selected="${i === active}"><span class="chip">${x.code ? esc(x.code) : icon(x.mark)}</span><span><b>${esc(x.title)}</b><small>${esc(x.note)}</small></span></li>`).join('') || `<li class="none">${esc(nothing)}</li>`;
    list.hidden = false; box.setAttribute('aria-expanded', 'true');
    if (active >= 0) { box.setAttribute('aria-activedescendant', `${list.id}-${active}`); list.children[active].scrollIntoView({ block: 'nearest' }); }
  };
  const pick = (x) => { if (!x) return; results = []; active = -1; close(); onPick(x); };
  box.addEventListener('input', () => { onType(); results = find(box.value); active = results.length ? 0 : -1; show(); });
  box.addEventListener('focus', () => { if (results.length) show(); });
  box.addEventListener('blur', close);
  box.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step && results.length) { e.preventDefault(); active = (active + step + results.length) % results.length; show(); }
    else if (e.key === 'Enter' && results.length) { e.preventDefault(); pick(results[active]); }
    else if (e.key === 'Escape') close();
  });
  list.addEventListener('pointerdown', (e) => { e.preventDefault(); pick(results[Number(e.target.closest('[data-i]')?.dataset.i ?? -1)]); });
}
