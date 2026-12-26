// Reads the data files, and keeps the player's airline in this browser.
import { dataNames } from '../sim/systems.js';

export const read = async (path) => {
  const reply = await fetch(path);
  if (!reply.ok) throw new Error(`Could not load ${path}`);
  return reply.json();
};

// A data file's name as the code says it: gate-maps is world.gateMaps.
export const camel = (name) => name.replace(/-(.)/g, (_, letter) => letter.toUpperCase());

export async function loadWorld() {
  const names = [...new Set(['menu', 'airports', 'region', 'aircraft', 'cabin', 'economy', 'founding', 'flying', 'astronomy', 'photos', 'credits', 'leases', 'registrations', 'checklist', 'bills', 'story', 'intro',
    'routes', 'routes-overseas', 'overseas-flown-today', 'flown-today', 'airport-traffic', 'airport-traffic-world', 'demand', 'appeal', 'bookings', 'fares', 'service', 'travellers', 'flight-costs', 'charges', 'curfews', 'lateness', 'aircraft-running', 'turnaround', 'chance', 'rights', 'connections', 'rights-estimates', 'international-airports', ...dataNames()])];
  const [settings, ...parts] = await Promise.all([read('config/settings.json'), ...names.map((n) => read(`data/${n}.json`))]);
  const [outline, figures] = await Promise.all([read(settings.map.outline), read(settings.figures)]);
  return { settings, outline, figures, ...Object.fromEntries(names.map((n, i) => [camel(n), parts[i]])) };
}

export const readText = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
export const writeText = (key, value) => { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); return true; } catch { return false; } };
