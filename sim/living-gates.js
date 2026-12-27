// The gates the airlines that run themselves rent, by the player's rules: one at a time, where they have enough flights at home to fill it. Who has which is in save.gates.moved, where a gate that changed hands always is.
import { fits, gateKey, gatesAt, holderOf, rentOf, rentsGates, sizeFor } from './gates.js';
import { kindOf } from './living-costs.js';
import { aboutAirline, luck, routeOfTrip } from './living-skies.js';
import { WEEK } from './clock.js';

const nobody = ['you', 'offered'];
// How often an airline's aircraft stop at each airport in a day between flights at home, and the people on them in a week: iata > { turns, people, types: type > turns }.
function stopsOf(world, save, id) {
  const { planes, routes } = save.living.airlines[id], out = new Map();
  for (const plane of planes) for (const trip of plane.trips) {
    const r = routeOfTrip(world, plane, trip); if (r.abroad) continue;
    for (const iata of [plane.base, trip.to]) { const x = out.get(iata) ?? out.set(iata, { turns: 0, people: 0, types: new Map() }).get(iata); x.turns += trip.perDay; x.people += (2 * trip.perDay * WEEK.length * kindOf(world, plane).seats * (routes[r.id]?.filled ?? 0)) / 100; x.types.set(plane.type, (x.types.get(plane.type) ?? 0) + trip.perDay); }
  }
  return out;
}
// Monday: what the gates each airline has bring it beyond their rent, and then a gate more or less. Gives airline > money.
export function gatesWeek(world, save, day) {
  const mine = save.gates, money = new Map(), { turnsADay } = world.living.gates; if (!mine) return money; const has = new Map(); let { moved } = mine;
  for (const [key, id] of Object.entries(moved)) if (!nobody.includes(id)) has.set(`${id} ${key.split(' ')[0]}`, [...(has.get(`${id} ${key.split(' ')[0]}`) ?? []), key]);
  const drop = (keys) => { moved = Object.fromEntries(Object.entries(moved).filter(([key]) => !keys.includes(key))); }, order = Object.keys(save.living.airlines).map((id) => [id, luck(world, save, `${id}:${day}:gates`)]).sort((a, b) => a[1] - b[1]);
  for (const [who, keys] of has) if (!save.living.airlines[who.split(' ')[0]]) drop(keys);
  for (const [id] of order) {
    const stops = stopsOf(world, save, id), places = new Set([...aboutAirline(world, id).bases, ...[...has.keys()].filter((x) => x.startsWith(`${id} `)).map((x) => x.split(' ')[1])]); let net = 0, rented = false;
    for (const iata of places) {
      const keys = has.get(`${id} ${iata}`) ?? [], stop = stops.get(iata); if ((!keys.length && !stop) || !rentsGates(world, iata)) continue; const gates = gatesAt(world, iata), byKey = new Map(gates.map((g) => [gateKey(iata, g.id), g])), turns = stop?.turns ?? 0, each = turns ? (stop.people / turns) * turnsADay * world.gates.worth : 0;
      net += each * Math.min(keys.length, turns / turnsADay) - keys.reduce((sum, key) => sum + rentOf(world, byKey.get(key)), 0);
      if (keys.length > Math.ceil(turns / turnsADay)) drop(keys.slice(-1)); else if (!rented && keys.length < Math.floor(turns / turnsADay)) {
        const [[type]] = [...stop.types].sort((a, b) => b[1] - a[1]), size = sizeFor(world, world.aircraftTypes.types.find((t) => t.id === type).wingspanM), free = gates.filter((g) => !g.abroad && fits(world, g, size) && holderOf(world, iata, g, { ...save, gates: { ...mine, moved } }) === 'offered' && !mine.list.some((x) => x.at === iata && x.gate === g.id)).sort((a, b) => rentOf(world, a) - rentOf(world, b))[0];
        if (free && each > rentOf(world, free)) { moved = { ...moved, [gateKey(iata, free.id)]: id }; rented = true; }
      }
    }
    money.set(id, Math.round(net));
  }
  mine.moved = moved; return money;
}
