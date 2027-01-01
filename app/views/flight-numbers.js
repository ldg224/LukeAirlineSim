// All Flights: every flight number of the airline in one list. The pencil beside a number changes it, as on a route's page. Fares are changed there and in Pricing.
// #flight-numbers/<number> is one of them: its next flights, how it has done, its fares and its number.
import { meetRows } from '../meets.js';
import { alsoText, codesOn, partnerNumbers } from '../codes.js';
import { meetings } from '../../sim/routes.js';
import { unsaved } from '../unsaved.js';
import { backTo, esc, icon, pageHead, pill, placeName } from '../dom.js';
import { numberEditor, renumberWrong } from '../numbers.js';
import { MINUTE, HOUR, DAY, WEEK, localAt, mondayOf, weekday } from '../../sim/clock.js';
import { airportOf, leavingAppeal } from '../../sim/demand.js';
import { bookedBy, homeZone, marketAt, numberFare } from '../../sim/live.js';
import { everyNumber, flagsOf, isLate, numberProblem, numbersOf, otherWay, outlook, renumber, resultsOf } from '../../sim/network.js';
import { effectOn, profileOn, usualTimes } from '../../sim/service.js';
import { planFor } from '../../sim/live.js';
import { draftOf, levelOf, percentLimits, percentOn, setFlight, tryDraft, withFares } from '../../sim/pricing.js';
import { cabinFare } from '../../sim/seating.js';

export const needs = ['pricing'];
export const styles = ['network.tokens', 'network', 'schedules.tokens', 'schedules', 'partners.tokens', 'partners', 'ally'];
const last = (world) => world.cabin.classes.at(-1).id;
const LEVELS = { flight: 'Its Own', route: "Its Route's", airline: "The Airline's" };
// Saves new flight fares. Whoever has booked keeps their price.
function saveFares(ctx, draft) { const done = ctx.act('pricing', (mine, s, out) => { Object.assign(mine, withFares(s, draft).pricing); out.resell(); }); ctx.notice(done.problem ? 'These fares could not be saved.' : 'Fares saved. Everyone who has booked keeps their price.'); return !done.problem; }
const effectText = (fmt, by) => (Math.abs(by) < 1000 / 2 ? 'Changes Little' : `${by > 0 ? 'Adds' : 'Loses'} About ${fmt.money(Math.round(Math.abs(by) / 1000) * 1000)} a Week`);

export function show(root, ctx, id = '') {
  const one = id && numbersOf(ctx.world, ctx.save, ctx.now()).find((x) => String(x.n) === id); return one ? showNumber(root, ctx, one.n) : showList(root, ctx);
}
const clock = (fmt, minutes) => fmt.time(minutes * MINUTE, 'UTC');
const fareText = ({ world, save, fmt, now }, x, route) => { if (x.plane.freighter) return 'Freight Only'; const all = x.days.map((d) => numberFare(world, save, route, x.from, d, x.n, now())), [low, high] = [Math.min(...all), Math.max(...all)]; return low === high ? fmt.money(low) : `${fmt.money(low)} to ${fmt.money(high)}`; };
const dots = (fmt, days) => `<span class="net-week" aria-label="${days.length === WEEK.length ? 'Every day' : days.join(', ')}">${WEEK.map((d) => `<i class="${days.includes(d) ? 'is-on' : ''}">${d[0]}</i>`).join('')}</span>`;
const SORTS = { number: 'Flight Number', leaves: 'Leaving Time', from: 'Leaves From', aircraft: 'Aircraft', full: 'Fullest', emptiest: 'Emptiest', profit: 'Highest Profit', loss: 'Lowest Profit' };
// Kept while the player looks at one flight and comes back.
const view = { text: '', sort: 'number', route: '', day: '', time: '', craft: '', most: 0 };

