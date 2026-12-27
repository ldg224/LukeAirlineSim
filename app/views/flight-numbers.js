// One flight number: its next flights, how it has done, its fares and its number. #flight-numbers/<number>, reached from its route.
import { meetRows } from '../meets.js';
import { meetings } from '../../sim/routes.js';
import { backTo, esc, pageHead, placeName } from '../dom.js';
import { renumberWrong } from '../numbers.js';
import { MINUTE, DAY, WEEK, localAt, mondayOf, weekday } from '../../sim/clock.js';
import { airportOf, leavingAppeal } from '../../sim/demand.js';
import { bookedBy, homeZone, marketAt, numberFare } from '../../sim/live.js';
import { flagsOf, isLate, numberProblem, numbersOf, otherWay, outlook, renumber, resultsOf } from '../../sim/network.js';
import { effectOn, profileOn, usualTimes } from '../../sim/service.js';
import { planFor } from '../../sim/live.js';
import { draftOf, levelOf, percentLimits, percentOn, setFlight, tryDraft, withFares } from '../../sim/pricing.js';
import { cabinFare } from '../../sim/seating.js';

export const needs = ['pricing'];
export const styles = ['network.tokens', 'network', 'schedules.tokens', 'schedules'];
const last = (world) => world.cabin.classes.at(-1).id;
const LEVELS = { flight: 'Its Own', route: "Its Route's", airline: "The Airline's" };
// Saves new flight fares. Whoever has booked keeps their price.
function saveFares(ctx, draft) { const done = ctx.act('pricing', (mine, s, out) => { Object.assign(mine, withFares(s, draft).pricing); out.resell(); }); ctx.notice(done.problem ? 'These fares could not be saved.' : 'Fares saved. Everyone who has booked keeps their price.'); return !done.problem; }
const effectText = (fmt, by) => (Math.abs(by) < 1000 / 2 ? 'Changes Little' : `${by > 0 ? 'Adds' : 'Loses'} About ${fmt.money(Math.round(Math.abs(by) / 1000) * 1000)} a Week`);

