// Who has the biggest part of an airport: by the seats leaving this week, or by the passengers who left in the last seven days. #airports/MEL/airlines opens it.
import { esc, icon } from '../dom.js';
import { named, tail } from '../tail.js';
import { segment } from '../money.js';
import { flownFrom } from '../../sim/boards.js';

const OF = { seats: 'Seats', passengers: 'Passengers' };

// say has the words the whole airport page uses for an airline.
export function airlinesPart(box, ctx, a, { here, others, say }) {
  const { world, save, fmt, isPhone } = ctx, { who, flown, own, also, nothing } = say;
  if (!here) { box.innerHTML = `<header class="card-head"><h2>Airlines</h2></header>${nothing}`; return; }
  const people = flownFrom(world, save, a.iata, ctx.now(), others), rows = [...new Set([...here.airlines.keys(), ...people.keys()])].map((airline) => { const x = here.airlines.get(airline); return { airline, places: x?.places.size ?? 0, flights: x?.flights ?? 0, seats: x?.seats ?? 0, passengers: people.get(airline) ?? 0 }; });
  const name = (x) => who(x), number = (key) => (x) => x[key], whole = (key) => (x) => fmt.whole(x[key]), columns = { seats: [['name', 'Airline', name], ['places', 'Places', number('places'), whole('places')], ['flights', 'Flights a Week', number('flights'), whole('flights')], ['seats', 'Seats a Week', number('seats'), whole('seats')]], passengers: [['name', 'Airline', name], ['passengers', 'Passengers', number('passengers'), whole('passengers')]] };
  let of = 'seats', sort = { by: 'seats', down: true };
  box.innerHTML = `<header class="card-head port-tools"><div><h2>Airlines</h2><p data-says></p></div>${segment('of', OF, of, 'What to compare')}</header><div data-body></div>`;
  const $ = (s) => box.querySelector(s), link = (x, inside) => (x.airline && !also(x) ? `<a href="#airlines/${x.airline}">${inside}</a>` : inside);
  function draw() {
    const list = rows.filter((x) => x[of] || (of === 'seats' && x.flights)), all = list.reduce((n, x) => n + x[of], 0), most = Math.max(...list.map((x) => x[of])) || 1, value = columns[of].find(([key]) => key === sort.by)[2], share = (x) => (all ? x[of] / all : 0), percent = (x) => (share(x) * 100 < 1 ? 'Under 1%' : fmt.percent(share(x)));
    list.sort((p, q) => { const [m, n] = [value(p), value(q)], by = typeof m === 'string' ? m.localeCompare(n) : m - n; return (sort.down ? -by : by) || who(p).localeCompare(who(q)); });
    $('[data-says]').textContent = `${fmt.whole(all)} ${of === 'seats' ? 'seats leave here this week.' : 'passengers left here in the last 7 days.'}`;
    $('[data-body]').innerHTML = !list.length ? '<p class="empty"><b>Nobody Has Flown Yet</b>Airlines show here once their first passengers have left.</p>'
      : isPhone() ? `<ul class="near-phone port-shares">${list.map((x) => `<li class="${own(x)}">${tail(flown(x))}<div><b>${link(x, esc(who(x)))}</b><small>${of === 'seats' ? `${fmt.count(x.flights, 'Flight', 'Flights')}, ${fmt.count(x.places, 'Place', 'Places')}` : fmt.count(x.passengers, 'Passenger', 'Passengers')}${also(x)}</small></div><div><b>${percent(x)}</b><small>Of ${of === 'seats' ? 'Seats' : 'Passengers'}</small></div></li>`).join('')}</ul>`
        : `<table class="port-shares"><thead><tr>${columns[of].map(([key, label], i) => `<th scope="col" class="${i ? 'num' : ''}" aria-sort="${key === sort.by ? (sort.down ? 'descending' : 'ascending') : 'none'}"><button type="button" data-sort="${key}">${label}${icon('chevron-right')}</button></th>`).join('')}<th scope="col">Share</th></tr></thead><tbody>${list.map((x) => `<tr class="${own(x)}"><td><b>${link(x, named(flown(x)))}</b> <span class="dim">${esc(flown(x).iata)}${also(x)}</span></td>${columns[of].slice(1).map(([, , , show]) => `<td class="num">${show(x)}</td>`).join('')}<td><span class="port-share"><i style="--v:${x[of] / most}"></i><b>${percent(x)}</b></span></td></tr>`).join('')}</tbody></table>`;
  }
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button'), { of: next, sort: by } = b?.dataset ?? {};
    if (next) { of = next; sort = { by: next, down: true }; for (const x of box.querySelectorAll('[data-of]')) x.setAttribute('aria-pressed', x === b); draw(); }
    if (by) { sort = { by, down: sort.by === by ? !sort.down : by !== 'name' }; draw(); $(`[data-sort="${by}"]`).focus(); }
  });
  ctx.relayout = draw; draw();
}
