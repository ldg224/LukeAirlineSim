// What planning a week has in common on the route page and the schedule page: the box for one flight or turnaround, ways to put a fault right, and when a new week starts.
import { meetRows } from './meets.js';
import { droppedLine } from './week.js';
import { meetings } from '../sim/routes.js';
import { esc, icon, placeName } from './dom.js';
import { MINUTE, DAY, WEEK, weekday, localAt, minutesOf } from '../sim/clock.js';
import { airportOf, routeId } from '../sim/demand.js';
import { bookedBy, cancelQueued, homeZone, planFor, startDates, upsetBy } from '../sim/live.js';
import { canFollow, partnerOf, refMonday, setDays, setTimeOn, settle, timeOn } from '../sim/timetable.js';
import { fixesFor } from '../sim/schedule.js';
import { airlineOf, flightsOn as othersOn } from '../sim/airlines.js';
import { needOf, hotelsWeekly, isBase } from '../sim/personnel.js';

const allDay = 24 * 60, clock = (ctx, m) => ctx.fmt.time(m * MINUTE, 'UTC'), fullDay = (ctx, d) => ctx.fmt.weekday((refMonday(ctx.now()) + WEEK.indexOf(d)) * DAY, 'UTC');
export const queuedOf = (save, id) => (save.queued ?? []).find((q) => q.aircraft === id);
// The week an aircraft will be flying: the one that waits for its date, or the one it flies now.
export const weekOf = (save, id) => queuedOf(save, id) ?? save.timetables.find((t) => t.aircraft === id);