export function show(root, ctx, id = '') {
  const one = numbersOf(ctx.world, ctx.save, ctx.now()).find((x) => String(x.n) === id); // The list of numbers is gone: its old address goes on to the routes. The heading is there for the moment that takes.
  if (!one) { root.innerHTML = `<div class="page">${pageHead('Routes')}</div>`; ctx.go('#routes'); return; }
  return showNumber(root, ctx, one.n);
}
const clock = (fmt, minutes) => fmt.time(minutes * MINUTE, 'UTC');
const fareText = ({ world, save, fmt, now }, x, route) => { if (x.plane.freighter) return 'Freight Only'; const all = x.days.map((d) => numberFare(world, save, route, x.from, d, x.n, now())), [low, high] = [Math.min(...all), Math.max(...all)]; return low === high ? fmt.money(low) : `${fmt.money(low)} to ${fmt.money(high)}`; };
const dots = (fmt, days) => `<span class="net-week" aria-label="${days.length === WEEK.length ? 'Every day' : days.join(', ')}">${WEEK.map((d) => `<i class="${days.includes(d) ? 'is-on' : ''}">${d[0]}</i>`).join('')}</span>`;
function showNumber(root, ctx, n) {
  const { world, fmt } = ctx, { nextDays, resultBars, meetsShown } = world.settings.network, airport = (iata) => airportOf(world, iata), city = (iata) => esc(placeName(airport(iata))), zone = homeZone(world, ctx.save);
  let kept = null; // Fares moved but not saved, so a redraw doesn't lose them.
  const { highest } = world.flying.numbers, wrong = renumberWrong(ctx);

  function draw() {
    const { save } = ctx, now = ctx.now(), x = numbersOf(world, save, now).find((y) => y.n === n), code = esc(save.airline.iata), route = save.routes.find((r) => r.id === x.route), mine = save.flights.filter((f) => f.number === n), done = resultsOf(world, mine), landed = mine.filter((f) => f.landed).slice(-resultBars), { legs } = save.timetables.find((t) => t.legs.some((leg) => leg.n === n)), other = otherWay(legs, n);
    const today = localAt(now, airport(x.from).zone).day, coming = Array.from({ length: nextDays }, (_, i) => today + i).map((day) => ({ day, f: mine.find((f) => f.day === day) })), craft = planFor(world, x.plane, save).craft;
    // What passengers think of it, beside what they are used to. A normal day this week stands for all of them.
    const market = marketAt(world, save, x.from, x.to, now, today), usual = market.fare(airport(x.from), now), days = x.days.map((d) => numberFare(world, save, route, x.from, d, n, now)), fare = days.reduce((a, b) => a + b, 0) / days.length, { usualTimes } = world.demand.rivals, appeal = leavingAppeal(world, x.leaves) / usualTimes, felt = effectOn(world, save, craft, x.from, x.to).fare, by = Math.round((fare / usual - 1) * 100);
    const reasons = [['Leaving Time', `${clock(fmt, x.leaves)}, ${appeal > 1 ? 'when most people want to go' : appeal < 1 ? 'when fewer people want to go' : 'an ordinary time'}`, appeal], ['Fare', by ? `${fmt.whole(Math.abs(by))}% ${by > 0 ? 'above' : 'below'} the usual ${fmt.money(usual)}` : `The usual ${fmt.money(usual)}`, (usual / fare) ** world.appeal.farePower], ['Service', Math.abs(felt) < 1 / 2 ? 'What people expect' : `Worth ${fmt.money(Math.abs(felt))} ${felt > 0 ? 'more' : 'less'} than people expect`, ((fare) / Math.max(1, fare - felt)) ** world.appeal.farePower]], worst = [...reasons].sort((a, b) => a[2] - b[2])[0];
    root.innerHTML = `<div class="page">
      <section class="card net-flight">${backTo(`#routes/${route.ends.join('-')}`, `${placeName(airport(route.ends[0]))} to ${placeName(airport(route.ends[1]))}`)}
        <div class="net-title"><h1>${code} ${n}</h1>${dots(fmt, x.days)}</div>
        <div class="net-trip"><div><b>${clock(fmt, x.leaves)}</b><span>${city(x.from)}</span><small>${x.from}</small></div><div class="net-track"><i></i><small>${fmt.lasts(x.minutes * MINUTE)}</small><small>${fmt.km(x.km)}</small></div><div><b>${clock(fmt, x.lands)}</b><span>${city(x.to)}</span><small>${x.to}${x.nextDay ? `, ${x.nextDay > 0 ? 'Next Day' : 'Day Before'}` : ''}</small></div></div>
        <dl class="net-facts"><div><dt>Aircraft</dt><dd><a href="#aircraft/${x.plane.id}">${esc(x.plane.registration)}</a></dd></div>${craft.freight ? '' : `<div><dt>Fare One Way</dt><dd>${fareText(ctx, x, route)}</dd></div><div><dt>Service</dt><dd>${esc(profileOn(world, save, x.from, x.to).name)}</dd></div>`}${other === undefined ? '' : `<div><dt>${x.leg.follows === other ? 'Goes Out As' : 'Comes Back As'}</dt><dd><a href="#flight-numbers/${other}">${code} ${other}</a></dd></div>`}</dl></section>
      <section class="card"><header class="card-head"><h2>Next ${fmt.whole(nextDays)} Days</h2><span>${craft.freight ? 'Freight Only' : 'Seats Booked So Far'}</span></header><ol class="net-next-days">${coming.map(({ day, f }) => `<li>${f ? `<a href="#operating-flights/${encodeURIComponent(f.id)}"><b>${fmt.day(day * DAY, 'UTC')}</b>${booked(f, now)}</a>` : `<div><b>${fmt.day(day * DAY, 'UTC')}</b><small>${!x.days.includes(weekday(day)) ? 'Does Not Fly' : day === today && x.leaves <= localAt(now, airport(x.from).zone).minutes ? 'Already Left' : 'Not on Sale'}</small></div>`}</li>`).join('')}</ol></section>
      ${meets(now)}
      <div class="pair"><section class="card"><header class="card-head"><h2>How It Has Done</h2><span>Last ${fmt.whole(world.flying.keepDays)} Days</span></header>${done.flights ? `<dl class="net-figures"><div><dt>Flights</dt><dd>${fmt.whole(done.flights)}</dd></div>${done.load === null ? '' : `<div><dt>Seats Filled</dt><dd>${fmt.percent(done.load)}</dd></div>`}<div><dt>On Time</dt><dd>${fmt.percent(done.onTime)}</dd></div><div><dt>Flight Profit</dt><dd class="${done.profit < 0 ? 'bad' : ''}">${fmt.money(done.profit)}</dd></div></dl>
          ${craft.freight ? '' : `<ol class="net-bars" aria-label="Seats filled on each flight">${landed.map((f) => `<li><a href="#operating-flights/${encodeURIComponent(f.id)}" title="${fmt.day(f.leavesAt, airport(f.from).zone)}: ${fmt.percent(f.sold / f.seats)} full, ${fmt.change(f.profit)}" style="--v:${f.sold / f.seats}" class="${f.profit < 0 ? 'is-loss' : ''}"><span class="only-read">${fmt.day(f.leavesAt, airport(f.from).zone)}, ${fmt.percent(f.sold / f.seats)} full</span></a></li>`).join('')}</ol><p class="net-small">Each bar is one flight and how full it was. Red bars lost money before rent and airport bills.</p>`}` : '<p class="empty"><b>Not Landed Yet</b>Its results will show here after its first flight.</p>'}</section>
        <div class="net-side">${craft.freight ? '' : `<section class="card"><header class="card-head"><h2>Fares</h2></header><div class="net-fares"></div></section><section class="card"><header class="card-head"><h2>What Passengers Think</h2></header><dl class="net-reasons">${reasons.map(([label, text, share]) => { const by = Math.round((share - 1) * 100); return `<div><dt>${label}</dt><dd>${text}</dd><dd class="net-effect ${by > 0 ? 'is-good' : by ? 'is-bad' : ''}">${by ? `${by > 0 ? '+' : ''}${fmt.whole(by)}% Passengers` : 'No Difference'}</dd></div>`; }).join('')}</dl>${worst[2] < 1 ? `<p class="net-small">${worst[0]} costs it the most passengers.</p>` : ''}</section>`}
          <section class="card"><header class="card-head"><h2>Change the Number</h2></header><form class="net-number"><label for="number">${code}</label><input id="number" inputmode="numeric" autocomplete="off" maxlength="${String(highest).length}" value="${n}"><button class="button">Change Number</button><p class="net-small" role="status"></p></form></section></div></div></div>`;
    if (!craft.freight) drawFares(x, route, craft);
    const input = root.querySelector('#number'), says = root.querySelector('.net-number p'), button = root.querySelector('.net-number button');
    const check = () => { const wanted = Number(input.value.trim()), bad = input.value.trim() === '' ? 'range' : numberProblem(world, save, n, wanted), same = wanted === n; button.disabled = Boolean(bad) || same; input.setAttribute('aria-invalid', String(Boolean(bad))); says.textContent = bad ? wrong[bad] : same ? 'Everyone who has booked keeps their seat.' : `It becomes ${save.airline.iata} ${wanted}.`; says.classList.toggle('bad', Boolean(bad)); return !button.disabled; };
    input.oninput = check; check();
    root.querySelector('.net-number').onsubmit = (e) => {
      e.preventDefault(); if (!check()) return; const next = renumber(save, n, Number(input.value.trim()), ctx.now(), world); if (next.problem) { ctx.notice(wrong[next.problem]); return; }
      Object.assign(save, next.save); ctx.keep(); ctx.notice(`${save.airline.iata} ${n} is now ${save.airline.iata} ${next.names.get(n)}. Everyone who has booked keeps their seat.`); ctx.go(`#flight-numbers/${next.names.get(n)}`);
    };
  }
  // Who changes to and from this flight in a normal week. Left out until the airline has another flight to change to.
  function meets(now) {
    const { before, after } = meetings(world, ctx.save, n, now), side = (label, rows, key) => `<div><h3>${label}</h3>${rows.length ? meetRows(ctx, rows, key, meetsShown) : '<p class="net-small">None of your flights fit.</p>'}</div>`; if (!before.length && !after.length) return '';
    return `<section class="card"><header class="card-head"><div><h2>Connections</h2><p>People who change planes to or from this flight. They only take seats that would be empty.</p></div><span>People a Week, Estimate</span></header><div class="net-sides">${side('They Come From', before, 'before')}${side('They Go On To', after, 'after')}</div></section>`;
  }
  // Each cabin's fare on this flight alone. Moving one shows what it would do, and nothing changes until it is saved.
  function drawFares(x, route, craft) {
    const { save } = ctx, box = root.querySelector('.net-fares'), now = ctx.now(), me = { n, route: route.id, from: x.from }, kinds = world.cabin.classes.filter((c) => craft.cabins.some((y) => y.class === c.id)), day = x.days[0]; let draft = kept ?? draftOf(save);
    const next = () => withFares(save, draft), price = (s, c) => { const base = numberFare(world, s, route, x.from, day, n, now); return c.id === last(world) ? base : cabinFare(world, s, route.id, c.id, base, n); };
    box.innerHTML = kinds.map((c) => { const [low, high] = percentLimits(world, c.id); return `<div class="fare" data-cabin="${c.id}"><label for="own-${c.id}">${esc(c.name)}<small></small></label><output class="price"></output><div class="rail"><input type="range" id="own-${c.id}" min="${low}" max="${high}"></div><button type="button" class="as-link" data-follow>Follow the Route</button></div>`; }).join('') + '<p class="actions"><button type="button" class="button is-main" data-save-fares>Save Fares</button><span class="net-small" role="status"></span></p>';
    const count = () => { const s = next(), dirty = JSON.stringify(draft.flights) !== JSON.stringify(draftOf(save).flights); kept = dirty ? draft : null; for (const c of kinds) { const row = box.querySelector(`[data-cabin="${c.id}"]`), percent = percentOn(world, s, me, c.id, now), level = levelOf(world, s, route.id, c.id, n), input = row.querySelector('input'); row.querySelector('small').textContent = `${c.id === last(world) ? `${percent}% of Usual` : `${fmt.one((usualTimes(world, c.id, ...route.ends) * percent) / 100)} Times ${world.cabin.classes.at(-1).name}`}, ${LEVELS[level]} Fare`; row.querySelector('output').textContent = fmt.money(price(s, c)); input.value = percent; input.style.setProperty('--v', (percent - input.min) / (input.max - input.min)); row.querySelector('[data-follow]').hidden = level !== 'flight'; } box.querySelector('[data-save-fares]').disabled = !dirty; return dirty; };
    const effect = () => { box.querySelector('[role="status"]').textContent = count() ? effectText(fmt, tryDraft(world, save, draft, now)) : days(x); }, kindOf = (t) => t.closest('[data-cabin]').dataset.cabin;
    box.oninput = (e) => { draft = setFlight(draft, n, kindOf(e.target), Number(e.target.value)); count(); }; box.onchange = effect; box.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.follow !== undefined) { draft = setFlight(draft, n, kindOf(b), null); effect(); } else { kept = null; if (saveFares(ctx, draft)) draw(); else kept = draft; } };
    effect();
  }
  const days = (x) => `Shown for ${fmt.weekday((mondayOf(Math.floor(ctx.now() / DAY)) + WEEK.indexOf(x.days[0])) * DAY, 'UTC')}s.`;
  const booked = (f, now) => { if (f.freight) return `<span>Freight</span><small>${f.landed ? (isLate(world, f) ? 'Landed Late' : 'Landed') : f.left ? 'In the Air' : 'Taking Freight'}</small>`; const { sold } = bookedBy(world, f, now), flags = flagsOf(world, ctx.save, f, now), share = sold / f.seats; return `<span>${fmt.percent(share)}</span><i class="meter"><i style="--v:${share}"></i></i><small>${f.landed ? (isLate(world, f) ? 'Landed Late' : 'Landed') : f.left ? 'In the Air' : flags.includes('sold-out') ? 'Sold Out Early' : `${fmt.whole(outlook(world, ctx.save, f).sold)} Likely`}</small>`; };
  ctx.relayout = draw; draw();
}
