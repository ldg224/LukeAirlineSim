// Every route in the region: how many people fly it, who carries them and whether this airline may. #market-overview/MEL-HBA is one route.
import { backTo, esc, icon, listMore, pill, placeName, pageHead } from '../dom.js';
import { bindPicker, searchAirports } from '../picker.js';
import { ALSO, withOthers } from '../sister-note.js';
import { named } from '../tail.js';
import { airportOf, airportPeople, isGuess, rivalFlights } from '../../sim/demand.js';
import { marketToday } from '../../sim/live.js';
import { isLiving } from '../../sim/living.js';
import { inShared } from '../../sim/living-skies.js';
import { limitFor } from '../../sim/rights.js';
import { workShare } from '../../sim/service.js';
import { WEEK, DAY } from '../../sim/clock.js';
import { refMonday } from '../../sim/timetable.js';
import { marketsFrom, pickMarkets, myShares, whoFlies, peopleByDay, craftsFor, limitLeft } from '../../sim/markets.js';

export const needs = ['markets'];
export const styles = ['market-overview.tokens', 'market-overview'];

const SHOW = [['all', 'All'], ['home', 'Domestic'], ['abroad', 'International'], ['quiet', 'Nobody Flies']];
// Far too many pairs of airports have no flights to list them all, so that choice needs a place to start from. Where the airlines run themselves, Everywhere is the routes people know, and many have nobody on them.
const UNFLOWN = 'quiet';
const COLUMNS = [['route', 'Route'], ['km', 'Distance'], ['people', 'Passengers a Week'], ['flights', 'Rival Flights a Week'], ['filled', 'Seats Filled'], ['fare', 'Usual Fare'], ['mine', 'Your Share']];
// How the player left the list. It lasts while the game is open, so coming back from a route finds the same place.
let view = null;

export function show(root, ctx, id = '') {
  const pair = id.split('-'), isPair = pair.length === 2 && pair[0] !== pair[1] && pair.every((c) => airportOf(ctx.world, c));
  return isPair ? showMarket(root, ctx, pair) : showList(root, ctx);
}

const unitOf = (limit) => ({ seats: ['seat', 'seats'], flights: ['flight', 'flights'], b747: ['large aircraft', 'large aircraft'] })[limit.unit];
const refused = { 'between-foreign-countries': 'Your airline may only sell flights to and from its own country, not between two others.', 'no-international-airport': 'One of these airports takes no overseas flights.', other: 'The agreement between the two countries does not allow this route.' };

