// What a route offers before it is opened: the people who fly it each way and cabin, how far it is, and how many of the player's aircraft can fly it.
import { routeId } from '../sim/demand.js';
import { demandLeft } from '../sim/demand-left.js';
import { demandCard, flownForYou, otherFlights } from './demand-bars.js';

// get() -> { from, to, planes, fee }. planes are the player's aircraft that can fly it. The fee is on the button below this box.
export function makeBeforeOpen(box, ctx, { get }) {
  return demandCard(box, ctx, () => {
    const { from, to, planes } = get(), found = demandLeft(ctx.world, ctx.save, [from, to].sort().join('-'), ctx.now()), { fmt } = ctx;
    const facts = `<dl class="demand-facts"><div><dt>Distance</dt><dd>${fmt.km(found.km)}</dd></div><div><dt>Your Aircraft That Can Fly It</dt><dd>${fmt.whole(planes.length)}</dd></div></dl>`;
    return { title: 'Weekly Demand', words: `${otherFlights(ctx, found.rivals)}${flownForYou(ctx, routeId(from, to))}`, facts, ends: [from, to], open: true, found };
  });
}
