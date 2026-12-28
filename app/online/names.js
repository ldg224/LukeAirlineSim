// Which airline names and codes are taken. Each is written down online, and the store only lets the first one in, so two people who start at the same moment can't both have it.
// A player's own are looked up once. After that, whatever their airlines are called is written down, and what they no longer use is given up: that covers airlines from before this, a new name, and one that closed.
import { bare } from '../../sim/airline.js';

const KINDS = ['name', 'iata', 'icao'];
export const nameKeys = (airline) => KINDS.map((id) => ({ id, key: `${id}-${id === 'name' ? bare(airline.name) : airline[id]}` })).filter(({ id, key }) => key.length > id.length + 1);

export function makeNames({ cloud, now, keptMs }) {
  let mine = null; const fresh = new Map(), owner = () => cloud.account()?.uid, isMine = (by) => by.startsWith(`${owner()}-`);
  const known = async () => { mine ??= new Set(await cloud.namesOf(owner())); return mine; };
  // Gives which of them somebody else has: ['iata']. Then none is kept, so the player can choose again.
  async function take(airline, by) {
    const have = await known(), got = [], lost = [];
    for (const { id, key } of nameKeys(airline)) { if (have.has(key)) { fresh.set(key, now()); continue; } if (isMine(await cloud.claimNameFor(key, by))) { have.add(key); fresh.set(key, now()); got.push(key); } else lost.push(id); }
    if (lost.length) for (const key of got) { await cloud.dropName(key); have.delete(key); fresh.delete(key); }
    return lost;
  }
  return {
    take,
    // airlines: [{ airline, by }], every one the player has. One taken a moment ago may not be among them yet, so it is left alone.
    async settle(airlines) {
      const have = await known(), needed = new Map(airlines.flatMap(({ airline, by }) => nameKeys(airline).map(({ key }) => [key, by])));
      for (const [key, by] of needed) if (!have.has(key) && isMine(await cloud.claimNameFor(key, by))) have.add(key);
      // Once an airline is called it, it can be freed as soon as it changes.
      for (const key of needed.keys()) fresh.delete(key);
      for (const key of [...have]) if (!needed.has(key) && !(now() - (fresh.get(key) ?? -Infinity) < keptMs)) { await cloud.dropName(key); have.delete(key); fresh.delete(key); }
    },
  };
}