// at gives what the box needs now: { plane, plan, draft, week }. put saves changed legs, and redraw draws the page again. extra adds buttons of the page's own to a flight.
// open is { kind: 'flight' or 'turn', n, day, one }. one is true while a time is only for that day.
export function flightBox(ctx, { at, put, redraw, extra = () => '' }) {
  const { world, save, fmt } = ctx, rules = world.flying, code = esc(save.airline.iata), city = (iata) => esc(placeName(airportOf(world, iata))), find = (open) => at().week.find((x) => x.n === open.n && weekday(x.day) === open.day), legOf = (open) => at().draft.legs.find((x) => x.n === open.n);
  const head = (title, under) => `<header><div><h3>${title}</h3><small>${under}</small></div><button type="button" class="shut" data-shut aria-label="Close">${icon('x')}</button></header>`, step = (what, value) => `<div class="stepper"><button type="button" data-${what}="${-rules.stepMinutes}" aria-label="${rules.stepMinutes} minutes less">${icon('minus')}</button>${value}<button type="button" data-${what}="${rules.stepMinutes}" aria-label="${rules.stepMinutes} minutes more">${icon('add')}</button></div>`;
  // The flight before this one on the same day, if waiting for it would not go round in a circle.
  function earlier(f) { const { week, draft } = at(), before = week[week.findIndex((x) => x.n === f.n && x.day === f.day) - 1]; return before && before.row === f.row && canFollow(draft.legs, f.leg, before.leg) ? before.leg : null; }
  const isOne = (open, leg) => leg.days.length > 1 && (open.one ?? leg.times?.[open.day] !== undefined);

  // When other airlines leave the same way that day, nearest first, and whether one is close enough to share the same passengers.
  function others(f, day) {
    const { closeMinutes, othersShown } = rules.wholeWeek, at = localAt(f.leavesAt, f.zones[0]).minutes, gap = (x) => Math.abs(x.leaves - at), list = othersOn(world, save, routeId(f.from, f.to), f.day).filter((x) => x.from === f.from && x.days.includes(day)).sort((a, b) => gap(a) - gap(b)); if (!list.length) return '';
    const near = list.filter((x) => gap(x) <= closeMinutes).length; return `<p class="hint">${near ? `<b class="bad">${fmt.count(near, 'other flight leaves', 'other flights leave')} within ${closeMinutes} minutes.</b> ` : ''}Nearest: ${list.slice(0, othersShown).map((x) => `${clock(ctx, x.leaves)} ${esc(airlineOf(world, x.airline).name)}`).join(', ')}.</p>`;
  }

  // Who would change to or from this flight that day, before the week is even started.
  function meets(f, day) {
    const { draft } = at(), { before, after } = meetings(world, save, f.n, ctx.now(), { planned: draft, day }), shown = world.settings.network.meetsShownPlanning; if (!before.length && !after.length) return '';
    return `<h4>Connections on ${esc(fullDay(ctx, day))}</h4>${before.length ? meetRows(ctx, before, 'before', shown, true) : ''}${after.length ? meetRows(ctx, after, 'after', shown, true) : ''}<p class="hint">People who would change planes, estimate.</p>`;
  }

  function flight(f, open) {
    const { plane, draft } = at(), { leg } = f, partner = partnerOf(draft.legs, leg), one = isOne(open, leg), own = leg.times?.[open.day] !== undefined, day = esc(fullDay(ctx, open.day)), real = save.flights.find((x) => x.number === f.n && x.aircraft === plane.id && !x.landed && x.seats && weekday(x.day) === open.day);
    return `${head(`${code} ${f.n}`, `${city(f.from)} to ${city(f.to)}`)}<div class="pop-row"><div><label for="leaves">Leaves</label>${step('move', `<input id="leaves" data-time value="${fmt.time(f.leavesAt, f.zones[0])}" inputmode="numeric" autocomplete="off">`)}</div><dl><dt>Lands</dt><dd>${fmt.time(f.landsAt, f.zones[1])}</dd></dl></div>
      ${leg.days.length > 1 ? `<div><span class="label">This Time Is For</span><div class="segment pop-scope"><button type="button" data-scope="all" aria-pressed="${!one}">Every Day</button><button type="button" data-scope="one" aria-pressed="${one}">Only ${day}</button></div>${own ? `<p class="hint">Other days leave at ${clock(ctx, leg.at)}. <button type="button" class="as-link" data-same-time>Use That on ${day} Too</button></p>` : ''}</div>` : ''}
      ${leg.follows !== null || earlier(f) ? `<label class="tick"><input type="checkbox" data-asap ${leg.follows !== null ? 'checked' : ''}>Leave as Soon as the Aircraft Is Ready</label>` : ''}<div><span class="label">${partner ? 'Both Ways Fly On' : 'Flies On'}</span><div class="days">${WEEK.map((d) => `<button type="button" data-day="${d}" aria-label="${fullDay(ctx, d)}" aria-pressed="${leg.days.includes(d)}">${d.slice(0, 2)}</button>`).join('')}</div></div>
      ${real ? `<p class="verdict">${icon('users')}<span>${real.freight ? 'Carries freight only on' : `${fmt.whole(bookedBy(world, real, ctx.now()).sold)} of ${fmt.whole(real.seats)} seats booked for`} ${fmt.day(real.leavesAt, f.zones[0])}.</span></p>` : ''}<div class="actions">${partner ? '<button type="button" class="button is-bad" data-remove="both">Remove Both Ways</button><button type="button" class="button is-bad" data-remove="one">Remove Only This</button>' : '<button type="button" class="button is-bad" data-remove="one">Remove Flight</button>'}</div>${meets(f, open.day)}${others(f, open.day)}${extra(f)}`;
  }
  function turn(f) {
    const { work, next } = f, total = work.minutes, then = `${code} ${next.n}`, zone = homeZone(world, save), away = next.from !== f.to, sameRow = next.leavesAt - f.landsAt < DAY && localAt(next.leavesAt, zone).day === localAt(f.landsAt, zone).day;
    const verdict = away ? `The aircraft stays in ${city(f.to)}, but its next flight leaves from ${city(next.from)}.` : work.short ? `${then} leaves ${fmt.whole(total - work.gap)} minutes too soon.` : !sameRow ? `The aircraft stays in ${city(f.to)} overnight.` : f.follows ? `${then} leaves as soon as it's ready.` : `${fmt.lasts((work.gap - total) * MINUTE)} to spare before ${then}.`;
    return `${head(`Turnaround in ${city(f.to)}`, `After ${code} ${f.n} Lands at ${fmt.time(f.landsAt, f.zones[1])}`)}<div class="pop-row"><dl><dt>Time Needed</dt><dd class="big">${fmt.whole(total)} min</dd></dl>${f.follows ? `<div><span class="label">Extra Time</span>${step('extra', `<b>${fmt.whole(f.leg.extra)} min</b>`)}</div>` : ''}<dl><dt>Ready</dt><dd>${fmt.time(f.landsAt + (total + (f.follows ? f.leg.extra : 0)) * MINUTE, f.zones[1])}</dd></dl></div>
      <p class="verdict ${work.short || away ? 'is-bad' : ''}">${icon(work.short || away ? 'circle-alert' : 'check')}<span>${verdict}</span></p>
      <h4>Why ${fmt.whole(total)} Minutes?</h4><ul class="jobs">${[...work.jobs].sort((a, b) => b.main - a.main || a.from - b.from).map((j) => `<li class="${j.main ? 'is-main-job' : ''}"><span>${esc(j.name)}</span><i><u style="left:${(j.from / total) * 100}%;width:${(j.long / total) * 100}%"></u></i><b>${fmt.whole(Math.max(1, j.long))}</b></li>`).join('')}</ul><p class="hint">The solid jobs follow each other and set the time. The lined ones happen alongside. More seats and longer flights need more time. Extra time keeps the next flight on time when this one is late.</p>`;
  }

  const change = (legs) => put(settle(at().plan, legs, refMonday(ctx.now()))), edit = (n, more) => change(at().draft.legs.map((x) => (x.n === n ? { ...x, ...more } : x)));
  function setTime(open, minutes) {
    const leg = legOf(open), m = Math.max(0, Math.min(allDay - rules.stepMinutes, Math.round(minutes / rules.stepMinutes) * rules.stepMinutes)); if (!isOne(open, leg)) return edit(leg.n, { at: m, follows: null, shift: 0 });
    const legs = setTimeOn(at().plan, at().draft.legs, leg, open.day, m, refMonday(ctx.now())); if (legs) return put(legs); redraw(); return ctx.notice('A flight that waits for this one would then leave on another date. Set that flight a time of its own first.');
  }
  return {
    html(open) { const f = find(open); return !f ? null : open.kind === 'turn' ? turn(f) : flight(f, open); },
    // Handles a press inside the box and gives back true if it was one of these. close shuts the box.
    press(d, open, close) {
      const leg = legOf(open), { draft } = at(); if (!leg) return false;
      if (d.move) setTime(open, timeNow(open, leg) + Number(d.move)); else if (d.extra) edit(leg.n, { extra: Math.max(0, Math.min(rules.mostExtraMinutes, leg.extra + Number(d.extra))) });
      else if (d.scope) { open.one = d.scope === 'one'; if (d.scope === 'all' && leg.times?.[open.day] !== undefined) { const { [open.day]: own, ...times } = leg.times; edit(leg.n, { times }); } else redraw(); } else if (d.sameTime !== undefined) { const { [open.day]: own, ...times } = leg.times; open.one = undefined; edit(leg.n, { times }); }
      else if (d.day) { const days = leg.days.includes(d.day) ? leg.days.filter((x) => x !== d.day) : WEEK.filter((x) => x === d.day || leg.days.includes(x)); if (days.length) { if (!days.includes(open.day)) open.day = days[0]; change(setDays(draft.legs, leg, days)); } else ctx.notice('A flight needs at least one day. Remove it instead.'); }
      else if (d.remove !== undefined) { const other = d.remove === 'both' ? partnerOf(draft.legs, leg) : null; close(); change(draft.legs.filter((x) => x !== leg && x !== other)); } else return false;
      return true;
    },
    changed(t, open) {
      const leg = legOf(open); if (!leg) return false;
      if (t.matches('[data-asap]')) { const before = earlier(find(open)); if (t.checked && before) edit(leg.n, { follows: before.n }); else edit(leg.n, { follows: null, shift: 0 }); }
      else if (t.matches('[data-time]')) { const m = t.value.trim().match(/^(\d{1,2})[:. ]?(\d{2})$/); if (m && m[1] < 24 && m[2] < 60) setTime(open, minutesOf(`${m[1]}:${m[2]}`)); else { redraw(); ctx.notice('That is not a time. Use hours and minutes, such as 14:30.'); } } else return false;
      return true;
    },
  };
  function timeNow(open, leg) { return leg.follows === null ? timeOn(leg, open.day) : leg.at; }
}
// Puts the box below its block if it fits, then above it, then beside it. floor is the lowest it may reach on the screen.
export function placeBox(root, box, block, floor, { popRoomPx: room, popEdgePx: edge }) {
  const host = root.getBoundingClientRect(), b = block.getBoundingClientRect(), w = box.offsetWidth, tall = box.offsetHeight; let left = Math.min(host.right - w - edge, Math.max(host.left + edge, b.left + b.width / 2 - w / 2)), top = b.bottom + room;
  if (top + tall > floor) { if (b.top - room - tall > room) top = b.top - room - tall; else { top = Math.max(room, Math.min(floor - tall, b.top - tall / 2)); left = b.right + room + w < host.right - edge ? b.right + room : b.left - room - w; } }
  box.style.left = `${left - host.left}px`; box.style.top = `${top - host.top}px`;
}

