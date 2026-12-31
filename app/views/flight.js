// One flight: how full it is, what it makes, how it sold, and what its aircraft does before and after.
import { flownFor } from '../contract.js';
import { alsoText, codesOn } from '../codes.js';
import { tripRows } from '../meets.js';
import { backTo, esc, pill, placeName } from '../dom.js';
import { STATES, FLAGS } from './operating-flights.js';
import { droppedLine } from '../week.js';
import { MINUTE } from '../../sim/clock.js';
import { airportOf } from '../../sim/demand.js';
import { bookedBy, callOff, carries, goesWith, lateBecause, marketOf, tripsWith } from '../../sim/live.js';
import { appealOf, besideOf, breakEven, crewAndGates, flagsOf, flightById, isCancelled, isLate, loadOf, outlook, sellingOf, sharesOf, stateOf } from '../../sim/network.js';
import { profileOn, workShare } from '../../sim/service.js';

// What can make people choose a flight, by the part of the airline it comes from.
const WHY = { leaves: 'Leaving Time', lands: 'Landing Time', fare: 'Fare', service: 'Service', speed: 'Time in the Air', personnel: 'Mood of Your Staff', company: 'Travel Agents', gates: 'Your Own Gates', marketing: 'Your Name', rewards: 'Rewards Program', partnerships: 'Partner Airlines', rivals: "Other Airlines' Sales" };

