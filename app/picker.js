// A search box for airports, used when founding and in the top bar.
import { esc, placeName } from './dom.js';

const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function searchAirports({ airports, region }, text, limit) {
  const q = plain(text.trim());
  if (!q) return [];
  const sizes = ['large', 'medium', 'small'];
  const exact = (a) => plain(a.iata) === q || plain(a.icao) === q;
  const rank = (a) => (exact(a) ? 0 : plain(a.city).startsWith(q) ? 1 : 2);
  return airports.filter((a) => exact(a) || plain(`${a.city} ${a.name} ${region.countries[a.country]}`).includes(q))
    .sort((a, b) => rank(a) - rank(b) || sizes.indexOf(a.size) - sizes.indexOf(b.size) || placeName(a).localeCompare(placeName(b))).slice(0, limit);
}

export function bindPicker(box, list, world, { onPick, onType = () => {} }) {
  let results = [], active = -1;
  const close = () => { list.hidden = true; box.setAttribute('aria-expanded', 'false'); box.removeAttribute('aria-activedescendant'); };
  const show = () => {
    if (!box.value.trim()) { close(); return; }
    list.innerHTML = results.map((a, i) => `<li role="option" id="${list.id}-${i}" data-i="${i}" aria-selected="${i === active}"><span class="chip">${esc(a.iata)}</span><span><b>${esc(placeName(a))}</b><small>${esc(a.name)}, ${esc(world.region.countries[a.country])}</small></span></li>`).join('') || '<li class="none">No airport matches. Try a city or a 3-letter code.</li>';
    list.hidden = false; box.setAttribute('aria-expanded', 'true');
    if (active >= 0) { box.setAttribute('aria-activedescendant', `${list.id}-${active}`); list.children[active].scrollIntoView({ block: 'nearest' }); }
  };
  const pick = (a) => { if (!a) return; results = []; active = -1; close(); onPick(a); };
  box.addEventListener('input', () => { onType(); results = searchAirports(world, box.value, world.settings.ui.searchResults); active = results.length ? 0 : -1; show(); });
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