// Works something out again only when the week it is about has changed.
const once = () => { let key, value; return (now, make) => { if (now !== key) { key = now; value = make(); } return value; }; };

// Buttons that put the first fault right. press gives back true if the button was one of them.
export function fixButtons(ctx, { draft, put }) {
  const { world, save, fmt } = ctx, code = esc(save.airline.iata), city = (iata) => esc(placeName(airportOf(world, iata))), kept = once(); let list = [];
  const says = { later: (x) => `Move ${code} ${x.n} ${fmt.lasts(x.by * MINUTE)} Later`, earlier: (x) => `Move ${code} ${x.n} ${fmt.lasts(x.by * MINUTE)} Earlier`, wait: (x) => `Let ${code} ${x.n} Leave When Ready`, join: (x) => `Add a Flight from ${city(x.from)} to ${city(x.to)}`, remove: (x) => `Remove ${x.numbers.map((n) => `${code} ${n}`).join(' and ')}`, 'leave-route': (x) => `Remove Flights Between ${x.route.split('-').map(city).join(' and ')}` };
  return {
    html(problems) { if (!problems.length) return ''; list = kept(JSON.stringify(draft().legs), () => fixesFor(world, save, draft(), ctx.now())); return list.length ? `<div class="actions fixes">${list.map((x, i) => `<button type="button" class="button" data-fix="${i}">${says[x.what](x)}</button>`).join('')}</div>` : ''; },
    press(d) { const x = d.fix !== undefined && list[d.fix]; if (!x) return false; put(x.legs); return true; },
  };
}

