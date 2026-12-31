// Used Market after The Great Reset: one short list for every airline. #used-market is the list and #used-market/<id> one aircraft. An airline from before then has the page in app/views/used-market.js, which opens this one for the others.
import { inShared } from '../../sim/living-skies.js';
import { backTo, esc, icon, listMore, pageHead, pill, placeName } from '../dom.js';
import { pictureOfListing } from '../aircraft-picture.js';
import { cabinsFor, cabinStep, layoutName, openBuilder, pickedFor, seatsIn, showChosen } from '../cabin-choice.js';
import { fliesFar, fuelStops, soonAt } from '../week.js';
import { marketOf, usedOn, yearMs } from '../../sim/aircraft-market.js';
import { find } from '../../sim/cabin.js';
import { craftOf } from '../../sim/fleet.js';
import { crewToRun } from '../../sim/personnel.js';
import { airportOf } from '../../sim/demand.js';
import { bestWeek, neverFlown, readyFrom } from '../../sim/first-aircraft.js';
import { sameCabin } from '../../sim/fitting.js';
import { longEnough } from '../../sim/live.js';
import { checkCost } from '../../sim/maintenance.js';
import { YOU, cantTake, closeOf, depositOf, goesFor, isFirstWeek, levelOf, levelOfOffer, nameOf, newAt, priceLike, reasonOf, startOfDay, waitsUntil } from '../../sim/market.js';
import { emptyKm } from '../../sim/payload.js';
import { dropOffer, dueNow, keepIt, makeOffer, offerOn, takeNow, today } from '../../sim/systems/market.js';
import { planeFrom, rangesOf, refitUsed } from '../../sim/systems/orders.js';
import { yourWhen } from '../your-time.js';

const asked = { body: '', sort: 'new' }, wants = new Map(); let showing = null;
const SORTS = { new: ['New Here', (a, b) => b.day - a.day || a.weekly - b.weekly], rent: ['Lowest Rent', (a, b) => a.weekly - b.weekly], soon: ['Soonest to Fly', null], young: ['Youngest', (a, b) => a.years - b.years], type: ['Type', (a, b) => a.facts.name.localeCompare(b.facts.name) || a.weekly - b.weekly], least: ['Range, Most Seats', null, 'least'], flies: ['Range, As It Is', null, 'now'] };