function showList(root, ctx) {
  const { world, save, fmt, isPhone } = ctx, { allFlightsShown, filtersFrom, timesOfDay } = world.settings.network, now = ctx.now(), city = (iata) => placeName(airportOf(world, iata)), zone = homeZone(world, save), landed = new Map();
  for (const f of save.flights) if (f.landed) landed.set(f.number, [...(landed.get(f.number) ?? []), f]);
  const all = everyNumber(world, save, now).map((x) => { const own = x.draft?.fares?.[x.route], route = save.routes.find((r) => r.id === x.route) ?? { id: x.route, ends: x.route.split('-'), ...own }; return { ...x, ends: route, done: resultsOf(world, landed.get(x.n) ?? []), fare: route.fares || x.plane.freighter ? fareText(ctx, x, route) : '-' }; }), name = (r) => r.ends.map(city).join(' to '); view.most ||= allFlightsShown;
  const unique = (of) => [...new Map(all.map(of)).entries()].sort((a, b) => a[1].localeCompare(b[1])), FILTERS = { route: ['Route', 'Any Route', unique((x) => [x.route, name(x.ends)])], day: ['Day', 'Any Day', WEEK.map((d) => [d, fmt.weekday((mondayOf(Math.floor(now / DAY)) + WEEK.indexOf(d)) * DAY, 'UTC')])], time: ['Leaves', 'Any Time', timesOfDay.map((t) => [t.id, t.name])], craft: ['Aircraft', 'Any Aircraft', unique((x) => [String(x.plane.id), x.plane.registration])] };
  // A short list needs no filters, and one kept from before may have nothing left to find.
  const many = all.length >= filtersFrom; if (!many) view.text = ''; for (const [key, [, , list]] of Object.entries(FILTERS)) if (!many || !list.some(([v]) => v === view[key])) view[key] = '';
  const choose = (key, label, list, any = '') => `<span class="choose"><select data-set="${key}" aria-label="${label}">${any && `<option value="">${any}</option>`}${list.map(([v, text]) => `<option value="${esc(v)}" ${view[key] === v ? 'selected' : ''}>${esc(text)}</option>`).join('')}</select>${icon('chevron-right')}</span>`;
  root.innerHTML = `<div class="page">${pageHead('All Flights', all.length ? `Every flight in your normal week${all.some((x) => x.draft) ? ', and in weeks you haven\'t started' : ''}. Choose one to see its next days and how it has done.` : '')}
    <section class="card">${all.length ? `<div class="net-tools">${many ? `<div class="field is-find"><div class="picker search">${icon('search')}<input type="search" data-find placeholder="Flight, City or Aircraft" aria-label="Find a flight, city or aircraft" autocomplete="off" spellcheck="false" value="${esc(view.text)}"></div></div>` : ''}${choose('sort', 'Order', Object.entries(SORTS))}<p class="net-count" aria-live="polite"></p></div>${many ? `<div data-filters><div class="sc-panel">${Object.entries(FILTERS).map(([key, [label, any, list]]) => `<div><span class="label">${label}</span>${choose(key, label, list, any)}</div>`).join('')}</div></div>` : ''}` : ''}<div data-all></div></section></div>`;
  const $ = (s) => root.querySelector(s), box = $('[data-all]'), names = numberEditor(ctx, { $, draw: () => draw() });
  if (!all.length) { box.innerHTML = '<p class="empty"><b>No Flights Yet</b>Plan a week on one of your routes, and its flights will be listed here.</p>'; return; }
  // Numbers sold with a codeshare: the partner's beside each flight of ours, and ours on its flights in a list of their own.
  const also = (x) => { const text = x.starts || x.draft || x.plane.freighter ? '' : alsoText(ctx, codesOn(ctx, x, now)); return text && `<small>${text}</small>`; }, partners = partnerNumbers(ctx), shared = partners.length ? `<h2 class="net-shared">Your Numbers on Partners’ Flights</h2><ul class="pa-list ally-codes">${partners.map((x) => `<li><span><b>${esc(save.airline.iata)} ${x.code}</b><small>${x.way}</small></span><span>${x.text}</span></li>`).join('')}</ul>` : '';
  // A flight that hasn't landed yet comes after the ones that have.
  const by = (of, way) => (a, b) => { const [p, q] = [of(a), of(b)]; return p === null || q === null ? (p === null) - (q === null) : way * (p - q); }, load = (x) => x.done.load, profit = (x) => (x.done.flights ? x.done.profit : null);
  const orders = { number: () => 0, leaves: (a, b) => a.leaves - b.leaves, from: (a, b) => city(a.from).localeCompare(city(b.from)) || a.leaves - b.leaves, aircraft: (a, b) => a.plane.registration.localeCompare(b.plane.registration) || a.leaves - b.leaves, full: by(load, -1), emptiest: by(load, 1), profit: by(profit, -1), loss: by(profit, 1) };
  const words = (x) => [`${save.airline.iata}${x.n}`, `${save.airline.iata} ${x.n}`, x.from, x.to, city(x.from), city(x.to), `${x.from}-${x.to}`, x.plane.registration].join('|').toLowerCase(), weekly = (list) => list.reduce((sum, x) => sum + (x.draft ? 0 : x.days.length), 0);
  function draw() {
    const typed = view.text.trim().toLowerCase(), time = timesOfDay.find((t) => t.id === view.time), list = all.filter((x) => (!typed || words(x).includes(typed)) && (!view.route || x.route === view.route) && (!view.day || x.days.includes(view.day)) && (!time || (x.leaves * MINUTE >= time.from * HOUR && x.leaves * MINUTE < time.until * HOUR)) && (!view.craft || String(x.plane.id) === view.craft)).sort(orders[view.sort]), some = list.slice(0, view.most);
    $('.net-count').textContent = `${list.length === all.length ? '' : `${fmt.whole(list.length)} of `}${fmt.count(all.length, 'Flight Number', 'Flight Numbers')}, ${fmt.count(weekly(list), 'Flight', 'Flights')} a Week`;
    if (!list.length) { box.innerHTML = '<p class="empty"><b>Nothing Matches</b><button type="button" class="as-link" data-clear>Show Every Flight</button></p>'; return; }
    // One whose week hasn't started has no page of its own yet, so it opens the week it is in.
    const to = (x) => (x.starts || x.draft ? `#schedules/${x.plane.id}` : `#flight-numbers/${x.n}`), starts = (x) => (x.draft ? pill('Not Started') : x.starts ? pill(`Starts ${fmt.day(x.starts, zone)}`) : ''), over = (x) => (x.nextDay ? `<small>${x.nextDay > 0 ? 'Next Day' : 'Day Before'}</small>` : ''), full = (x) => (load(x) === null ? (x.done.flights ? 'Freight' : '-') : fmt.percent(load(x))), money = (x) => (x.done.flights ? `<span class="${x.done.profit < 0 ? 'bad' : ''}">${fmt.money(x.done.profit)}</span>` : '-');
    box.innerHTML = (isPhone()
      ? `<ul class="net-list">${some.map((x) => `<li>${names.html(x.n, to(x))}<a href="${to(x)}"><span class="net-when"><b>${clock(fmt, x.leaves)}</b><small>${clock(fmt, x.lands)}</small></span><span><b>${esc(city(x.from))} to ${esc(city(x.to))}</b><small>${esc(x.plane.registration)}</small>${also(x)}</span><span class="net-money"><b>${money(x)}</b><small>${load(x) === null ? full(x).replace('-', '') : `${full(x)} Full`}</small></span><span class="net-tags">${dots(fmt, x.days)}${starts(x)}</span></a></li>`).join('')}</ul>`
      : `<table class="net-table"><thead><tr><th scope="col">Flight</th><th scope="col">Route</th><th scope="col">Leaves</th><th scope="col">Lands</th><th scope="col">Days</th><th scope="col">Aircraft</th><th scope="col">Fare One Way</th><th scope="col" class="num">Seats Filled</th><th scope="col" class="num">Flight Profit</th></tr></thead><tbody>${some.map((x) => `<tr><td>${names.html(x.n, to(x))}</td><td><b>${x.from}</b> to <b>${x.to}</b><small class="net-cities">${esc(city(x.from))} to ${esc(city(x.to))}</small>${also(x)}</td><td>${clock(fmt, x.leaves)}</td><td>${clock(fmt, x.lands)}${over(x)}</td><td>${dots(fmt, x.days)}</td><td>${esc(x.plane.registration)}</td><td>${x.fare}</td><td class="num">${full(x)}</td><td class="num">${starts(x) || money(x)}</td></tr>`).join('')}</tbody></table>`)
      + (some.length < list.length ? `<p class="list-more"><button type="button" class="button" data-more>Show More</button><span>${fmt.whole(some.length)} of ${fmt.count(list.length, 'Flight Number', 'Flight Numbers')}</span></p>` : '') + `<p class="net-small">Times are local. Seats filled and profit are from the last ${fmt.whole(world.flying.keepDays)} days, before rent and airport bills.</p>` + shared;
  }
  const again = () => { view.most = allFlightsShown; draw(); };
  root.oninput = (e) => { if (names.type(e)) return; if (e.target.matches('[data-find]')) { view.text = e.target.value; again(); } };
  root.onchange = (e) => { const key = e.target.dataset.set; if (key) { view[key] = e.target.value; again(); } };
  root.onclick = (e) => {
    if (names.press(e)) return; const d = e.target.closest('button')?.dataset ?? {}; if ('more' in d) { const seen = view.most; view.most += allFlightsShown; draw(); box.querySelectorAll('tbody a, li > a')[seen]?.focus({ preventScroll: true }); }
    if ('clear' in d) { Object.assign(view, { text: '', route: '', day: '', time: '', craft: '' }); root.querySelectorAll('[data-find], [data-filters] select').forEach((x) => { x.value = ''; }); again(); $('[data-find]').focus(); }
  };
  root.onsubmit = names.submit; document.addEventListener('keydown', names.key);
  ctx.relayout = draw; draw(); return () => { root.oninput = root.onchange = root.onclick = root.onsubmit = null; document.removeEventListener('keydown', names.key); };
}

