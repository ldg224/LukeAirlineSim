// The demand bars at the top of a route: how many people a week are still to be won, each way and each cabin. They drop as flights are added.
import { esc } from './dom.js';
import { demandLeft } from '../sim/demand-left.js';

// One way's cabins as rows. Before a route is open it is everyone who travels. After, the big figure and the bar are who one more flight a day would win,
// and the whole market sits quietly beside it. The bar is what one more would win beside what a first flight would, so it empties as another flight stops being worth much.
export function demandWay(ctx, way, open) {
  const { world, fmt } = ctx, name = (id) => world.cabin.classes.find((c) => c.id === id).name;
  const rows = way.cabins.map((c) => ({ id: c.id, people: Math.round(c.people), left: Math.round(c.left), of: c.first })).filter((c) => c.people > 0);
  const row = (c) => `<li><span>${esc(name(c.id))}</span><b>${fmt.whole(open ? c.people : c.left)}</b><span class="dim">${open ? 'a week' : `${c.left ? 'to win' : 'used up'} · ${fmt.whole(c.people)} travel`}</span>${open ? '' : `<span class="meter" aria-hidden="true"><i style="--v:${c.of ? Math.min(1, c.left / c.of) : 0}"></i></span>`}</li>`;
  return `<div class="demand-way"><h3>${esc(way.from)} to ${esc(way.to)}</h3>${rows.length ? `<ul>${rows.map(row).join('')}</ul>` : '<p class="dim">Nobody travels this way.</p>'}</div>`;
}
export const otherFlights = (ctx, n) => (n ? `Other airlines fly ${ctx.fmt.count(n, 'flight', 'flights')} a week here.` : 'No other airline flies here.');

// get() -> { ends: [a, b], timetables, fares }, with the flight being chosen already in timetables.
export function makeDemandBars(box, ctx, { get }) {
  const draw = () => {
    const { ends, timetables, fares } = get(), id = [...ends].sort().join('-');
    const found = demandLeft(ctx.world, ctx.save, id, ctx.now(), { timetables, fares });
    // The way that leaves the first end comes first.
    const ways = found.ways[0].from === ends[0] ? found.ways : [...found.ways].reverse();
    box.innerHTML = `<section class="card demand" aria-label="Demand Left"><header class="card-head"><div><h2>Demand Left</h2><p>People a week that one more daily flight of yours would win, at your fares. Beside it, everyone who travels. ${otherFlights(ctx, found.rivals)}</p></div></header><div class="demand-ways">${ways.map((w) => demandWay(ctx, w, false)).join('')}</div></section>`;
  };
  draw();
  return { draw, stop: () => { box.innerHTML = ''; } };
}
