// Every flight by day: what has flown, what is in the air, and how the next ten days are selling. #operating-flights/<id> is one flight.
import { flownFor } from '../contract.js';
import { esc, icon, pill, placeName } from '../dom.js';
import { tabbedHead } from '../page-tabs.js';
import { showFlight } from './flight.js';
import { DAY, localAt } from '../../sim/clock.js';
import { airportOf } from '../../sim/demand.js';
import { homeZone, bookedBy, carries } from '../../sim/live.js';
import { flagsOf, flightById, flightsOnDay, isCancelled, isLate, outlook, stateOf } from '../../sim/network.js';

export const styles = ['network.tokens', 'network', 'schedules.tokens', 'schedules'];
// What each state and warning is called, and how its tag looks.
export const STATES = { planned: ['Scheduled', ''], boarding: ['Boarding', ''], air: ['In the Air', 'is-flying'], landed: ['Landed', 'is-good'], cancelled: ['Cancelled', 'is-bad'] };
export const FLAGS = { late: 'Late', loss: 'Loses Money', quiet: 'Few Passengers', 'sold-out': 'Sold Out Early' };
const SORTS = { leaves: 'Leaving Time', full: 'Fullest', emptiest: 'Emptiest', profit: 'Highest Profit', number: 'Flight Number' };
// Kept while the player looks at one flight and comes back.
const view = { day: null, show: 'all', sort: 'leaves', text: '', atHome: false, look: false, from: '', to: '', craft: '', full: '', most: 0 };

export function show(root, ctx, id = '') {
  const flight = id && flightById(ctx.save, decodeURIComponent(id)); return flight ? showFlight(root, ctx, flight) : showList(root, ctx);
}

