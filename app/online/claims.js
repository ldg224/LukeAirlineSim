// Who has taken what from the Used Market real players share (sim/shared-market.js). An aircraft is written down online before it is bought, and the store only lets the first one in, so two players can never have the same one.
// One that was written down and then not bought, because the page was closed or the money ran out, is still there for whoever wrote it down.
import { claimName, claimedId } from '../../sim/shared-market.js';
import { DAY, MINUTE } from '../../sim/clock.js';

export function makeClaims({ world, cloud, now }) {
  const all = new Map(), { mostClaims, claimsAgainMinutes, claimsKeptDays } = world.players.sending; let since = null;
  const others = (by) => [...all].filter(([, x]) => x !== by).map(([name]) => claimedId(world, name)).filter(Boolean);
  return {
    others, stamp: (by) => others(by).sort().join(','),
    // whole looks at all of them again, for the ones that were given back. Gives whether there was anything new. It looks a little further back than the last one it saw, because two that come in together may be seen in either order.
    async look(whole = false) {
      if (whole) since = null;
      const found = await cloud.claims(new Date(since ? Date.parse(since) - claimsAgainMinutes * MINUTE : now() - claimsKeptDays * DAY).toISOString(), mostClaims); let fresh = false; if (whole) { const there = new Set(found.map((x) => x.name)); for (const name of [...all.keys()]) if (!there.has(name)) { all.delete(name); fresh = true; } }
      for (const { name, by, at } of found) { if (all.get(name) !== by) { all.set(name, by); fresh = true; } if (!since || at > since) since = at; } return fresh;
    },
    // True when it is this airline's to have. by is what the airline is called on its card.
    async take(x, by) { const name = claimName(world, x); if (!name) return true; const has = await cloud.claim(name, by); all.set(name, has); return has === by; },
    async giveBack(x) { const name = claimName(world, x); if (!name) return; await cloud.unclaim(name); all.delete(name); },
  };
}