export function showFlight(root, ctx, { id }) {
  let asking = false;
  const { world, fmt, fig } = ctx, { ui } = world.settings, airport = (iata) => airportOf(world, iata), city = (iata) => esc(placeName(airport(iata))), name = (kind) => { const bill = world.bills.find((b) => b.id === kind); return bill?.long ?? bill?.name ?? kind; };

  const planKm = (save, f) => f.km ?? marketOf(world, f.from, f.to).km;
  function draw() {
    const { save } = ctx, now = ctx.now(), f = flightById(save, id); if (!f) { ctx.go('#operating-flights'); return; }
    const state = stateOf(world, f, now), gone = isCancelled(f), out = outlook(world, save, f), shares = sharesOf(world, save, f), flags = flagsOf(world, save, f, now), plane = save.fleet.find((a) => a.id === f.aircraft), code = esc(save.airline.iata), booked = gone ? f.sold : bookedBy(world, f, now).sold;
    const [leaves, lands] = gone ? [f.plannedLeavesAt, f.plannedLandsAt] : [f.leavesAt, f.landsAt], time = (ms, iata) => fmt.time(ms, airport(iata).zone), made = Object.entries(out.money).filter(([, x]) => x > 0), spent = Object.entries(out.money).filter(([, x]) => x < 0), sum = (list) => list.reduce((all, [, x]) => all + x, 0), bills = shares.leases + shares.airports, left = out.profit - bills, even = gone ? null : breakEven(world, save, f), sure = out.sure, likely = sure ? '' : ', Estimate';
    const timing = gone ? `Cancelled: ${esc(f.why)}. ${f.sold ? `${fmt.count(f.sold, 'passenger was', 'passengers were')} moved to another flight.` : f.freight ? 'Its freight went with someone else.' : f.contract ? 'It wasn’t flown, so it wasn’t paid for.' : 'Nobody had booked.'}` : state === 'landed' || state === 'air' ? `${isLate(world, f) ? `${fmt.count(f.lateMinutes, 'minute', 'minutes')} late${f.why ? `: ${esc(f.why)}` : ''}.` : 'On time.'} ${state === 'air' ? `Lands in ${fmt.lastsFull(lands - now)}.` : ''}` : f.known && f.lateMinutes ? `Leaves ${fmt.count(f.lateMinutes, 'minute', 'minutes')} after its planned time.` : `Leaves in ${fmt.lastsFull(leaves - now)}.`;
    // Why it is late, in a sentence.
    const cause = gone || !isLate(world, f) ? null : lateBecause(world, save, f), before = cause?.before, from = before && `<a href="#operating-flights/${encodeURIComponent(before.id)}">${code} ${before.number}</a>`;
    const because = { own: 'It was held up on the day. More time before it wouldn’t have helped, but better kept aircraft and happier staff make this rarer. Passenger Ratings shows how yours are doing.', inbound: `Its aircraft landed late from ${from}. More time between the two would help.`, turn: `Its aircraft needed longer on the ground after ${from}.`, shut: 'It had to wait for an airport to open.' }[cause?.kind] ?? '';
    const each = (x, signed) => (f.seats && out.sold ? `<td class="num net-each">${signed ? fmt.change(Math.round(x / out.sold)) : fmt.money(Math.round(Math.abs(x) / out.sold))}</td>` : '<td></td>'), row = ([kind, x]) => `<tr><th scope="row">${esc(name(kind))}</th>${each(x)}<td class="num">${fmt.money(Math.abs(x))}</td></tr>`, line = (label, x, cls = '') => `<tr class="${cls}"><th scope="row">${label}</th>${each(x, cls.includes('is-end'))}<td class="num ${x < 0 ? 'bad' : ''}">${cls.includes('is-end') ? fmt.change(x) : fmt.money(x)}</td></tr>`;
    root.innerHTML = `<div class="page">
      <section class="card net-flight">${backTo('#operating-flights', 'Operating Flights')}
        <div class="net-title"><h1>${code} ${f.number}</h1>${pill(...STATES[state])}${flags.filter((flag) => FLAGS[flag]).map((flag) => pill(FLAGS[flag], flag === 'late' || flag === 'loss' ? 'is-bad' : 'is-warn')).join('')}</div>
        <div class="net-trip"><div><b>${time(leaves, f.from)}</b><span>${city(f.from)}</span><small>${f.from}</small>${leaves === f.plannedLeavesAt ? '' : `<small>Planned ${time(f.plannedLeavesAt, f.from)}</small>`}</div>
          <div class="net-track"><i class="${state === 'landed' ? 'is-done' : ''}">${state === 'air' ? `<u style="--v:${(now - leaves) / (lands - leaves)}"></u>` : ''}</i><small>${fmt.lasts(lands - leaves)}</small><small>${fmt.km(planKm(save, f))}</small></div>
          <div><b>${time(lands, f.to)}</b><span>${city(f.to)}</span><small>${f.to}</small>${lands === f.plannedLandsAt ? '' : `<small>Planned ${time(f.plannedLandsAt, f.to)}</small>`}</div></div>
        <p class="net-note">${fmt.day(leaves, airport(f.from).zone)}. ${timing}${because && ` ${because}`}</p>${f.seats && !gone ? ((text) => text && `<p class="net-note">${text}.</p>`)(alsoText(ctx, codesOn(ctx, { n: f.number, from: f.from, to: f.to }, f.plannedLeavesAt))) : ''}
        <dl class="net-facts"><div><dt>Aircraft</dt><dd>${plane ? `<a href="#aircraft/${plane.id}">${esc(plane.registration)}</a>` : 'Returned'}</dd></div>${carries(f) ? `<div><dt>Route</dt><dd><a href="#routes/${f.route}">Flights and Fares</a></dd></div><div><dt>Flight Number</dt><dd><a href="#flight-numbers/${f.number}">Every ${code} ${f.number}</a></dd></div>` : ''}${f.contract ? `<div><dt>Flown</dt><dd><a href="#contracts/${esc(f.contract)}">${flownFor(world, save, f)}</a></dd></div>` : ''}${f.seats ? `<div><dt>Service</dt><dd>${esc(profileOn(world, save, f.from, f.to).name)}</dd></div>` : ''}</dl></section>
      ${gone ? '' : f.seats ? `<dl class="card strip route-strip">
        <div><dt>Seats ${f.left ? 'Filled' : 'Booked'}</dt><dd>${fig(fmt.percent(booked / f.seats))}</dd><p class="net-even"><i class="meter"><i style="--v:${booked / f.seats}"></i></i>${even === null ? '' : `<u style="left:${even * 100}%"></u>`}</p></div>
        <div><dt>Passengers</dt><dd>${fig(fmt.whole(booked))}</dd><p>${f.left ? `Of ${fmt.whole(f.seats)} Seats` : `${fmt.whole(out.sold)} Likely of ${fmt.whole(f.seats)}`}</p></div>
        <div><dt>Flight Profit</dt><dd class="${out.profit < 0 ? 'bad' : ''}">${fig(fmt.change(out.profit))}</dd><p>Before Weekly Bills${likely}</p></div>
        <div><dt>After Weekly Bills</dt><dd class="${left < 0 ? 'bad' : ''}">${fig(fmt.change(left))}</dd><p>${even === null ? 'No Break Even at This Fare' : `Breaks Even ${fmt.percent(even)} Full`}</p></div></dl>` : f.freight && plane ? freightTop(save, f, out, left, likely) : ''}
      ${gone ? '' : `<div class="pair"><section class="card"><header class="card-head"><h2>Money</h2><span>${sure ? 'What It Made' : 'Estimate if Bookings Go On as Usual'}</span></header>
        <table class="sums">${f.seats && out.sold ? '<thead><tr><td></td><th scope="col" class="num net-each">Each Passenger</th><th scope="col" class="num net-each">Everyone</th></tr></thead>' : ''}<tbody>${made.map(row).join('')}${line('Money In', sum(made), 'is-sum')}${spent.map(row).join('')}${line('Costs', -sum(spent), 'is-sum')}${line('Flight Profit', out.profit, 'is-sum is-end')}${carries(f) ? `${row(['leases', shares.leases])}${row(['airports-weekly', shares.airports]).replace('airports-weekly', 'Weekly Airport Bills')}${line('After Weekly Bills', left, 'is-sum is-end')}` : ''}</tbody></table>
        ${carries(f) ? '<p class="net-small">This flight\'s part of the aircraft\'s rent goes by its hours in the air, and of each airport\'s weekly bill by how many of your flights use it.</p>' : ''}</section>
        <div class="net-side">${f.seats ? `<section class="card"><header class="card-head"><h2>How It ${f.left ? 'Sold' : 'Is Selling'}</h2><span>One Way Fare ${fmt.money(f.fare)}</span></header>${chart(f, now)}</section>` : ''}${turns(save, f)}</div></div>${f.freight && plane ? `<div class="pair">${load(save, f)}<div class="net-side">${hands(save, f)}${f.left ? '' : off(save, f, now)}</div></div>` : f.seats && plane ? `<div class="pair"><div class="net-side">${why(save, f)}</div><div class="net-side">${load(save, f)}${changing(save, f)}${hands(save, f)}${f.left ? '' : off(save, f, now)}</div></div>` : ''}`}</div>`;
  }

  // Why people choose it, reason by reason, then each cabin on its own.
  function why(save, f) {
    const { reasons, cabins, day } = appealOf(world, save, f), change = (times, more, less) => { const by = Math.round((times - 1) * 100); return `<dd class="net-effect ${by > 0 ? 'is-good' : by ? 'is-bad' : ''}">${by ? `${fmt.whole(Math.abs(by))}% ${by > 0 ? more : less}` : 'No Difference'}</dd>`; };
    return `<section class="card"><header class="card-head"><div><h2>Why People Choose It</h2><p>Beside an ordinary flight on this route${f.left ? ', going by how your airline is today' : ''}.</p></div></header>
      <dl class="net-reasons net-why"><div><dt>People Flying That Day</dt>${change(day, 'More', 'Fewer')}</div>${reasons.map((r) => `<div><dt>${esc(WHY[r.id] ?? 'Something Else')}</dt>${change(r.times, 'More Choose It', 'Fewer Choose It')}</div>`).join('')}</dl>
      <h3 class="net-sub">Each Cabin</h3><table class="route-list who-table"><thead><tr><th scope="col">Cabin</th><th scope="col" class="num">Fare</th><th scope="col" class="num">${f.left ? 'Flown' : 'Booked'}</th>${f.left ? '' : '<th scope="col" class="num">Likely</th>'}</tr></thead><tbody>${cabins.map((c) => { const by = Math.round((c.fare / c.usual - 1) * 100); return `<tr><td>${esc(world.cabin.classes.find((x) => x.id === c.id).name)}</td><td class="num">${fmt.money(c.fare)}<small>${by ? `${fmt.whole(Math.abs(by))}% ${by > 0 ? 'Above' : 'Below'}${ctx.isPhone() ? '' : ' Usual'}` : 'Usual'}</small></td><td class="num">${fmt.whole(Math.round(c.booked))} of ${fmt.whole(c.seats)}</td>${f.left ? '' : `<td class="num">${fmt.whole(Math.round(c.likely))}</td>`}</tr>`; }).join('')}</tbody></table></section>`;
  }
  // A flight with freight only: how full of it, and what it makes.
  function freightTop(save, f, out, left, likely) {
    const { freight, room } = loadOf(world, save, f), share = room ? freight / room : 0, end = (label, x, note) => `<div><dt>${label}</dt><dd class="${x < 0 ? 'bad' : ''}">${fig(fmt.change(x))}</dd><p>${note}</p></div>`;
    return `<dl class="card strip route-strip"><div><dt>Room Filled</dt><dd>${fig(fmt.percent(share))}</dd><p class="net-even"><i class="meter"><i style="--v:${share}"></i></i></p></div><div><dt>Freight</dt><dd>${fig(`${fmt.one(freight / 1000)} t`)}</dd><p>Of ${fmt.one(room / 1000)} Tonnes${likely}</p></div>${end('Flight Profit', out.profit, `Before Weekly Bills${likely}`)}${end('After Weekly Bills', left, 'Rent and Airport Bills')}</dl>`;
  }
  // People, their bags and the freight, beside the most it can lift that far.
  function load(save, f) {
    const { people, bags, freight, waiting, most } = loadOf(world, save, f), all = people + bags + freight, parts = [...(f.freight ? [] : [['Passengers', people, 'var(--accent)'], ['Bags', bags, 'var(--class-premium)']]), ['Freight', freight, 'var(--class-economy)']], kg = (x) => `${fmt.whole(Math.round(x))} kg`;
    return `<section class="card"><header class="card-head"><h2>What It Carries</h2><span>${f.left ? 'Estimate' : 'Likely, Estimate'}</span></header><div class="net-weigh" role="img" aria-label="${fmt.percent(all / most)} of the ${kg(most)} it can lift">${parts.map(([, x, c]) => `<i style="--v:${x / most};--c:${c}"></i>`).join('')}</div>
      <dl class="net-parts">${parts.map(([label, x, c]) => `<div style="--c:${c}"><dt>${label}</dt><dd>${kg(x)}</dd></div>`).join('')}<div class="is-all"><dt>The Most It Can Lift This Far</dt><dd>${kg(most)}</dd></div></dl>
      <p class="net-small">${waiting >= 1 ? `Another ${kg(waiting)} of freight wants to come and doesn't fit. ` : ''}${f.freight ? 'It carries freight only.' : 'People and their bags always go first, and freight fills what is left.'}</p></section>`;
  }
  // Who changes planes on the way. Once it has left, only how many is kept.
  function changing(save, f) {
    const trips = f.left ? [] : tripsWith(world, save, f), people = f.left ? f.joined ?? 0 : trips.reduce((sum, t) => sum + t.people, 0); if (!people) return '';
    return `<section class="card"><header class="card-head"><h2>Changing Planes</h2><span>${f.left ? '' : 'Likely, Estimate'}</span></header>${f.left ? `<p class="net-small">${fmt.count(people, 'passenger', 'passengers')} changed to or from another flight.</p>` : tripRows(ctx, trips, world.settings.network.tripsShown)}</section>`;
  }
  function hands(save, f) {
    const { pilots, crew, from, to } = crewAndGates(world, save, f), gate = (g) => (g ? `${esc(g.name)}<small>${esc(g.terminal)}</small>` : 'Not Known'), clock = (ms) => fmt.time(ms, airport(f.from).zone);
    return `<section class="card"><header class="card-head"><h2>${f.freight ? 'Crew' : 'Crew and Gates'}</h2></header><dl class="net-facts net-hands"><div><dt>Pilots</dt><dd>${fmt.whole(pilots)}</dd></div>${f.freight ? '</dl><p class="net-small">Freighters load at the cargo stands, so it needs no cabin crew and no gate.</p></section>' : `<div><dt>Cabin Crew</dt><dd>${fmt.whole(crew)}</dd></div><div><dt>Boarding From</dt><dd>${clock(f.leavesAt - world.flying.boardingMinutes * MINUTE)}</dd></div><div><dt>Gate in ${city(f.from)}</dt><dd>${gate(from)}</dd></div><div><dt>Gate in ${city(f.to)}</dt><dd>${gate(to)}</dd></div></dl></section>`}`;
  }
  // Cancelling it takes the way back with it, so the aircraft is where its next flight needs it.
  function off(save, f, now) {
    const list = goesWith(save, f.id), late = list && list[0].leavesAt - now < world.flying.boardingMinutes * MINUTE, names = list?.map((x) => (carries(x) ? `${esc(save.airline.iata)} ${x.number}` : 'an empty flight')).join(' and '), dropped = list && !late ? callOff(save, f.id, now, world, true).dropped : null;
    if (late) asking = false;
    const says = !list ? 'Its flight back isn\'t on sale yet, so it can\'t be cancelled for now.' : late ? f.freight ? 'It is too late to cancel: it is being loaded.' : 'It is too late to cancel: people are boarding.' : `This cancels ${names} on this date only${list.length > 1 ? ', because the aircraft has to be back for its next flight' : ''}. ${dropped?.lost ? droppedLine(ctx, dropped).text : f.freight ? 'It costs nothing, but what it would have earned is lost.' : f.contract ? 'You won’t be paid for it, and may have to pay for not flying it.' : 'Nobody has booked yet, so it costs nothing.'}`;
    return `<section class="card"><header class="card-head"><h2>Cancel This Flight</h2></header><p class="net-small">${says}</p>${list && !late ? `<p class="actions net-off">${asking ? `<button type="button" class="button is-bad" data-off>Yes, Cancel ${list.length > 1 ? 'Them' : 'It'}</button><button type="button" class="button" data-keep>Keep Flying</button>` : `<button type="button" class="button" data-ask>Cancel ${list.length > 1 ? 'Both Ways' : 'Flight'}</button>`}</p>` : ''}</section>`;
  }
  root.onclick = (e) => {
    const d = e.target.closest('button')?.dataset; if (!d) return; if (d.ask !== undefined || d.keep !== undefined) { asking = d.ask !== undefined; draw(); root.querySelector(asking ? '[data-keep]' : '[data-ask]')?.focus({ preventScroll: true }); return; } if (d.off === undefined) return;
    const done = callOff(ctx.save, id, ctx.now(), world); asking = false; if (done.problem) { ctx.notice('It can\'t be cancelled any more.'); draw(); return; }
    Object.assign(ctx.save, done.save); ctx.keep(); ctx.refreshMenu(); draw(); scrollTo({ top: 0 }); ctx.notice(`${fmt.count(done.flights, 'flight', 'flights')} cancelled.${done.dropped.moved ? ` ${fmt.count(done.dropped.moved, 'person has', 'people have')} a seat on your other flights.` : ''}`);
  };

  // Seats sold from the first day on sale until it leaves. The part still to come is dashed.
  function chart(f, now) {
    const { sellPoints } = world.settings.network, points = sellingOf(world, f, sellPoints), at = f.left ? f.plannedLeavesAt : Math.min(Math.max(now, f.onSaleAt), f.plannedLeavesAt), [w, h] = [100, 100], x = (ms) => ((ms - f.onSaleAt) / (f.plannedLeavesAt - f.onSaleAt)) * w, y = (share) => (1 - share) * h, nowShare = bookedBy(world, { ...f, left: false }, at).sold / f.seats;
    const line = (list) => list.map(([ms, share], i) => `${i ? 'L' : 'M'}${x(ms)} ${y(share)}`).join(''), done = [...points.filter(([ms]) => ms < at), [at, nowShare]], next = [[at, nowShare], ...points.filter(([ms]) => ms > at)], days = Math.round((f.plannedLeavesAt - f.onSaleAt) / (24 * 60 * MINUTE)), work = workShare(world, f.from, f.to);
    return `<div class="net-chart"><div class="net-scale"><span>${fmt.percent(1)}</span><span>${fmt.percent(1 / 2)}</span><span>0</span></div><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="${fmt.percent(nowShare)} of seats sold"><path class="net-grid" d="M0 0H${w}M0 ${h / 2}H${w}M0 ${h}H${w}"/><path class="net-area" d="${line(done)}V${h}H0Z"/>${f.left ? '' : `<path class="net-next" d="${line(next)}"/>`}<path class="net-line" d="${line(done)}"/></svg><p><span>${days > 1 ? `${fmt.whole(days)} Days Before` : 'On Sale'}</span><span>Leaves</span></p></div>
      <p class="net-small">About ${fmt.percent(work)} on this route fly for work, the rest for holidays and family. Estimate.</p>`;
  }

  function turns(save, f) {
    const { before, after, groundBefore, groundAfter } = besideOf(world, save, f), code = esc(save.airline.iata), one = (x, label) => (x ? `<li><small>${label}</small><a href="#operating-flights/${encodeURIComponent(x.id)}">${carries(x) ? `${code} ${x.number}` : 'Empty Flight'}</a><span>${city(x.from)} to ${city(x.to)}, ${label === 'Before' ? `lands ${fmt.time(x.landsAt, airport(x.to).zone)}` : `leaves ${fmt.time(x.leavesAt, airport(x.from).zone)}`}</span></li>` : `<li><small>${label}</small><span>${label === 'Before' ? 'Nothing in the Last Few Weeks' : 'Nothing Planned Yet'}</span></li>`);
    const ground = (g, iata) => (g ? `<li class="is-ground"><i></i><span>${fmt.count(g.planned, 'minute', 'minutes')} in ${city(iata)}, needs ${fmt.whole(g.needs)}</span></li>` : '');
    return `<section class="card"><header class="card-head"><h2>Before and After</h2></header><ol class="net-turns">${one(before, 'Before')}${ground(groundBefore, f.from)}<li class="is-this"><small>This Flight</small><b>${carries(f) ? `${code} ${f.number}` : 'Empty Flight'}</b><span>${city(f.from)} to ${city(f.to)}</span></li>${ground(groundAfter, f.to)}${one(after, 'After')}</ol></section>`;
  }
  ctx.relayout = draw; draw(); const timer = setInterval(draw, ui.dashboardRefreshMs); return () => { clearInterval(timer); root.onclick = null; };
}
