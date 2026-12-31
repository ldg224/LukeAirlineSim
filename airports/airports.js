// Every airport by country. Where a city has more than one, each has its own name under it. The ones in the game come from the game's own data, so the list keeps itself up to date.
const read = async (path) => { const r = await fetch(path, { cache: 'no-cache' }); if (!r.ok) throw new Error(path); return r.json(); };
const make = (tag, text, ...inside) => { const el = document.createElement(tag); if (text) el.textContent = text; el.append(...inside); return el; };
const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const list = document.getElementById('list'), count = document.getElementById('count'), find = document.getElementById('find'), root = document.documentElement;
const phone = matchMedia('(max-width: 45rem)'), fit = () => { root.dataset.layout = phone.matches ? 'phone' : 'desktop'; }; phone.addEventListener('change', fit); fit();

function part(title, about, airports) {
  const by = new Map(); for (const a of airports) by.set(a.country, [...(by.get(a.country) ?? []), a]);
  const countries = [...by].sort(([a], [b]) => a.localeCompare(b)).map(([country, some]) => {
    const rows = some.sort((a, b) => a.city.localeCompare(b.city) || a.iata.localeCompare(b.iata)).map((a) => { const row = make('li', '', make('span', a.city, ...(some.filter((x) => x.city === a.city).length > 1 ? [make('small', a.name)] : [])), make('b', a.iata)); row.title = a.name; return row; });
    return make('div', '', make('h3', country, make('span', String(some.length))), make('ul', '', ...rows));
  }), box = make('div', '', ...countries); box.className = 'countries';
  return make('section', '', make('h2', `${title} (${airports.length})`), ...(about ? [make('p', about)] : []), box);
}

try {
  const [game, region, coming, settings] = await Promise.all(['../data/airports.json', '../data/region.json', 'coming.json', '../config/settings.json'].map(read));
  try { if (localStorage.getItem(settings.game.themeKey) === 'dark') root.dataset.theme = 'dark'; } catch { /* Storage is off, so it stays light. */ }
  const now = game.map((a) => ({ iata: a.iata, city: a.city || a.name, name: a.name, country: region.countries[a.country] ?? a.country })), known = new Set(now.map((a) => a.iata)), next = coming.airports.filter((a) => !known.has(a.iata));
  for (const a of [...now, ...next]) a.words = plain(`${a.city} ${a.name} ${a.iata} ${a.country}`);
  const all = `${now.length} airports in the game${next.length ? `, and ${next.length} more on the way` : ''}.`;
  const show = () => {
    const words = plain(find.value).split(/\s+/).filter(Boolean), fits = (a) => words.every((w) => a.words.includes(w)), [here, later] = [now, next].map((x) => x.filter(fits)), found = here.length + later.length;
    count.textContent = !words.length ? all : found ? `${found} ${found === 1 ? 'airport' : 'airports'} found.` : 'No airport matches. Try a city, a country or a three-letter code.';
    list.replaceChildren(...(here.length ? [part('In the Game Now', '', here)] : []), ...(later.length ? [part('Coming in the World Update', 'These aren’t in the game yet.', later)] : []));
  };
  find.addEventListener('input', show); show();
} catch { count.textContent = 'The list did not load. Check your connection, then reload the page.'; }
