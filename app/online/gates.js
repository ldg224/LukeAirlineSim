// Which airport gates are rented, among real players. Each is written down online before it is paid for, and the store only lets the first one in, so two players can never rent the same one.
// Others see who has a gate on that airline's card (sim/players.js). After each change, what the player's airlines rent is written down, and what they gave up is freed.
export const gateName = ({ at, gate }) => `${at} ${gate}`.replaceAll('/', '~');

export function makeGates({ cloud, now, keptMs }) {
  let mine = null; const fresh = new Map(), owner = () => cloud.account()?.uid, isMine = (by) => by.startsWith(`${owner()}-`);
  // One written down a moment ago may have been rented on another device, for an airline this one hasn't heard of yet.
  const known = async () => { if (!mine) { const found = await cloud.gatesOf(owner()); mine = new Set(found.map((x) => x.key)); for (const { key, at } of found) if (now() - at < keptMs && !fresh.has(key)) fresh.set(key, at); } return mine; }, drop = async (key) => { await cloud.dropGate(key); mine?.delete(key); fresh.delete(key); };
  return {
    // True when it is this airline's to rent. Another device may have given it up since, so the store is always asked.
    async take(x, by) { const have = await known(), key = gateName(x), has = await cloud.claimGate(key, by); if (has !== by) return false; have.add(key); fresh.set(key, now()); return true; },
    // Whether any is only being kept for a while.
    waits: () => fresh.size > 0,
    giveBack: (x) => drop(gateName(x)),
    // airlines: [{ by, list }], every one the player has. Gives the gates that turn out to be somebody else's: [{ by, at, gate }]. One taken a moment ago may not be among them yet, so it is left alone.
    async settle(airlines) {
      const have = await known(), lost = [], needed = new Set(airlines.flatMap(({ list }) => list.map(gateName)));
      for (const { by, list } of airlines) for (const { at, gate } of list) { const key = gateName({ at, gate }); if (have.has(key)) continue; if (isMine(await cloud.claimGate(key, by))) have.add(key); else lost.push({ by, at, gate }); }
      // Once an airline has it, it can be freed as soon as it is given up.
      for (const key of needed) fresh.delete(key);
      for (const key of [...have]) if (!needed.has(key) && !(now() - (fresh.get(key) ?? -Infinity) < keptMs)) await drop(key);
      return lost;
    },
  };
}
