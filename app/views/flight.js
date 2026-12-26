// One flight: how full it is, what it makes, how it sold, and what its aircraft does before and after.
import { esc, icon, pill, placeName } from '../dom.js';
import { STATES, FLAGS } from './operating-flights.js';
import { MINUTE } from '../../sim/clock.js';
import { airportOf } from '../../sim/demand.js';
import { bookedBy, marketOf } from '../../sim/live.js';
import { besideOf, breakEven, flagsOf, flightById, isCancelled, isLate, outlook, sellingOf, sharesOf, stateOf } from '../../sim/network.js';
import { profileOn, workShare } from '../../sim/service.js';

export function showFlight(root, ctx, { id }) {
  const { world, fmt, fig } = ctx, { ui } = world.settings, airport = (iata) => airportOf(world, iata), city = (iata) => esc(placeName(airport(iata))), name = (kind) => { const bill = world.bills.find((b) => b.id === kind); return bill?.long ?? bill?.name ?? kind; };

  const planKm = (save, f) => f.km ?? marketOf(world, f.from, f.to).km;
  function draw() {
    const { save } = ctx, now = ctx.now(), f = flightById(save, id); if (!f) { ctx.go('#operating-flights'); return; }
    const state = stateOf(world, f, now), gone = isCancelled(f), out = outlook(world, save, f), shares = sharesOf(world, save, f), flags = flagsOf(world, save, f, now), plane = save.fleet.find((a) => a.id === f.aircraft), code = esc(save.airline.iata), booked = gone ? f.sold : bookedBy(world, f, now).sold;
    const [leaves, lands] = gone ? [f.plannedLeavesAt, f.plannedLandsAt] : [f.leavesAt, f.landsAt], time = (ms, iata) => fmt.time(ms, airport(iata).zone), made = Object.entries(out.money).filter(([, x]) => x > 0), spent = Object.entries(out.money).filter(([, x]) => x < 0), sum = (list) => list.reduce((all, [, x]) => all + x, 0), bills = shares.leases + shares.airports, left = out.profit - bills, even = gone ? null : breakEven(world, save, f), sure = out.sure, likely = sure ? '' : ', Estimate';
    const timing = gone ? `Cancelled: ${esc(f.why)}. ${f.sold ? `${fmt.count(f.sold, 'passenger was', 'passengers were')} moved to another flight.` : 'Nobody had booked.'}` : state === 'landed' || state === 'air' ? `${isLate(world, f) ? `${fmt.count(f.lateMinutes, 'minute', 'minutes')} late${f.why ? `: ${esc(f.why)}` : ''}.` : 'On time.'} ${state === 'air' ? `Lands in ${fmt.lastsFull(lands - now)}.` : ''}` : f.known && f.lateMinutes ? `Leaves ${fmt.count(f.lateMinutes, 'minute', 'minutes')} after its planned time.` : `Leaves in ${fmt.lastsFull(leaves - now)}.`;
    const row = ([kind, x]) => `<tr><th scope="row">${esc(name(kind))}</th><td class="num">${fmt.money(Math.abs(x))}</td></tr>`, line = (label, x, cls = '') => `<tr class="${cls}"><th scope="row">${label}</th><td class="num ${x < 0 ? 'bad' : ''}">${cls.includes('is-end') ? fmt.change(x) : fmt.money(x)}</td></tr>`;
    root.innerHTML = `<div class="page">
      <section class="card net-flight"><p class="crumb"><a href="#operating-flights">${icon('arrow-left')}Operating Flights</a></p>
        <div class="net-title"><h1>${code} ${f.number}</h1>${pill(...STATES[state])}${flags.filter((flag) => FLAGS[flag]).map((flag) => pill(FLAGS[flag], flag === 'late' || flag === 'loss' ? 'is-bad' : 'is-warn')).join('')}</div>
        <div class="net-trip"><div><b>${time(leaves, f.from)}</b><span>${city(f.from)}</span><small>${f.from}</small>${leaves === f.plannedLeavesAt ? '' : `<small>Planned ${time(f.plannedLeavesAt, f.from)}</small>`}</div>
          <div class="net-track"><i>${state === 'air' ? `<u style="--v:${(now - leaves) / (lands - leaves)}"></u>` : ''}</i><small>${fmt.lasts(lands - leaves)}</small><small>${fmt.km(planKm(save, f))}</small></div>
          <div><b>${time(lands, f.to)}</b><span>${city(f.to)}</span><small>${f.to}</small>${lands === f.plannedLandsAt ? '' : `<small>Planned ${time(f.plannedLandsAt, f.to)}</small>`}</div></div>
        <p class="net-note">${fmt.day(leaves, airport(f.from).zone)}. ${timing}</p>
        <dl class="net-facts"><div><dt>Aircraft</dt><dd>${plane ? `<a href="#aircraft/${plane.id}">${esc(plane.registration)}</a>` : 'Returned'}</dd></div>${f.seats ? `<div><dt>Route</dt><dd><a href="#routes/${f.route}">Flights and Fares</a></dd></div><div><dt>Flight Number</dt><dd><a href="#flight-numbers/${f.number}">Every ${code} ${f.number}</a></dd></div><div><dt>Service</dt><dd>${esc(profileOn(world, save, f.from, f.to).name)}</dd></div>` : ''}</dl></section>
      ${gone ? '' : f.seats ? `<dl class="card strip route-strip">
        <div><dt>Seats ${f.left ? 'Filled' : 'Booked'}</dt><dd>${fig(fmt.percent(booked / f.seats))}</dd><p class="net-even"><i class="meter"><i style="--v:${booked / f.seats}"></i></i>${even === null ? '' : `<u style="left:${even * 100}%"></u>`}</p></div>
        <div><dt>Passengers</dt><dd>${fig(fmt.whole(booked))}</dd><p>${f.left ? `Of ${fmt.whole(f.seats)} Seats` : `${fmt.whole(out.sold)} Likely of ${fmt.whole(f.seats)}`}</p></div>
        <div><dt>Flight Profit</dt><dd class="${out.profit < 0 ? 'bad' : ''}">${fig(fmt.change(out.profit))}</dd><p>Before Weekly Bills${likely}</p></div>
        <div><dt>After Weekly Bills</dt><dd class="${left < 0 ? 'bad' : ''}">${fig(fmt.change(left))}</dd><p>${even === null ? 'No Break Even at This Fare' : `Breaks Even ${fmt.percent(even)} Full`}</p></div></dl>` : ''}
      ${gone ? '' : `<div class="pair"><section class="card"><header class="card-head"><h2>Money</h2><span>${sure ? 'What It Made' : 'Estimate if Bookings Go On as Usual'}</span></header>
        <table class="sums"><tbody>${made.map(row).join('')}${line('Money In', sum(made), 'is-sum')}${spent.map(row).join('')}${line('Costs', -sum(spent), 'is-sum')}${line('Flight Profit', out.profit, 'is-sum is-end')}${f.seats ? `${row(['leases', shares.leases])}${row(['airports-weekly', shares.airports]).replace('airports-weekly', 'Weekly Airport Bills')}${line('After Weekly Bills', left, 'is-sum is-end')}` : ''}</tbody></table>
        ${f.seats ? '<p class="net-small">This flight\'s part of the aircraft\'s rent goes by its hours in the air, and of each airport\'s weekly bill by how many of your flights use it.</p>' : ''}</section>
        <div class="net-side">${f.seats ? `<section class="card"><header class="card-head"><h2>How It ${f.left ? 'Sold' : 'Is Selling'}</h2><span>One Way Fare ${fmt.money(f.fare)}</span></header>${chart(f, now)}</section>` : ''}${turns(save, f)}</div></div>`}</div>`;
  }

  // Seats sold from the first day on sale until it leaves. The part still to come is dashed.
  function chart(f, now) {
    const { sellPoints } = world.settings.network, points = sellingOf(world, f, sellPoints), at = f.left ? f.plannedLeavesAt : Math.min(Math.max(now, f.onSaleAt), f.plannedLeavesAt), [w, h] = [100, 100], x = (ms) => ((ms - f.onSaleAt) / (f.plannedLeavesAt - f.onSaleAt)) * w, y = (share) => (1 - share) * h, nowShare = bookedBy(world, { ...f, left: false }, at).sold / f.seats;
    const line = (list) => list.map(([ms, share], i) => `${i ? 'L' : 'M'}${x(ms)} ${y(share)}`).join(''), done = [...points.filter(([ms]) => ms < at), [at, nowShare]], next = [[at, nowShare], ...points.filter(([ms]) => ms > at)], days = Math.round((f.plannedLeavesAt - f.onSaleAt) / (24 * 60 * MINUTE)), work = workShare(world, f.from, f.to);
    return `<div class="net-chart"><div class="net-scale"><span>${fmt.percent(1)}</span><span>${fmt.percent(1 / 2)}</span><span>0</span></div><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="${fmt.percent(nowShare)} of seats sold"><path class="net-grid" d="M0 0H${w}M0 ${h / 2}H${w}M0 ${h}H${w}"/><path class="net-area" d="${line(done)}V${h}H0Z"/>${f.left ? '' : `<path class="net-next" d="${line(next)}"/>`}<path class="net-line" d="${line(done)}"/></svg><p><span>${days > 1 ? `${fmt.whole(days)} Days Before` : 'On Sale'}</span><span>Leaves</span></p></div>
      <p class="net-small">About ${fmt.percent(work)} on this route fly for work, the rest for holidays and family. Estimate.</p>`;
  }

  function turns(save, f) {
    const { before, after, groundBefore, groundAfter } = besideOf(world, save, f), code = esc(save.airline.iata), one = (x, label) => (x ? `<li><small>${label}</small><a href="#operating-flights/${encodeURIComponent(x.id)}">${x.seats ? `${code} ${x.number}` : 'Empty Flight'}</a><span>${city(x.from)} to ${city(x.to)}, ${label === 'Before' ? `lands ${fmt.time(x.landsAt, airport(x.to).zone)}` : `leaves ${fmt.time(x.leavesAt, airport(x.from).zone)}`}</span></li>` : `<li><small>${label}</small><span>${label === 'Before' ? 'Nothing in the Last Few Weeks' : 'Nothing Planned Yet'}</span></li>`);
    const ground = (g, iata) => (g ? `<li class="is-ground"><i></i><span>${fmt.count(g.planned, 'minute', 'minutes')} in ${city(iata)}, needs ${fmt.whole(g.needs)}</span></li>` : '');
    return `<section class="card"><header class="card-head"><h2>Before and After</h2></header><ol class="net-turns">${one(before, 'Before')}${ground(groundBefore, f.from)}<li class="is-this"><small>This Flight</small><b>${f.seats ? `${code} ${f.number}` : 'Empty Flight'}</b><span>${city(f.from)} to ${city(f.to)}</span></li>${ground(groundAfter, f.to)}${one(after, 'After')}</ol></section>`;
  }
  ctx.relayout = draw; draw(); const timer = setInterval(draw, ui.dashboardRefreshMs); return () => clearInterval(timer);
}