// When a changed week starts: as soon as it can, or at a midnight while bookings are open, with what happens to those who booked. Where that costs money, the button at the bottom asks first (holds), with Go Back where that button was, so a double tap pays for nothing (askIn), and the free date beside it.
export function startDate(ctx, { draft, redraw }) {
  const { world, save, fmt } = ctx, zone = homeZone(world, save), kept = once(); let from = 0, asked = null;
  const dates = () => startDates(world, save, ctx.now()), at = () => (dates().includes(from) ? from : 0), key = () => JSON.stringify([draft(), at()]);
  const upset = () => kept(JSON.stringify([{ ...draft(), from: at() }, save.flights.length, Math.floor(ctx.now() / MINUTE)]), () => upsetBy(save, { ...draft(), from: at() }, ctx.now(), world)), move = (to) => { from = to; asked = null; redraw(); return true; };
  const later = ({ left, safe }) => (left && dates().includes(safe) ? `<button type="button" class="button" data-safe="${safe}">Start on ${fmt.day(safe, zone)} for Free</button>` : '');
  return {
    get from() { return at(); }, reset() { from = queuedOf(save, draft().aircraft)?.cut ?? 0; asked = null; },
    html() {
      const told = droppedLine(ctx, upset());
      return `<div class="starts"><label for="starts-on">New Week Starts</label><span class="choose"><select id="starts-on" data-starts><option value="0">As Soon as It Can</option>${dates().map((ms) => `<option value="${ms}" ${ms === at() ? 'selected' : ''}>${fmt.day(ms, zone)}</option>`).join('')}</select>${icon('chevron-right')}</span>
        <p class="verdict ${told.bad ? 'is-bad' : ''}">${icon(told.bad ? 'circle-alert' : 'check')}<span>${told.text}</span></p>${later(upset())}</div>`;
    },
    holds() { if (!upset().cost || asked === key()) return false; asked = key(); redraw(); return true; },
    askIn(bar) { const { left, cost } = asked && asked === key() ? upset() : {}; bar.classList.toggle('is-asking', Boolean(cost)); if (cost) bar.innerHTML = `<p class="hint bad">${fmt.count(left, 'person', 'people')} would lose their seat.</p><div class="actions"><button type="button" class="button is-bad" data-start>Pay ${fmt.money(cost)}</button>${later(upset())}<button type="button" class="button" data-back-out>Go Back</button></div>`; },
    press(d) { if (d.backOut !== undefined) return move(from); return d.safe ? move(Number(d.safe)) : false; }, changed(t) { return t.matches('[data-starts]') ? move(Number(t.value)) : false; },
  };
}