function showNumber(root, ctx, n) {
  const { world, fmt } = ctx, { nextDays, resultBars, meetsShown } = world.settings.network, airport = (iata) => airportOf(world, iata), city = (iata) => esc(placeName(airport(iata))), zone = homeZone(world, ctx.save);
  let kept = null; // Fares moved but not saved, so a redraw doesn't lose them.
  const { highest } = world.flying.numbers, wrong = (problem, wanted) => renumberWrong(ctx, problem, wanted);

  function draw() {
    const { save } = ctx, now = ctx.now(), x = numbersOf(world, save, now).find((y) => y.n === n), code = esc(save.airline.iata), route = save.routes.find((r) => r.id === x.route), mine = save.flights.filter((f) => f.number === n), done = resultsOf(world, mine), landed = mine.filter((f) => f.landed).slice(-resultBars), { legs } = save.timetables.find((t) => t.legs.some((leg) => leg.n === n)), other = otherWay(legs, n);
    const today = localAt(now, airport(x.from).zone).day, coming = Array.from({ length: nextDays }, (_, i) => today + i).map((day) => ({ day, f: mine.find((f) => f.day === day) })), craft = planFor(world, x.plane, save).craft;
    // What passengers think of it, beside what they are used to. A normal day this week stands for all of them.
    const market = marketAt(world, save, x.from, x.to, now, today), usual = market.fare(airport(x.from), now), days = x.days.map((d) => numberFare(world, save, route, x.from, d, n, now)), fare = days.reduce((a, b) => a + b, 0) / days.length, { usualTimes } = world.demand.rivals, appeal = leavingAppeal(world, x.leaves) / usualTimes, felt = effectOn(world, save, craft, x.from, x.to).fare, by = Math.round((fare / usual - 1) * 100);
    const reasons = [['Leaving Time', `${clock(fmt, x.leaves)}, ${appeal > 1 ? 'when most people want to go' : appeal < 1 ? 'when fewer people want to go' : 'an ordinary time'}`, appeal], ['Fare', by ? `${fmt.whole(Math.abs(by))}% ${by > 0 ? 'above' : 'below'} the usual ${fmt.money(usual)}` : `The usual ${fmt.money(usual)}`, (usual / fare) ** world.appeal.farePower], ['Service', Math.abs(felt) < 1 / 2 ? 'What people expect' : `Worth ${fmt.money(Math.abs(felt))} ${felt > 0 ? 'more' : 'less'} than people expect`, ((fare) / Math.max(1, fare - felt)) ** world.appeal.farePower]], worst = [...reasons].sort((a, b) => a[2] - b[2])[0];
    root.innerHTML = `<div class="page">
      <section class="card net-flight">${backTo('#flight-numbers', 'All Flights')}
        <div class="net-title"><h1>${code} ${n}</h1>${dots(fmt, x.days)}</div>${((text) => text && `<p class="net-note">${text}.</p>`)(alsoText(ctx, codesOn(ctx, x, now)))}
        <div class="net-trip"><div><b>${clock(fmt, x.leaves)}</b><span>${city(x.from)}</span><small>${x.from}</small></div><div class="net-track"><i></i><small>${fmt.lasts(x.minutes * MINUTE)}</small><small>${fmt.km(x.km)}</small></div><div><b>${clock(fmt, x.lands)}</b><span>${city(x.to)}</span><small>${x.to}${x.nextDay ? `, ${x.nextDay > 0 ? 'Next Day' : 'Day Before'}` : ''}</small></div></div>
        <dl class="net-facts"><div><dt>Aircraft</dt><dd><a href="#aircraft/${x.plane.id}">${esc(x.plane.registration)}</a></dd></div><div><dt>Route</dt><dd><a href="#routes/${route.ends.join('-')}">Flights and Fares</a></dd></div>${craft.freight ? '' : `<div><dt>Fare One Way</dt><dd>${fareText(ctx, x, route)}</dd></div><div><dt>Service</dt><dd>${esc(profileOn(world, save, x.from, x.to).name)}</dd></div>`}${other === undefined ? '' : `<div><dt>${x.leg.follows === other ? 'Goes Out As' : 'Comes Back As'}</dt><dd><a href="#flight-numbers/${other}">${code} ${other}</a></dd></div>`}</dl></section>
      <section class="card"><header class="card-head"><h2>Next ${fmt.whole(nextDays)} Days</h2><span>${craft.freight ? 'Freight Only' : 'Seats Booked So Far'}</span></header><ol class="net-next-days">${coming.map(({ day, f }) => `<li>${f ? `<a href="#operating-flights/${encodeURIComponent(f.id)}"><b>${fmt.day(day * DAY, 'UTC')}</b>${booked(f, now)}</a>` : `<div><b>${fmt.day(day * DAY, 'UTC')}</b><small>${!x.days.includes(weekday(day)) ? 'Does Not Fly' : day === today && x.leaves <= localAt(now, airport(x.from).zone).minutes ? 'Already Left' : 'Not on Sale'}</small></div>`}</li>`).join('')}</ol></section>
      ${meets(now)}
      <div class="pair"><section class="card"><header class="card-head"><h2>How It Has Done</h2><span>Last ${fmt.whole(world.flying.keepDays)} Days</span></header>${done.flights ? `<dl class="net-figures"><div><dt>Flights</dt><dd>${fmt.whole(done.flights)}</dd></div>${done.load === null ? '' : `<div><dt>Seats Filled</dt><dd>${fmt.percent(done.load)}</dd></div>`}<div><dt>On Time</dt><dd>${fmt.percent(done.onTime)}</dd></div><div><dt>Flight Profit</dt><dd class="${done.profit < 0 ? 'bad' : ''}">${fmt.money(done.profit)}</dd></div></dl>
          ${craft.freight ? '' : `<ol class="net-bars" aria-label="Seats filled on each flight">${landed.map((f) => `<li><a href="#operating-flights/${encodeURIComponent(f.id)}" title="${fmt.day(f.leavesAt, airport(f.from).zone)}: ${fmt.percent(f.sold / f.seats)} full, ${fmt.change(f.profit)}" style="--v:${f.sold / f.seats}" class="${f.profit < 0 ? 'is-loss' : ''}"><span class="only-read">${fmt.day(f.leavesAt, airport(f.from).zone)}, ${fmt.percent(f.sold / f.seats)} full</span></a></li>`).join('')}</ol><p class="net-small">Each bar is one flight and how full it was. Red bars lost money before rent and airport bills.</p>`}` : '<p class="empty"><b>Not Landed Yet</b>Its results will show here after its first flight.</p>'}</section>
        <div class="net-side">${craft.freight ? '' : `<section class="card"><header class="card-head"><h2>Fares</h2></header><div class="net-fares"></div></section><section class="card"><header class="card-head"><h2>What Passengers Think</h2></header><dl class="net-reasons">${reasons.map(([label, text, share]) => { const by = Math.round((share - 1) * 100); return `<div><dt>${label}</dt><dd>${text}</dd><dd class="net-effect ${by > 0 ? 'is-good' : by ? 'is-bad' : ''}">${by ? `${by > 0 ? '+' : ''}${fmt.whole(by)}% Passengers` : 'No Difference'}</dd></div>`; }).join('')}</dl>${worst[2] < 1 ? `<p class="net-small">${worst[0]} costs it the most passengers.</p>` : ''}</section>`}
          <section class="card"><header class="card-head"><h2>Change the Number</h2></header><form class="net-number"><label for="number">${code}</label><input id="number" inputmode="numeric" autocomplete="off" maxlength="${String(highest).length}" value="${n}"><button class="button">Change Number</button><p class="net-small" role="status"></p></form></section></div></div></div>`;
    if (!craft.freight) drawFares(x, route, craft);
    const input = root.querySelector('#number'), says = root.querySelector('.net-number p'), button = root.querySelector('.net-number button');
    const check = () => { const wanted = Number(input.value.trim()), bad = input.value.trim() === '' ? 'range' : numberProblem(world, save, n, wanted), same = wanted === n; button.disabled = Boolean(bad) || same; input.setAttribute('aria-invalid', String(Boolean(bad))); says.textContent = bad ? wrong(bad, wanted) : same ? 'Everyone who has booked keeps their seat.' : `It becomes ${save.airline.iata} ${wanted}.`; says.classList.toggle('bad', Boolean(bad)); return !button.disabled; };
    input.oninput = check; check();
    root.querySelector('.net-number').onsubmit = (e) => {
      e.preventDefault(); if (!check()) return; const next = renumber(save, n, Number(input.value.trim()), ctx.now(), world); if (next.problem) { ctx.notice(wrong(next.problem, Number(input.value.trim()))); return; }
      Object.assign(save, next.save); ctx.keep(); ctx.notice(`${save.airline.iata} ${n} is now ${save.airline.iata} ${next.names.get(n)}. Everyone who has booked keeps their seat.`); ctx.go(`#flight-numbers/${next.names.get(n)}`);
    };
  }
  // Who changes to and from this flight in a normal week. Left out until the airline has another flight to change to.
  function meets(now) {
    const { before, after } = meetings(world, ctx.save, n, now), side = (label, rows, key) => `<div><h3>${label}</h3>${rows.length ? meetRows(ctx, rows, key, meetsShown) : '<p class="net-small">None of your flights fit.</p>'}</div>`; if (!before.length && !after.length) return '';
    return `<section class="card"><header class="card-head"><div><h2>Connections</h2><p>People who change planes to or from this flight. They take empty seats, and seats kept for them on the Pricing page.</p></div><span>People a Week, Estimate</span></header><div class="net-sides">${side('They Come From', before, 'before')}${side('They Go On To', after, 'after')}</div></section>`;
  }
  // Each cabin's fare on this flight alone. Moving one shows what it would do, and nothing changes until it is saved.
  function drawFares(x, route, craft) {
    const { save } = ctx, box = root.querySelector('.net-fares'), now = ctx.now(), me = { n, route: route.id, from: x.from }, kinds = world.cabin.classes.filter((c) => craft.cabins.some((y) => y.class === c.id)), day = x.days[0], waiting = unsaved(ctx, `flight ${n}`), usual = draftOf(save), from = JSON.stringify(usual.flights[n] ?? {}), left = kept ? null : waiting.read(from); let draft = kept ?? usual; if (left) for (const c of kinds) draft = setFlight(draft, n, c.id, left[c.id] ?? null);
    const next = () => withFares(save, draft), price = (s, c) => { const base = numberFare(world, s, route, x.from, day, n, now); return c.id === last(world) ? base : cabinFare(world, s, route.id, c.id, base, n); };
    box.innerHTML = kinds.map((c) => { const [low, high] = percentLimits(world, c.id); return `<div class="fare" data-cabin="${c.id}"><label for="own-${c.id}">${esc(c.name)}<small></small></label><output class="price"></output><div class="rail"><input type="range" id="own-${c.id}" min="${low}" max="${high}"></div><button type="button" class="as-link" data-follow>Follow the Route</button></div>`; }).join('') + '<p class="actions"><button type="button" class="button is-main" data-save-fares>Save Fares</button><span class="net-small" role="status"></span></p>';
    const count = () => { const s = next(), dirty = JSON.stringify(draft.flights) !== JSON.stringify(draftOf(save).flights); kept = dirty ? draft : null; waiting.write(from, dirty ? draft.flights[n] ?? {} : null); for (const c of kinds) { const row = box.querySelector(`[data-cabin="${c.id}"]`), percent = percentOn(world, s, me, c.id, now), level = levelOf(world, s, route.id, c.id, n), input = row.querySelector('input'); row.querySelector('small').textContent = `${c.id === last(world) ? `${percent}% of Usual` : `${fmt.one((usualTimes(world, c.id, ...route.ends) * percent) / 100)} Times ${world.cabin.classes.at(-1).name}`}, ${LEVELS[level]} Fare`; row.querySelector('output').textContent = fmt.money(price(s, c)); input.value = percent; input.style.setProperty('--v', (percent - input.min) / (input.max - input.min)); row.querySelector('[data-follow]').hidden = level !== 'flight'; } box.querySelector('[data-save-fares]').disabled = !dirty; return dirty; };
    const effect = () => { box.querySelector('[role="status"]').textContent = count() ? effectText(fmt, tryDraft(world, save, draft, now)) : days(x); }, kindOf = (t) => t.closest('[data-cabin]').dataset.cabin;
    box.oninput = (e) => { draft = setFlight(draft, n, kindOf(e.target), Number(e.target.value)); count(); }; box.onchange = effect; box.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.follow !== undefined) { draft = setFlight(draft, n, kindOf(b), null); effect(); } else { kept = null; if (saveFares(ctx, draft)) draw(); else kept = draft; } };
    effect();
  }
  const days = (x) => `Shown for ${fmt.weekday((mondayOf(Math.floor(ctx.now() / DAY)) + WEEK.indexOf(x.days[0])) * DAY, 'UTC')}s.`;
  const booked = (f, now) => { if (f.freight) return `<span>Freight</span><small>${f.landed ? (isLate(world, f) ? 'Landed Late' : 'Landed') : f.left ? 'In the Air' : 'Taking Freight'}</small>`; const { sold } = bookedBy(world, f, now), flags = flagsOf(world, ctx.save, f, now), share = sold / f.seats; return `<span>${fmt.percent(share)}</span><i class="meter"><i style="--v:${share}"></i></i><small>${f.landed ? (isLate(world, f) ? 'Landed Late' : 'Landed') : f.left ? 'In the Air' : flags.includes('sold-out') ? 'Sold Out Early' : `${fmt.whole(outlook(world, ctx.save, f).sold)} Likely`}</small>`; };
  ctx.relayout = draw; draw();
}
