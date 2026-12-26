// One route: who flies it already, a week of flights for one aircraft, the fares, and what it is likely to earn.
// Changes are a draft, kept in the save, until the player starts it.
import { esc, icon, pill, placeName } from '../dom.js';
import { createLiveMap } from '../livemap.js';
import { MINUTE, DAY, WEEK, weekday, localAt, momentOf, minutesOf } from '../../sim/clock.js';
import { airportOf, routeId, rivalsOn } from '../../sim/demand.js';
import { settle, canFollow, flightsBetween, refMonday, nextNumbers, newLeg, fillWeek } from '../../sim/timetable.js';
import { planFor, marketOf, startWeek, startOf, bookedBy, homeZone } from '../../sim/live.js';
import { wayForward } from '../../sim/rights.js';
import { routeChecks, rightsLeft, isFull, weekProblems, forecast, groundAfter } from '../../sim/routes.js';

const allDay = 24 * 60;

export function showRoute(root, ctx, id) {
  const { world, save, fmt, fig, home } = ctx, { ui, routeMap } = world.settings, now = ctx.now(), airport = (iata) => airportOf(world, iata), city = (iata) => placeName(airport(iata)), code = save.airline.iata, zone = homeZone(world, save);
  const known = save.routes.find((r) => r.id === routeId(...id.split('-'))), typed = id.split('-'), ends = known?.ends ?? (typed[1] === home.iata ? [typed[1], typed[0]] : typed), key = routeId(...ends), [A, B] = ends.map(airport), market = marketOf(world, ...ends);
  const usual = [A, B].map((a) => market.fare(a, now)), rules = world.flying, fullDay = (d) => fmt.weekday((refMonday(now) + WEEK.indexOf(d)) * DAY, 'UTC'), clock = (m) => fmt.time(m * MINUTE, 'UTC');

  // The aircraft: one already on this route, then one with a draft for it, then one with nothing to do, then the first.
  const flies = (legs) => legs.some((x) => routeId(x.from, x.to) === key), draftOf = (plane) => save.drafts.find((d) => d.aircraft === plane.id), runs = (plane) => save.timetables.find((t) => t.aircraft === plane.id), { fleet } = save;
  let plane = fleet.find((a) => runs(a) && flies(runs(a).legs)) ?? fleet.find((a) => draftOf(a)?.fares[key]) ?? fleet.find((a) => !runs(a) && !draftOf(a)) ?? fleet[0], open = null, today = weekday(localAt(now, zone).day);
  const fresh = () => ({ legs: (runs(plane)?.legs ?? []).map((x) => ({ ...x })), fares: { [key]: { ends, fares: [...(known?.fares ?? usual)] } } });
  let draft = null;
  const take = () => { const kept = plane && draftOf(plane); draft = !plane ? null : { aircraft: plane.id, ...fresh(), ...(kept && { legs: kept.legs, fares: { ...fresh().fares, ...kept.fares } }) }; };
  take();
  const plan = () => planFor(world, plane), fares = () => draft.fares[key], monday = refMonday(now), dayStart = momentOf(monday, 0, zone), dayEnd = momentOf(monday + WEEK.length, 0, zone);
  // Something the player changed and has not started yet.
  const changed = () => JSON.stringify([draft.legs, draft.fares]) !== JSON.stringify([fresh().legs, { ...draft.fares, ...fresh().fares }]);
  function keepDraft() { save.drafts = [...save.drafts.filter((d) => d.aircraft !== plane.id), ...(changed() ? [{ aircraft: plane.id, legs: draft.legs, fares: draft.fares }] : [])]; ctx.keep(); }
  const usedNumbers = () => new Set([...save.timetables, ...save.drafts, draft].flatMap((t) => t.legs.map((x) => x.n)));

  const none = !fleet.length, places = (a) => (a === home ? 'Your Home Base' : save.stations.some((s) => s.iata === a.iata) ? 'You Fly Here' : 'New Airport');
  root.innerHTML = `<div class="page">
  <section class="card route-top"><div class="route-text"><p class="crumb"><a href="#routes">${icon('arrow-left')}All Routes</a></p>
    <div class="ends"><h1><b>${esc(placeName(A))}</b><svg viewBox="0 0 160 40" role="img" aria-label="to"><path d="M8 32Q80 -20 152 32"/><circle cx="8" cy="32" r="6"/><circle cx="152" cy="32" r="6"/></svg><b>${esc(placeName(B))}</b></h1><small>${places(A)}</small><small>${places(B)}</small></div>
    <div><div class="route-checks"></div><p class="rights"></p></div></div><div class="live-map"></div></section>
  <dl class="card strip route-strip">
    <div><dt>Passengers a Week</dt><dd>${fig(fmt.whole(Math.round(market.peopleAWeek)))}</dd><p>Both Ways${market.source === 'official' ? '' : ', Estimate'}</p></div>
    <div><dt>Rival Flights a Week</dt><dd>${market.rivalFlightsAWeek ? fig(fmt.whole(Math.round(market.rivalFlightsAWeek))) : fig('0')}</dd><p>${market.seatsFilled ? `${fmt.percent(market.seatsFilled)} of Seats Filled` : market.flown ? 'Both Ways, Estimate' : 'Nobody Flies It'}</p></div>
    <div><dt>Usual Fare</dt><dd>${fig(fmt.money(usual[0]))}</dd><p>One Way, Estimate</p></div>
    <div><dt>Flight Time</dt><dd data-flight-time></dd><p>${fmt.km(market.km)}</p></div></dl>
  ${none ? `<section class="card"><header class="card-head"><h2>A Week of Flights</h2></header><p class="empty"><b>You Need an Aircraft First</b>Lease one that can fly ${fmt.km(market.km)}, then plan its week here. Look in the menu under Aircraft.</p></section>` : `<section class="card"><header class="card-head week-head"><div><h2>A Week of Flights</h2><ul class="key"></ul></div><div class="week-tools"><button class="button" type="button" data-clear>${icon('trash')}Clear the Week</button><span class="choose"><select aria-label="Aircraft" data-craft>${fleet.map((a) => `<option value="${a.id}">${esc(a.registration)}, ${esc(planFor(world, a).craft.name)}</option>`).join('')}</select>${icon('chevron-right')}</span><button class="button" type="button" data-add>${icon('add')}Add a Flight</button></div></header>
    <div data-empty></div><div class="segment day-tabs" role="group" aria-label="Day">${WEEK.map((d) => `<button type="button" data-tab="${d}">${d[0]}<span class="only-read">${fullDay(d).slice(1)}</span></button>`).join('')}</div><ul class="hop-list"></ul>
    <div class="week"></div><div data-clash></div></section>
  <div class="thirds"><section class="card"><header class="card-head"><h2>Fares</h2><label class="tick"><input type="checkbox" data-same>Same Both Ways</label></header><div class="fares">${[0, 1].map((i) => { const low = Math.round((usual[i] * world.fares.lowestPercent) / 100), high = Math.round((usual[i] * world.fares.highestPercent) / 100), mark = ((usual[i] - low) / (high - low)) * 100; return `<div class="fare"><label for="fare${i}">${esc(placeName(i ? B : A))} to ${esc(placeName(i ? A : B))}<small data-against="${i}"></small></label><output class="price" data-price="${i}"></output><div class="rail"><input type="range" id="fare${i}" data-fare="${i}" min="${low}" max="${high}"><u style="left:${mark}%"></u><span style="left:${mark}%">Usual Fare</span></div></div>`; }).join('')}</div></section>
    <section class="card"><header class="card-head"><h2>Who Passengers Choose</h2></header><div class="choice-bar"></div><ul class="rivals"></ul><dl class="reasons"></dl></section>
    <section class="card money"><header class="card-head"><h2>Money in a Normal Week</h2></header><div class="filled"></div><table class="sums"><tbody></tbody></table></section></div>
  <section class="card forecast" aria-label="Forecast"><div class="likely"></div><div class="filled"></div><div class="begin"></div></section>`}</div><section class="pop" role="dialog" aria-label="Details" hidden></section>`;
  const $ = (s) => root.querySelector(s), all = (s) => root.querySelectorAll(s);
  const map = createLiveMap($('.live-map'), { ...world, settings: { ...world.settings, liveMap: { ...world.settings.liveMap, ...routeMap } } });
  const drawMap = () => { const up = save.flights.filter((f) => f.route === key && f.left && !f.landed), at = ctx.now(); map.draw({ places: [A, B], routes: [[A, B]], flying: up.map((f) => ({ from: airport(f.from), to: airport(f.to), share: (at - f.leavesAt) / (f.landsAt - f.leavesAt) })), label: `Map of the route from ${placeName(A)} to ${placeName(B)}` }); };

  // The flights of a normal week in the order they are flown, each with where it sits on the airline's own clock.
  let week = [], problems = [];
  const lasts = (m) => fmt.lasts(m * MINUTE), legOf = (n) => draft.legs.find((x) => x.n === n);
  function lay() {
    const flights = flightsBetween(plan(), draft.legs, dayStart, dayEnd), [first] = flights;
    week = flights.map((f, i) => {
      const next = flights[i + 1] ?? (first && { ...first, leavesAt: first.leavesAt + WEEK.length * DAY }), begin = localAt(f.leavesAt, zone), work = next.from === f.to ? groundAfter(plan(), f, next) : { ...groundAfter(plan(), f, { ...next, from: f.to, to: f.from }), short: false };
      return { ...f, next, work, follows: next.leg.follows === f.n, row: begin.day - monday, start: begin.minutes, long: Math.max(0, Math.min(work.gap, work.minutes + (next.leg.follows === f.n ? f.leg.extra : 0))), own: routeId(f.from, f.to) === key, back: f.from === B.iata };
    });
  }
  // A block that passes midnight carries on in the next row, and Sunday's carries on in Monday's.
  const pieces = (row, from, minutes) => { const list = []; let day = row, at = from, left = minutes; while (left > 0) { const here = Math.min(left, allDay - at); list.push({ row: day % WEEK.length, at, minutes: here }); left -= here; at = 0; day += 1; } return list; };
  const share = (m) => (m / allDay) * 100, isOpen = (kind, f) => open?.kind === kind && open.n === f.n, upNow = () => new Map(save.flights.filter((f) => f.aircraft === plane.id && f.left && !f.landed).map((f) => [f.number, weekday(f.day ?? localAt(f.leavesAt, zone).day)]));

  function drawWeek() {
    const air = upNow(), flying = (f) => air.get(f.n) === weekday(f.day), wrong = (f) => problems.some((p) => p.f?.n === f.n && p.day === weekday(f.day) && !(p.has > 0)), box = $('.week'), shift = localAt(now, zone), others = week.some((f) => !f.own), abroad = week.some((f) => [[f.leavesAt, f.zones[0]], [f.landsAt, f.zones[1]]].some(([ms, at]) => localAt(ms, at).minutes !== localAt(ms, zone).minutes));
    const shortest = Math.min(...week.map((f) => (f.landsAt - f.leavesAt) / MINUTE)); box.classList.toggle('is-tight', (box.clientWidth * share(shortest)) / 100 < ui.tightHopPx);
    const looks = (f) => `${!f.own ? 'is-other' : f.back ? 'is-back' : ''} ${flying(f) ? 'is-flying-now' : ''} ${wrong(f) ? 'is-wrong' : ''}`;
    $('.key').innerHTML = `<li style="--c:var(--accent)">Departing Flight</li><li style="--c:var(--class-premium)">Arriving Flight</li>${others ? '<li style="--c:var(--wait)">Other Routes</li>' : ''}<li class="is-turn">Turnaround, in Minutes</li>${air.size ? '<li style="--c:var(--orange)">Flying Now</li>' : ''}${abroad ? `<li class="is-note">Grid in ${esc(placeName(home))} Time, Blocks in Local Time</li>` : ''}`;
    const rows = WEEK.map(() => []), place = (p) => `left:${share(p.at)}%;width:${share(p.minutes)}%`;
    for (const f of week) {
      const minutes = (f.landsAt - f.leavesAt) / MINUTE, leaves = fmt.time(f.leavesAt, f.zones[0]), day = weekday(f.day);
      pieces(f.row, f.start, minutes).forEach((p, i, parts) => rows[p.row].push(`<button type="button" class="hop ${looks(f)} ${isOpen('flight', f) ? 'is-picked' : ''}" data-hop="${f.n}" data-on="${day}" style="${place(p)}" aria-label="${esc(code)} ${f.n}, ${fullDay(day)}, leaves ${esc(city(f.from))} ${leaves}"><span>${parts.length > 1 && (box.clientWidth * share(p.minutes)) / 100 < ui.tightHopPx ? '' : i ? `<b>${fmt.time(f.landsAt, f.zones[1])}</b><span><em>lands </em>${f.to}</span>` : `<b>${leaves}</b><span><em>to </em>${f.to}</span>`}</span></button>`));
      pieces(f.row + Math.floor((f.start + minutes) / allDay), (f.start + minutes) % allDay, f.long).forEach((p) => rows[p.row].push(`<button type="button" class="turn ${f.work.short ? 'is-wrong' : ''} ${isOpen('turn', f) ? 'is-picked' : ''}" data-turn="${f.n}" data-on="${day}" style="${place(p)}" aria-label="Turnaround in ${esc(city(f.to))}, ${fullDay(day)}, ${f.long} minutes"><b>${fmt.whole(f.long)}</b></button>`));
    }
    const busy = world.appeal.departures.filter((p) => p.times > 1).map((p) => ({ at: minutesOf(p.from), minutes: minutesOf(p.until) - minutesOf(p.from) })), hours = Array.from({ length: 24 / ui.axisHours }, (_, i) => i * ui.axisHours * 60);
    box.innerHTML = `<div class="hours"><span></span><div class="axis">${busy.map((p) => `<em style="${place(p)}">Busiest<span> Times</span></em>`).join('')}${hours.map((m) => `<span class="${m ? '' : 'is-first'}" style="left:${share(m)}%">${clock(m)}</span>`).join('')}<span class="is-last">${clock(allDay - 1)}</span></div></div>`
      + WEEK.map((d, i) => `<div class="day"><b>${d}</b><div class="lane">${busy.map((p) => `<i style="${place(p)}"></i>`).join('')}${runs(plane) && weekday(shift.day) === d ? `<u style="left:${share(shift.minutes)}%"></u>` : ''}${rows[i].join('')}</div></div>`).join('');
    all('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === today)));
    $('.hop-list').innerHTML = week.filter((f) => WEEK[f.row] === today).map((f) => { const day = weekday(f.day); return `<li><button type="button" class="${looks(f)}" data-hop="${f.n}" data-on="${day}" aria-pressed="${isOpen('flight', f)}"><i></i><span><b>${fmt.time(f.leavesAt, f.zones[0])} to ${fmt.time(f.landsAt, f.zones[1])}</b><small>${esc(city(f.from))} to ${esc(city(f.to))}</small></span><span class="dim">${flying(f) ? 'Flying Now' : `${esc(code)} ${f.n}`}</span></button>${f.long ? `<button type="button" class="ground-row ${f.work.short ? 'is-wrong' : ''}" data-turn="${f.n}" data-on="${day}" aria-pressed="${isOpen('turn', f)}"><i></i><span>${fmt.whole(f.long)} min Turnaround</span>${icon('chevron-right')}</button>` : ''}</li>`; }).join('') || (draft.legs.length ? '<li class="empty">No Flights This Day</li>' : '');
    $('[data-empty]').innerHTML = draft.legs.length ? '' : `<div class="week-empty"><p><b>No Flights Yet</b>Add them one at a time, or start from a full week and change it.</p><button type="button" class="button" data-fill>${icon('zap')}Fill the Week</button></div>`;
    $('[data-clear]').hidden = !draft.legs.length;
  }

  const onDays = (days) => (days.length === WEEK.length ? 'every day' : days.length > 2 ? `${days.length} days a week` : days.map((d) => `on ${fullDay(d)}`).join(' and '));
  function problemText([p]) {
    if (!p) return '';
    const name = p.f && `${esc(code)} ${p.f.n}`, when = p.date ? `on ${fmt.date(p.date, zone)}, when clocks change` : p.day ? onDays([...new Set(problems.filter((x) => x.kind === p.kind && x.f.n === p.f.n).map((x) => x.day))]) : '', craft = esc(plan().craft.name);
    const say = { away: () => `${name} leaves ${esc(city(p.where))} ${when}, but the aircraft isn't there. Add a flight back first.`, stuck: () => `After ${name} the aircraft is in ${esc(city(p.where))}, but its next flight starts in ${esc(city(p.start))}. Add a flight back ${when}.`,
      soon: () => (p.has < 0 ? `${name} leaves before the aircraft has landed ${when}.` : `${name} leaves too soon ${when}. It has ${fmt.whole(p.has)} minutes on the ground in ${esc(city(p.where))}, and this aircraft needs ${fmt.whole(p.need)}.`),
      closed: () => `${name} ${p.landing ? 'lands in' : 'leaves'} ${esc(city(p.where))} at ${fmt.time(p.at, airport(p.where).zone)} ${when}, but the airport is closed from ${p.hours.from} to ${p.hours.until}.`,
      full: () => `This week is too full. After one long delay, for example to ${name} ${when}, the aircraft would still be late ${fmt.count(rules.catchUpDays, 'day', 'days')} later. Take away a flight.`,
      range: () => `${esc(p.route)} is ${fmt.km(p.over)} too far for the ${craft}.`, runway: () => (p.known ? `The runway in ${esc(city(p.at))} is too short for the ${craft}, which needs ${fmt.m(plan().craft.runwayM)}.` : `Nobody has recorded how long the runway in ${esc(city(p.at))} is, so it can't be used yet.`),
      rights: () => refused[p.why] ?? refused.other, limit: () => (isFull(world, save, plan().craft, plane.id, p.limit) ? `No more flights are allowed on this route.${elsewhere()}` : `This week goes over the limit between the two countries. Take away ${fmt.count(Math.ceil(p.limit.unit === 'seats' ? p.over / plan().craft.seats : p.over), 'return trip', 'return trips')}.`),
      start: () => (p.problem === 'range' ? `${esc(plane.registration)} is in ${esc(city(p.place))} and can't reach ${esc(city(p.to))} without passengers to start this week.` : `${esc(plane.registration)} is in ${esc(city(p.place))} and can't get there in time for this week.`) };
    return say[p.kind]();
  }
  // Where else to fly from when an agreement is full.
  const elsewhere = () => { const a = wayForward(world, home.country, A, B); return a ? ` There is no limit from ${esc(placeName(a))}.` : ''; };
  const refused = { 'between-foreign-countries': 'Your airline may only sell flights to and from its own country, not between two others.', 'no-international-airport': 'One of these airports takes no overseas flights.', other: 'The agreement between the two countries does not allow this route.' };

  function drawChecks() {
    const craft = plane ? plan().craft : null, some = craft ?? { rangeKm: Infinity, runwayM: 0 }, c = routeChecks(world, save, some, ...ends), full = Boolean(craft) && isFull(world, save, craft, plane.id, c.limit), good = (ok, yes, no, unsure) => pill(ok === null ? unsure : ok ? yes : no, ok === null ? '' : ok ? 'is-good' : 'is-bad', ok === null ? 'info' : ok ? 'check' : 'x');
    $('.route-checks').innerHTML = `${craft ? good(c.range.ok, 'In Range', `${fmt.km(c.range.over)} Too Far`) + good(c.runway.ok, 'Runways Long Enough', 'Runway Too Short', 'Runway Not Recorded') : ''}${c.curfews.length ? c.curfews.map((x) => pill(`${esc(city(x.iata))} Closed ${x.from} to ${x.until}`, '', 'moon')).join('') : pill('No Curfew', 'is-good', 'check')}${good(c.rights.ok && !full, 'Allowed to Fly', full ? 'Route Full' : 'Not Allowed to Fly')}`;
    const { limit } = c, left = !limit.allowed || limit.unlimited ? 0 : craft ? rightsLeft(world, save, plane.id, draft.legs, limit) : limit.left, unit = { seats: ['Seat', 'Seats'], flights: ['Flight', 'Flights'], b747: ['Large Aircraft', 'Large Aircraft'] }[limit.unit], guess = limit.source === 'estimate' ? ', Estimate' : '';
    $('.rights').textContent = !market.abroad ? '' : !limit.allowed ? refused[limit.why] ?? refused.other : limit.unlimited ? 'No limit on flights between the two countries.' : full ? `Other airlines use all the flights the two countries allow.${elsewhere()}` : `${fmt.count(Math.max(0, Math.floor(left)), ...unit)} a Week Left Between the Two Countries${guess}`;
    const long = craft ? plan().trip(...ends).minutes : Math.round(market.rivalHours * 60);
    $('[data-flight-time]').innerHTML = long < 2 * 60 ? `${fig(fmt.whole(long))}Minutes` : `${fig(fmt.whole(Math.floor(long / 60)))}h ${fig(fmt.whole(long % 60))}min`;
  }

  function drawMoney() {
    const f = forecast(world, save, draft, key, now), money = (v) => fmt.money(Math.round(v / 1000) * 1000), flying = f.flights > 0;
    for (const i of [0, 1]) { const v = fares().fares[i], off = Math.round((v / usual[i] - 1) * 100), r = $(`[data-fare="${i}"]`); $(`[data-price="${i}"]`).textContent = fmt.money(v); r.value = v; r.style.setProperty('--v', (v - r.min) / (r.max - r.min)); $(`[data-against="${i}"]`).textContent = off ? `${Math.abs(off)}% ${off > 0 ? 'Above' : 'Below'} the Usual Fare` : 'Same as the Usual Fare'; }
    const colours = ['one', 'two', 'three'], parts = [{ name: save.airline.name, share: f.share, colour: 'var(--accent)', flights: f.flights }, ...rivalsOn(world, A, B, market).map((r, i) => ({ ...r, share: (1 - f.share) * r.share, colour: `var(--rival-${colours[i]})` }))];
    $('.choice-bar').innerHTML = parts.map((p) => `<i style="--v:${p.share};--c:${p.colour}"></i>`).join('');
    $('.rivals').innerHTML = parts.map((p) => `<li style="--c:${p.colour}"><b>${esc(p.name)}</b><span>${fmt.count(p.flights, 'Flight', 'Flights')} a Week</span><b>${fmt.percent(p.share)}</b></li>`).join('');
    const say = (x) => { const n = Math.round((x - 1) * 100); return n && flying ? `<b class="${n > 0 ? 'good' : 'bad'}">${Math.abs(n)}% ${n > 0 ? 'More' : 'Fewer'}</b><small>Passengers</small>` : '<b>No Change</b>'; };
    $('.reasons').innerHTML = `<div><dt>Effect of Your Fares</dt><dd>${say(f.fareEffect)}</dd></div><div><dt>Effect of Your Times</dt><dd>${say(f.timeEffect)}</dd></div>`;
    $('.likely').innerHTML = flying ? `<small>Likely Profit in a Normal Week</small><div class="range ${f.high < 0 ? 'is-loss' : ''}">${fig(money(f.low))}<span>to</span>${fig(money(f.high))}</div>` : '<p class="dim">Add a flight to see a forecast.</p>';
    all('.filled').forEach((e) => { e.hidden = !flying; e.innerHTML = `<p><span>Seats Filled <b>${fmt.percent(f.load)}</b></span><span>${f.even === null || f.even > 1 ? 'No Break Even at This Fare' : `Break Even at ${fmt.percent(f.even)}`}</span></p><div class="gauge-line"><span class="meter ${f.load > (f.even ?? 1) ? '' : 'is-bad'}"><i style="--v:${f.load}"></i></span><u style="left:${Math.min(1, f.even ?? 1) * 100}%"></u></div>`; });
    const { sums } = f, row = (n, v) => `<tr><th scope="row">${n}</th><td>${money(v)}</td></tr>`; $('.sums').hidden = !flying;
    $('.sums tbody').innerHTML = row('Ticket Sales', f.sales) + row('Fuel', -sums.fuel) + row('Airports and Air Traffic Control', -sums.airports) + row('Crew', -sums.crew) + row('Upkeep', -sums.upkeep) + row('Selling and Serving', -sums.selling) + row('Aircraft Rent', -sums.rent) + row('Middle of the Range', f.profit);
    const running = runs(plane), dirty = changed(), empty = !draft.legs.some((x) => x.days.length), ready = !problems.length && dirty && (!empty || running), next = running && save.flights.filter((x) => x.aircraft === plane.id && !x.left).sort((a, b) => a.leavesAt - b.leavesAt)[0], date = (ms, at) => `${fmt.weekday(ms, at)} at ${fmt.time(ms, at)}`;
    const begins = ready && !empty ? startOf(world, save, plane, draft.legs, ctx.now()) : null;
    const hint = problems.length ? 'Fix the problem in your week of flights first.' : begins ? `First ${running ? 'changed ' : ''}flight ${date(begins.at, begins.first.zones[0])}.${begins.empty ? ` It flies there empty from ${city(begins.empty.from)} first, for ${fmt.money(begins.empty.cost)}.` : running ? " Today's flights stay as they are." : ' Nothing to pay today.'}` : empty && !running ? 'Your week needs at least one flight each way.' : empty ? "It stops after today's flights." : running && !dirty && !flies(draft.legs) ? `${plane.registration} flies other routes. Add a flight here, or choose another aircraft.` : next ? `Next flight ${date(next.leavesAt, airport(next.from).zone)}.` : '';
    $('.begin').innerHTML = `<div class="actions">${running && dirty ? '<button type="button" class="button" data-undo>Undo</button>' : ''}${running && !dirty ? (flies(draft.legs) ? pill('Flying', 'is-good', 'check') : '') : `<button type="button" class="button is-main" data-start ${ready ? '' : 'disabled'}>${!running ? 'Start Flying' : empty ? 'Stop Flying' : 'Save Changes'}</button>`}</div><p class="hint">${esc(hint)}</p>${flying ? `<p class="answer"><small>Likely Profit a Week</small><b class="${f.high < 0 ? 'bad' : ''}">${money(f.low)} to ${money(f.high)}</b></p>` : ''}`;
  }

  function drawPop() {
    const e = $('.pop'), f = open && week.find((x) => x.n === open.n && weekday(x.day) === open.day); e.hidden = !f; if (!f) { open = null; return; }
    const head = (title, under) => `<header><div><h3>${title}</h3><small>${under}</small></div><button type="button" class="shut" data-shut aria-label="Close">${icon('x')}</button></header>`, step = (what, value) => `<div class="stepper"><button type="button" data-${what}="${-rules.stepMinutes}" aria-label="${rules.stepMinutes} minutes less">${icon('minus')}</button>${value}<button type="button" data-${what}="${rules.stepMinutes}" aria-label="${rules.stepMinutes} minutes more">${icon('add')}</button></div>`;
    e.classList.toggle('is-ground', open.kind === 'turn');
    if (open.kind === 'flight') {
      const real = save.flights.filter((x) => x.number === f.n && x.aircraft === plane.id && !x.landed && weekday(x.day) === open.day)[0], booked = real && bookedBy(world, real, ctx.now()).sold;
      e.innerHTML = `${head(`${esc(code)} ${f.n}`, `${esc(city(f.from))} to ${esc(city(f.to))}`)}<div class="pop-row"><div><label for="leaves">Leaves</label>${step('move', `<input id="leaves" data-time value="${clock(f.leg.at)}" inputmode="numeric" autocomplete="off">`)}</div><dl><dt>Lands</dt><dd>${fmt.time(f.landsAt, f.zones[1])}</dd></dl></div>
        ${f.leg.follows !== null || earlier(f) ? `<label class="tick"><input type="checkbox" data-asap ${f.leg.follows !== null ? 'checked' : ''}>Leave as Soon as the Aircraft Is Ready</label>` : ''}<div><span class="label">Flies On</span><div class="days">${WEEK.map((d) => `<button type="button" data-day="${d}" aria-label="${fullDay(d)}" aria-pressed="${f.leg.days.includes(d)}">${d.slice(0, 2)}</button>`).join('')}</div></div>
        ${real ? `<p class="verdict">${icon('users')}<span>${fmt.whole(booked)} of ${fmt.whole(real.seats)} seats booked for ${fmt.day(real.leavesAt, f.zones[0])}.</span></p>` : ''}<button type="button" class="button is-bad" data-remove>Remove Flight</button>`;
    } else {
      const { work, next } = f, total = work.minutes, then = `${esc(code)} ${next.n}`, away = next.from !== f.to, sameRow = next.leavesAt - f.landsAt < DAY && localAt(next.leavesAt, zone).day === localAt(f.landsAt, zone).day;
      const verdict = away ? `The aircraft stays in ${esc(city(f.to))}, but its next flight leaves from ${esc(city(next.from))}.` : work.short ? `${then} leaves ${fmt.whole(total - work.gap)} minutes too soon.` : !sameRow ? `The aircraft stays in ${esc(city(f.to))} overnight.` : f.follows ? `${then} leaves as soon as it's ready.` : `${lasts(work.gap - total)} to spare before ${then}.`;
      e.innerHTML = `${head(`Turnaround in ${esc(city(f.to))}`, `After ${esc(code)} ${f.n} Lands at ${fmt.time(f.landsAt, f.zones[1])}`)}<div class="pop-row"><dl><dt>Time Needed</dt><dd class="big">${fmt.whole(total)} min</dd></dl>${f.follows ? `<div><span class="label">Extra Time</span>${step('extra', `<b>${fmt.whole(f.leg.extra)} min</b>`)}</div>` : ''}<dl><dt>Ready</dt><dd>${fmt.time(f.landsAt + (total + (f.follows ? f.leg.extra : 0)) * MINUTE, f.zones[1])}</dd></dl></div>
        <p class="verdict ${work.short || away ? 'is-bad' : ''}">${icon(work.short || away ? 'circle-alert' : 'check')}<span>${verdict}</span></p>
        <h4>Why ${fmt.whole(total)} Minutes?</h4><ul class="jobs">${[...work.jobs].sort((a, b) => b.main - a.main || a.from - b.from).map((j) => `<li class="${j.main ? 'is-main-job' : ''}"><span>${esc(j.name)}</span><i><u style="left:${(j.from / total) * 100}%;width:${(j.long / total) * 100}%"></u></i><b>${fmt.whole(Math.max(1, j.long))}</b></li>`).join('')}</ul><p class="hint">The solid jobs follow each other and set the time. The lined ones happen alongside. More seats and longer flights need more time. Extra time keeps the next flight on time when this one is late.</p>`;
    }
    placePop(e);
  }
  function placePop(e) {
    e.style.cssText = ''; if (ctx.isPhone()) return;
    const block = $(`.week [data-${open.kind === 'turn' ? 'turn' : 'hop'}="${open.n}"][data-on="${open.day}"]`); if (!block) return;
    const host = root.getBoundingClientRect(), b = block.getBoundingClientRect(), w = e.offsetWidth, tall = e.offsetHeight, floor = $('.forecast').getBoundingClientRect().top - ui.popRoomPx, room = ui.popRoomPx, edge = ui.popEdgePx;
    let left = Math.min(host.right - w - edge, Math.max(host.left + edge, b.left + b.width / 2 - w / 2)), top = b.bottom + room;
    // Below the block if it fits, then above it, then beside it.
    if (top + tall > floor) { if (b.top - room - tall > room) top = b.top - room - tall; else { top = Math.max(room, Math.min(floor - tall, b.top - tall / 2)); left = b.right + room + w < host.right - edge ? b.right + room : b.left - room - w; } }
    e.style.left = `${left - host.left}px`; e.style.top = `${top - host.top}px`;
  }
  // The flight before this one on the same day, if waiting for it would not go round in a circle.
  function earlier(f) { const before = week[week.findIndex((x) => x.n === f.n && x.day === f.day) - 1]; return before && before.row === f.row && canFollow(draft.legs, f.leg, before.leg) ? before.leg : null; }

  function draw() {
    // The game replaces these as time passes, so look the aircraft up again.
    if (plane) plane = save.fleet.find((a) => a.id === plane.id);
    drawChecks(); drawMap(); if (none) return;
    const active = document.activeElement, inPop = Boolean(active?.closest?.('.pop')), keepFocus = active && root.contains(active) ? [...active.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `[${a.name}="${a.value}"]`).join('') : '';
    $('[data-craft]').value = plane.id; lay(); problems = draft.legs.length ? weekProblems(world, save, draft, now) : [];
    drawWeek(); $('[data-clash]').innerHTML = problems.length ? `<p class="problem-box clash">${icon('circle-alert')}<span>${problemText(problems)}</span></p>` : '';
    drawMoney(); drawPop();
    if (keepFocus) { const again = (inPop ? $('.pop') : root).querySelector(keepFocus); if (again && again !== document.activeElement) again.focus({ preventScroll: true }); }
  }
  const change = (legs) => { draft.legs = settle(plan(), legs, monday); keepDraft(); draw(); }, edit = (n, more) => change(draft.legs.map((x) => (x.n === n ? { ...x, ...more } : x)));
  const setTime = (leg, minutes) => edit(leg.n, { at: Math.max(0, Math.min(allDay - rules.stepMinutes, Math.round(minutes / rules.stepMinutes) * rules.stepMinutes)), follows: null, shift: 0 });
  function addFlight() {
    const before = week.filter((f) => f.row === week.at(-1)?.row).at(-1)?.leg, from = before && ends.includes(before.to) ? before.to : ends[0], to = ends.find((x) => x !== from), [out, back] = nextNumbers(world, usedNumbers()), n = from === ends[0] ? out : back;
    const leg = before && before.to === from ? newLeg(n, from, to, { follows: before.n, days: [...before.days], extra: rules.fill.extraMinutes }) : newLeg(n, from, to, { at: before ? before.at : minutesOf(rules.fill.from), extra: rules.fill.extraMinutes });
    draft.legs = settle(plan(), [...draft.legs, leg], monday); lay(); const f = week.find((x) => x.n === n); if (f) { open = { kind: 'flight', n, day: weekday(f.day) }; today = WEEK[f.row]; } keepDraft(); draw();
  }
  function start() {
    const starting = !runs(plane), done = startWeek(save, draft, ctx.now(), world); if (done.problem) { draw(); return; }
    Object.assign(save, done.save); save.drafts = save.drafts.filter((d) => d.aircraft !== plane.id); ctx.keep();
    ctx.notice(!draft.legs.length ? `${plane.registration} stops after today's flights.` : starting ? `${plane.registration} is on sale. Its first flight leaves ${fmt.weekday(done.start.at, zone)}.` : 'Your changes are saved.'); ctx.redraw();
  }
  const close = () => { open = null; };
  function onClick(e) {
    const b = e.target.closest('button'), d = b?.dataset ?? {}, leg = open && legOf(open.n);
    if (d.hop) { open = { kind: 'flight', n: Number(d.hop), day: d.on }; draw(); } else if (d.turn) { open = { kind: 'turn', n: Number(d.turn), day: d.on }; draw(); }
    else if (d.shut !== undefined) { close(); draw(); } else if (d.move) setTime(leg, leg.at + Number(d.move)); else if (d.extra) edit(leg.n, { extra: Math.max(0, Math.min(rules.mostExtraMinutes, leg.extra + Number(d.extra))) });
    else if (d.day) { const days = leg.days.includes(d.day) ? leg.days.filter((x) => x !== d.day) : WEEK.filter((x) => x === d.day || leg.days.includes(x)); if (days.length) { if (!days.includes(open.day)) open.day = days[0]; edit(leg.n, { days }); } else ctx.notice('A flight needs at least one day. Remove it instead.'); }
    else if (d.tab) { today = d.tab; close(); draw(); } else if (d.remove !== undefined) { close(); change(draft.legs.filter((x) => x !== leg)); } else if (d.clear !== undefined) { close(); change([]); }
    else if (d.fill !== undefined) change(fillWeek(plan(), ...ends, usedNumbers(), now)); else if (d.add !== undefined) addFlight(); else if (d.start !== undefined) start();
    else if (d.undo !== undefined) { close(); draft = { aircraft: plane.id, ...fresh() }; keepDraft(); draw(); }
    else if (open && !e.target.closest('.pop, .forecast, .fares')) { close(); draw(); }
  }
  function onChange(e) {
    const leg = open && legOf(open.n), t = e.target;
    if (t.matches('[data-craft]')) { plane = fleet.find((a) => String(a.id) === t.value); close(); take(); draw(); }
    else if (t.matches('[data-asap]')) { const f = week.find((x) => x.n === leg.n && weekday(x.day) === open.day), before = earlier(f); if (t.checked && before) edit(leg.n, { follows: before.n }); else edit(leg.n, { follows: null, shift: 0 }); }
    else if (t.matches('[data-time]')) { const m = t.value.trim().match(/^(\d{1,2})[:. ]?(\d{2})$/); if (m && m[1] < 24 && m[2] < 60) setTime(leg, minutesOf(`${m[1]}:${m[2]}`)); else draw(); }
    else if (t.matches('[data-fare]')) keepDraft();
  }
  const same = $('[data-same]'); if (same) same.checked = Math.abs(fares().fares[0] / usual[0] - fares().fares[1] / usual[1]) * 100 < 1;
  // The other direction keeps the same distance from its own usual fare, because the two can differ overseas.
  const match = (i) => { const v = fares().fares, other = 1 - i; v[other] = Math.round((v[i] / usual[i]) * usual[other]); };
  function onInput(e) { const i = e.target.dataset.fare; if (i !== undefined) { fares().fares[i] = Number(e.target.value); if (same.checked) match(Number(i)); drawMoney(); } else if (e.target === same && same.checked) { match(0); keepDraft(); draw(); } }
  const onKey = (e) => { if (e.key === 'Escape' && open) { const { kind, n, day } = open; close(); draw(); $(`[data-${kind === 'turn' ? 'turn' : 'hop'}="${n}"][data-on="${day}"]`)?.focus({ preventScroll: true }); } };
  root.addEventListener('click', onClick); root.addEventListener('change', onChange); root.addEventListener('input', onInput); document.addEventListener('keydown', onKey); addEventListener('resize', draw);
  ctx.relayout = draw; draw();
  const timer = setInterval(() => { drawMap(); if (!none && !open) draw(); }, ui.dashboardRefreshMs);
  return () => { clearInterval(timer); map.destroy(); document.removeEventListener('keydown', onKey); removeEventListener('resize', draw); };
}
