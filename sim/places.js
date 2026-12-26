// Towns, cities and the states or regions they are in. #countries shows them.
import { distanceKm } from './geo.js';

const made = new WeakMap();
// data/cities.json keeps each city as a short list to save space. Here it is spelled out once.
function all(world) {
  if (!made.has(world.cities)) {
    const { cities, zones, regions } = world.cities, list = cities.map(([id, name, country, region, lat, lon, people, zone]) => ({ id, name, country, region: region ? `${country}.${region}` : null, lat, lon, people, zone: zones[zone] }));
    made.set(world.cities, { list, byId: new Map(list.map((c) => [c.id, c])), regions });
  }
  return made.get(world.cities);
}
// The biggest first.
export const citiesIn = (world, { country, region } = {}) => all(world).list.filter((c) => (!country || c.country === country) && (!region || c.region === region));
export const cityOf = (world, id) => all(world).byId.get(Number(id)) ?? null;
export const regionName = (world, key) => all(world).regions[key] ?? null;
export const regionOfAirport = (world, iata) => world.cities.airports[iata] ?? null;
// Each state or region of a country with its airports, cities and the people in those cities.
export function regionsIn(world, country) {
  const found = new Map(Object.entries(all(world).regions).filter(([key]) => key.split('.')[0] === country).map(([key, name]) => [key, { key, code: key.split('.')[1], name, airports: [], cities: 0, people: 0, biggest: null }]));
  for (const c of citiesIn(world, { country })) { const r = found.get(c.region); if (r) { r.cities += 1; r.people += c.people; r.biggest ??= c; } }
  for (const a of world.airports) if (a.country === country) found.get(regionOfAirport(world, a.iata))?.airports.push(a);
  return [...found.values()];
}
// The airports near enough to serve a city, closest first. When there are none, the closest one, however far.
export function serving(world, city) {
  const { servesKm, servesShown } = world.countryPages, list = world.airports.map((airport) => ({ airport, km: distanceKm(city, airport, world.astronomy) })).sort((a, b) => a.km - b.km), near = list.filter((x) => x.km <= servesKm).slice(0, servesShown);
  return near.length ? near : list.slice(0, 1);
}