export function showMarket(root, ctx, id) {
  const { world, save, fmt, home } = ctx, rules = world.market, now = ctx.now(), day = today(world, save, now), first = isFirstWeek(world, save, day), alone = inShared(save), at = (iata) => airportOf(world, iata), from = esc(placeName(home));
  const all = usedOn(world, save, now), open = all.find((x) => x.id === id), years = (n) => (n < 1 ? 'Under 1 year' : fmt.count(Math.floor(n), 'year', 'years'));
  const known = new Map(), ready = (x) => { if (!known.has(x.id)) known.set(x.id, readyFrom(world, save, x, home.iata, now)); return known.get(x.id); };
  const reached = new Map(), ranges = (x) => { if (!reached.has(x.id)) reached.set(x.id, rangesOf(world, x)); return reached.get(x.id); };
  // A round closes as a day begins, so it is the night before that a player waits for.
  const night = (x) => { const closes = startOfDay(world, save, closeOf(world, save, x, day)); return { at: closes, day: fmt.day(closes - 1, home.zone), name: fmt.weekday(closes - 1, home.zone) }; };
  const amount = (o) => `${fmt.money(o.amount)}${o.kind === 'buy' ? '' : ' a week'}`, others = (x) => x.held && x.held.airline !== YOU;
  // After getting one, every airline waits. The player reads when the next can be theirs, and the rule before it ever stops them.
  const next = waitsUntil(world, save, YOU), nextDay = next > day ? fmt.day(startOfDay(world, save, next), home.zone) : '', wait = fmt.count(rules.rounds.restDays, 'day', 'days');
  // Somebody may have taken one since the last look.
  const here = location.hash; ctx.shared?.fresh().then((changed) => { if (changed && location.hash === here && root.isConnected) ctx.redraw(); });
  return open ? showOne(open) : showList();

  function state(x) {
    const mine = offerOn(save, x.id), no = cantTake(world, save, x, YOU, day);
    if (x.by === YOU) return { look: 'is-good', text: 'For Sale by You', note: `Offers close ${night(x).name} night` }; if (others(x)) return { look: 'is-warn', text: 'Held', note: `For ${esc(nameOf(world, save, x.held.airline))} until ${fmt.shortDay(startOfDay(world, save, x.held.until), home.zone)}` };
    if (mine) return { look: 'is-good', text: 'You Made an Offer', note: `${amount(mine)}, closes ${night(x).name} night` }; if (no === 'waits') return { look: '', text: 'Not Yet', note: x.free ? 'Nobody made an offer' : `Closes ${night(x).name} night` }; if (no) return { look: '', text: 'Open for Offers', note: `Closes ${night(x).name} night` };
    return x.held ? { look: 'is-good', text: 'Held for You', note: 'Until your first aircraft' } : { look: 'is-good', text: 'Ready to Take', note: alone ? 'As listed' : first ? 'As listed, this week' : 'Nobody made an offer' };
  }

  function showList() {
    let shown = rules.rowsShown, results = rules.resultsShown; const few = (list) => list.filter((x) => !asked.body || x.facts.body === asked.body);
    const held = neverFlown(save) ? all.filter((x) => x.held?.airline === YOU) : [], rest = all.filter((x) => !held.includes(x)), bodies = Object.entries(world.orders.bodies).filter(([key]) => rest.some((x) => x.facts.body === key)), took = !first || (save.market.first[YOU] ?? 0) >= rules.firstWeek.most;
    const nights = [...new Set(rest.filter((x) => cantTake(world, save, x, YOU, day) === 'offers').map((x) => night(x).at))].sort((a, b) => a - b), last = save.market.results.filter((r) => r.day === save.market.results[0].day).sort((a, b) => (b.yours ? 1 : 0) - (a.yours ? 1 : 0));
    const intro = alone ? 'Take any of these at the rent or price listed. Every player sees this same list, so once somebody takes one it is gone. More come up for sale every week.' : first && !took ? `Every airline may take up to ${fmt.whole(rules.firstWeek.most)} this week, at the rent or price listed. After ${fmt.day(startOfDay(world, save, save.living.began + rules.firstWeek.days) - 1, home.zone)} they go to the best offer.` : `${nextDay ? `You can have your next used aircraft from ${nextDay}. ` : 'Every airline sees this list, and the best offer wins each aircraft. '}${nights.length ? `Offers close ${fmt.day(nights[0] - 1, home.zone)} at midnight. ` : ''}${rules.rounds.restDays ? `After getting one, every airline waits ${wait} for its next.` : ''}`;
    root.innerHTML = `<div class="page am um">${pageHead('Used Market', intro)}
      ${id ? `<p class="problem-box">${icon('circle-alert')}<span>That aircraft has gone.</span></p>` : ''}
      ${held.length ? `<section class="card um-card" data-first><header class="card-head"><div><h2>Held for You</h2><p>Each can fill the busiest routes from ${from} and pay its own rent. They wait here until you have your first aircraft.</p></div></header><ul class="um-list is-plain">${held.map((x) => row(x, true)).join('')}</ul></section>` : ''}
      <section class="card um-card" data-list><header class="card-head um-head"><h2>For Sale</h2><div class="um-tools">${bodies.length > 1 ? `<div class="segment" role="group" aria-label="Size">${[['', { name: 'All' }], ...bodies].map(([key, b]) => `<button type="button" data-body="${key}">${esc(b.name)}</button>`).join('')}</div>` : ''}<label class="field is-inline"><span>Sort By</span><select data-sort>${Object.entries(SORTS).map(([key, [name]]) => `<option value="${key}" ${key === asked.sort ? 'selected' : ''}>${name}</option>`).join('')}</select></label></div></header><div data-rows></div></section>
      ${last.length ? `<section class="card um-card"><header class="card-head"><div><h2>Last Offers</h2><p>What aircraft went for on ${fmt.day(startOfDay(world, save, last[0].day) - 1, home.zone)}.</p></div></header><div data-last></div></section>` : ''}</div>`;
    const $ = (s) => root.querySelector(s);
    function draw() {
      const plain = first && !took, mineFirst = (x) => (x.by === YOU || offerOn(save, x.id) ? 1 : 0), list = few(rest), [, by, far] = SORTS[asked.sort], order = by ?? (far ? (a, b) => ranges(b)[far] - ranges(a)[far] || a.weekly - b.weekly : (a, b) => (ready(a)?.at ?? Infinity) - (ready(b)?.at ?? Infinity)), sorted = [...list].sort((a, b) => mineFirst(b) - mineFirst(a) || order(a, b)), rows = sorted.slice(0, shown);
      $('[data-rows]').innerHTML = rows.length ? `<ul class="um-list ${plain ? 'is-plain' : ''}">${rows.map((x, i) => together(rows, i) + row(x, plain)).join('')}</ul>${listMore(fmt, rows.length, sorted.length)}` : `<p class="empty">${rest.length ? 'Nothing of this size is for sale now.' : `Nothing is for sale now. About ${fmt.whole(alone ? rules.shared.aWeek : rules.back.aWeek)} aircraft a week come back from overseas.`}</p>`;
      root.querySelectorAll('[data-body]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.body === asked.body))); if (last.length) $('[data-last]').innerHTML = `<ul class="um-last">${last.slice(0, results).map(result).join('')}</ul>${listMore(fmt, results, last.length, 'offers')}`;
    }
    root.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.body !== undefined) { asked.body = b.dataset.body; draw(); } else if (b.dataset.more !== undefined) { if (b.dataset.more) results = Infinity; else shown = Infinity; draw(); } };
    root.onchange = (e) => { if (e.target.matches('[data-sort]')) { asked.sort = e.target.value; draw(); } };
    draw(); return () => { root.onclick = root.onchange = null; };
  }
  // Several an airline let go on one day stand together under one line.
  function together(rows, i) {
    const same = (a, b) => a && b && asked.sort === 'new' && a.because.id !== 'reset' && a.past.length && a.past.at(-1).airline === b.past.at(-1)?.airline && a.day === b.day && a.because.id === b.because.id, x = rows[i]; if (same(x, rows[i - 1]) || !same(x, rows[i + 1])) return '';
    return `<li class="um-group"><b>${esc(nameOf(world, save, x.past.at(-1).airline))}</b><span>${fmt.count(rows.filter((y) => same(x, y)).length, 'aircraft', 'aircraft')}, let go on ${fmt.day(startOfDay(world, save, x.day), home.zone)}</span></li>`;
  }
  // plain leaves out where it stands with the offers, when that is the same for every row.
  function row(x, plain) {
    const s = state(x), r = ready(x), spot = at(x.at), inside = `${pictureOfListing(world, save, x, 'um-pic')}<span class="um-name"><b>${esc(x.registration)}</b><span>${esc(x.facts.name)}</span><small>${years(x.years)} old, ${fmt.whole(ctx.planOf(x.cabin ?? find(world.cabin.starts, x.came)).seats)} seats</small><small>${fliesFar(fmt, ranges(x))}</small></span>
      <span class="um-at"><b>${esc(placeName(spot))}</b><small>${r ? `Could fly ${soonAt(ctx, r.at, now, home.zone).replace(/^To/, 'to')}` : `<span class="bad">${longEnough(home, x.facts) ? `It can’t get to ${from}` : `${from}’s runway is too short`}</span>`}</small></span>
      <span class="um-money"><span><b>${fmt.money(x.weekly)}</b> a week</span><small>${fmt.short(x.value)} to buy</small></span>${plain ? '' : `<span class="um-state">${pill(s.text, s.look)}<small>${s.note}</small></span>`}<small class="um-why">${esc(reasonOf(world, save, x))}</small>`;
    return `<li><a href="#${x.by === YOU ? `aircraft/${x.aircraft}` : `used-market/${esc(x.id)}`}">${inside}</a></li>`;
  }
  function result(r) {
    const won = r.winner.airline === YOU, usual = `Listed at ${fmt.money(r.listed)} a week`; return `<li><span><b>${esc(r.registration)}</b><small>${esc(find(world.aircraftTypes.types, r.type).name)}</small></span><span><b>${won ? 'You' : esc(nameOf(world, save, r.winner.airline))}</b><small>${r.yours && !won ? `You offered ${amount(r.yours)}` : fmt.count(r.offers, 'offer', 'offers')}</small></span><span class="um-money"><b>${amount(r.winner)}</b><small>${usual}</small></span></li>`;
  }

  function showOne(x) {
    const { facts } = x, spot = at(x.at), cabin = x.cabin ?? find(world.cabin.starts, x.came), trip = `used-market/${x.id}`, back = pickedFor(trip), no = cantTake(world, save, x, YOU, day), offers = no === 'offers', waits = no === 'waits', mine = offerOn(save, x.id), way = ready(x)?.way, soon = x.checkDue - now < world.orders.used.checkSoonYears * yearMs(world), { takesHours } = world.maintenance.limits[facts.body].big, rents = save.fleet.reduce((n, a) => n + a.weekly, 0), best = bestWeek(world, save, x, now);
    const want = wants.get(x.id) ?? { kind: mine?.kind ?? 'lease', cabin: '', amount: mine?.amount ?? null }; wants.set(x.id, want); if (showing !== x.id) { showing = x.id; want.kind = mine?.kind ?? want.kind; }
    const choices = cabinsFor(ctx, x.type); choices.mine = choices.mine.filter(([, d]) => !sameCabin(d, cabin)); choices.ready = choices.ready.filter(([, d]) => d !== cabin); if (back) want.cabin = back; const designOf = () => [...choices.mine, ...choices.ready].find(([key]) => key === want.cabin)?.[1] ?? null; if (!designOf()) want.cabin = '';
    const refitOf = (d) => refitUsed(world, save, x, want.kind, d, now), fact = (name, value) => `<tr><th scope="row">${name}</th><td>${value}</td></tr>`, listedAt = () => (want.kind === 'buy' ? x.value : x.weekly), option = (group, key, on, name, note, price) => `<label class="am-choice"><input type="radio" name="${group}" value="${esc(key)}" ${on ? 'checked' : ''}><b>${esc(name)}</b><b>${price}</b><small>${note}</small></label>`;
    const make = marketOf(world, x.type), empty = emptyKm(world, { ...facts, type: x.type }), check = checkCost(world, save, planeFrom(x), 'big', now), left = ({ airline, until }, i) => `<li><b>${esc(nameOf(world, save, airline))}</b><span>${i ? '' : 'From new, '}until ${fmt.date(until, home.zone)}</span></li>`;
    root.innerHTML = `<div class="page am um"><header class="page-head"><div>${backTo('#used-market', 'Used Market')}<h1>${esc(x.registration)}</h1><p>${esc(facts.name)}, ${years(x.years).toLowerCase()} old. ${esc(reasonOf(world, save, x))}.</p></div></header>
      <div class="um-one"><div class="um-top"><section class="card um-show">${pictureOfListing(world, save, x, 'um-big', { small: false })}</section>
        ${soon ? `<p class="problem-box">${icon('circle-alert')}<span><b>Big Check Due ${x.checkDue <= now ? 'Now' : 'Soon'}.</b> It will cost about ${fmt.short(check)} and keep it on the ground for about ${fmt.count(takesHours, 'hour', 'hours')}.</span></p>` : ''}</div>
        <section class="card um-like"><header class="card-head"><h2>What It Is Like</h2></header><table class="facts um-facts"><tbody>${fact('Seats', `${fmt.whole(ctx.planOf(cabin).seats)}<small>${esc(layoutName(world, cabin))}</small>`)}${fact('Condition', fmt.percent(x.condition))}${fact('Flown', `${fmt.whole(x.hours)} hours<small>${fmt.whole(x.cycles)} landings</small>`)}${fact('Engines', `${esc(x.engines)}<small>${x.engineBuilt ? `${years(x.engineYears)} old, newer than the aircraft` : 'Its first ones'}</small>`)}${fact('Next Big Check', fmt.date(x.checkDue, home.zone))}${fact('Range', `${fmt.km(ranges(x).now)}<small>With a full cabin${ranges(x).least < ranges(x).now ? `. ${fmt.km(ranges(x).least)} with the most seats it can have, ${fmt.whole(ranges(x).mostSeats)}` : ''}${empty > ranges(x).now ? `. About ${fmt.km(empty)} empty` : ''}</small>`)}${fact('Runway Needed', fmt.m(facts.runwayM))}${facts.noLongerMade ? '' : fact('Price of a New One', `${fmt.short(newAt(world, x.type, make.newPrice, levelOf(world, save)).price)}<small>From its maker today</small>`)}</tbody></table><p class="um-foot"><a href="#manufacturers/${esc(x.type)}">Everything About This Type</a></p></section>
        <aside class="card am-sum um-deal"></aside>
        <div class="um-side"><section class="card"><header class="card-head"><h2>Its Past</h2></header><ol class="um-past"><li><b>Built</b><span>${fmt.date(x.built, 'UTC').split(' ').at(-1)}</span></li>${x.past.length ? x.past.map(left).join('') : '<li><b>Overseas</b><span>Until it came back here</span></li>'}</ol></section>
          <section class="card"><header class="card-head"><h2>Getting It Flying</h2></header><table class="facts um-facts"><tbody>${fact('Stands In', `${esc(placeName(spot))}`)}${spot === home ? '' : fact(`To ${from}`, way ? `About ${fmt.money(way.cost)}<small>${fmt.lastsFull(way.landsAt - way.leavesAt)}${esc(fuelStops(world, way))}</small>` : '<span class="bad">It can’t get there</span>')}${ready(x) ? fact('Could First Fly', '<span data-could></span>') : ''}${best ? fact('Best Route Now', `${from} to ${esc(placeName(at(best.to)))}<small class="${best.profit < 0 ? 'bad' : ''}">${best.profit < 0 ? `It would lose about ${fmt.money(-best.profit)} a week, before rent` : `About ${fmt.money(best.profit)} a week, before rent`}</small>`) : ''}</tbody></table></section></div>
        <section class="card am-step um-cabin"><h2>Cabin</h2><p class="dim">Keep the one it has, or have another fitted as soon as it’s yours.</p><div data-cabins></div><div data-plan></div></section></div></div>`;
    const $ = (s) => root.querySelector(s), deal = $('.um-deal'), drawCabins = () => { $('[data-cabins]').innerHTML = cabinStep(choices, (key, d) => { const q = refitOf(d); return option('cabin', key, key === want.cabin, d.name, `${seatsIn(ctx, d)}<br>Takes ${fmt.lastsFull(q.ms)} to fit`, fmt.money(q.total)); }, option('cabin', '', !want.cabin, 'Keep Its Cabin', seatsIn(ctx, cabin), 'Free')); root.querySelectorAll('[data-design]').forEach((b) => { b.onclick = () => openBuilder(ctx, trip, x.type, b.dataset.design, designOf() ?? cabin); }); };
    function drawDeal() {
      if (others(x)) { deal.innerHTML = `<h2>Held</h2><p>It is held for ${esc(nameOf(world, save, x.held.airline))}, a new airline, until ${fmt.date(startOfDay(world, save, x.held.until), home.zone)}. If they don’t take it, it opens for offers.</p>`; return; }
      if (waits) { deal.innerHTML = `<h2>Not Yet</h2><p>You can have your next used aircraft from <b>${nextDay}</b>. After getting one, every airline waits ${wait} for its next.</p><p class="dim">${x.free ? 'Nobody made an offer for this one, so another airline can take it before then.' : `Offers for this one close ${night(x).day} at midnight.`}</p>`; return; }
      want.amount ??= listedAt(); const buying = want.kind === 'buy', closes = offers ? night(x) : null, recent = goesFor(world, save, x);
      deal.innerHTML = `<h2>${offers ? mine ? 'Your Offer' : 'Make an Offer' : 'Take It Now'}</h2><p class="dim">${offers ? `${first ? 'You have had your one for this week, so this one goes to the best offer. ' : ''}Offers close ${closes.day} at midnight.${recent > x.weekly ? ` Going by the last winners, one like this rents for about ${fmt.money(recent)} a week.` : ''}` : x.held ? 'It is held for you, at the rent or price listed.' : alone ? 'Whoever takes it first has it, at the rent or price listed.' : first ? 'Every airline may take one this week, as listed.' : 'Nobody made an offer, so it goes to whoever takes it first.'}</p>
        <div class="am-choices">${option('kind', 'lease', !buying, 'Lease', `${fmt.count(rules.rent.depositWeeks, 'week', 'weeks')} of rent as a deposit, which you get back`, `${fmt.money(x.weekly)} a week`)}${option('kind', 'buy', buying, 'Buy', 'No rent, and you can sell it later', fmt.money(x.value))}</div>
        ${offers ? `<div class="field"><label for="um-amount">${buying ? 'Your Price' : 'Your Rent a Week'}</label><div class="um-amount"><span>$</span><input id="um-amount" inputmode="numeric" autocomplete="off" value="${fmt.whole(want.amount)}" aria-describedby="um-says"></div>${recent > x.weekly ? `<p class="um-quick"><button type="button" class="button" data-amount="${listedAt()}">As Listed</button><button type="button" class="button" data-amount="${buying ? priceLike(world, x, recent) : recent}">Like the Last Winners</button></p>` : ''}</div>` : ''}
        <table class="facts am-lines"><tbody data-lines></tbody></table><div class="am-crew" data-crew></div><p class="problem" id="um-says" role="alert"></p><button type="button" class="button is-main" data-go></button>${mine ? '<button type="button" class="button" data-drop>Take Back Your Offer</button>' : ''}<p class="hint" data-hint></p>`;
      const box = $('#um-amount'); if (box) box.oninput = () => { want.amount = Number(box.value.replace(/\D/g, '')) || 0; draw(); }; if (box) box.onblur = () => { box.value = fmt.whole(want.amount); };
      deal.querySelectorAll('[data-amount]').forEach((b) => { b.onclick = () => { want.amount = Number(b.dataset.amount); box.value = fmt.whole(want.amount); draw(); }; }); $('[data-go]').onclick = go; const drop = $('[data-drop]'); if (drop) drop.onclick = () => { ctx.act('market', (_, copy) => dropOffer(copy, x.id)); wants.delete(x.id); ctx.notice(`You took back your offer for ${x.registration}.`); ctx.go('#used-market'); }; draw();
    }
    function draw() {
      const design = designOf(), refit = design && refitOf(design), buying = want.kind === 'buy', price = offers ? want.amount : listedAt(), due = dueNow(world, { kind: want.kind, amount: price }), total = due + (refit?.total ?? 0), short = total - save.cash, low = offers && price < listedAt(), could = $('[data-could]');
      if (could) could.textContent = soonAt(ctx, readyFrom(world, save, x, home.iata, now, refit && { design, readyAt: refit.readyAt }).at, now, home.zone); $('[data-plan]').innerHTML = ctx.cabinPlan(design ?? cabin); if (!$('[data-go]')) return;
      $('[data-lines]').innerHTML = `${offers && !low && buying ? fact('Counts as a Rent of', `${fmt.money(Math.round(levelOfOffer(world, x, { kind: 'buy', amount: price }) * x.weekly))}<small>The extra on the price, spread over a year</small>`) : ''}${buying ? '' : fact('Deposit', fmt.money(due))}${refit ? fact('Cabin', `${fmt.money(refit.total)}<small>${fmt.lastsFull(refit.ms)} to fit</small>`) : ''}${refit && !buying ? fact('Pay Now', fmt.money(total)) : ''}${fact('Cash Afterwards', fmt.money(save.cash - total))}${buying ? '' : fact('Rent for All Your Aircraft', `${fmt.money(rents + price)}<small>A week. ${fmt.money(rents)} now</small>`)}`;
      const cr = crewToRun(world, save, find(world.aircraftTypes.types, x.type), craftOf(world, { ...planeFrom(x), cabin: design ?? cabin })), crewBox = $('[data-crew]');
      if (crewBox) crewBox.innerHTML = `<h3>Crew to Run It <small class="dim">About</small></h3><table class="facts am-lines"><tbody>${fact('Pilots', `${esc(cr.rating)} rating${cr.have ? ` — you have ${fmt.whole(cr.have)}` : ' — none yet'}`)}${fact('Training', `${fmt.count(cr.training.days, 'day', 'days')}, about ${fmt.money(cr.training.cost)} each`)}${fact('Cabin Crew', `about ${fmt.count(cr.crewPerFlight, 'person', 'people')} a flight`)}${fact('Added Wages', `about ${fmt.money(cr.addedWeekly)} a week`)}</tbody></table><p class="hint">Aircraft don’t come with crew. Train pilots first, in <a href="#personnel">Staff</a>. These figures are estimates.</p>`;
      $('[data-go]').textContent = offers ? `${mine ? 'Change It to' : 'Offer'} ${amount({ kind: want.kind, amount: price })}` : buying ? `Buy It for ${fmt.money(total)}` : `Lease It for ${fmt.money(price)} a Week`; $('[data-go]').disabled = low || short > 0 || (mine && mine.kind === want.kind && mine.amount === price && !design);
      $('.problem').textContent = low ? `An offer can’t be under ${fmt.money(listedAt())}${buying ? '' : ' a week'}.` : short > 0 ? `You are ${fmt.money(short)} short.` : ''; $('[data-hint]').textContent = `${offers ? `You pay only if yours is the best offer. ${rules.rounds.restDays ? `After winning one, you wait ${wait} for your next. ` : ''}` : alone || first || x.held || !rules.rounds.restDays ? '' : `After this one, you wait ${wait} for your next.${save.market.offers.length ? ' Offers you have made that close before then are taken back.' : ''} `}${buying ? '' : `The rent is set for ${fmt.count(rules.rent.years, 'year', 'years')}, then again at that day’s price, never higher. `}It keeps its registration, and its old colours until you repaint it.`;
    }
    async function go() {
      const button = $('[data-go]'), says = $('.problem'), onPage = () => location.hash === here && button.isConnected;
      if (ctx.shared) {
        // Pressed once is enough: it waits here until everyone else can see that it is taken.
        button.disabled = true; let mine; try { mine = await ctx.shared.take(x); } catch (error) { says.textContent = error.message; button.disabled = false; return; }
        if (!mine) { wants.delete(x.id); ctx.notice(`Another airline has just taken ${x.registration}.`); if (onPage()) ctx.go('#used-market'); return; }
      }
      const design = designOf(), ask = { id: x.id, kind: want.kind, amount: want.amount, ...(design ? { design } : {}) }; let plane = null;
      const done = ctx.act('market', (_, copy, out) => { if (offers) return makeOffer(world, copy, out, ask, ctx.now()); const taken = takeNow(world, copy, out, ask, ctx.now()); plane = taken.plane; return taken; });
      if (done.problem) { ctx.shared?.giveBack(x); button.disabled = false; const { kind, short, least } = done.problem; says.textContent = kind === 'cash' ? `You are ${fmt.money(short)} short.` : kind === 'low' ? `An offer can’t be under ${fmt.money(least)}.` : kind === 'waits' ? 'You have just had one. Open this page again to see when you can have your next.' : kind === 'cabin' ? 'That cabin can’t be fitted to it. Choose another one.' : 'This aircraft has just gone. Choose another one.'; return; }
      wants.delete(x.id); if (offers) { ctx.notice(`You offered ${amount(ask)} for ${x.registration}. Offers close ${night(x).day} at midnight.`); ctx.go('#used-market'); return; }
      ctx.notice(plane.readyAt > ctx.now() ? `${plane.registration} is yours. Its new cabin is ready ${yourWhen(fmt, plane.readyAt, home.zone)}.` : `${plane.registration} is yours.`); if (onPage()) ctx.go(`#aircraft/${plane.id}`);
    }
    root.onchange = (e) => { const { name, value } = e.target; if (name === 'kind') { want.kind = value; want.amount = null; drawCabins(); drawDeal(); deal.querySelector(`[value="${value}"]`).focus(); } else if (name === 'cabin') { want.cabin = value; draw(); } };
    drawCabins(); drawDeal(); if (others(x) || waits) draw(); if (back) showChosen(root); return () => { root.onchange = null; };
  }
}
