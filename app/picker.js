// Search boxes: one finds an airport when starting out, the one in the top bar finds anything in the game.
import { esc, icon, placeName } from './dom.js';
import { hasAlliances } from '../sim/alliances.js';
import { typesNow } from '../sim/aircraft-market.js';
import { openRoutes } from '../sim/open-routes.js';
import { listingOf, typeFacts } from '../sim/fleet.js';

// Plain letters and numbers with single spaces, so accents, apostrophes and brackets never get in the way.
const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\p{M}'\u2018\u2019\u02bb]/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Every word typed has to begin a word in the text, so "sin" finds Singapore but not business.
const matches = (text, q) => { const words = ` ${plain(text)}`; return q.split(' ').every((w) => words.includes(` ${w}`)); };

function airportsLike({ airports, region }, text) {
  const q = plain(text);
  if (!q) return [];
  const sizes = ['large', 'medium', 'small'];
  // The best matches first: its code, then its city, then a city that starts the same way.
  const tests = [(a) => plain(a.iata) === q || plain(a.icao) === q, (a) => plain(a.city) === q, (a) => plain(a.city).startsWith(q)], rank = (a) => { const at = tests.findIndex((test) => test(a)); return at < 0 ? tests.length : at; };
  return airports.filter((a) => matches(`${a.iata} ${a.icao ?? ''} ${a.city} ${a.name} ${region.countries[a.country]}`, q))
    .sort((a, b) => rank(a) - rank(b) || sizes.indexOf(a.size) - sizes.indexOf(b.size) || placeName(a).localeCompare(placeName(b)))
    .map((a) => ({ value: a, code: a.iata, title: placeName(a), note: `${a.name}, ${region.countries[a.country]}`, go: `#map/${a.iata}` }));
}
export const searchAirports = (world, text) => airportsLike(world, text).slice(0, world.settings.ui.searchResults);

// Every page in the menu, with the folders it sits in. The folder's icon stands for the page.
const pagesWithin = (items, inside = [], mark = null) => items.flatMap((x) => (x.holds || x.tabs ? pagesWithin(x.holds ?? x.tabs.filter((t) => !t.hidden), [...inside, x.name], x.icon ?? mark) : [{ mark: x.icon ?? mark, title: x.title ?? x.name, note: inside.length ? `Page in ${inside.join(', ')}` : 'Page', words: [x.name, ...inside].join(' '), go: `#${x.page}` }]));

// A registration can be typed with its dash or without.
const joined = (registration) => plain(registration).replaceAll(' ', '');
// The aircraft of every other real player, by registration. Whose each is and its type are said, and aren't searched, so an airline's name doesn't bring up its whole fleet.
const theirAircraft = (world, save) => Object.entries(save.living?.airlines ?? {}).filter(([, x]) => x.face?.player).flatMap(([id, x]) => [...x.planes, ...(x.freight ?? [])].map((p) => ({ mark: 'plane', title: p.registration, joined: joined(p.registration), words: '', note: `${typeFacts(world, p.type).name}, ${x.face.name}`, go: `#airlines/${id}/aircraft/${encodeURIComponent(p.registration)}` })));

// Everything in the game that matches, in groups. The group holding the best match comes first, and each says how many there are.
export function searchAll(world, save, text) {
  const q = plain(text), { searchResults, searchEach } = world.settings.ui;
  if (!q) return [];
  const portOf = (iata) => world.airports.find((a) => a.iata === iata), fits = (x) => matches(`${x.code ?? ''} ${x.title} ${x.words ?? x.note} ${x.joined ?? ''}`, q);
  // How well something matches: its whole name or code, the start of its name, a word in its name, or only its small print.
  const tests = [(x) => plain(x.title) === q || plain(x.code) === q || x.joined === q, (x) => plain(x.title).startsWith(q) || x.joined?.startsWith(q), (x) => matches(x.title, q), () => true], rank = (x) => tests.findIndex((test) => test(x)), sorted = (list) => list.filter(fits).sort((a, b) => rank(a) - rank(b));
  const groups = [
    ['Your Airline', sorted([
      ...save.fleet.map((a) => ({ mark: 'plane', title: a.registration, joined: joined(a.registration), note: `Your ${listingOf(world, a).name}`, go: `#aircraft/${a.id}` })),
      ...save.cabins.map((c) => ({ mark: 'armchair', title: c.name, note: 'Your cabin design', go: `#cabins/${c.id}` })),
      ...(save.service?.profiles ?? []).map((p) => ({ mark: 'utensils', title: p.name, note: 'Your service profile', go: `#service/${p.id}` })),
      ...openRoutes(save).map((r) => ({ mark: 'route', title: r.ends.map((iata) => placeName(portOf(iata))).join(' to '), note: `Your route, ${r.ends.join(' to ')}`, go: `#routes/${r.ends.join('-')}` }))])],
    ['Pages', sorted(pagesWithin(world.menu))],
    ['Airports', airportsLike(world, text)],
    ['Airlines', sorted(world.airlines.airlines.map((a) => ({ code: a.iata, title: a.name, note: `Airline from ${placeName(portOf(a.home))}`, words: `${a.icao} ${placeName(portOf(a.home))}`, go: `#airlines/${a.id}` })))],
    ['Other Airlines’ Aircraft', sorted(theirAircraft(world, save))],
    ['Alliances', sorted((hasAlliances(world) ? (save.alliance?.groups ?? []).filter((g) => g.state === 'open') : []).map((a) => ({ mark: 'handshake', title: a.name, note: 'Alliance', go: `#alliances/${a.id}` })))],
    ['Aircraft Types', sorted(typesNow(world).map((t) => ({ mark: 'plane', title: t.name, note: `Made by ${t.maker}`, go: `#manufacturers/${t.id}` })))],
  ].filter(([, list]) => list.length).sort(([, a], [, b]) => rank(a[0]) - rank(b[0])), most = groups.length > 1 ? searchEach : searchResults;
  return groups.flatMap(([name, list]) => list.slice(0, most).map((x) => ({ ...x, group: name, shown: Math.min(most, list.length), all: list.length })));
}

export function bindPicker(box, list, { find, nothing, onPick, onType = () => {} }) {
  let results = [], active = -1;
  const close = () => { list.hidden = true; box.setAttribute('aria-expanded', 'false'); box.removeAttribute('aria-activedescendant'); };
  const show = () => {
    if (!box.value.trim()) { close(); return; }
    list.innerHTML = results.map((x, i) => `${x.group && x.group !== results[i - 1]?.group ? `<li class="kind" role="presentation"><b>${esc(x.group)}</b><small>${x.shown < x.all ? `${x.shown} of ${x.all}` : x.all}</small></li>` : ''}<li role="option" id="${list.id}-${i}" data-i="${i}" aria-selected="${i === active}"><span class="chip">${x.code ? esc(x.code) : icon(x.mark)}</span><span><b>${esc(x.title)}</b><small>${esc(x.note)}</small></span></li>`).join('') || `<li class="none">${esc(nothing)}</li>`;
    list.hidden = false; box.setAttribute('aria-expanded', 'true');
    if (active >= 0) { box.setAttribute('aria-activedescendant', `${list.id}-${active}`); const on = document.getElementById(`${list.id}-${active}`); if (active) on.scrollIntoView({ block: 'nearest' }); else list.scrollTop = 0; }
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