function showList(root, ctx) {
  const { world, save, fmt, home, isPhone } = ctx, now = ctx.now(), living = isLiving(save), { rows } = world.markets, shares = myShares(world, save, now, world.settings.ui.lookBackDays);
  if (view?.home !== home.iata) view = { home: home.iata, from: home.iata, show: 'all', allowed: true, sort: 'people', down: true, many: rows };
  root.innerHTML = `<div class="page">${pageHead('Market Overview', 'Every route people fly in the region, and how well the airlines on it are doing.')}
    <section class="card market-list"><div class="market-tools">
      <div class="field"><label for="market-from">From</label><div class="picker search">${icon('search')}<input id="market-from" type="search" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="market-from-list" aria-autocomplete="list"><ul id="market-from-list" role="listbox" aria-label="Airports" hidden></ul></div></div>
      <button type="button" class="button" data-anywhere></button><span class="segment" role="group" aria-label="Routes to show">${SHOW.map(([key, name]) => `<button type="button" data-show="${key}">${name}</button>`).join('')}</span>
      <label class="tick"><input type="checkbox" data-allowed><span>Only Where You May Fly</span></label></div><div data-list></div></section></div>`;
  const $ = (s) => root.querySelector(s), box = $('#market-from'), wide = (n, most) => `--v:${most ? n / most : 0}`;

  function draw() {
    const all = marketsFrom(world, save, home.iata, view.from), list = pickMarkets(all, view, now, shares), shown = list.slice(0, view.many), most = Math.max(...list.map((x) => x.market.peopleAWeek)), from = view.from && airportOf(world, view.from);
    box.value = from ? placeName(from) : ''; box.placeholder = from ? placeName(from) : 'Any Airport'; $('[data-anywhere]').textContent = from ? 'Everywhere' : `From ${placeName(home)}`; $('[data-allowed]').checked = view.allowed;
    for (const b of root.querySelectorAll('[data-show]')) { b.setAttribute('aria-pressed', b.dataset.show === view.show); b.hidden = !from && !living && b.dataset.show === UNFLOWN; }
    const name = (x) => (from ? esc(placeName(x.b)) : `${esc(placeName(x.a))} to ${esc(placeName(x.b))}`), link = (x) => `<a class="row-button" href="#market-overview/${x.a.iata}-${x.b.iata}">${name(x)}</a>`, place = (x) => [x.b.iata, x.b.country === home.country ? '' : esc(world.region.countries[x.b.country])].filter(Boolean).join(', ');
    const guess = (m) => (isGuess(m) ? '<abbr title="Estimate">est.</abbr>' : ''), mine = (x) => (shares.get(x.id) ? `<b>${fmt.percent(shares.get(x.id))}</b>` : x.limit.allowed ? '<span class="dim">-</span>' : pill('Not Allowed', 'is-bad')), bar = (x) => `<span class="meter"><i style="${wide(x.market.peopleAWeek, most)}"></i></span>`;
    const sorter = `<div class="field market-sort"><label for="market-sort">Sort By</label><select id="market-sort">${COLUMNS.map(([key, label]) => `<option value="${key}" ${key === view.sort ? 'selected' : ''}>${label}</option>`).join('')}</select></div>`, nights = (m) => (rivalFlights(m) ? fmt.whole(rivalFlights(m)) : 'None');
    $('[data-list]').innerHTML = !list.length ? `<p class="empty"><b>No Routes to Show</b>${view.allowed ? 'Try another airport, or include routes you may not fly.' : 'Try another airport or another kind of route.'}</p>` : `${isPhone()
      ? `${sorter}<ul class="near-phone">${shown.map((x) => `<li><span class="chip">${x.b.iata}</span><div>${link(x)}<small>${fmt.km(x.market.km)}, ${rivalFlights(x.market) ? fmt.count(rivalFlights(x.market), 'Rival Flight', 'Rival Flights') : 'Nobody Flies It'}</small>${bar(x)}</div><div><b>${fmt.whole(Math.round(x.market.peopleAWeek))}</b>${guess(x.market)}<small>${x.limit.allowed ? (shares.get(x.id) ? `You Carry ${fmt.percent(shares.get(x.id))}` : `${fmt.money(x.market.fare(x.a, now))} Fare`) : 'Not Allowed'}</small></div></li>`).join('')}</ul>`
      : `<table class="route-list market-table"><thead><tr>${COLUMNS.map(([key, label], i) => `<th scope="col" class="${i ? 'num' : ''} ${key === 'people' ? 'is-people' : ''}" aria-sort="${key !== view.sort ? 'none' : view.down ? 'descending' : 'ascending'}"><button type="button" data-sort="${key}">${label}${icon('chevron-right')}</button></th>`).join('')}</tr></thead><tbody>${shown.map((x) => `<tr><td>${link(x)}<small>${place(x)}</small></td><td class="num">${fmt.km(x.market.km)}</td><td class="num is-people">${bar(x)}<b>${fmt.whole(Math.round(x.market.peopleAWeek))}</b>${guess(x.market)}</td><td class="num">${nights(x.market)}</td><td class="num">${x.market.seatsFilled ? fmt.percent(x.market.seatsFilled) : '<span class="dim">-</span>'}</td><td class="num">${fmt.money(x.market.fare(x.a, now))}</td><td class="num">${mine(x)}</td></tr>`).join('')}</tbody></table>`}
      ${listMore(fmt, shown.length, list.length)}<p class="hint market-note">${living ? `Passengers count both ways, and more come back once somebody flies a route.${isPhone() ? '' : ' Seats Filled is what the other airlines sold last week, and fares are estimates.'}` : `Passengers count both ways. "est." is our estimate, the rest are published.${isPhone() ? '' : ' Seats Filled is only known where it is published, and fares are estimates.'}`}</p>`;
  }
  const change = (next) => { view = { ...view, ...next }; draw(); };
  bindPicker(box, $('#market-from-list'), { find: (text) => searchAirports(world, text), nothing: 'No airport found. Try a city or an airport code.', onPick: (x) => { change({ from: x.value.iata, many: rows }); box.blur(); } });
  box.addEventListener('focus', () => box.select()); box.addEventListener('blur', () => { box.value = view.from ? placeName(airportOf(world, view.from)) : ''; });
  root.addEventListener('click', onClick); root.addEventListener('change', onChange);
  function onClick(e) {
    const t = e.target.closest('button'), d = t?.dataset; if (!d) return;
    if (d.show) change({ show: d.show, many: rows });
    else if (d.anywhere !== undefined) change({ from: view.from ? null : home.iata, many: rows, show: view.from && !living && view.show === UNFLOWN ? SHOW[0][0] : view.show });
    else if (d.more !== undefined) { const at = view.many; change({ many: view.many + rows }); root.querySelectorAll('[data-list] a')[at]?.focus({ preventScroll: true }); }
    else if (d.sort) { change(d.sort === view.sort ? { down: !view.down } : { sort: d.sort, down: d.sort !== 'route' }); $(`[data-sort="${d.sort}"]`).focus({ preventScroll: true }); }
  }
  function onChange(e) { if (e.target.dataset.allowed !== undefined) change({ allowed: e.target.checked, many: rows }); else if (e.target.id === 'market-sort') { change({ sort: e.target.value, down: e.target.value !== 'route' }); $('#market-sort').focus({ preventScroll: true }); } }
  ctx.relayout = draw; draw();
  return () => { root.removeEventListener('click', onClick); root.removeEventListener('change', onChange); };
}

