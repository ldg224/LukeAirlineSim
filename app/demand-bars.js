// The demand bars at the top of a route: how many people a week are still to be won, each way and each cabin. They drop as flights are added.
// One cabin shows at a time, chosen by its tab. The before-you-open panel (app/before-open.js) is built from the same parts.
import { esc } from './dom.js';
import { demandLeft } from '../sim/demand-left.js';
import { comingBack } from '../sim/living.js';
import { hiredWeek } from '../sim/living-skies.js';
import { mondayOf } from '../sim/clock.js';
import { routeId } from '../sim/demand.js';

// Flights another player's airline makes for this one on a route, said in a sentence.
export const flownForYou = ({ world, save, fmt }, id) => { if (!save.living?.me) return ''; const x = hiredWeek(world, save, mondayOf(save.living.day)).find((y) => y.r.id === id); return x ? ` You also sell the seats on ${fmt.count(x.flights, 'flight', 'flights')} a week that another airline flies for you.` : ''; };
export const otherFlights = (ctx, n) => (n ? `Other airlines fly ${ctx.fmt.count(n, 'flight', 'flights')} a week here.` : 'No other airline flies here.');
// Says that a route is still growing, how far it has to go and what makes it grow. Nothing once everyone is back.
function growing(ctx, id) {
  const x = comingBack(ctx.world, ctx.save, id), { fmt } = ctx; if (!x) return '';
  const how = x.flights >= x.fullFlights ? 'More come back every Monday while it is flown this often.' : `More come back every Monday, fastest with ${fmt.count(x.fullFlights, 'flight', 'flights')} a week or more, counting every airline and both ways.`;
  return `<p class="demand-growing"><b>Demand Is Still Growing</b> ${fmt.whole(Math.round(x.now))} people a week travel here now, both ways. It can reach ${fmt.whole(Math.round(x.all))}. ${how}</p>`;
}
const sum = (list, value) => list.reduce((n, x) => n + value(x), 0);

// One way in one cabin: a big figure, what it means, and its bar. Before a route is open the bar is the cabin's part of everyone travelling that way.
// After, it is who one more flight a day would win beside what a first flight would, so it empties as another flight stops being worth much.
function direction(ctx, way, id, open) {
  const { fmt } = ctx, c = way.cabins.find((x) => x.id === id), people = Math.round(c.people), left = Math.round(c.left), all = sum(way.cabins, (x) => x.people);
  const bar = open ? (all ? c.people / all : 0) : c.first ? Math.min(1, c.left / c.first) : 0;
  return `<div class="demand-way"><h3>${esc(way.from)} to ${esc(way.to)}</h3><p><b>${open ? fmt.whole(people) : left ? fmt.whole(left) : 'Used Up'}</b> <span>${open ? 'people a week' : left ? 'to win a week' : ''}</span></p>
    <span class="meter" aria-hidden="true"><i style="--v:${bar}"></i></span><p class="dim">${open ? `${fmt.percent(bar)} of everyone travelling this way` : `${fmt.whole(people)} travel in all`}</p></div>`;
}

// The card, its tabs and the chosen cabin. look() -> { title, words, facts, ends, open, found }. Gives back { draw(), stop() }.
export function demandCard(box, ctx, look) {
  const { world, fmt } = ctx;
  let chosen = world.cabin.classes.at(-1).id;
  const draw = () => {
    const { title, words, facts = '', ends, open, found } = look();
    // The way that leaves the first end comes first. Only cabins somebody wants get a tab.
    const ways = found.ways[0].from === ends[0] ? found.ways : [...found.ways].reverse();
    const cabins = world.cabin.classes.filter((k) => ways.some((w) => Math.round(w.cabins.find((c) => c.id === k.id).people) > 0));
    if (!cabins.some((k) => k.id === chosen)) chosen = cabins.at(-1)?.id;
    const figure = (id) => Math.round(sum(ways, (w) => w.cabins.find((c) => c.id === id)[open ? 'people' : 'left']));
    const tab = (k) => { const on = k.id === chosen, n = figure(k.id); return `<button type="button" role="tab" data-cabin="${k.id}" aria-selected="${on}" tabindex="${on ? 0 : -1}" style="--c:var(--class-${k.id})"><span>${esc(k.name)}</span><b>${open || n ? fmt.whole(n) : 'Used Up'}</b></button>`; };
    const held = box.contains(document.activeElement) && document.activeElement.dataset.cabin;
    box.innerHTML = `<section class="card demand" aria-label="${esc(title)}"><header class="card-head"><div><h2>${esc(title)}</h2><p>${esc(words)}</p></div></header>${facts}${growing(ctx, [...ends].sort().join('-'))}
      ${cabins.length ? `<div class="demand-tabs" role="tablist" aria-label="Cabin">${cabins.map(tab).join('')}</div><div class="demand-ways" role="tabpanel" style="--c:var(--class-${chosen})">${ways.map((w) => direction(ctx, w, chosen, open)).join('')}</div>` : '<p class="demand-none dim">Nobody travels here.</p>'}</section>`;
    if (held) box.querySelector(`[data-cabin="${chosen}"]`)?.focus({ preventScroll: true });
  };
  const choose = (id) => { chosen = id; draw(); };
  const onClick = (e) => { const id = e.target.closest('[data-cabin]')?.dataset.cabin; if (id) choose(id); };
  // Left and right arrows move along the tabs.
  const onKey = (e) => {
    const all = [...box.querySelectorAll('[data-cabin]')], at = all.indexOf(e.target), step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (at < 0 || !step) return;
    e.preventDefault(); const id = all[(at + step + all.length) % all.length].dataset.cabin; choose(id); box.querySelector(`[data-cabin="${id}"]`).focus();
  };
  box.addEventListener('click', onClick); box.addEventListener('keydown', onKey);
  draw();
  return { draw, stop: () => { box.removeEventListener('click', onClick); box.removeEventListener('keydown', onKey); box.innerHTML = ''; } };
}

// get() -> { ends: [a, b], timetables, fares }, with the flight being chosen already in timetables.
export function makeDemandBars(box, ctx, { get }) {
  return demandCard(box, ctx, () => {
    const { ends, timetables, fares } = get(), found = demandLeft(ctx.world, ctx.save, [...ends].sort().join('-'), ctx.now(), { timetables, fares });
    return { title: 'Demand Left', words: `What one more daily flight of yours would win, at your fares. ${otherFlights(ctx, found.rivals)}${flownForYou(ctx, routeId(...ends))}`, ends, open: false, found };
  });
}
