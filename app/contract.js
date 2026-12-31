// One contract with another real player: what it says, what it is worth, and the answers. The Contracts page shows it, and so does the Inbox when a message is about one that waits for an answer.
import { esc, placeName, spaced } from './dom.js';
import { tail } from './tail.js';
import { airlineOf } from '../sim/airlines.js';
import { airportOf, routeId } from '../sim/demand.js';
import { typeFacts, typeOf } from '../sim/fleet.js';
import { exampleOf, flightsAWeek, hourText, isAnyRoute, mondayAt, operatorOf, otherOf, routesOf, signProblem, spanOf, standingOf, weekOf } from '../sim/agreements.js';
import { DAY, WEEK } from '../sim/clock.js';
import { contractsOf, feeFor, givenLater, givenTo, plansFor, shortOf, typesUnder } from '../sim/contract-flights.js';
import { homeZone } from '../sim/live.js';
import { worthOf } from '../sim/contract-worth.js';
import { placesIn, setFare } from '../sim/systems/agreements.js';
import { brandOf, soldAs } from '../sim/regional-brands.js';

export const styles = ['wish.tokens', 'wish'];
export const contractOf = (save, ref) => save.agreements?.list.find((a) => a.ref === ref);
export const WRONG = { self: 'You can’t make a contract with your own airline.', terms: 'That can’t be offered. Check the routes and the aircraft.', starts: 'Choose a later Monday.', have: 'You already have a contract with this airline for some of this flying.', waiting: 'You have already offered this. Take that offer back first.', most: 'You have as many contracts and offers as you can. Take one back first.', late: 'This has just changed. Here is how it stands now.' };
// The other airline, even when it has closed since.
export const otherIn = (world, save, a) => airlineOf(world, otherOf(a, save.living.me)) ?? { id: null, name: 'An Airline That Has Closed', colour: 'var(--sunk)' };
const between = (world, route) => route.map((x) => placeName(airportOf(world, x))).join(' to ');
export const routeText = (world, terms) => { if (isAnyRoute(terms)) return `Routes From ${placesIn(world, terms.airports)}`; const [first, ...more] = routesOf(terms); return `${between(world, first.route)}${more.length ? ` and ${more.length} More ${more.length > 1 ? 'Routes' : 'Route'}` : ''}`; };
// What a flight pays: one price, or the lowest and the highest of several.
export const feeText = (fmt, terms) => feesText(fmt, routesOf(terms).map((x) => x.fee));
export const seatsText = (fmt, { seats, upTo }) => `${fmt.whole(seats)} to ${fmt.whole(upTo)}`;
// The route and aircraft an open contract is worked out by, in words.
export const exampleText = (world, fmt, { route, type, seats }) => `${esc(between(world, route))} in ${/^[AEIOU]/.test(typeFacts(world, type).name) ? 'an' : 'a'} ${esc(typeFacts(world, type).name)} with ${fmt.whole(seats)} seats`;
const feesText = (fmt, fees) => { const [least, most] = [Math.min(...fees), Math.max(...fees)]; return least === most ? fmt.money(least) : `${fmt.money(least)} to ${fmt.money(most)}`; };
const GONE = 'Another Airline';
// What one of the airline's own flights under a contract is sold as: whose it is, and the number on the ticket once that airline has given it one. null for every other flight.
export function flownFor(world, save, f) { const x = soldAs(world, save, f); return x && `For ${esc(x.brand?.name ?? x.airline?.name ?? GONE)}${x.number ? `, ${esc(spaced(x.number))}` : ''}`; }
// How a flight is shown to passengers, on boards, maps and in searches: { airline, number, by }. airline is a name and badge, a regional brand's when it has one, and by says who flies it when that isn't who sells it. flier is the airline that flies it.
export function shownAs(world, save, f, flier) {
  const x = soldAs(world, save, f), brand = x ? x.brand : brandOf(save, f.airline, f.brand), owner = x ? x.airline ?? { name: GONE, colour: flier.colour } : flier, airline = brand ? { colour: owner.colour, name: brand.name, logo: brand.logo } : owner;
  return { airline, number: x?.number ?? f.number, by: x ? `Flown by ${f.airline ? esc(flier.name) : 'You'}` : '' };
}
const open = (standing) => ['offered', 'signed', 'running'].includes(standing);
// Notice given early enough ends one before its first day.
export const never = (span) => Boolean(span) && span.begins >= span.ends;
export const LOOKS = { offered: 'Waiting', late: 'Not Answered', declined: 'Turned Down', withdrawn: 'Taken Back', signed: 'Signed', running: 'Running', over: 'Ended' };
const WHY = { type: 'The aircraft on this route isn’t the kind you agreed, or has too few seats.', hours: 'Some of your flights leave outside the hours you agreed.', least: 'Some routes have fewer than they always get, and other flights don’t make up for those.', few: 'You pay for the ones you don’t fly.' };
// How full the flights have to be to pay for themselves.
export const seatsToSell = (fmt, { full }) => (full > 1 ? '<span class="bad">More Than There Are</span>' : fmt.percent(full));
// What the airline that flies has left, if those aircraft do nothing else.
const leftFor = (fmt, { left }) => ['After Rent and Staff', `<b class="${left < 0 ? 'bad' : ''}">${fmt.change(left)}</b><small>a week, estimate</small>`];
// The most this airline pays to rent one of a type, when it does.
export const rentFor = (world, save, type) => Math.max(0, ...save.fleet.filter((p) => typeOf(world, p) === type).map((p) => p.weekly ?? 0)) || undefined;
// Runs one change online, and says what went wrong if it couldn't be done. Gives whether it worked.
export async function doing(ctx, box, job, done, wrong = WRONG) {
  for (const b of box.querySelectorAll('button')) b.disabled = true;
  try { const { problem } = await job(ctx.agreements); ctx.notice(problem ? wrong[problem.kind] : done); return !problem; } catch (error) { ctx.notice(error.message); return false; }
}

