// One flight there and back, set up step by step: its numbers, when it goes, which days, any extra time, then the aircraft.
// The same panel changes a flight that already flies. Nothing is kept until the player starts it.
import { esc, icon, placeName } from './dom.js';
import { beginWeek, layOutWeek, problemText } from './week.js';
import { numberWrong } from './numbers.js';
import { makeTimePicker } from './flight/time-picker.js';
import { makeDayTicks } from './flight/day-ticks.js';
import { makeExtraTime } from './flight/extra-time.js';
import { makeAircraftPicker } from './flight/aircraft-picker.js';
import { makeWeekCalendar } from './flight/week-calendar.js';
import { MINUTE, DAY, WEEK, minutesOf } from '../sim/clock.js';
import { airportOf, routeId } from '../sim/demand.js';
import { planFor, homeZone } from '../sim/live.js';
import { twoNumbers, settle, refMonday, hoursByDay, flightsBetween } from '../sim/timetable.js';
import { numbersFor, newNumberProblem } from '../sim/network.js';
import { routeChecks, weekProblems } from '../sim/routes.js';
import { weekFor, planTrip, blockedDays, legsWith } from '../sim/new-flight.js';

// editing is a line from flightsOnRoute, or null for a new flight. changed is told after every change, with the plan if there is one.
export function newFlight(box, ctx, { ends, usual, editing = null, changed, closed }) {
  const { world, save, fmt, now: clock } = ctx, id = routeId(...ends), city = (iata) => placeName(airportOf(world, iata)), code = save.airline.iata, rules = world.flying;
  const was = editing && { out: editing.out.n, back: editing.back.n }, from = editing?.out.from ?? ends[0], to = from === ends[0] ? ends[1] : ends[0];
  const free = () => { const used = numbersFor(world, save, { aircraft: null, legs: [], fares: {} }, id).taken; return twoNumbers(world, used); };
  const [out, back] = was ? [was.out, was.back] : free();
  const trip = {
    ends: [from, to], aircraft: editing?.aircraft ?? null, out, back, replaces: was,
    at: editing?.out.at ?? minutesOf(rules.fill.from), days: [...(editing?.out.days ?? WEEK)],
    turn: editing?.out.extra ?? rules.fill.extraMinutes, padOut: editing?.out.pad ?? 0, padBack: editing?.back.pad ?? 0,
  };
  let numbered = Boolean(editing), plan = null, blocked = {}, parts = [];
  // The times shown before an aircraft is chosen are those of the first one that could fly it.
  const can = (plane) => { const c = routeChecks(world, save, planFor(world, plane, save).craft, ...ends); return !c.rights.ok ? 'Not Allowed to Fly Here' : !c.range.ok ? `${fmt.km(c.range.over)} Too Far` : !c.runway.ok ? (c.runway.ok === null ? 'Runway Not Recorded' : 'Runway Too Short') : ''; };
  const planeNow = () => save.fleet.find((a) => a.id === trip.aircraft) ?? save.fleet.find((a) => !can(a));
  const lasts = (m) => fmt.lasts(m * MINUTE), money = (v) => fmt.money(Math.round(v / 1000) * 1000);
  const reason = ({ kind, where }) => ({ closed: `${where ? city(where) : 'An Airport'} Is Closed Then`, soon: 'Too Soon After Its Last Flight', away: 'The Aircraft Is Elsewhere Then', stuck: 'The Aircraft Would Be Elsewhere', full: 'Its Week Is Too Full', money: 'You Owe Money', range: 'Too Far', runway: 'Runway Too Short', rights: 'Not Allowed', limit: 'No Flights Left Under the Agreement' }[kind] ?? 'It Doesn’t Fit');

  function work() {
    blocked = trip.aircraft === null ? {} : blockedDays(world, save, trip, clock());
    plan = trip.aircraft === null ? null : planTrip(world, save, trip, usual, clock());
    changed(plan && trip.days.length ? { trip, plan } : null);
  }
  // Both flights' times in the air, the landing and the flight back, on the airline's chosen aircraft or the typical one.
  function times() {
    const plane = planeNow(); if (!plane) return null;
    const using = planFor(world, plane, save), legs = settle(using, legsWith(world, save, { ...trip, aircraft: plane.id, days: [...WEEK] }, clock()).filter((x) => x.n === trip.out || x.n === trip.back), refMonday(clock()));
    const start = refMonday(clock()) * DAY, flights = flightsBetween(using, legs, start, start + 2 * WEEK.length * DAY), first = flights.find((f) => f.n === trip.out), home = first && flights.find((f) => f.n === trip.back && f.leavesAt > first.leavesAt);
    return first && home && { using, first, home, work: using.ground(first, home).minutes };
  }

  function mount() {
    parts.forEach((p) => p.stop()); parts = [];
    box.innerHTML = `<section class="card new-flight"><header class="card-head"><h2>${editing ? `${esc(code)} ${trip.out} and ${trip.back}` : 'New Flight'}</h2><button type="button" class="shut" data-nf-close aria-label="Close">${icon('x')}</button></header>
      ${numbered ? `<p class="nf-numbers"><b>${esc(code)} ${trip.out}</b> ${esc(city(from))} to ${esc(city(to))}<br><b>${esc(code)} ${trip.back}</b> Back</p>
        <div data-nf-time></div><p class="nf-times"></p><div data-nf-days></div>
        <div data-nf-turn></div><div data-nf-out></div><div data-nf-back></div>
        <div data-nf-craft></div><div data-nf-week></div>
        <div class="nf-result" aria-live="polite"></div>
        <div class="actions"><button type="button" class="button is-main" data-nf-start></button>${editing ? '<button type="button" class="button" data-nf-remove>Remove Flight</button>' : ''}</div>`
      : `<div class="week-numbers" role="group" aria-label="Flight Numbers">${[0, 1].map((i) => `<div class="field"><label for="nf-number${i}">${i ? `${esc(city(to))} to ${esc(city(from))}` : `${esc(city(from))} to ${esc(city(to))}`}</label><span><b>${esc(code)}</b><input id="nf-number${i}" data-nf-number="${i}" inputmode="numeric" maxlength="4" value="${i ? trip.back : trip.out}"></span></div>`).join('')}</div>
        <p class="nf-says" aria-live="polite"></p><div class="actions"><button type="button" class="button is-main" data-nf-confirm>Confirm Numbers</button></div>`}</section>`;
    if (!numbered) { check(); return; }
    const at = (sel) => box.querySelector(sel), set = (change) => { Object.assign(trip, change); draw(); };
    parts = [
      makeTimePicker(at('[data-nf-time]'), ctx, { get: () => { const t = times(); return { minutes: trip.at, label: `Leaves ${city(from)}`, landsText: t ? `Lands ${fmt.time(t.first.landsAt, t.first.zones[1])}` : '' }; }, onChange: (v) => set({ at: v }) }),
      makeDayTicks(at('[data-nf-days]'), ctx, { get: () => ({ days: trip.days, blocked: Object.fromEntries(Object.entries(blocked).map(([d, p]) => [d, reason(p)])) }), onChange: (days) => set({ days }) }),
      makeExtraTime(at('[data-nf-turn]'), ctx, { get: () => ({ label: `Turnaround at ${city(to)}`, base: times()?.work ?? 0, extra: trip.turn, most: rules.mostExtraMinutes }), onChange: (turn) => set({ turn }) }),
      ...[['out', 'padOut', from, to], ['back', 'padBack', to, from]].map(([sel, key, a, b]) => makeExtraTime(at(`[data-nf-${sel}]`), ctx, { get: () => ({ label: `Flight Time to ${city(b)}`, base: times()?.using.trip(a, b).minutes ?? 0, extra: trip[key], most: rules.mostPadMinutes }), onChange: (v) => set({ [key]: v }) })),
      makeAircraftPicker(at('[data-nf-craft]'), ctx, { get: () => ({ picked: trip.aircraft, list: list() }), onChange: (aircraft) => { trip.aircraft = aircraft; draw(); } }),
      makeWeekCalendar(at('[data-nf-week]'), ctx, { get: () => ({ flights: calendar() }) }),
    ];
    draw();
  }
  function list() {
    return save.fleet.map((plane) => {
      const using = planFor(world, plane, save), { craft } = using, hours = hoursByDay(using, weekFor(save, plane.id)).reduce((a, b) => a + b, 0);
      return { plane, share: hours / (24 * WEEK.length), hours, rangeKm: craft.rangeKm, base: plane.base ?? plane.at, seats: craft.seats, why: can(plane) };
    });
  }
  function calendar() {
    const plane = save.fleet.find((a) => a.id === trip.aircraft); if (!plane) return [];
    const legs = plan ? plan.legs : weekFor(save, plane.id), zone = homeZone(world, save);
    return layOutWeek(planFor(world, plane, save), legs, clock(), zone).map((f) => ({ row: f.row, start: f.start, minutes: (f.landsAt - f.leavesAt) / MINUTE, from: f.from, to: f.to, mine: f.n === trip.out || f.n === trip.back }));
  }
  function draw() {
    work(); parts.forEach((p) => p.draw());
    const t = times(), says = box.querySelector('.nf-times'), result = box.querySelector('.nf-result'), start = box.querySelector('[data-nf-start]');
    says.textContent = t ? `Back in ${city(from)} at ${fmt.time(t.home.landsAt, t.home.zones[1])}. ${lasts((t.home.landsAt - t.first.leavesAt) / MINUTE)} there and back.` : 'None of your aircraft can fly this route.';
    const problem = plan?.problems[0], by = plan && [plan.route.flightsBy[trip.out], plan.route.flightsBy[trip.back]].filter(Boolean), sum = (key) => by.reduce((all, x) => all + x[key], 0), gain = plan ? plan.week - plan.before : 0;
    result.innerHTML = !plan ? '<p class="dim">Choose an aircraft to see what it would earn.</p>'
      : !trip.days.length ? '<p class="dim">Tick at least one day.</p>'
      : problem ? `<p class="problem-box">${icon('circle-alert')}<span>${problemText(ctx, save.fleet.find((a) => a.id === trip.aircraft), plan.problems)}</span></p>`
      : `<dl><div><dt>${editing ? 'This Change' : 'This Flight'}</dt><dd class="${gain < 0 ? 'bad' : 'good'}">${Math.round(gain / 1000) ? `${money(Math.abs(gain))} ${gain < 0 ? 'Less' : 'More'} Profit a Week` : 'About the Same Profit'}</dd></div>
          <div><dt>Your Week, in All</dt><dd class="${plan.week < 0 ? 'bad' : ''}">${money(Math.abs(plan.week))} ${plan.week < 0 ? 'Loss' : 'Profit'}</dd></div>
          <div><dt>Passengers a Week</dt><dd>${fmt.whole(Math.round(sum('sold')))}${sum('seats') ? `, ${fmt.percent(sum('sold') / sum('seats'))} of Seats` : ''}</dd></div></dl>`;
    start.disabled = !plan || !trip.days.length || Boolean(problem);
    start.textContent = editing ? 'Save Changes' : 'Start Flight';
  }
  function check() {
    const values = [...box.querySelectorAll('[data-nf-number]')].map((i) => (/^\d+$/.test(i.value.trim()) ? Number(i.value) : NaN));
    const draft = { aircraft: null, legs: [], fares: {} }, all = numbersFor(world, save, draft, id);
    const bad = values.map((n) => newNumberProblem(world, save, draft, all, n)).find(Boolean), same = values[0] === values[1];
    const says = box.querySelector('.nf-says'); says.classList.toggle('bad', Boolean(bad) || same);
    says.textContent = bad ? numberWrong(ctx, bad) : same ? 'The two flights need different numbers.' : '';
    box.querySelector('[data-nf-confirm]').disabled = Boolean(bad) || same;
    return values;
  }

  // The aircraft's week without this flight, to take it off.
  const without = (aircraft) => { const plane = save.fleet.find((a) => a.id === aircraft), legs = weekFor(save, aircraft).filter((x) => x.n !== was.out && x.n !== was.back); return { plane, draft: { aircraft, legs: settle(planFor(world, plane, save), legs, refMonday(clock())), fares: {} } }; };
  function takeOff(aircraft) {
    const { plane, draft } = without(aircraft), problems = draft.legs.length ? weekProblems(world, save, draft, clock()) : [];
    if (problems.length) { ctx.notice('Its other flights would no longer work without this one. Change them in the week below first.'); return false; }
    return beginWeek(ctx, plane, draft);
  }
  function start() {
    const moved = editing && editing.aircraft !== trip.aircraft;
    if (moved && !takeOff(editing.aircraft)) return;
    const plane = save.fleet.find((a) => a.id === trip.aircraft);
    // Worked out again: taking it off the other aircraft has changed the save.
    const made = planTrip(world, save, moved ? { ...trip, replaces: null } : trip, usual, clock());
    if (beginWeek(ctx, plane, { aircraft: plane.id, legs: made.legs, fares: made.fares })) ctx.redraw(); else draw();
  }

  const onClick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.nfClose !== undefined) closed();
    else if (b.dataset.nfConfirm !== undefined) { [trip.out, trip.back] = check(); numbered = true; mount(); }
    else if (b.dataset.nfStart !== undefined) start();
    else if (b.dataset.nfRemove !== undefined && takeOff(editing.aircraft)) ctx.redraw();
  };
  const onInput = (e) => { if (e.target.matches('[data-nf-number]')) check(); };
  box.addEventListener('click', onClick); box.addEventListener('input', onInput);
  mount();
  return { stop() { parts.forEach((p) => p.stop()); box.removeEventListener('click', onClick); box.removeEventListener('input', onInput); box.innerHTML = ''; } };
}