// The player's other airlines that fly it join in as soon as they have been flown up to now.
function showMarket(root, ctx, pair) {
  drawMarket(root, ctx, pair, []); return withOthers(ctx, (all) => { const here = all.filter((s) => s.routes.some((r) => pair.every((c) => r.ends.includes(c)))); if (here.length) drawMarket(root, ctx, pair, here); });
}
function drawMarket(root, ctx, pair, others) {
  const { world, save, fmt, fig, home } = ctx, now = ctx.now(), ends = pair[1] === home.iata ? [pair[1], pair[0]] : pair, [A, B] = ends.map((c) => airportOf(world, c)), market = marketToday(world, save, ...ends), limit = limitFor(world, home.country, A, B), { lookBackDays } = world.settings.ui;
  const cityA = esc(placeName(A)), cityB = esc(placeName(B)), who = whoFlies(world, save, A, B, now, lookBackDays, others), crafts = craftsFor(world, save, A, B), days = peopleByDay(world, market), busiest = Math.max(...days.map((d) => d.people)), dayName = (d) => fmt.dayName((refMonday(now) + WEEK.indexOf(d)) * DAY, 'UTC');
  const guess = isGuess(market) ? ', Estimate' : '', flights = rivalFlights(market), fares = [market.fare(A, now), market.fare(B, now)], left = limit.allowed && !limit.unlimited ? limitLeft(world, save, limit) : null, parts = market.abroad ? 'International' : `Inside ${esc(world.region.countries[A.country])}`;
  const rights = !limit.allowed ? refused[limit.why] ?? refused.other : limit.unlimited ? (market.abroad ? 'No limit on flights between the two countries.' : 'No limit on flights.') : `${fmt.count(left, ...unitOf(limit))} a week left between the two countries${limit.source === 'estimate' ? ', our estimate' : ''}.`;
  const carriers = [...(who.share || who.flights ? [{ airline: save.airline, share: who.share, flights: who.flights }] : []), ...who.rivals];
  const strip = [['Passengers a Week', fig(fmt.whole(Math.round(market.peopleAWeek))), `Both Ways${guess}`], ['Rival Flights a Week', fig(fmt.whole(flights)), flights ? `Both Ways${market.flightsKnown ? '' : ', Estimate'}` : 'Nobody Flies It'], ...(market.seatsFilled ? [['Seats Filled', fig(fmt.percent(market.seatsFilled)), 'On Rival Flights']] : []), ['Usual Fare', fig(fmt.money(fares[0])), fares[0] === fares[1] ? 'One Way, Estimate' : `${fmt.money(fares[1])} From ${cityB}, Estimate`], ['Flying for Work', fig(fmt.percent(workShare(world, ...ends))), 'Estimate']];
  const facts = (a) => { const p = airportPeople(world, a), long = Math.max(0, ...a.runways.map((r) => r.lengthM)), shut = world.curfews.curfews.find((c) => c.iata === a.iata); return `<div><h3>${esc(a.name)}</h3><dl><div><dt>Passengers a Year</dt><dd>${fmt.whole(Math.round(p.people))}${p.known ? '' : ', Estimate'}</dd></div><div><dt>Longest Runway</dt><dd>${long ? fmt.m(long) : 'Not Recorded'}</dd></div><div><dt>Closed at Night</dt><dd>${shut ? `${shut.from} to ${shut.until}` : 'No'}</dd></div></dl></div>`; };
  const why = (c) => (!c.checks.range.ok ? pill(`${fmt.km(Math.ceil(c.checks.range.over))} Too Far`, 'is-bad') : c.checks.runway.ok === false ? pill(`${esc(placeName(c.checks.runway.at))} Runway Too Short`, 'is-bad') : c.checks.runway.ok === null ? pill('Runway Not Recorded', 'is-warn') : pill(`${fmt.lasts(c.ms)} Each Way`, 'is-good', 'check'));
  const wanted = world.appeal.departures.map((p) => ({ ...p, by: Math.round((p.times - 1) * 100) })), times = wanted.map((p) => `<li><b>${p.from} to ${p.until}</b><span class="${p.by > 0 ? 'good' : 'bad'}">${Math.abs(p.by)}% ${p.by > 0 ? 'More' : 'Fewer'} Choose It</span></li>`).join('');
  root.innerHTML = `<div class="page market-page"><header class="page-head"><div>${backTo('#market-overview', 'Market Overview')}<h1>${cityA} to ${cityB}</h1><p>${fmt.km(market.km)}, ${parts}. ${rights}</p></div><div class="actions">${limit.allowed ? `<a class="button is-main" href="#routes/${ends.join('-')}">Plan Flights</a>` : pill('Not Allowed to Fly', 'is-bad')}</div></header>
  <dl class="card strip market-strip" style="--of:${strip.length}">${strip.map(([name, value, note]) => `<div><dt>${name}</dt><dd>${value}</dd><p>${note}</p></div>`).join('')}</dl>
  <div class="pair"><section class="card"><header class="card-head"><div><h2>Who Flies It</h2><p>${carriers.length ? inShared(save) ? `Share of the people who want to fly here, over the last ${fmt.whole(lookBackDays)} days. The rest aren’t flying yet.` : `Share of passengers, our estimate${who.share ? `. Yours is from the last ${fmt.whole(lookBackDays)} days` : ''}.` : ''}</p></div></header>${carriers.length ? `<div class="choice-bar">${carriers.map((c) => `<i style="--v:${c.share};--c:${esc(c.airline.colour)}"></i>`).join('')}</div><ul class="rivals market-rivals">${carriers.map((c) => `<li><div class="market-airline"><b>${named(c.airline)}</b><small>${c.yours ? `${ALSO}, ` : ''}${fmt.count(c.flights, 'Flight', 'Flights')} a Week${c.type ? `, ${esc(c.type.name)}` : ''}</small></div><span>${c.fareTimes ? `About ${fmt.money(Math.round(c.fareTimes * fares[0]))}` : ''}</span><b>${c.share && !Math.round(c.share * 100) ? '&lt;1%' : fmt.percent(c.share)}</b></li>`).join('')}</ul>` : `<p class="empty"><b>No Airline Flies Between Them</b>People on this route change planes or don't travel. A new flight would have it to itself.</p>`}</section>
  <section class="card"><header class="card-head"><div><h2>When People Fly</h2><p>Passengers each day, both ways. Our estimate.</p></div></header><ul class="chart market-days">${days.map((d) => `<li><b>${fmt.whole(Math.round(d.people))}</b><i style="--v:${d.people / busiest}"></i><span>${dayName(d.day)}</span></li>`).join('')}</ul><ul class="market-times" aria-label="Times to leave">${times}</ul></section></div>
  <div class="pair"><section class="card"><header class="card-head"><h2>The Airports</h2></header><div class="market-airports">${facts(A)}${facts(B)}</div></section>
  <section class="card"><header class="card-head"><div><h2>${save.fleet.length ? 'Your Aircraft Here' : 'Aircraft for Lease Here'}</h2></div></header><ul class="market-crafts">${crafts.map((c) => `<li><div><b>${esc(c.name)}</b><small>${fmt.count(c.seats, 'Seat', 'Seats')}</small></div>${why(c)}</li>`).join('')}</ul></section></div></div>`;
}
