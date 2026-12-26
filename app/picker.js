// Search boxes: one finds an airport when starting out, the one in the top bar finds anything in the game.
import { esc, icon, placeName } from './dom.js';
import { offersLeft } from '../sim/fleet.js';

// Plain letters and numbers with single spaces, so accents, apostrophes and brackets never get in the way.
const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\p{M}'\u2018\u2019\u02bb]/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Every word typed has to begin a word in the text, so "sin" finds Singapore but not business.
const matches = (text, q) => { const words = ` ${plain(text)}`; return q.split(' ').every((w) => words.includes(` ${w}`)); };

export function searchAirports({ airports, region, settings }, text) {
  const q = plain(text);
  if (!q) return [];
  const sizes = ['large', 'medium', 'small'];
  // The best matches first: its code, then its city, then a city that starts the same way.
  const tests = [(a) => plain(a.iata) === q || plain(a.icao) === q, (a) => plain(a.city) === q, (a) => plain(a.city).startsWith(q)], rank = (a) => { const at = tests.findIndex((test) => test(a)); return at < 0 ? tests.length : at; };
  return airports.filter((a) => matches(`${a.iata} ${a.icao ?? ''} ${a.city} ${a.name} ${region.countries[a.country]}`, q))
    .sort((a, b) => rank(a) - rank(b) || sizes.indexOf(a.size) - sizes.indexOf(b.size) || placeName(a).localeCompare(placeName(b))).slice(0, settings.ui.searchResults)
    .map((a) => ({ value: a, code: a.iata, title: placeName(a), note: `${a.name}, ${region.countries[a.country]}`, go: `#map/${a.iata}` }));
}

// The player's own aircraft and cabins first, then aircraft for lease, then the best airport, the routes and the other airports.
export function searchAll(world, save, text) {
  const q = plain(text);
  if (!q) return [];
  const offer = (id) => world.leases.offers.find((o) => o.id === id), [best = [], ...airports] = searchAirports(world, text), fits = (x) => matches(`${x.title} ${x.note}`, q);
  const routes = save.routes.map((r) => ({ mark: 'route', title: r.ends.map((iata) => placeName(world.airports.find((a) => a.iata === iata))).join(' to '), note: `Your route, ${r.ends.join(' to ')}`, go: `#routes/${r.ends.join('-')}` }));
  return [
    ...save.fleet.map((a) => ({ mark: 'plane', title: a.registration, note: `Your ${offer(a.offer).name}`, go: `#aircraft/${a.id}` })),
    ...save.cabins.map((c) => ({ mark: 'armchair', title: c.name, note: 'Your cabin design', go: `#cabins/${c.id}` })),
    ...(save.service?.profiles ?? []).map((p) => ({ mark: 'utensils', title: p.name, note: 'Your service profile', go: `#service/${p.id}` })),
    ...offersLeft(save, world.leases).map((o) => ({ mark: 'plane', title: o.name, note: 'Aircraft for lease', go: `#aircraft/${o.id}` })),
  ].filter(fits).concat(best, routes.filter(fits), airports).slice(0, world.settings.ui.searchResults);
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
  // Pressing keeps the keyboard in the box, and only a full tap or click picks, so a finger can scroll the list.
  list.addEventListener('mousedown', (e) => e.preventDefault());
  list.addEventListener('click', (e) => pick(results[Number(e.target.closest('[data-i]')?.dataset.i ?? -1)]));
}
