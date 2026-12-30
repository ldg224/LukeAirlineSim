// What passengers thought of the flights they took, and what makes people choose this airline or another on each route.
import { esc, listMore, nothingYet, pill, placeName, pageHead } from '../dom.js';
import { named } from '../tail.js';
import { airportOf } from '../../sim/demand.js';
import { localAt, DAY } from '../../sim/clock.js';
import { marketOf } from '../../sim/live.js';
import { lookOf } from '../../sim/personnel.js';
import { airlinesOn, airlineOf } from '../../sim/airlines.js';
import { weekOnTime } from '../../sim/on-time.js';
import { ratingOf, ratedCabins, routeReasons } from '../../sim/ratings.js';

export const styles = ['passenger-ratings.tokens', 'passenger-ratings'];
// The route being looked at. It lasts while the game is open.
let chosen = null, listed = 0;

export function show(root, ctx) {
  const { world, fmt, fig, isPhone } = ctx, { ratings: rules } = world, { things, marks: most } = rules, now = ctx.now(), save = ctx.save, city = (iata) => esc(placeName(airportOf(world, iata))), nameOf = (id) => id.split('-').map(city).join(' to ');
  const all = ratingOf(world, save), routes = routeReasons(world, save, now), cabins = ratedCabins(world, save).map((c) => ({ ...c, rating: ratingOf(world, save, { cabin: c.id }) })), days = save.ratings.days, zone = airportOf(world, save.airline.home).zone, today = localAt(now, zone).day;
  const mark = (v) => fmt.one(v), look = (v) => (v < rules.poorBelow ? 'is-bad' : v >= rules.goodFrom ? 'is-good' : ''), meter = (v) => `<span class="meter ${look(v)}"><i style="--v:${v / most}"></i></span>`;
  if (!routes.length) { root.innerHTML = `<div class="page">${pageHead('Passenger Ratings', 'What people thought of their flights, and why they choose you or another airline.')}${nothingYet('No Passengers Yet', 'People rate a flight after it lands. Look in the menu under Network, in Routes, to plan the first one.')}</div>`; return; }

  const strip = () => { const shown = [['Rating', fig(mark(all.whole)), `Out of ${fmt.whole(most)}`], ['Passengers Counted', fig(fmt.whole(Math.round(all.people))), `Last ${fmt.whole(rules.weeksKept)} Weeks`], ['Left on Time', fig(fmt.percent(all.prompt)), `Within ${fmt.whole(world.flying.lateAfterMinutes)} Minutes`], ['On Cancelled Flights', fig(fmt.whole(Math.round(all.missed))), all.missed ? 'They Mark Being on Time' : 'None Lately']]; return `<dl class="card strip ra-strip" style="--of:${shown.length}">${shown.map(([name, value, note]) => `<div><dt>${name}</dt><dd>${value}</dd><p>${note}</p></div>`).join('')}</dl>`; };
  // With one cabin its marks are everyone's marks, so there is only one column.
  const columns = cabins.length > 1 ? cabins : [{ id: '', name: 'Mark', rating: all }], cell = (v) => `<b>${mark(v)}</b>${meter(v)}`;
  const thoughts = () => `<section class="card ra-thoughts" style="--of:${columns.length}"><header class="card-head"><div><h2>What They Thought</h2><p>Marks out of ${fmt.whole(most)}, worked out from the flights themselves.</p></div></header><table><thead><tr><th scope="col"><span class="only-read">What</span></th>${columns.map((c) => `<th scope="col">${esc(isPhone() ? world.service.cabins[c.id]?.short ?? c.name : c.name)}</th>`).join('')}</tr></thead><tbody>${things.map((t) => `<tr><th scope="row"><b>${esc(t.name)}</b><small>${esc(t.line)}</small></th>${columns.map((c) => `<td>${cell(c.rating.marks[t.id])}</td>`).join('')}</tr>`).join('')}</tbody></table></section>`;
  const chart = () => { const many = isPhone() ? rules.phoneDaysShown : rules.daysShown, list = Array.from({ length: many }, (_, i) => today - many + 1 + i).map((day) => ({ day, was: days.find((d) => d.day === day) })); return `<section class="card ra-days"><header class="card-head"><div><h2>Rating Each Day</h2><p>From the flights that landed that day.</p></div></header><ul class="chart">${list.map(({ day, was }) => { const v = was?.people ? was.sum / was.people : null; return `<li>${v === null ? '<b class="dim">-</b><i style="--v:0"></i>' : `<b>${mark(v)}</b><i style="--v:${v / most}"></i>`}<span>${fmt.dayName(day * DAY, 'UTC')}</span></li>`; }).join('')}</ul></section>`; };

  // What makes flights leave on time more or less often, over the airline's normal week.
  const onTime = () => {
    const w = weekOnTime(world, save, now); if (!w) return ''; const { shown } = world.lateness.run, wide = Math.max(...w.parts.map((x) => Math.abs(x.points)), rules.onTimeScale);
    const says = { condition: (v) => `${fmt.percent(v)} on Average`, pilots: (v) => lookOf(world, v).name, crew: (v) => lookOf(world, v).name, ground: (v) => (v ? `On ${fmt.percent(v)} of Flights` : 'Contractors Only'), staff: (v) => (v ? `Up to ${fmt.percent(v)} Missing` : 'Nobody Missing') };
    return `<section class="card ra-late"><header class="card-head"><div><h2>What Keeps You on Time</h2><p>About ${fmt.one(w.chance * 100)} in every 100 of your flights are held up on the day. For an ordinary airline it is ${fmt.one(w.usual * 100)}. Flights can also be late because the one before was.</p></div></header>
      <ul class="ra-reasons">${w.parts.map((x) => { const by = Number(x.points.toFixed(1)); return `<li><span><b>${esc(shown.find((s) => s.id === x.id).name)}</b><small>${says[x.id](x.value)}</small></span><span class="ra-bar ${by > 0 ? 'is-down' : ''}"><i style="--v:${Math.abs(x.points) / wide}"></i></span><span class="${by < 0 ? 'good' : by > 0 ? 'bad' : 'dim'}">${by ? `${fmt.one(Math.abs(by))} ${by < 0 ? 'Fewer' : 'More'} Late` : 'No Difference'}</span></li>`; }).join('')}</ul><p class="hint">In every 100 flights, over a normal week. Our estimate.</p></section>`;
  };
  // The weakest thing about a route, if any is poor.
  const weak = (r) => { if (!r.rating) return '<span class="dim">No Flights Rated Yet</span>'; const [low] = [...things].sort((a, b) => r.rating.marks[a.id] - r.rating.marks[b.id]); return r.rating.marks[low.id] < rules.poorBelow ? pill(`${esc(low.name)} ${mark(r.rating.marks[low.id])}`, 'is-warn') : `<span class="dim">Lowest: ${esc(low.name)}, ${mark(r.rating.marks[low.id])}</span>`; };
  function reasons(r) {
    if (!r.flights) return `<p class="empty">You have no flights planned on this route now. These are the marks from the ones that flew.</p>`;
    const [a, b] = r.id.split('-'), names = Object.fromEntries(things.map((t) => [t.id, t.name])), list = Object.entries(r.reasons).map(([id, times]) => ({ name: names[id], by: Math.round((times - 1) * 100) })), wide = Math.max(rules.reasonScale, ...list.map((x) => Math.abs(x.by)));
    const mine = save.routes.find((x) => x.id === r.id), others = airlinesOn(world, save, r.id, today), usual = marketOf(world, a, b).fare(airportOf(world, a), now), fare = mine.fares[mine.ends.indexOf(a)], line = (airline, flights, price, share) => `<li><b>${named(airline)}</b><span>${fmt.whole(flights)}</span><span>${fmt.money(Math.round(price))}</span><b>${share && !Math.round(share * 100) ? '&lt;1%' : fmt.percent(share)}</b></li>`;
    return `<ul class="ra-reasons">${list.map((x) => `<li><b>${esc(x.name)}</b><span class="ra-bar ${x.by < 0 ? 'is-down' : ''}"><i style="--v:${Math.abs(x.by) / wide}"></i></span><span class="${x.by > 0 ? 'good' : x.by < 0 ? 'bad' : 'dim'}">${x.by ? `${Math.abs(x.by)}% ${x.by > 0 ? 'More' : 'Fewer'} People` : 'No Difference'}</span></li>`).join('')}</ul>
      <h3>${others.length ? 'Who Else They Can Choose' : 'Nobody Else Flies It'}</h3><ul class="ra-others"><li class="is-head"><span>Airline</span><span>Flights a Week</span><span>Fare from ${a}</span><span>Share</span></li>${line(save.airline, r.flights, fare, r.share)}${others.map((x) => line(airlineOf(world, x.airline), 2 * x.flights, x.fareTimes * usual, (1 - r.share) * x.share)).join('')}</ul><p class="hint">Economy fares, in a normal week. Our estimate.</p>`;
  }
  const why = (r) => `<section class="card ra-why" aria-live="polite"><header class="card-head"><div><h2>Why People Choose You</h2><p>${nameOf(r.id)}, compared with a usual flight.</p></div></header>${reasons(r)}</section>`;
  function draw() {
    const r = routes.find((x) => x.id === chosen) ?? routes[0], phone = isPhone(); chosen = r.id;
    listed = Math.max(listed, rules.routesShown); const rows = routes.slice(0, listed).map((x) => `<li><button type="button" data-route="${x.id}" aria-pressed="${x === r}"><b>${nameOf(x.id)}</b><span class="ra-mark">${x.rating ? cell(x.rating.whole) : ''}</span><span class="ra-weak">${weak(x)}</span></button></li>`).join('');
    root.innerHTML = `<div class="page ra-page">${pageHead('Passenger Ratings', 'What people thought of their flights, and why they choose you or another airline.')}${all ? `${strip()}<div class="pair ra-top">${thoughts()}${chart()}</div>` : ''}${onTime()}
      <div class="pair ra-bottom"><section class="card ra-routes"><header class="card-head"><div><h2>Rating by Route</h2><p>${phone ? 'Tap' : 'Choose'} a route to see what draws people to it.</p></div></header><ul>${rows}</ul>${listMore(fmt, listed, routes.length)}</section>${why(r)}</div></div>`;
  }
  function onClick(e) { if (e.target.closest('[data-more]')) { listed += rules.routesMore; draw(); root.querySelector('.ra-routes li:last-child button').focus({ preventScroll: true }); return; } const id = e.target.closest('[data-route]')?.dataset.route; if (!id) return; chosen = id; draw(); root.querySelector(`[data-route="${id}"]`).focus({ preventScroll: true }); if (isPhone()) root.querySelector('.ra-why').scrollIntoView({ block: 'start' }); }
  root.addEventListener('click', onClick); ctx.relayout = draw; draw();
  return () => root.removeEventListener('click', onClick);
}
