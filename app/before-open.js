// What a route offers before it is opened: the people who fly it each way and cabin, how far it is, and how many of the player's aircraft can fly it.
import { demandLeft } from '../sim/demand-left.js';
import { demandWay, otherFlights } from './demand-bars.js';

// get() -> { from, to, planes, fee }. planes are the player's aircraft that can fly it. The fee is on the button below this box.
export function makeBeforeOpen(box, ctx, { get }) {
  const draw = () => {
    const { from, to, planes } = get(), found = demandLeft(ctx.world, ctx.save, [from, to].sort().join('-'), ctx.now());
    const ways = found.ways[0].from === from ? found.ways : [...found.ways].reverse(), { fmt } = ctx;
    box.innerHTML = `<section class="card demand" aria-label="Before You Open"><header class="card-head"><div><h2>Weekly Demand</h2><p>${otherFlights(ctx, found.rivals)}</p></div></header>
      <dl class="demand-facts"><div><dt>Distance</dt><dd>${fmt.km(found.km)}</dd></div><div><dt>Your Aircraft That Can Fly It</dt><dd>${fmt.whole(planes.length)}</dd></div></dl>
      <div class="demand-ways">${ways.map((w) => demandWay(ctx, w, true)).join('')}</div></section>`;
  };
  draw();
  return { draw, stop: () => { box.innerHTML = ''; } };
}
