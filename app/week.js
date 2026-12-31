// One aircraft's week of flights: laid out, drawn, checked and started. The route page and the schedule page share this, so a week looks and works the same on both.
import { esc, icon, placeName } from './dom.js';
import { MINUTE, DAY, WEEK, weekday, localAt, momentOf, minutesOf } from '../sim/clock.js';
import { airportOf } from '../sim/demand.js';
import { flightsBetween, refMonday, tooFull } from '../sim/timetable.js';
import { planFor, startWeek, homeZone } from '../sim/live.js';
import { groundAfter, isFull } from '../sim/routes.js';
import { staffName } from '../sim/personnel.js';
import { hiringFor } from '../sim/systems/personnel.js';

export const allDay = 24 * 60, share = (m) => (m / allDay) * 100, place = (p) => `left:${share(p.at)}%;width:${share(p.minutes)}%`;
// A block that passes midnight carries on in the next row, and Sunday's carries on in Monday's.
export const pieces = (row, from, minutes) => { const list = []; let day = row, at = from, left = minutes; while (left > 0) { const here = Math.min(left, allDay - at); list.push({ row: day % WEEK.length, at, minutes: here }); left -= here; at = 0; day += 1; } return list; };

// The flights of a normal week in the order they are flown, each with where it sits on the airline's own clock and what happens on the ground after it.
export function layOutWeek(plan, legs, now, zone) {
  const monday = refMonday(now), flights = flightsBetween(plan, legs, momentOf(monday, 0, zone), momentOf(monday + WEEK.length, 0, zone)), [first] = flights;
  return flights.map((f, i) => {
    const next = flights[i + 1] ?? (first && { ...first, leavesAt: first.leavesAt + WEEK.length * DAY }), begin = localAt(f.leavesAt, zone), work = next.from === f.to ? groundAfter(plan, f, next) : { ...groundAfter(plan, f, { ...next, from: f.to, to: f.from }), short: false };
    return { ...f, next, work, follows: next.leg.follows === f.n, row: begin.day - monday, start: begin.minutes, long: Math.max(0, Math.min(work.gap, work.minutes + f.leg.extra)) };
  });
}

// The clock along the top, with the busiest times marked.
export const busyTimes = (world) => world.appeal.departures.filter((p) => p.times > 1).map((p) => ({ at: minutesOf(p.from), minutes: minutesOf(p.until) - minutesOf(p.from) }));
export function axis({ world, fmt }) {
  const { axisHours } = world.settings.ui, clock = (m) => fmt.time(m * MINUTE, 'UTC');
  return `<div class="axis">${busyTimes(world).map((p) => `<em style="${place(p)}">Busiest<span> Times</span></em>`).join('')}${Array.from({ length: 24 / axisHours }, (_, i) => i * axisHours * 60).map((m) => `<span class="${m ? '' : 'is-first'}" style="left:${share(m)}%">${clock(m)}</span>`).join('')}<span class="is-last">${clock(allDay - 1)}</span></div>`;
}

