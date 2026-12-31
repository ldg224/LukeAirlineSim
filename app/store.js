// Reads the data files, and keeps the player's airline: in this browser, or only in their account when accounts are on (app/online).
import { onlyThoseIn } from '../sim/living.js';
import { dataNames } from '../sim/systems.js';
import { browser, read } from './browser.js';
export { browser, read };

// A data file's name as the code says it: gate-maps is world.gateMaps.
export const camel = (name) => name.replace(/-(.)/g, (_, letter) => letter.toUpperCase());

export async function loadWorld() {
  const names = [...new Set(['menu', 'airports', 'region', 'aircraft', 'cabin', 'economy', 'founding', 'flying', 'astronomy', 'photos', 'credits', 'leases', 'registrations', 'checklist', 'bills', 'story', 'intro',
    'routes', 'routes-overseas', 'overseas-flown-today', 'overseas-shared', 'flown-today', 'airport-traffic', 'airport-traffic-world', 'demand', 'appeal', 'bookings', 'fares', 'service', 'travellers', 'flight-costs', 'charges', 'curfews', 'lateness', 'aircraft-running', 'range-rules', 'turnaround', 'chance', 'rights', 'connections', 'rights-estimates', 'international-airports', ...dataNames()])];
  const [settings, ...parts] = await Promise.all([read('config/settings.json'), ...names.map((n) => read(`data/${n}.json`))]);
  const data = Object.fromEntries(names.map((n, i) => [camel(n), parts[i]]));
  // A folder marked hidden in data/menu.json isn't in the game yet, so its pages can't be opened either.
  // Nor one that only makes sense without something that is on, such as real players.
  // onlyWith is the other way round: only there while that is on.
  const shown = (list) => list.filter((x) => !x.hidden && !(x.onlyWithout && data[x.onlyWithout].on) && !(x.onlyWith && !data[x.onlyWith].on)).map((x) => (x.holds ? { ...x, holds: shown(x.holds) } : x));
  return onlyThoseIn({ settings, figures: await read(settings.figures), ...data, menu: shown(data.menu) });
}

// takeOver gives some of the names the browser keeps things under to another store, so what they hold is never written in the browser.
let instead = null; export const takeOver = (store) => { instead = store; }, isTaken = (key) => Boolean(instead?.holds(key));
export const readText = (key) => (isTaken(key) ? instead : browser).read(key), writeText = (key, value) => (isTaken(key) ? instead : browser).write(key, value);
