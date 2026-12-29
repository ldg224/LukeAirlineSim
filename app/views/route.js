// One route. Before it is opened: what there is to win and a button to open it. Once open: the demand left, every flight on it,
// New Flight with the aircraft's week, the fares, and who else flies it.
import { esc, icon, pill, placeName } from '../dom.js';
import { named } from '../tail.js';
import { createLiveMap } from '../livemap.js';
import { refused } from '../week.js';
import { renumberWrong } from '../numbers.js';
import { placeBox } from '../planner.js';
import { newFlight } from '../new-flight.js';
import { unsaved } from '../unsaved.js';
import { askToClose } from '../close-route.js';
import { makeDemandBars } from '../demand-bars.js';
import { makeBeforeOpen } from '../before-open.js';
import { MINUTE, DAY, WEEK } from '../../sim/clock.js';
import { airportOf, rivalFlights, routeId } from '../../sim/demand.js';
import { flightsBetween, refMonday } from '../../sim/timetable.js';
import { airlineFares, planFor, marketToday, fareOn, hoursLeftAt, homeZone, setRouteFares } from '../../sim/live.js';
import { workShare, profileOn } from '../../sim/service.js';
import { limitFor, wayForward } from '../../sim/rights.js';
import { numberProblem, renumber } from '../../sim/network.js';
import { routeChecks, forecast, peopleIn, routeWeeks, whoCarries } from '../../sim/routes.js';
import { isOpen, openRoute, openingFee, planesFor, flightsOnRoute, weekFor } from '../../sim/new-flight.js';