// Why a planned week can't start, in a sentence.
export const refused = { 'between-foreign-countries': 'Your airline may only sell flights to and from its own country.', 'no-international-airport': 'One of these airports takes no overseas flights.', other: 'The agreement between the two countries does not allow this route.' };
const onDays = (fullDay, days) => (days.length === WEEK.length ? 'every day' : days.length > 2 ? `${days.length} days a week` : days.map((d) => `on ${fullDay(d)}`).join(' and '));
// A day and time in words, for something soon: "Today, 17:35", "Tomorrow, 06:10" or "Tue 29 Dec, 06:10".
export const soonAt = ({ fmt }, ms, now, zone) => { const ahead = localAt(ms, zone).day - localAt(now, zone).day; return `${['Today', 'Tomorrow'][ahead] ?? fmt.day(ms, zone)}, ${fmt.time(ms, zone)}`; };
// The weekly wages of the new staff a planned week would have to hire, or 0 when it needs nobody new.
export const newStaffWeekly = ({ world, save, now }, draft) => hiringFor(world, save, draft, now())?.weekly ?? 0;
// Who a planned week would have to hire, and what they cost, in a sentence. Empty when it needs nobody new.
// With inProfit, the wages are being taken off the likely profit, so the wording says so instead of that it leaves them out.
export function staffLine({ world, save, fmt, now, isPhone }, draft, inProfit = false) {
  const h = hiringFor(world, save, draft, now()); if (!h) return '';
  const hire = h.cost ? `${fmt.money(h.cost)} to hire and ` : '', tail = inProfit ? 'now taken off the likely profit' : 'which the likely profit leaves out';
  // The start bar stays on screen on a phone, so there it gives only what they cost.
  if (isPhone()) return `<b>New staff:</b> ${hire}${fmt.money(h.weekly)} a week, ${tail}.`;
  const groups = h.who.map((x) => (x.rating ? fmt.count(x.count, 'pilot', 'pilots') : `${fmt.whole(x.count)} ${staffName(world, x.group)}`));
  return `<b>New staff:</b> ${new Intl.ListFormat('en-AU').format(groups)}. They cost ${hire}${fmt.money(h.weekly)} a week in wages, ${tail}.`;
}
// Where an aircraft lands for fuel on a way from emptyWay: ", landing for fuel in Darwin and Adelaide", or nothing when it gets there in one go.
export const fuelStops = (world, way) => (way.stops.length ? `, landing for fuel in ${new Intl.ListFormat('en-AU').format(way.stops.map((iata) => placeName(airportOf(world, iata))))}` : '');
// The same for a week that starts somewhere else, with when it leaves and what it costs.
export const emptyFirst = ({ world, save, fmt }, way) => ` It flies there empty from ${placeName(airportOf(world, way.from))} first${fuelStops(world, way)}. That takes ${fmt.lastsFull(way.landsAt - way.leavesAt)} and costs ${fmt.money(way.cost)}.`;
// A week with so little time to spare that one long delay lasts for days. It can still be flown.
export function tightNote({ world, save, fmt, now }, plane, legs) {
  const [p] = legs.some((x) => x.days.length) ? tooFull(planFor(world, plane, save), legs, refMonday(now())) : []; if (!p) return ''; const { catchUpDays } = world.flying;
  return `<p class="problem-box clash is-tight">${icon('clock')}<span>This week is tight. After one long delay, for example to ${esc(save.airline.iata)} ${p.f.n}, flights could still be late ${fmt.count(catchUpDays, 'day', 'days')} later. Leaving more time on the ground helps it catch up.</span></p>`;
}
export function problemText({ world, save, fmt }, plane, problems, elsewhere = () => '') {
  const [p] = problems; if (!p) return '';
  const zone = homeZone(world, save), airport = (iata) => airportOf(world, iata), city = (iata) => placeName(airport(iata)), { craft } = planFor(world, plane, save), craftName = esc(craft.name), fullDay = (d) => fmt.weekday((refMonday(save.advancedTo) + WEEK.indexOf(d)) * DAY, 'UTC');
  const name = p.f && `${esc(save.airline.iata)} ${p.f.n}`, when = p.date ? `on ${fmt.date(p.date, zone)}, when clocks change` : p.day ? onDays(fullDay, [...new Set(problems.filter((x) => x.kind === p.kind && x.f.n === p.f.n).map((x) => x.day))]) : '';
  const say = { away: () => `${name} leaves ${esc(city(p.where))} ${when}, but the aircraft isn't there. Add a flight back first.`, stuck: () => `After ${name} the aircraft is in ${esc(city(p.where))}, but its next flight starts in ${esc(city(p.start))}. Add a flight back ${when}.`,
    soon: () => (p.has < 0 ? `${name} leaves before the aircraft has landed ${when}.` : `${name} leaves too soon ${when}. It has ${fmt.whole(p.has)} minutes on the ground in ${esc(city(p.where))}, and this aircraft needs ${fmt.whole(p.need)}.`),
    money: () => 'Your airline owes money, so it cannot open a new route. The routes it already flies can still be changed.', other: () => `<b>${esc(p.title)}.</b> ${esc(p.text)}`,
    closed: () => `${name} ${p.landing ? 'lands in' : 'leaves'} ${esc(city(p.where))} at ${fmt.time(p.at, airport(p.where).zone)} ${when}, but the airport is closed from ${p.hours.from} to ${p.hours.until}.`,
    range: () => `${esc(p.route)} is ${fmt.km(p.over)} too far for the ${craftName}.`, runway: () => (p.known ? `The runway in ${esc(city(p.at))} is too short for the ${craftName}, which needs ${fmt.m(craft.runwayM)}.` : `Nobody has recorded how long the runway in ${esc(city(p.at))} is, so it can't be used yet.`),
    rights: () => refused[p.why] ?? refused.other, limit: () => (isFull(world, save, craft, plane.id, p.limit) ? `No more flights are allowed on this route.${elsewhere()}` : `This week goes over the limit between the two countries. Take away ${fmt.count(Math.ceil(p.limit.unit === 'seats' ? p.over / craft.seats : p.over), 'return trip', 'return trips')}.`),
    start: () => (p.problem === 'range' ? `${esc(plane.registration)} is in ${esc(city(p.place))}, and can't fly to ${esc(city(p.to))} to start this week, even with stops for fuel.` : `${esc(plane.registration)} is in ${esc(city(p.place))} and can't get there in time for this week.`) };
  return say[p.kind]();
}