// Draws one into box and answers it there. again is called when something about it has changed.
export function showContract(box, ctx, ref, again) {
  const { world, fmt } = ctx, { zone, noticeDays } = world.agreements, date = (ms) => fmt.date(ms, zone), money = (n) => fmt.money(Math.round(n)); let sure = false;
  function draw() {
    const a = contractOf(ctx.save, ref), me = ctx.save.living.me, { terms: t } = a, other = otherIn(world, ctx.save, a), flies = operatorOf(a) === me, name = esc(other.name), at = ctx.now(), standing = standingOf(world, a, at), span = spanOf(world, a), routes = isAnyRoute(t) ? [] : routesOf(t), any = isAnyRoute(t), example = any ? exampleOf(world, t) : null, many = any || routes.length > 1, route = any ? `routes from ${esc(placesIn(world, t.airports))}` : many ? `${fmt.whole(routes.length)} routes` : esc(routeText(world, t)), week = weekOf(t, world);
    const lead = flies ? `You fly ${route} for ${name}, in its name. It sets the fares and sells the seats, and pays you for each flight.${many ? any ? ' You choose the routes and can change them any week.' : ' You choose how many flights go on each route.' : ''}` : `${name} flies ${route} for you, in your name. You set the fares and sell the seats, and pay for each flight.${many ? any ? ' It chooses the routes and can change them any week.' : ' It chooses how many flights go on each route.' : ''}`;
    const rows = [['Flights a Week', `${fmt.whole(flightsAWeek(t))}<small>${many ? `${fmt.whole(t.flights)} return trips, over all routes` : `${fmt.whole(t.flights)} each way`}</small>`], ['Paid for Each Flight', any ? `${fmt.whole(t.pay)}%<small>of the usual price for its route and aircraft</small>` : feeText(fmt, t)], ['Flights Not Flown', t.missed ? `${flies ? 'You Pay' : 'They Pay'} ${money(t.missed)}<small>each</small>` : 'Not Paid']];
    const facts = [...(t.least ? [['Each Route Gets', `At Least ${fmt.whole(t.least)}<small>${t.least === 1 ? 'return trip' : 'return trips'} a week</small>`]] : []), ...(any ? [['Airports', esc(placesIn(world, t.airports))], ['Longest Route', `${fmt.whole(t.mostKm)} km`], ['Aircraft', `Any With ${seatsText(fmt, t)} Seats`]] : [['Aircraft', esc(typeFacts(world, t.type).name)], ['Seats', `At Least ${fmt.whole(t.seats)}`]]), ['Flights Leave Between', `${hourText(t.opens)} and ${hourText(t.shuts)}`], ['First Day', never(span) ? 'Never Starts' : date(mondayAt(world, t.starts))], ['Last Day', never(span) ? 'Never Starts' : `${date((span?.ends ?? a.over) - DAY / 2)}${a.notice ? '' : `<small>${fmt.count(t.weeks, 'week', 'weeks')}</small>`}`], ['Ending It Early', `${fmt.count(noticeDays, 'Day', 'Days')} of Notice`]];
    const brand = open(standing) && soldAs(world, ctx.save, { ref })?.brand; if (brand) facts.push(['Flies As', `${brand.maker !== null ? esc(brand.name) : `<a href="#regional-brands/${brand.id}">${esc(brand.name)}</a>`}<small>in its paint</small>`]);
    const shown = any ? { ...example, flights: t.flights } : t, worth = any && !example ? null : worthOf(world, shown, at, flies ? rentFor(world, ctx.save, shown.type) : undefined); if (worth && open(standing)) facts.push(...(flies ? [['Each Flight Costs You', `${money(worth.cost)}<small>estimate</small>`], leftFor(fmt, worth)] : [['Seats to Sell', `${seatsToSell(fmt, worth)}<small>to get back what you pay, at the usual fare, estimate</small>`]]));
    const early = sure && spanOf(world, { ...a, notice: at, by: me }), problem = standing === 'offered' && a.to === me && signProblem(world, ctx.save.agreements.list, a, at);
    const answer = standing === 'offered' ? (a.to === me ? `${problem ? `<p class="bad" role="status">${WRONG[problem]}</p>` : ''}<button type="button" class="button is-main" data-do="sign" ${problem ? 'disabled' : ''}>Accept</button><button type="button" class="button" data-do="decline">Decline</button><small>Answer by ${date(a.until)}</small>` : `<button type="button" class="button" data-do="takeBack">Take Offer Back</button><small>They have until ${date(a.until)} to answer</small>`)
      : ['signed', 'running'].includes(standing) && !a.notice ? (sure ? `<p>${never(early) ? 'It would never start.' : `Its last day would be ${date(early.ends - DAY / 2)}.`} You can’t undo this.</p><button type="button" class="button is-bad" data-do="giveNotice">Give Notice</button><button type="button" class="button" data-keep>Keep the Contract</button>` : '<button type="button" class="button" data-sure>End This Contract</button>')
        : `<b tabindex="-1">${a.notice && (standing !== 'over' || never(span)) ? `${a.by === me ? 'You' : name} gave notice on ${date(a.notice)}.` : { late: 'Nobody answered in time.', declined: a.to === me ? 'You said no.' : `${name} said no.`, withdrawn: a.from === me ? 'You took this offer back.' : `${name} took this offer back.`, over: 'This contract has ended.' }[standing]}</b>`;
    box.innerHTML = `<div class="wish-page"><article class="card wish" style="--c:${esc(other.colour)}"><header class="wish-band">${other.id ? `${tail(other)}<a href="#airlines/${esc(other.id)}">${name}</a>` : `<span>${name}</span>`}<time>${LOOKS[standing]}</time></header>
      <div class="wish-body"><p>${lead}</p>${example ? `<p>The amounts here are estimates, as if every flight was ${exampleText(world, fmt, example)}, at ${money(example.fee)} each.</p>` : ''}</div><div class="wish-gets"><p><b>${flies ? fmt.change(week) : money(week)}</b><span>${flies ? 'They Pay You a Week, Before Your Costs' : 'You Pay a Week, Before Your Ticket Sales'}<br>If Every Flight Is Flown${many && !any ? ' and Each Route Gets as Many' : ''}</span></p><dl>${rows.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl></div><footer class="wish-answer" role="status">${answer}</footer></article>
      <section class="card wish-about"><header class="card-head"><h2>Terms</h2></header><dl>${facts.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl></section></div><div class="pa-going">${many ? network(a, flies) : ''}${progress(a, other, flies)}</div>`;
  }
  // How many flights a week each route has now, and from which day a week that waits for its date changes it.
  function flightsOn(c, flies) {
    const { save } = ctx, zoneHere = homeZone(world, save), stages = flies ? plansFor(world, save, c).map((x) => ({ on: x.at && fmt.day(x.at, zoneHere), routes: x.routes.map(([out, back]) => out + back) })) : [{ routes: givenTo(save, c) }, ...givenLater(save, c).map((x) => ({ on: fmt.day(mondayAt(world, x.day) + DAY / 2, zone), routes: x.routes }))];
    return (i) => { const list = stages.map((x) => ({ on: x.on, n: x.routes[i] })).filter((x, k, all) => !k || x.n !== all[k - 1].n), [first, next] = list, a = (n) => `${fmt.count(n, 'flight', 'flights')} a week`; return next && !first.n ? [`${a(next.n)} from ${next.on}`, ...list.slice(2).map((x) => `${fmt.whole(x.n)} from ${x.on}`)].join(', ') : [`${a(first.n)} now`, ...list.slice(1).map((x) => `${fmt.whole(x.n)} from ${x.on}`)].join(', '); };
  }
  // Every route of a network: what a flight pays, and how many go there now.
  function network({ ref: r, terms }, flies) {
    if (isAnyRoute(terms)) return anyRoutes(r, terms, flies);
    const { save } = ctx, c = contractsOf(world, save).find((x) => x.ref === r), now = c && mondayAt(world, c.last) > ctx.now() ? flightsOn(c, flies) : null;
    return `<section class="card"><header class="card-head"><h2>Routes</h2></header><dl class="pa-termlist">${routesOf(terms).map(({ route, fee }, i) => `<div><dt>${now && flies ? `<a href="#routes/${c.routes[i].id}">${esc(between(world, route))}</a>` : esc(between(world, route))}</dt><dd>${money(fee)} a Flight${now ? `<small>${now(i)}</small>` : ''}</dd></div>`).join('')}</dl></section>`;
  }
  // The routes flown now under an open contract, and what a flight on each pays.
  function anyRoutes(r, terms, flies) {
    const { save } = ctx, c = contractsOf(world, save).find((x) => x.ref === r); if (!c || mondayAt(world, c.last) <= ctx.now()) return ''; const now = flightsOn(c, flies), list = c.routes.map((x, i) => ({ ...x, n: now(i), types: typesUnder(world, save, c, x.id) })).filter((x) => x.types.length);
    const none = flies ? `Open a route of up to ${fmt.whole(terms.mostKm)} km from ${esc(placesIn(world, terms.airports))} and fly it with an aircraft of ${seatsText(fmt, terms)} seats. It is then listed here by itself.` : 'The routes are listed here once the other airline has planned them.';
    return `<section class="card"><header class="card-head"><h2>Routes</h2></header>${list.length ? `<dl class="pa-termlist">${list.map(({ id, route, n, types }) => `<div><dt>${flies ? `<a href="#routes/${id}">${esc(between(world, route))}</a>` : esc(between(world, route))}</dt><dd>${feesText(fmt, types.map((type) => feeFor(world, c, ...route, type)))} a Flight<small>${n}</small></dd></div>`).join('')}</dl>` : `<p class="empty"><b>No Routes Yet</b>${none}</p>`}</section>`;
  }
  // How it is going: what the operator has planned or what the carrier asks for a seat, then what each week came to, the newest first.
  function progress(a, other, flies) {
    const c = contractsOf(world, ctx.save).find((x) => x.ref === a.ref); if (!c) return ''; const { save } = ctx, name = esc(other.name), day = (d) => fmt.day(mondayAt(world, d) + DAY / 2, zone), done = [...(save.agreements.settled[a.ref] ?? [])].reverse(), at = ctx.now(), over = mondayAt(world, c.last) <= at, latest = done[0]?.week ?? -1, many = c.open || c.routes.length > 1;
    const waits = !flies && mondayAt(world, c.first + (latest + 2) * WEEK.length) <= at && c.first + (latest + 1) * WEEK.length < c.last;
    let now = ''; if (!over && flies) { const plans = plansFor(world, save, c), [first, next] = plans, { need } = first, { kind } = shortOf(world, plans, c) ?? {}, on = (x) => fmt.day(x.at, homeZone(world, save)), both = ({ ways: [out, back] }) => `${fmt.whole(out)} out and ${fmt.whole(back)} back`, later = (list) => list.map((x) => ` From ${on(x)} you have ${both(x)}.`).join(''); now = `<section class="card"><header class="card-head"><h2>Your Flights</h2>${many ? '' : `<a class="button" href="#routes/${c.id}">Plan Flights</a>`}</header><p class="hint ${kind ? 'bad' : ''}">${next && !first.ways.some(Boolean) ? `You have ${both(next)} each week, starting ${on(next)}.${later(plans.slice(2))}` : `You have ${both(first)} each week${next ? ' now' : ''}.${later(plans.slice(1))}`} You agreed ${fmt.whole(need)} each way${many ? ', over all the routes' : ''}. ${c.open && kind === 'type' ? 'The aircraft on these routes don’t have the number of seats you agreed.' : WHY[kind] ?? 'Your plan has enough.'}</p></section>`; }
    if (!over && !flies) {
      const { least, most, step } = world.agreements.fare, one = ({ id, route }) => {
        const own = save.timetables.some((x) => x.legs.some((y) => y.days.length && routeId(y.from, y.to) === id)), v = save.agreements.fares[id] ?? 100, label = many ? esc(between(world, route)) : 'Fare';
        return own ? `<p class="hint">${many ? `<b>${label}:</b> t` : 'T'}hese seats cost the same as on your own flights. <a href="#routes/${id}">Change the route’s fares</a>.</p>` : `<div class="fare"><label for="contract-fare-${id}">${label}</label><output class="price" data-fare-says="${id}">${fareSays(v)}</output><div class="rail"><input type="range" id="contract-fare-${id}" data-contract-fare="${id}" min="${least}" max="${most}" step="${step}" value="${v}" style="--v:${(v - least) / (most - least)}"></div></div>`; };
      now = `<section class="card"><header class="card-head"><h2>Your Fares</h2></header>${c.routes.map(one).join('') || '<p class="hint">You can set a fare for each route once it is planned.</p>'}</section>`;
    }
    const made = (w) => (flies ? w.fees - w.missedFees : w.sales - w.fees + w.missedFees), line = (w) => `<li><span><b>${day(c.first + w.week * WEEK.length)} to ${day(c.first + (w.week + 1) * WEEK.length - 1)}</b><small>${fmt.whole(w.flown)} flown${w.missed ? `, ${fmt.whole(w.missed)} not flown` : ''}</small></span><span class="pa-kind is-kept"><small>${flies ? `${money(w.fees)} for flying${w.missedFees ? `, less ${money(w.missedFees)}` : ''}` : `${fmt.count(w.people, 'passenger', 'passengers')}, ${money(w.sales)} in sales`}</small></span><span class="pa-money"><b class="${made(w) < 0 ? 'bad' : ''}">${fmt.change(made(w))}</b><small>${flies ? 'before costs' : 'after paying them'}</small></span></li>`;
    return `${now}<section class="card"><header class="card-head"><h2>Week by Week</h2></header>${waits ? `<p class="hint">Waiting for ${name} to say what it flew last week. That comes the next time they play.</p>` : ''}${done.length ? `<ul class="pa-list">${done.map(line).join('')}</ul>` : waits ? '' : `<p class="empty"><b>No Weeks Yet</b>Each week is added here on the Tuesday after it ends.</p>`}</section>`;
  }
  const fareSays = (v) => `${fmt.whole(v)}% <small>of Usual</small>`;
  box.oninput = ({ target: t }) => { if (!t.dataset.contractFare) return; const { min, max, value } = t; t.style.setProperty('--v', (value - min) / (max - min)); box.querySelector(`[data-fare-says="${t.dataset.contractFare}"]`).innerHTML = fareSays(Number(value)); };
  box.onchange = ({ target: t }) => { const id = t.dataset.contractFare; if (!id) return; const { problem } = ctx.act('agreements', (mine, save, out) => setFare(world, mine, out, id, Number(t.value))); ctx.notice(problem ? 'That could not be done.' : 'Fares changed.'); };
  const SAID = { sign: 'Contract signed.', decline: 'You turned the offer down.', takeBack: 'You took the offer back.', giveNotice: 'You gave notice.' };
  box.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return; if ('sure' in b.dataset || 'keep' in b.dataset) { sure = 'sure' in b.dataset; draw(); box.querySelector('.wish-answer button').focus(); return; }
    const how = b.dataset.do; if (!how) return; await doing(ctx, box, (online) => online[how](ref), SAID[how]); sure = false; if (!box.isConnected) return; if (contractOf(ctx.save, ref)) { draw(); box.querySelector('.wish-answer :is(button, b)')?.focus(); } else again?.();
  };
  draw(); return draw;
}