export function showRoute(root, ctx, id) {
  const { world, save, fmt, home } = ctx, { ui, routeMap } = world.settings, now = ctx.now(), airport = (iata) => airportOf(world, iata), city = (iata) => placeName(airport(iata)), code = save.airline.iata;
  const known = save.routes.find((r) => r.id === routeId(...id.split('-'))), typed = id.split('-'), ends = known?.ends ?? (typed[1] === home.iata ? [typed[1], typed[0]] : typed), key = routeId(...ends), [A, B] = ends.map(airport), market = marketToday(world, save, ...ends), cheapest = world.cabin.classes.at(-1);
  const usual = [A, B].map((a) => market.fare(a, now)), fullDay = (d) => fmt.weekday((refMonday(now) + WEEK.indexOf(d)) * DAY, 'UTC'), money = (v) => fmt.money(Math.round(v / 1000) * 1000);
  const lowest = Math.round((usual[0] * world.fares.lowestPercent) / 100), highest = Math.round((usual[0] * world.fares.highestPercent) / 100);
  const open = isOpen(save, key), lines = () => flightsOnRoute(ctx.save, key), places = (a) => (a === home ? 'Your Home Base' : save.stations.some((s) => s.iata === a.iata) ? 'You Fly Here' : 'New Airport');
  const usualHere = { ends, fares: usual };
  // The fares on show. They are only the route's once the player saves them.
  const routeFares = () => { const r = ctx.save.routes.find((x) => x.id === key) ?? usualHere; return { ends, fares: [...r.fares], ...(r.byDay && { byDay: { ...r.byDay } }) }; };
  // Changed fares wait in the browser too (app/unsaved.js), so a refresh doesn't lose them.
  const waiting = unsaved(ctx, `fares ${key}`), left = open && waiting.read('');
  let fares = left ? left.fares : routeFares(), touched = Boolean(left), picked = left ? left.picked : null, popDay = null, filled = null, panel = null, trying = null, bars = null, before = null, naming = null; // naming is { n, text } while a flight number is being changed.

  root.innerHTML = `<div class="page">
  <section class="card route-top"><div class="route-text"><p class="crumb"><a href="#routes">${icon('arrow-left')}All Routes</a></p>
    <div class="ends"><h1><b>${esc(placeName(A))}</b><span class="only-read"> to </span><svg viewBox="0 0 160 40" aria-hidden="true"><path d="M8 32Q80 -20 152 32"/><circle cx="8" cy="32" r="6"/><circle cx="152" cy="32" r="6"/></svg><b>${esc(placeName(B))}</b></h1><small>${places(A)}</small><small>${places(B)}</small></div>
    <div><div class="route-checks"></div><p class="rights"></p></div><div class="route-act"></div></div><div class="live-map"></div></section>
  <div data-demand></div>
  ${open ? `<section class="card" data-flights></section><div data-panel></div>
  <div class="thirds"><section class="card"><header class="card-head"><h2>${esc(cheapest.name)} Fares</h2><label class="tick"><input type="checkbox" data-same>Same Both Ways</label></header><p class="follow"><button type="button" class="as-link" data-follow hidden>Follow the Airline's Fare</button></p><p class="follow own-fares" hidden></p><div class="fares">${[0, 1].map((i) => { const low = Math.round((usual[i] * world.fares.lowestPercent) / 100), high = Math.round((usual[i] * world.fares.highestPercent) / 100), mark = ((usual[i] - low) / (high - low)) * 100; return `<div class="fare"><label for="fare${i}">${esc(placeName(i ? B : A))} to ${esc(placeName(i ? A : B))}<small data-against="${i}"></small></label><output class="price" data-price="${i}"></output><div class="rail"><input type="range" id="fare${i}" data-fare="${i}" min="${low}" max="${high}"><u style="left:${mark}%"></u><span style="left:${mark}%">Usual Fare</span></div></div>`; }).join('')}</div><div class="day-fares"></div><div class="actions fare-actions" hidden><button type="button" class="button" data-undo>Undo</button><button type="button" class="button is-main" data-save-fares>Save Fares</button></div></section>
    <section class="card"><header class="card-head"><div><h2>Why Passengers Choose You</h2><p>About ${fmt.percent(workShare(world, ...ends))} fly for work, the rest for holidays and family.</p></div></header><dl class="reasons"></dl><div class="cabin-fill"></div></section>
    <section class="card money"><header class="card-head"><h2>Money in a Normal Week</h2></header><p class="empty no-money"><b>No Flights Yet</b>Add a flight to see what this route would make.</p><div class="filled"></div><table class="sums"><tbody></tbody></table></section></div>` : ''}
  <section class="card who"><header class="card-head"><div><h2>Seats and Passengers</h2><p data-who-says></p></div></header><div data-who></div></section><section class="card" data-past hidden></section></div><section class="pop" data-fare-pop role="dialog" aria-label="Fare on One Day" hidden></section>`;
  const $ = (s) => root.querySelector(s), all = (s) => root.querySelectorAll(s);
  const map = createLiveMap($('.live-map'), { ...world, settings: { ...world.settings, liveMap: { ...world.settings.liveMap, ...routeMap } } });
  const drawMap = () => { const up = ctx.save.flights.filter((f) => f.route === key && f.left && !f.landed), at = ctx.now(); map.draw({ places: [A, B], routes: [[A, B]], flying: up.map((f) => ({ from: airport(f.from), to: airport(f.to), share: (at - f.leavesAt) / (f.landsAt - f.leavesAt) })), label: `Map of the route from ${placeName(A)} to ${placeName(B)}` }); };

  // What the flights would be with the one being set up in them, and what the route would make.
  const timetables = () => (trying ? [...ctx.save.timetables.filter((t) => t.aircraft !== trying.aircraft), { ...trying, since: now }] : ctx.save.timetables);
  const routeForecast = () => { const line = lines()[0]; return line ? forecast(world, ctx.save, { aircraft: line.aircraft, legs: weekFor(ctx.save, line.aircraft), fares: { [key]: fares } }, key, now) : null; };

  function drawChecks() {
    const save = ctx.save, plane = planesFor(world, save, ...ends)[0] ?? save.fleet[0], craft = plane ? planFor(world, plane, save).craft : null, c = routeChecks(world, save, craft ?? { rangeKm: Infinity, runwayM: 0 }, ...ends);
    const good = (ok, yes, no, unsure) => pill(ok === null ? unsure : ok ? yes : no, ok === null ? '' : ok ? 'is-good' : 'is-bad', ok === null ? 'info' : ok ? 'check' : 'x');
    $('.route-checks').innerHTML = `${pill(fmt.km(market.km), '', 'route')}${craft ? good(c.range.ok, 'In Range', `${fmt.km(c.range.over)} Too Far`) + good(c.runway.ok, 'Runways Long Enough', 'Runway Too Short', 'Runway Not Recorded') : ''}${c.curfews.length ? c.curfews.map((x) => pill(`${esc(city(x.iata))} Closed ${x.from} to ${x.until}`, '', 'moon')).join('') : pill('No Curfew', 'is-good', 'check')}${good(c.rights.ok, 'Allowed to Fly', 'Not Allowed to Fly')}`;
    const { limit } = c, unit = { seats: ['Seat', 'Seats'], flights: ['Flight', 'Flights'], b747: ['Large Aircraft', 'Large Aircraft'] }[limit.unit], another = () => { const a = wayForward(world, home.country, A, B); return a ? ` There is no limit from ${esc(placeName(a))}.` : ''; };
    $('.rights').innerHTML = !limit.allowed ? `${esc(refused[limit.why] ?? refused.other)}${another()}` : !market.abroad ? '' : limit.unlimited ? 'No limit on flights between the two countries.' : `${fmt.count(Math.max(0, Math.floor(limit.left)), ...unit)} a Week Left Between the Two Countries${limit.source === 'estimate' ? ', Estimate' : ''}`;
  }

  // Open Route before the route is open, New Flight after: the page's main button.
  function drawAct() {
    const save = ctx.save, box = $('.route-act'), button = (mark, name, more = '') => `<button type="button" class="button is-main" ${mark} ${more}>${icon('add')}${name}</button>`;
    if (open) { box.innerHTML = panel ? '' : `${planesFor(world, save, ...ends).length ? button('data-new', 'New Flight') : ''}<button type="button" class="button" data-close-route>Close Route</button>`; return; }
    const fee = openingFee(world, save, key), allowed = limitFor(world, home.country, A, B).allowed, short = save.cash < fee;
    box.innerHTML = !allowed ? '<p>Your airline can\'t fly it. Choose a route that starts or ends in your own country.</p>'
      : `${button('data-open', `Open Route for ${fmt.money(fee)}`, short ? 'disabled' : '')}${short ? '<p>The opening fee is more than your cash.</p>' : ''}`;
  }

  const days = (list) => (list.length === WEEK.length ? 'Every Day' : WEEK.filter((d) => list.includes(d)).join(', '));
  // When a flight leaves and lands, by the local clocks.
  function hours(line) {
    const plane = ctx.save.fleet.find((a) => a.id === line.aircraft), monday = refMonday(now);
    const flights = flightsBetween(planFor(world, plane, ctx.save), weekFor(ctx.save, line.aircraft), monday * DAY, (monday + 2 * WEEK.length) * DAY);
    return [line.out, line.back].filter(Boolean).map((leg) => { const f = flights.find((x) => x.n === leg.n); return f ? `${fmt.time(f.leavesAt, f.zones[0])} to ${fmt.time(f.landsAt, f.zones[1])}` : ''; });
  }
  const wrong = renumberWrong(ctx), wanted = () => (/^\d+$/.test(naming.text.trim()) ? Number(naming.text) : NaN), badName = () => { const p = numberProblem(world, ctx.save, naming.n, wanted()); return p ? wrong[p] : ''; };
  const number = (n) => (naming?.n === n ? `<form class="net-edit" data-edit><label for="new-number">${esc(code)}<span class="only-read"> ${n}, new number</span></label><input id="new-number" inputmode="numeric" enterkeyhint="done" autocomplete="off" maxlength="${String(world.flying.numbers.highest).length}" value="${esc(naming.text)}" aria-describedby="edit-says"><button type="submit" class="button">Save</button><small id="edit-says" role="status">${badName()}</small></form>`
    : `<span class="net-name"><a href="#flight-numbers/${n}">${esc(code)} ${n}</a><button type="button" data-rename="${n}" aria-label="Change the number of ${esc(code)} ${n}">${icon('pencil')}</button></span>`);
  function name(n) { const was = naming?.n; naming = n === null ? null : { n, text: String(n) }; draw(); if (naming) $('#new-number')?.select(); else $(`[data-rename="${was}"]`)?.focus({ preventScroll: true }); }
  function drawFlights(f) {
    const list = lines(), can = planesFor(world, ctx.save, ...ends).length;
    const rows = list.map((line) => {
      const by = [line.out, line.back].filter(Boolean).map((x) => f?.flightsBy[x.n]).filter(Boolean), sum = (k) => by.reduce((a, x) => a + x[k], 0), profit = sum('profit');
      const plane = ctx.save.fleet.find((a) => a.id === line.aircraft), times = hours(line), waiting = ctx.save.queued.some((q) => q.aircraft === line.aircraft);
      return `<li><div><div class="flight-names">${number(line.out.n)}${line.back ? number(line.back.n) : ''}</div><span>${times.map((t, i) => `${esc(i ? city(line.back.from) : city(line.out.from))} ${t}`).join(', ')}</span><small>${days(line.out.days)}, ${esc(plane.registration)}${waiting ? ', Changes Waiting to Start' : ''}</small></div>
        <div class="flight-money">${by.length ? `<b class="${profit < 0 ? 'bad' : ''}">${money(Math.abs(profit))} ${profit < 0 ? 'Loss' : 'Profit'}</b><small>${fmt.whole(Math.round(sum('sold')))} Passengers a Week${sum('seats') ? `, ${fmt.percent(sum('sold') / sum('seats'))} Full` : ''}</small>` : '<small>Not Flying Yet</small>'}</div>
        ${line.back ? `<button type="button" class="button" data-change="${line.out.n}">Change</button>` : `<a class="button" href="#schedules">Change in Schedules</a>`}</li>`;
    }).join('');
    $('[data-flights]').innerHTML = `<header class="card-head"><div><h2>Flights</h2><p>${list.length ? 'A normal week. Profit on each flight is before rent and airport bills.' : 'No flights on this route yet.'}</p></div></header>${list.length ? `<ul class="flight-list">${rows}</ul>` : ''}
      ${!ctx.save.fleet.length ? `<p class="empty"><b>You Need an Aircraft First</b>Lease one that can fly ${fmt.km(market.km)}, in Fleet Overview under Fleet.</p>` : !can ? '<p class="empty"><b>None of Your Aircraft Can Fly It</b>Lease one with the range and a short enough take-off.</p>' : ''}`;
  }

  // The fare each day, and how full that day's flights get. One day can cost more or less than the others.
  const base = () => fares.fares[0], onDay = (d) => fareOn(fares, A.iata, d), soldOut = (d) => filled[d].seats > 0 && filled[d].asked >= filled[d].seats;
  const more = (fare) => Math.round((fare / base() - 1) * 100 * 100) / 100;
  // picked is what the player chose for each day. A main fare near its limit can hold a day back, and moving it away again gives that day its own fare back.
  function holdDays() {
    picked ??= { ...fares.byDay }; const { byDay, ...rest } = fares, next = Object.fromEntries(WEEK.filter((d) => picked[d]).map((d) => { const v = Math.round(base() * (1 + picked[d] / 100)), kept = Math.max(lowest, Math.min(highest, v)); return [d, kept === v ? picked[d] : more(kept)]; }).filter(([, v]) => v));
    fares = { ...rest, ...(Object.keys(next).length && { byDay: next }) };
  }
  function setDay(d, fare) { picked = { ...(picked ?? fares.byDay), [d]: more(fare) }; touched = true; holdDays(); }
  function dayFare(d) {
    const { flights, seats, sold } = filled[d], out = flights && soldOut(d), says = !flights ? 'No Flights' : !seats ? 'Freight' : out ? 'Sells Out' : `${fmt.percent(sold / seats)} Full`;
    return `<button type="button" class="day-fare ${out ? 'is-out' : ''} ${popDay === d ? 'is-picked' : ''}" data-fare-day="${d}" ${flights && seats ? '' : 'disabled'} aria-label="Fare on ${fullDay(d)}, ${fmt.money(onDay(d))}, ${says}"><span>${d}</span><b class="${fares.byDay?.[d] ? 'is-own' : ''}">${flights && !seats ? '' : fmt.money(onDay(d))}</b><i style="--v:${flights ? (out ? 1 : seats ? sold / seats : 0) : 0}"></i><small>${says}</small></button>`;
  }
  const dayNote = (d) => { const by = onDay(d) - base(); return by ? `${fmt.money(Math.abs(by))} ${by > 0 ? 'More' : 'Less'} Than Other Days` : 'Same as Other Days'; };
  function dayHint(d) {
    const { flights, seats, sold, asked } = filled[d]; if (!flights) return 'No flights on this day.'; if (!seats) return 'Only freight flies on this day.'; const left = soldOut(d) ? hoursLeftAt(world, seats / asked) : 0, empty = Math.round((seats - sold) / flights);
    return soldOut(d) ? (left < 24 ? 'Sells out on the day it leaves.' : `Sells out about ${fmt.count(Math.round(left / 24), 'day', 'days')} before it leaves.`) : `Leaves with about ${fmt.count(empty, 'empty seat', 'empty seats')}.`;
  }
  function drawPop() {
    const e = $('[data-fare-pop]'), d = popDay; e.hidden = !d || !filled?.[d].flights; if (e.hidden) { popDay = null; return; }
    const v = onDay(d), back = fareOn(fares, B.iata, d);
    e.innerHTML = `<header><div><h3>${fullDay(d)}s</h3><small>${v === back ? 'Both Ways' : `From ${esc(city(A.iata))}. From ${esc(city(B.iata))} It Is <b data-back-fare>${fmt.money(back)}</b>`}</small></div><button type="button" class="shut" data-shut aria-label="Close">${icon('x')}</button></header><div class="fare"><label for="day-fare">Fare<small>${dayNote(d)}</small></label><output class="price">${fmt.money(v)}</output><div class="rail"><input type="range" id="day-fare" data-one min="${lowest}" max="${highest}" value="${v}" style="--v:${(v - lowest) / (highest - lowest)}"></div></div><p class="hint">${dayHint(d)}</p>${fares.byDay?.[d] ? '<button type="button" class="button" data-same-day>Same as Other Days</button>' : ''}`;
    const block = $(`[data-fare-day="${d}"]`); e.style.cssText = ''; if (!ctx.isPhone() && block) placeBox(root, e, block, innerHeight - ui.popRoomPx, ui);
  }

  // Every airline here, with its share of the seats beside its share of the passengers. A bigger share of passengers than of seats means people choose it.
  function drawWho(f) {
    const list = whoCarries(world, ctx.save, key, f, f ? fares.fares : usual, now), kinds = world.cabin.classes.filter((c) => list.some((x) => x.cabins[c.id])), few = (v) => (v && !Math.round(v * 100) ? '&lt;1%' : fmt.percent(v)), box = $('[data-who]');
    // Before the player flies it, this card is only there when someone else does: the demand above already says when nobody does.
    $('.who').hidden = !f && !list.length; $('[data-who-says]').textContent = f ? 'In a normal week, with your flights and fares.' : 'Who flies this route now.';
    if (!list.length) { box.innerHTML = ''; return; }
    const bar = (v, c) => `<span class="meter"><i style="--v:${v};--c:${c}"></i></span>`, both = (x) => `<span class="who-bars"><span>${bar(x.room, 'var(--ink-dim)')}<small>${few(x.room)}<span class="only-read"> of seats</span></small></span><span>${bar(x.passengers, 'var(--go)')}<small>${few(x.passengers)}<span class="only-read"> of passengers</span></small></span></span>`;
    const names = '<ul class="key"><li style="--c:var(--ink-dim)">Share of Seats</li><li style="--c:var(--go)">Share of Passengers</li></ul>';
    box.innerHTML = names + (ctx.isPhone() ? `<ul class="who-list">${list.map((x) => `<li><b>${named(x.airline)}</b><span>${fmt.count(x.flights, 'Flight', 'Flights')} a Week</span>${both(x)}<small>${kinds.filter((c) => x.cabins[c.id]).map((c) => `${esc(c.name)} ${fmt.money(x.cabins[c.id])}`).join(', ')}</small></li>`).join('')}</ul>`
      : `<table class="route-list who-table"><thead><tr><th scope="col">Airline</th><th scope="col" class="num">Flights a Week</th><th scope="col">Seats and Passengers</th>${kinds.map((c) => `<th scope="col" class="num">${esc(c.name)} Fare</th>`).join('')}</tr></thead><tbody>${list.map((x) => `<tr class="${x.own ? 'is-own' : ''}"><td>${named(x.airline)}</td><td class="num">${fmt.whole(x.flights)}</td><td>${both(x)}</td>${kinds.map((c) => `<td class="num">${x.cabins[c.id] ? fmt.money(x.cabins[c.id]) : '-'}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
  }
  // What this route really did, week by week, the newest first.
  function drawPast() {
    const save = ctx.save, box = $('[data-past]'), weeks = routeWeeks(save, key, now, world.settings.network.historyWeeks).filter((w) => w.flights).reverse(); box.hidden = !weeks.length; if (!weeks.length) return;
    const most = Math.max(...weeks.map((w) => Math.abs(w.profit)), 1), when = (w) => `${fmt.day(w.from * DAY, 'UTC')} to ${fmt.day((w.from + WEEK.length - 1) * DAY, 'UTC')}`, mine = (w) => fmt.percent(Math.min(1, (w.sold - w.joined) / peopleIn(world, save, key, w.from))), bad = (v) => (v < 0 ? 'bad' : '');
    box.innerHTML = `<header class="card-head"><div><h2>How It Has Done</h2><p>Flights that landed, before rent and airport bills.</p></div></header>${ctx.isPhone()
      ? `<ul class="who-list">${weeks.map((w) => `<li><b>${when(w)}</b><span class="${bad(w.profit)}">${fmt.money(w.profit)}</span><small>${fmt.count(w.flights, 'Flight', 'Flights')}, ${w.seats ? `${fmt.percent(w.sold / w.seats)} Full` : 'Freight'}${w.spent === null ? '' : `, ${fmt.money(w.profit + w.spent)} Sales`}${w.seats ? `, ${mine(w)} of All Passengers` : ''}</small></li>`).join('')}</ul>`
      : `<table class="route-list who-table"><thead><tr><th scope="col">Week</th><th scope="col" class="num">Flights</th><th scope="col" class="num">Passengers</th><th scope="col" class="num">Seats Filled</th><th scope="col" class="num">Your Share</th><th scope="col" class="num">Sales</th><th scope="col" class="num">Costs</th><th scope="col" class="num">Profit</th><th scope="col"><span class="only-read">Profit beside the best week</span></th></tr></thead><tbody>${weeks.map((w) => `<tr><td>${when(w)}</td><td class="num">${fmt.whole(w.flights)}</td><td class="num">${w.seats ? fmt.whole(w.sold) : '-'}</td><td class="num">${w.seats ? fmt.percent(w.sold / w.seats) : 'Freight'}</td><td class="num">${w.seats ? mine(w) : '-'}</td><td class="num">${w.spent === null ? '-' : fmt.money(w.profit + w.spent)}</td><td class="num">${w.spent === null ? '-' : fmt.money(w.spent)}</td><td class="num ${bad(w.profit)}">${fmt.money(w.profit)}</td><td class="who-best"><span class="meter ${w.profit < 0 ? 'is-bad' : ''}"><i style="--v:${Math.abs(w.profit) / most}"></i></span></td></tr>`).join('')}</tbody></table>`}`;
  }

  function drawMoney(f) {
    const save = ctx.save, flying = Boolean(f?.flights), line = lines()[0], craft = line && planFor(world, save.fleet.find((a) => a.id === line.aircraft), save).craft;
    filled = f?.days ?? null; $('.day-fares').innerHTML = flying ? WEEK.map(dayFare).join('') : '';
    for (const i of [0, 1]) { const v = fares.fares[i], off = Math.round((v / usual[i] - 1) * 100), r = $(`[data-fare="${i}"]`); $(`[data-price="${i}"]`).textContent = fmt.money(v); r.value = v; r.style.setProperty('--v', (v - r.min) / (r.max - r.min)); $(`[data-against="${i}"]`).textContent = off ? `${Math.abs(off)}% ${off > 0 ? 'Above' : 'Below'} the Usual Fare` : 'Same as the Usual Fare'; }
    const kinds = craft ? craft.cabins.map((c) => c.class) : [], alone = lines().flatMap((x) => [x.out, x.back].filter(Boolean)).filter((x) => [cheapest.id, ...kinds].some((kind) => save.pricing?.flights?.[x.n]?.[kind])).map((x) => `${code} ${x.n}`), onlyFreight = flying && !f.seats, dearer = world.cabin.classes.filter((c) => c !== cheapest && kinds.includes(c.id)).map((c) => c.name);
    const notes = onlyFreight ? ['A freighter sells no seats, so these fares wait for an aircraft with a cabin. Freight rates are set in Cargo.'] : [alone.length && `${alone.join(', ')} ${alone.length > 1 ? 'have fares of their own and don\'t' : 'has a fare of its own and doesn\'t'} follow these.`, dearer.length && `${[dearer.slice(0, -1).join(', '), dearer.at(-1)].filter(Boolean).join(' and ')} fares are set in Pricing.`].filter(Boolean);
    $('.own-fares').hidden = !notes.length; $('.own-fares').textContent = notes.join(' ');
    const follows = airlineFares(world, save, ends, now).join() === fares.fares.join(); $('[data-follow]').hidden = follows || !save.routes.some((r) => r.id === key); if (follows) for (const x of all('[data-against]')) x.textContent = "The Airline's Fare";
    // Fares can only be saved once the route has flights: a new route takes the fares it starts with.
    waiting.write('', touched ? { fares, picked } : null); $('.fare-actions').hidden = !touched; $('[data-save-fares]').hidden = !save.routes.some((r) => r.id === key);
    const say = (x) => { const n = Math.round((x - 1) * 100); return n && flying ? `<b class="${n > 0 ? 'good' : 'bad'}">${Math.abs(n)}% ${n > 0 ? 'More' : 'Fewer'} Passengers</b>` : '<b>No Change</b>'; }, served = profileOn(world, save, ...ends);
    $('.reasons').innerHTML = flying ? `<div><dt>Effect of Your Fares</dt><dd>${say(f.fareEffect)}</dd></div><div><dt>Effect of Your Times</dt><dd>${say(f.timeEffect)}</dd></div><div><dt>Effect of Your Service: ${esc(served.name)}</dt><dd>${say(f.serviceEffect)}</dd></div>` : '<div><dt>Add a flight to see what draws passengers.</dt></div>';
    $('.cabin-fill').innerHTML = f?.seats ? `<h3>How Full Each Cabin Gets</h3>${world.cabin.classes.filter((c) => f.cabins[c.id]?.seats).map((c) => { const { sold, seats } = f.cabins[c.id]; return `<div style="--c:var(--class-${c.id})"><span>${esc(c.name)}</span><b>${fmt.percent(sold / seats)}</b><span class="meter"><i style="--v:${sold / seats}"></i></span><small>${fmt.whole(Math.round(sold))} of ${fmt.whole(seats)} Seats</small></div>`; }).join('')}` : '';
    all('.money .filled').forEach((e) => { e.hidden = !f?.seats; if (f?.seats) e.innerHTML = `<p><span>Seats Filled <b>${fmt.percent(f.load)}</b></span><span>${f.even === null || f.even > 1 ? 'No Break Even at This Fare' : `Break Even at ${fmt.percent(f.even)}`}</span></p><div class="gauge-line"><span class="meter ${f.load > (f.even ?? 1) ? '' : 'is-bad'}"><i style="--v:${f.load}"></i></span><u style="left:${Math.min(1, f.even ?? 1) * 100}%"></u></div>`; });
    $('.sums').hidden = !flying; $('.no-money').hidden = flying; if (!flying) return;
    const row = (n, v) => `<tr><th scope="row">${n}</th><td>${money(v)}</td></tr>`, counts = ([, v]) => !onlyFreight || Math.round(v), billRow = (sign) => ([kind, v]) => { const b = world.bills.find((x) => x.id === kind); return row(esc(b.long ?? b.name), sign * v); };
    $('.sums tbody').innerHTML = [...Object.entries(f.made).filter(counts).map(billRow(1)), ...Object.entries(f.sums).filter(counts).map(billRow(-1))].join('') + row('Most Likely Profit', f.profit);
  }

  function draw() {
    const active = document.activeElement, keep = active && root.contains(active) && !active.closest('[data-panel]') ? [...active.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `[${a.name}="${a.value}"]`).join('') : '', inPop = Boolean(active?.closest?.('.pop'));
    drawChecks(); drawAct(); drawMap(); drawPast(); (bars ?? before).draw();
    if (!open) { drawWho(null); return; }
    if (!touched) fares = routeFares();
    const f = routeForecast(); drawFlights(f); drawWho(f);
    // Fares, what draws passengers and the money wait for the first flight.
    $('.thirds').hidden = !lines().length; drawMoney(f); drawPop();
    if (keep) { const again = (inPop ? $('[data-fare-pop]') : root).querySelector(keep); if (again && again !== document.activeElement) again.focus({ preventScroll: true }); }
  }

  const layout = () => { draw(); panel?.draw(); };
  const shut = () => { panel?.stop(); panel = null; trying = null; draw(); };
  function startPanel(editing) {
    panel?.stop(); trying = null;
    const box = $('[data-panel]');
    panel = newFlight(root, box, ctx, { ends, usual: usualHere, editing, changed: (next) => { trying = next; bars.draw(); }, closed: shut });
    // A flight's own box is placed on the screen, so for Change the page is there at once.
    draw(); box.scrollIntoView({ block: 'start', behavior: editing || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); panel.showFlight();
  }

  function onClick(e) {
    const b = e.target.closest('button'), d = b?.dataset ?? {};
    if (b && e.composedPath().includes($('[data-panel]'))) return; // The panel may have drawn itself again by now.
    if (d.rename) return name(Number(d.rename)); if (naming && !e.target.closest('[data-edit]')) name(null); // Pressing anywhere else leaves the number as it was.
    if (d.open !== undefined) { const done = openRoute(world, ctx.save, A.iata, B.iata, ctx.now()); if (!done.problem) { Object.assign(ctx.save, done.save); ctx.keep(); ctx.refreshMenu(); ctx.redraw(); } }
    else if (d.closeRoute !== undefined) askToClose(ctx, ends);
    else if (d.new !== undefined) startPanel(null); else if (d.change) startPanel(lines().find((x) => x.out.n === Number(d.change)));
    else if (d.fareDay) { popDay = popDay === d.fareDay ? null : d.fareDay; draw(); } else if (d.sameDay !== undefined) { setDay(popDay, base()); draw(); }
    else if (d.shut !== undefined) { popDay = null; draw(); }
    else if (d.follow !== undefined) { fares.fares = airlineFares(world, ctx.save, ends, now); touched = true; holdDays(); draw(); }
    else if (d.undo !== undefined) { touched = false; picked = null; popDay = null; draw(); }
    else if (d.saveFares !== undefined) { Object.assign(ctx.save, setRouteFares(ctx.save, key, fares, ctx.now(), world).save); ctx.keep(); ctx.refreshMenu(); touched = false; picked = null; popDay = null; waiting.write('', null); ctx.redraw(); }
    else if (popDay && !e.target.closest('.pop, .fares')) { popDay = null; draw(); }
  }
  const same = () => $('[data-same]');
  // The other direction keeps the same distance from its own usual fare, because the two can differ overseas.
  const match = (i) => { const other = 1 - i; fares.fares[other] = Math.round((fares.fares[i] / usual[i]) * usual[other]); };
  function onInput(e) {
    if (e.composedPath().includes($('[data-panel]'))) return;
    if (e.target.id === 'new-number') { naming.text = e.target.value; const bad = badName(); e.target.setAttribute('aria-invalid', String(Boolean(bad))); $('#edit-says').textContent = bad; return; }
    const i = e.target.dataset.fare;
    if (i !== undefined) { touched = true; fares.fares[i] = Number(e.target.value); if (same().checked) match(Number(i)); holdDays(); draw(); }
    else if (e.target.matches('[data-one]')) { setDay(popDay, Number(e.target.value)); draw(); $('[data-one]')?.focus({ preventScroll: true }); }
    else if (e.target === same() && e.target.checked) { touched = true; match(0); holdDays(); draw(); }
  }
  function onSubmit(e) {
    if (!e.target.matches('[data-edit]')) return; e.preventDefault(); const { n } = naming, to = wanted(); if (to === n) return name(null); if (badName()) return;
    const done = renumber(ctx.save, n, to, ctx.now(), world); if (done.problem) { ctx.notice(wrong[done.problem]); return; }
    Object.assign(ctx.save, done.save); ctx.keep(); ctx.notice('Number changed. Everyone who has booked keeps their seat.'); ctx.redraw();
  }
  const onKey = (e) => { if (e.key === 'Escape' && naming) { e.preventDefault(); name(null); return; } if (e.key === 'Escape' && popDay) { const was = popDay; popDay = null; draw(); $(`[data-fare-day="${was}"]`)?.focus({ preventScroll: true }); } };

  if (open) bars = makeDemandBars($('[data-demand]'), ctx, { get: () => ({ ends, timetables: timetables(), fares: { [key]: fares } }) });
  else before = makeBeforeOpen($('[data-demand]'), ctx, { get: () => ({ from: A.iata, to: B.iata, planes: planesFor(world, ctx.save, ...ends).map((p) => p.id), fee: openingFee(world, ctx.save, key) }) });
  if (open) same().checked = Math.abs(fares.fares[0] / usual[0] - fares.fares[1] / usual[1]) * 100 < 1;
  root.addEventListener('click', onClick); root.addEventListener('input', onInput); root.addEventListener('submit', onSubmit); document.addEventListener('keydown', onKey); addEventListener('resize', layout);
  ctx.relayout = layout; draw();
  const timer = setInterval(() => { drawMap(); panel?.tick(); if (!panel && !popDay && !touched && !naming) draw(); }, ui.dashboardRefreshMs);
  return () => { clearInterval(timer); panel?.stop(); (bars ?? before).stop(); map.destroy(); root.removeEventListener('click', onClick); root.removeEventListener('input', onInput); root.removeEventListener('submit', onSubmit); document.removeEventListener('keydown', onKey); removeEventListener('resize', layout); };
}