// What a change does to everyone who had booked and loses their seat, before the player says yes. dropped comes from upsetBy, or with what is given back when the change is made. safe is a later start that is free, or null.
export const droppedLine = ({ fmt }, { lost, moved, left, cost }) => (!lost ? { bad: false, text: 'Nobody loses their booking.' } : !left ? { bad: false, text: `${fmt.count(moved, 'passenger who booked gets', 'passengers who booked get')} a free seat on your other flights that day.` }
  : { bad: true, text: `${moved ? `${fmt.count(moved, 'passenger gets', 'passengers get')} a free seat on your other flights that day. ` : ''}${fmt.count(left, 'passenger', 'passengers')} ${moved ? 'can\'t, and looking' : 'would lose their seat. Looking'} after them costs ${fmt.money(cost)}${cost ? ' and lowers your ratings' : ''}.` });
// Starts a planned week, or changes the one being flown. Gives back false when it can't.
export function beginWeek(ctx, plane, draft, from = 0) {
  const { world, save } = ctx, starting = !save.timetables.some((t) => t.aircraft === plane.id), done = startWeek(save, { ...draft, from }, ctx.now(), world); if (done.problem) return false;
  Object.assign(save, done.save); save.drafts = save.drafts.filter((d) => d.aircraft !== plane.id); ctx.keep(); ctx.refreshMenu();
  const waits = save.queued.find((q) => q.aircraft === plane.id); if (waits) { ctx.notice(`${plane.registration} ${draft.legs.length ? 'starts its new week' : 'stops flying'} on ${ctx.fmt.day(waits.cut, homeZone(world, save))}.`); return true; }
  ctx.notice(!draft.legs.length ? `${plane.registration} stops after today's flights.` : starting ? `${plane.registration} is on sale. Its first flight leaves ${ctx.fmt.weekday(done.start.at, homeZone(world, save))}.` : 'Your changes are saved.'); return true;
}
// Has the player changed anything since the week was last started? usual is the fare a route not flown yet would begin with.
export function isChanged(save, { aircraft, legs, fares }, usual = {}) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), now = (id) => { const r = save.routes.find((x) => x.id === id); return r ? { ends: r.ends, fares: r.fares, ...(r.byDay && { byDay: r.byDay }) } : usual[id]; };
  return !same(legs, ((save.queued ?? []).find((q) => q.aircraft === aircraft) ?? save.timetables.find((t) => t.aircraft === aircraft))?.legs ?? []) || Object.entries(fares).some(([id, f]) => now(id) && !same(f, now(id)));
}

// How far a used aircraft goes with the seats it has, and with the most it can have. ranges is from rangesOf in sim/systems/orders.js.
export const fliesFar = (fmt, { now, least, mostSeats }) => `Flies ${fmt.km(now)}${least < now ? `, or ${fmt.km(least)} with ${fmt.whole(mostSeats)} seats` : ''}`;