function showList(root, ctx) {
  const { world, save, fmt, home, isPhone } = ctx, zone = homeZone(world, save), { ui } = world.settings, { fillBands, filtersFrom, flightsShown } = world.settings.network, city = (iata) => esc(placeName(airportOf(world, iata))), plane = (f) => save.fleet.find((a) => a.id === f.aircraft)?.registration ?? 'Returned';
  const today = () => localAt(ctx.now(), zone).day, first = () => Math.min(today() - 1, Math.max(today() - world.flying.keepDays, localAt(save.foundedAt, zone).day)), last = () => today() + world.bookings.openDaysAhead - 1, { daysShown, daysShownTablet } = world.settings.network, week = document.documentElement.dataset.size === 'tablet' ? daysShownTablet : daysShown;
  let from = Math.min(Math.max((view.day ?? today()) - 1, first()), last() - week + 1); view.day ??= today(); view.most ||= flightsShown;
  if (view.day < first() || view.day > last()) view.day = today();

  root.innerHTML = `<div class="page">${tabbedHead(ctx, 'Operating Flights', 'Every flight by day. Choose one to see how it sold and what it made.')}
    <section class="card"><div class="net-days"><button type="button" class="net-step" data-step="-1" aria-label="Earlier days">${icon('arrow-left')}</button><div class="net-strip" role="group" aria-label="Day"></div><button type="button" class="net-step" data-step="1" aria-label="Later days">${icon('arrow-right')}</button></div>
      <div class="net-tools"><div class="segment net-kinds" role="group" aria-label="Flights to show"></div>
        <div class="field is-find"><div class="picker search">${icon('search')}<input type="search" data-find placeholder="Flight, City or Aircraft" aria-label="Find a flight, city or aircraft" autocomplete="off" spellcheck="false"></div></div>
        <span class="choose"><select data-sort aria-label="Order">${Object.entries(SORTS).map(([key, name]) => `<option value="${key}" ${key === view.sort ? 'selected' : ''}>${name}</option>`).join('')}</select>${icon('chevron-right')}</span>
        <span class="net-ticks"><label class="tick"><input type="checkbox" data-look ${view.look ? 'checked' : ''}>Needs a Look</label><label class="tick"><input type="checkbox" data-home ${view.atHome ? 'checked' : ''}>${esc(placeName(home))} Time</label></span></div>
      <div data-filters></div><p class="net-sum" aria-live="polite"></p><div data-flights></div></section></div>`;
  const $ = (s) => root.querySelector(s); $('[data-find]').value = view.text;

  // Only what flies this day can be chosen, and a short day needs none of it.
  const FILTERS = { from: ['From', 'Any', (x) => x.f.from], to: ['To', 'Any', (x) => x.f.to], craft: ['Aircraft', 'Any', (x) => x.f.aircraft], full: ['Seats Filled', 'Any', (x) => (x.f.seats && x.state !== 'cancelled' ? fillBands.find((b) => x.booked / x.f.seats >= b.from && x.booked / x.f.seats < b.until)?.id : null)] };
  function drawFilters(all) {
    const called = { from: city, to: city, craft: (id) => esc(plane({ aircraft: id })), full: (id) => esc(fillBands.find((b) => b.id === id).name) }, box = $('[data-filters]');
    const html = all.length < filtersFrom ? '' : `<div class="sc-panel">${Object.entries(FILTERS).map(([key, [label, any, of]]) => { const has = new Set(all.map(of).filter((x) => x !== null && x !== undefined)), list = key === 'full' ? fillBands.map((b) => b.id).filter((id) => has.has(id)) : [...has].sort((a, b) => called[key](a).localeCompare(called[key](b))); if (!list.some((x) => String(x) === view[key])) view[key] = ''; return `<div><span class="label">${label}</span><span class="choose"><select data-only="${key}" aria-label="${label}"><option value="">${any}</option>${list.map((x) => `<option value="${esc(String(x))}">${called[key](x)}</option>`).join('')}</select>${icon('chevron-right')}</span></div>`; }).join('')}</div>`;
    if (!html) for (const key of Object.keys(FILTERS)) view[key] = '';
    // Left alone while nothing has changed, so an open list doesn't close under the player.
    if (box.dataset.was !== html) { box.dataset.was = html; box.innerHTML = html; }
    box.querySelectorAll('select').forEach((x) => { x.value = view[x.dataset.only]; });
  }

  const about = (f, now) => ({ f, state: stateOf(world, f, now), flags: flagsOf(world, save, f, now), out: outlook(world, save, f), booked: isCancelled(f) ? f.sold : bookedBy(world, f, now).sold });
  const dayName = (day) => ({ [-1]: 'Yesterday', 0: 'Today', 1: 'Tomorrow' })[day - today()] ?? fmt.dayName(day * DAY, 'UTC');
  function drawDays() {
    const now = ctx.now();
    const [start, length] = isPhone() ? [first(), last() - first() + 1] : [from, week];
    $('.net-strip').innerHTML = Array.from({ length }, (_, i) => start + i).map((day) => {
      const list = flightsOnDay(save, day, zone).filter((f) => carries(f) && !isCancelled(f)), seats = list.reduce((sum, f) => sum + f.seats, 0), sold = list.reduce((sum, f) => sum + bookedBy(world, f, now).sold, 0);
      return `<button type="button" data-day="${day}" aria-pressed="${day === view.day}"><small>${dayName(day)}</small><b>${fmt.shortDay(day * DAY, 'UTC')}</b><small>${list.length ? `${fmt.count(list.length, 'Flight', 'Flights')}</small><small>${seats ? `${fmt.percent(sold / seats)} ${day < today() ? 'Full' : 'Booked'}` : list.some((f) => f.contract) ? 'Contract' : 'Freight'}` : 'No Flights'}</small></button>`;
    }).join('');
    $('[data-step="-1"]').disabled = from <= first(); $('[data-step="1"]').disabled = from + week > last(); if (isPhone()) toDay();
  }

  function draw() {
    const now = ctx.now(), all = flightsOnDay(save, view.day, zone).map((f) => about(f, now)), future = view.day >= today();
    const kinds = { all: ['All', () => true], planned: ['Scheduled', (x) => x.state === 'planned' || x.state === 'boarding'], air: ['In the Air', (x) => x.state === 'air'], landed: ['Landed', (x) => x.state === 'landed'], late: ['Late', (x) => isLate(world, x.f)], cancelled: ['Cancelled', (x) => x.state === 'cancelled'], others: ['For Other Airlines', (x) => Boolean(x.f.contract)], empty: ['Flown Empty', (x) => !x.f.seats && !x.f.contract] };
    // Only the kinds this day has, so there is never a button that shows nothing.
    const counts = Object.entries(kinds).map(([key, [name, is]]) => [key, name, all.filter(is).length]).filter(([key, , n]) => key === 'all' || n);
    if (!counts.some(([key]) => key === view.show)) view.show = 'all';
    $('.net-kinds').innerHTML = counts.map(([key, name, n]) => `<button type="button" data-kind="${key}" aria-pressed="${key === view.show}">${name}<span>${fmt.whole(n)}</span></button>`).join('');
    drawFilters(all); const typed = view.text.trim().toLowerCase(), words = ({ f }) => [`${save.airline.iata}${f.number}`, `${save.airline.iata} ${f.number}`, f.from, f.to, placeName(airportOf(world, f.from)), placeName(airportOf(world, f.to)), `${f.from}-${f.to}`, plane(f)].join('|').toLowerCase();
    const load = (x) => (x.f.seats ? x.out.sold / x.f.seats : -1), order = { leaves: () => 0, full: (a, b) => load(b) - load(a), emptiest: (a, b) => load(a) - load(b), profit: (a, b) => b.out.profit - a.out.profit, number: (a, b) => a.f.number - b.f.number }[view.sort];
    const list = all.filter(kinds[view.show][1]).filter((x) => !view.look || x.flags.length).filter((x) => Object.entries(FILTERS).every(([key, [, , of]]) => !view[key] || String(of(x)) === view[key])).filter((x) => !typed || words(x).includes(typed)).sort(order), some = list.slice(0, view.most);
    const money = all.reduce((sum, x) => sum + x.out.profit, 0), flown = all.filter((x) => x.f.seats && x.state !== 'cancelled'), seats = flown.reduce((sum, x) => sum + x.f.seats, 0), people = flown.reduce((sum, x) => sum + x.out.sold, 0), sure = all.every((x) => x.out.sure);
    $('.net-sum').innerHTML = all.length ? `<b>${fmt.day(view.day * DAY, 'UTC')}</b> ${seats ? `${fmt.whole(people)} ${sure ? 'passengers' : 'passengers likely'}, ${fmt.percent(people / seats)} full. ` : ''}Flight profit <b class="${money < 0 ? 'bad' : 'good'}">${fmt.change(money)}</b>${sure ? '' : ' <span>Estimate</span>'}, before rent and airport bills.` : '';
    const box = $('[data-flights]');
    if (!list.length) { box.innerHTML = `<p class="empty">${all.length ? '<b>Nothing Matches</b>Choose another kind of flight, or clear the search and the lists above.' : !save.routes.length ? '<b>No Flights Yet</b>Plan a week on one of your routes. Each flight will be listed here on the day it leaves.' : `<b>No Flights This Day</b>${future ? 'Nothing leaves on this day with the weeks you have planned.' : 'Nothing flew on this day.'}`}</p>`; return; }
    const at = (ms, iata) => fmt.time(ms, view.atHome ? zone : airportOf(world, iata).zone), link = (f) => `#operating-flights/${encodeURIComponent(f.id)}`, late = (x) => (isLate(world, x.f) ? `${fmt.whole(x.f.lateMinutes)} Min Late` : '');
    const times = (x) => (isCancelled(x.f) ? [x.f.plannedLeavesAt, x.f.plannedLandsAt] : [x.f.leavesAt, x.f.landsAt]), tags = (x) => [pill(...STATES[x.state]), ...(late(x) ? [pill(late(x), 'is-bad')] : []), ...x.flags.filter((flag) => FLAGS[flag] && flag !== 'late').map((flag) => pill(FLAGS[flag], flag === 'loss' ? 'is-bad' : 'is-warn'))].join('');
    const profit = (x) => (x.state === 'cancelled' ? '-' : `<b class="${x.out.profit < 0 ? 'bad' : ''}">${fmt.change(x.out.profit)}</b>${x.out.sure ? '' : '<small>Estimate</small>'}`), full = (x) => (x.state === 'cancelled' ? `${fmt.whole(x.booked)} Moved` : x.f.freight ? 'Freight' : !x.f.seats ? flownFor(world, save, x.f) ?? 'No Passengers' : `<span class="net-load"><i class="meter"><i style="--v:${x.booked / x.f.seats}"></i></i><b>${fmt.percent(x.booked / x.f.seats)}</b></span><small>${fmt.whole(x.booked)} of ${fmt.whole(x.f.seats)}${x.f.left ? '' : ' Booked'}</small>`);
    box.innerHTML = isPhone()
      ? `<ul class="net-list">${some.map((x) => { const [a, b] = times(x); return `<li><a href="${link(x.f)}"><span class="net-when"><b>${at(a, x.f.from)}</b><small>${at(b, x.f.to)}</small></span><span><b>${city(x.f.from)} to ${city(x.f.to)}</b><small>${esc(save.airline.iata)} ${x.f.number}, ${esc(plane(x.f))}</small></span><span class="net-money">${profit(x)}</span><span class="net-tags">${x.f.seats && x.state !== 'cancelled' ? `<em>${fmt.percent(x.booked / x.f.seats)} ${x.f.left ? 'Full' : 'Booked'}</em>` : x.f.freight ? '<em>Freight</em>' : x.f.contract ? `<em>${flownFor(world, save, x.f)}</em>` : ''}${tags(x)}</span></a></li>`; }).join('')}</ul>`
      : `<table class="net-table"><thead><tr><th scope="col">Flight</th><th scope="col">Route</th><th scope="col">Leaves</th><th scope="col">Lands</th><th scope="col">Aircraft</th><th scope="col">Seats Filled</th><th scope="col" class="num">Profit</th><th scope="col">Status</th></tr></thead><tbody>${some.map((x) => { const { f } = x, [a, b] = times(x); return `<tr><td><a href="${link(f)}">${esc(save.airline.iata)} ${f.number}</a></td><td><b>${f.from}</b> to <b>${f.to}</b><small class="net-cities">${city(f.from)} to ${city(f.to)}</small></td><td>${at(a, f.from)}${!isLate(world, f) ? '' : `<small><s>${at(f.plannedLeavesAt, f.from)}</s></small>`}</td><td>${at(b, f.to)}${!isLate(world, f) ? '' : `<small><s>${at(f.plannedLandsAt, f.to)}</s></small>`}</td><td>${esc(plane(f))}</td><td>${full(x)}</td><td class="num">${profit(x)}</td><td><span class="chips">${tags(x)}</span></td></tr>`; }).join('')}</tbody></table>`;
    if (some.length < list.length) box.insertAdjacentHTML('beforeend', `<p class="list-more"><button type="button" class="button" data-more>Show More</button><span>${fmt.whole(some.length)} of ${fmt.count(list.length, 'Flight', 'Flights')}</span></p>`);
  }
  // Another choice of flights starts from the top again.
  const again = () => { view.most = flightsShown; draw(); };
  // Keeps the chosen day in the middle of a phone's row of days.
  function toDay() { const strip = $('.net-strip'), b = strip.querySelector('[aria-pressed="true"]'); if (b) strip.scrollLeft = b.offsetLeft - strip.offsetLeft - (strip.clientWidth - b.offsetWidth) / 2; }
  const both = () => { drawDays(); draw(); };
  root.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return; const { day, kind, step } = b.dataset;
    if ('more' in b.dataset) { const seen = view.most; view.most += flightsShown; draw(); $('[data-flights]').querySelectorAll('tbody a, li > a')[seen]?.focus({ preventScroll: true }); }
    if (day) { view.day = Number(day); view.show = 'all'; view.most = flightsShown; both(); root.querySelector(`[data-day="${day}"]`)?.focus({ preventScroll: true }); }
    if (kind) { view.show = kind; again(); root.querySelector(`[data-kind="${kind}"]`)?.focus({ preventScroll: true }); }
    if (step) { from = Math.min(Math.max(from + Number(step) * week, first()), last() - week + 1); view.day = Math.min(Math.max(view.day, from), from + week - 1); both(); }
  };
  root.oninput = (e) => { if (e.target.matches('[data-find]')) { view.text = e.target.value; again(); } };
  root.onchange = (e) => { const t = e.target; if (t.matches('[data-sort]')) view.sort = t.value; else if (t.matches('[data-only]')) view[t.dataset.only] = t.value; else if (t.matches('[data-look]')) view.look = t.checked; else if (t.matches('[data-home]')) view.atHome = t.checked; else return; again(); };
  ctx.relayout = both; both(); const timer = setInterval(both, ui.dashboardRefreshMs);
  return () => { clearInterval(timer); root.onclick = root.oninput = root.onchange = null; };
}