// A week that is waiting for its date says so, and can be taken back.
export function waitingWeek(ctx, { plane, redraw }) {
  const { world, save, fmt } = ctx;
  return {
    html() { const q = queuedOf(save, plane().id), runs = save.timetables.some((t) => t.aircraft === plane().id), back = q && cancelQueued(save, plane().id, ctx.now(), world, true).dropped; return q ? `<div class="starts"><p class="verdict">${icon('clock')}<span><b>${q.legs.length ? 'This week starts' : `${esc(plane().registration)} stops flying`} on ${fmt.day(q.cut, homeZone(world, save))}.</b>${runs ? ' Until then it flies the week before.' : ''}${back?.lost ? ` If you take it back: ${droppedLine(ctx, back).text}` : ''}</span></p><button type="button" class="button" data-take-back>Take It Back</button></div>` : ''; },
    press(d) {
      if (d.takeBack === undefined) return false; const done = cancelQueued(save, plane().id, ctx.now(), world); if (done.problem) { ctx.notice("That can't be taken back now."); return true; }
      Object.assign(save, done.save); save.drafts = save.drafts.filter((x) => x.aircraft !== plane().id); ctx.keep(); ctx.refreshMenu(); ctx.notice(`${plane().registration} keeps the week it had.`); redraw(); return true;
    },
  };
}

// One aircraft as a photo card. look is is-free, is-some or is-out, and state says why in a few words.
export function craftCard({ world, save, fmt }, plane, { look, state, hours, pressed, hook }) {
  const { craft } = planFor(world, plane, save), pic = world.photos[craft.photo], sum = hours.reduce((x, y) => x + y, 0);
  return `<button type="button" class="craft ${look}" ${hook}="${plane.id}" aria-pressed="${pressed}">${pic ? `<img src="${esc(pic.file)}" alt="" title="Photo: ${esc(pic.by)}, ${esc(pic.licence)}" style="--focus:${esc(pic.focus ?? 'center')}">` : ''}<span class="craft-text"><b>${esc(plane.registration)}</b><span class="craft-bars" aria-hidden="true">${hours.map((h) => `<i style="--v:${Math.min(1, h / world.settings.ui.fullDayHours)}"></i>`).join('')}</span><span class="craft-type">${esc(craft.name)}</span><small class="craft-hours">${sum ? `${fmt.whole(Math.round(sum))} h a Week` : 'Empty Week'}</small><small class="craft-state">${state}</small></span></button>`;
}
// The crew one week needs by itself: { pilots, crew, nights, hotels }, with hotels in dollars a week.
export function crewOf({ world, save }, aircraft, legs) {
  const need = needOf(world, save, [{ aircraft, legs, since: 0 }]); return { pilots: Object.values(need.pilots).reduce((n, x) => n + x, 0), crew: need.crew, nights: need.away.filter((x) => !isBase(save, x.iata)).length, hotels: hotelsWeekly(world, save, need.away) };
}
