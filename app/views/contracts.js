// Contracts with other real players: the ones that wait for an answer, the ones that are signed, and the ones that are over. #contracts/new makes an offer, and #contracts/ and a number shows one.
import { esc, icon, pageHead, placeName } from '../dom.js';
import { named } from '../tail.js';
import { segment } from '../money.js';
import { LOOKS, WRONG, contractOf, doing, feeText, never, otherIn, rentFor, routeText, seatsToSell, showContract, styles as contractStyles } from '../contract.js';
import { airlineOf } from '../../sim/airlines.js';
import { airportOf, routeId } from '../../sim/demand.js';
import { craftOf, typeFacts, typeOf } from '../../sim/fleet.js';
import { worthOf } from '../../sim/contract-worth.js';
import { canFly, feeOf, flightsAWeek, hourText, mondayAt, offerProblem, operatorOf, percentOf, playerOf, spanOf, standingOf, startsFrom, usualFee, weekOf } from '../../sim/agreements.js';

export const styles = ['partners.tokens', 'partners', ...contractStyles];
const NEW = 'new', HOME = ['#contracts', 'Contracts']; let kept = null;

export function show(root, ctx, open) {
  const { world, fmt } = ctx, { zone, terms: rules, answerDays } = world.agreements, me = ctx.save.living.me, date = (ms) => fmt.date(ms, zone), all = () => ctx.save.agreements.list;
  if (open === NEW) return showNew(); if (open && contractOf(ctx.save, open)) return showOne(); return showAll();

  function showOne() {
    const draw = () => { const a = contractOf(ctx.save, open); if (!a) { ctx.go(HOME[0]); return; } root.innerHTML = `<div class="page">${pageHead(esc(routeText(world, a.terms)), '', '', HOME)}<div data-one></div></div>`; showContract(root.querySelector('[data-one]'), ctx, open, () => ctx.go(HOME[0])); };
    ctx.heard = draw; draw();
  }

  function showAll() {
    const others = () => Object.values(ctx.save.living.airlines).some((x) => x.face.player && playerOf(x.face.id) !== playerOf(me));
    const line = (a) => { const now = ctx.now(), standing = standingOf(world, a, now), other = otherIn(world, ctx.save, a), flies = operatorOf(a) === me, week = weekOf(a.terms), span = spanOf(world, a), when = standing === 'offered' ? `Answer by ${date(a.until)}` : never(span) ? 'Never Starts' : standing === 'signed' ? `Starts ${date(span.begins)}` : standing === 'running' ? `Ends ${date(span.ends)}` : LOOKS[standing];
      return `<li><span><b>${other.id ? named(other) : esc(other.name)}</b><small>${flies ? 'You fly' : 'They fly'} ${esc(routeText(world, a.terms))}</small></span><span class="pa-kind is-kept"><small>${a.notice && standing !== 'over' ? `Notice Given. ${when}` : when}</small></span><span class="pa-money"><b>${fmt.change(flies ? week : -week)}</b><small>a week</small></span><span class="pa-end"><a class="button" href="#contracts/${esc(a.ref)}">${standing === 'offered' && a.to === me ? 'Read Offer' : 'See Contract'}${icon('chevron-right')}</a></span></li>`; };
    const block = (title, list) => (list.length ? `<section class="card"><header class="card-head"><h2>${title}</h2></header><ul class="pa-list">${list.sort((a, b) => b.made - a.made).map(line).join('')}</ul></section>` : '');
    const draw = () => {
      const now = ctx.now(), at = (a) => standingOf(world, a, now), offered = all().filter((a) => at(a) === 'offered'), anyone = others();
      root.innerHTML = `<div class="page pa-page">${pageHead('Contracts', 'Fly a route or a whole network for another player’s airline, or have it fly for you.', anyone ? `<a class="button is-main" href="#contracts/${NEW}">Offer a Contract</a>` : '')}
        ${all().length ? '' : `<section class="card"><p class="empty"><b>No Contracts Yet</b>${anyone ? 'Offers you send and get will be here.' : 'You need another player to make one with. When one starts an airline, you can send it an offer here.'}</p></section>`}
        ${block('Waiting for Your Answer', offered.filter((a) => a.to === me))}${block('Waiting for Them', offered.filter((a) => a.from === me))}${block('Signed', all().filter((a) => ['signed', 'running'].includes(at(a))))}${block('Ended', all().filter((a) => ['late', 'declined', 'withdrawn', 'over'].includes(at(a))))}</div>`;
    };
    ctx.heard = draw; draw(); ctx.agreements?.look().catch((error) => ctx.notice(error.message));
  }

  function showNew() {
    const partners = Object.values(ctx.save.living.airlines).map((x) => x.face).filter((x) => x.player && playerOf(x.id) !== playerOf(me)).sort((a, b) => a.name.localeCompare(b.name)); if (!partners.length) { ctx.go(HOME[0]); return; }
    const mondays = startsFrom(world, ctx.now());
    if (kept?.me !== me) kept = { me, to: partners[0].id, ours: true, routes: [{ from: ctx.save.airline.home, dest: '' }], least: rules.network.least[rules.network.startLeast], type: null, flights: rules.flights[rules.startFlights], pay: rules.pay.standard, missed: rules.missed.standard, starts: mondays[0], weeks: rules.weeks[rules.startWeeks], opens: rules.startOpens, shuts: rules.startShuts };
    if (!partners.some((x) => x.id === kept.to)) kept.to = partners[0].id; if (!mondays.includes(kept.starts)) kept.starts = mondays[0];
    const labelOf = (iata) => { const a = airportOf(world, iata); return `${placeName(a)} (${iata})`; }, places = world.airports.map((a) => a.iata).sort((a, b) => labelOf(a).localeCompare(labelOf(b))), partner = () => airlineOf(world, kept.to);
    // The kinds of aircraft whoever flies has, each with the fewest seats any of them has.
    const types = () => { const planes = kept.ours ? ctx.save.fleet : ctx.save.living.airlines[kept.to].planes, seats = new Map(); for (const p of planes) { if (p.freighter) continue; const type = typeOf(world, p), n = craftOf(world, p).seats; if (n > 0) seats.set(type, Math.min(seats.get(type) ?? Infinity, n)); } return [...seats].filter(([, n]) => n <= world.partnerships.regional.oursMostSeats).map(([type, n]) => ({ type, seats: n })); };
    const whole = () => kept.routes.every((x) => x.from && x.dest && x.from !== x.dest), twice = () => new Set(kept.routes.map((x) => routeId(x.from, x.dest))).size < kept.routes.length, ready = () => whole() && !twice(), many = () => kept.routes.length > 1;
    const fits = () => (ready() ? types().filter((x) => kept.routes.every((r) => canFly(world, x.type, [r.from, r.dest]))) : []);
    // How many flights and how many for each route can be chosen depends on how many routes there are.
    const flightsNow = () => (many() ? rules.network : rules).flights, leastNow = () => rules.network.least.filter((n) => n * kept.routes.length <= kept.flights);
    function settle() { const list = flightsNow(); if (!list.includes(kept.flights)) kept.flights = list.findLast((n) => n <= kept.flights) ?? list[0]; if (!leastNow().includes(kept.least)) kept.least = leastNow().at(-1); }
    const terms = () => { const list = fits(), one = list.find((x) => x.type === kept.type) ?? list[0]; if (!one) return null; kept.type = one.type; const routes = kept.routes.map((r) => { const route = [r.from, r.dest]; return { route, fee: percentOf(usualFee(world, { route, ...one }), kept.pay) }; }); return { ...(many() ? { routes, least: kept.least } : routes[0]), ...one, flier: kept.ours ? 'from' : 'to', flights: kept.flights, missed: percentOf(feeOf({ routes }), kept.missed), starts: kept.starts, weeks: kept.weeks, opens: kept.opens, shuts: kept.shuts }; };
    const slide = (key, label, { least, most, step }) => `<div class="fare"><label for="pa-${key}">${label}</label><output class="price" data-says="${key}"></output><div class="rail"><input type="range" id="pa-${key}" data-slide="${key}" min="${least}" max="${most}" step="${step}" value="${kept[key]}" style="--v:${(kept[key] - least) / (most - least)}"></div></div>`;
    const field = (key, label, i) => `<div class="field"><label for="pa-${key}-${i}">${label}</label><div class="picker search">${icon('search')}<input id="pa-${key}-${i}" list="pa-places" data-end-of="${key}" data-row="${i}" value="${kept.routes[i][key] ? esc(labelOf(kept.routes[i][key])) : ''}" placeholder="City or Airport Code" autocomplete="off" spellcheck="false"></div></div>`;
    const choose = (key, label, list) => `<div class="field"><label for="pa-${key}">${label}</label><select id="pa-${key}" data-choose="${key}">${list.map(([value, text]) => `<option value="${value}" ${value === kept[key] ? 'selected' : ''}>${text}</option>`).join('')}</select></div>`;
    const hours = (from, until) => Array.from({ length: until - from + 1 }, (_, i) => [from + i, hourText(from + i)]);
    function picks() {
      if (!whole()) return `<p class="empty">Choose two different airports${many() ? ' for every route' : ''}.</p>`; if (twice()) return '<p class="empty">You have chosen the same route twice.</p>'; const list = fits(), most = fmt.whole(world.partnerships.regional.oursMostSeats);
      if (!list.length) return `<p class="empty">${kept.ours ? 'You have' : `${esc(partner().name)} has`} no aircraft with up to ${most} seats that can fly ${many() ? 'all these routes' : 'this route'}.</p>`; const now = terms().type;
      return list.map((x) => `<label class="pa-pick"><input type="radio" name="pa-type" value="${esc(x.type)}" ${x.type === now ? 'checked' : ''}><span><b>${esc(typeFacts(world, x.type).name)}</b></span><small>${fmt.whole(x.seats)} Seats</small></label>`).join('');
    }
    function result() {
      const t = terms(); if (!t) return `<p class="empty">Choose ${many() ? 'the routes' : 'a route'} to see what it is worth.</p>`; const wrong = offerProblem(world, all(), me, kept.to, t, ctx.now()), worth = worthOf(world, t, ctx.now(), kept.ours ? rentFor(world, ctx.save, t.type) : undefined), row = (label, value, note = '') => `<div><dt>${label}</dt><dd>${value}${note ? `<small>${note}</small>` : ''}</dd></div>`;
      return `<dl>${row(kept.ours ? 'They Pay You' : 'You Pay Them', fmt.money(weekOf(t)), `a week, for ${fmt.whole(flightsAWeek(t))} flights${many() ? ' spread evenly' : ''}`)}${row('Each Flight', feeText(fmt, t))}${row('Flights Not Flown', fmt.money(t.missed), `each, paid by ${kept.ours ? 'you' : 'them'}`)}${row(`${kept.ours ? 'You' : 'They'} Keep`, `<span class="${worth.left < 0 ? 'bad' : ''}">${fmt.change(worth.left)}</span>`, 'a week after rent and staff, estimate')}${row(`Seats ${kept.ours ? 'They Have' : 'You Have'} to Sell`, seatsToSell(fmt, worth), 'to pay for it, estimate')}</dl>${wrong ? `<p class="bad" role="status">${WRONG[wrong]}</p>` : ''}<button type="button" class="button is-main" data-send ${wrong ? 'disabled' : ''}>Send Offer</button><p class="hint">${esc(partner().name)} has ${fmt.count(answerDays, 'day', 'days')} to answer. Nothing starts unless it says yes.</p>`;
    }
    const $ = (s) => root.querySelector(s), says = () => { $('[data-says="pay"]').innerHTML = `${fmt.whole(kept.pay)}% <small>of Usual</small>`; $('[data-says="missed"]').innerHTML = `${fmt.whole(kept.missed)}% <small>of the Price</small>`; }, again = () => { $('[data-picks]').innerHTML = picks(); $('[data-result]').innerHTML = result(); };
    const routesForm = () => `${kept.routes.map((_, i) => `<div class="pa-form is-two ${many() ? 'is-route' : ''}">${field('from', 'From', i)}${field('dest', 'To', i)}${many() ? `<button type="button" class="button" data-drop="${i}" aria-label="Remove Route ${i + 1}">Remove</button>` : ''}</div>`).join('')}${kept.routes.length < rules.network.mostRoutes ? `<div class="pa-form"><button type="button" class="button" data-add>${icon('add')}Add Another Route</button></div>` : ''}`;
    const tripsForm = () => `<div class="pa-form">${segment('flights', flightsNow().map((n) => [n, fmt.whole(n)]), kept.flights, 'Return trips a week')}<small>Return Trips a Week${many() ? ' Over All Routes' : ''}</small></div>${many() ? `<div class="pa-form">${segment('least', leastNow().map((n) => [n, fmt.whole(n)]), kept.least, 'Return trips each route always gets')}<small>Return Trips Each Route Always Gets</small></div><p class="hint">${kept.ours ? 'You choose' : `${esc(partner().name)} chooses`} where the others go, and can change it any week.</p>` : ''}`;
    // Other routes, or another number of them: only those parts are drawn again.
    const redraw = (focus) => { settle(); $('[data-routes]').innerHTML = routesForm(); $('[data-trips]').innerHTML = tripsForm(); again(); if (focus) $(focus)?.focus(); };
    function draw() {
      settle(); root.innerHTML = `<div class="page pa-page">${pageHead('Offer a Contract', 'One airline flies the routes. The other sells the seats and pays for each flight.', '', HOME)}
        <div class="pa-build"><div class="pa-stack"><section class="card"><header class="card-head"><h2>Who Flies It</h2></header><div class="pa-form">${segment('ours', [['yes', 'You Fly for Them'], ['', 'They Fly for You']], kept.ours ? 'yes' : '', 'Who flies')}${choose('to', 'Airline', partners.map((x) => [x.id, esc(x.name)]))}</div></section>
          <section class="card"><header class="card-head"><h2>Routes and Aircraft</h2></header><div data-routes>${routesForm()}</div><datalist id="pa-places">${places.map((x) => `<option value="${esc(labelOf(x))}">`).join('')}</datalist><div class="pa-picks" data-picks></div></section>
          <section class="card"><header class="card-head"><h2>Flights and Dates</h2></header><div data-trips>${tripsForm()}</div><div class="pa-form">${segment('weeks', rules.weeks.map((n) => [n, fmt.whole(n)]), kept.weeks, 'Weeks')}<small>Weeks</small></div>
            <div class="pa-form is-two">${choose('starts', 'First Day', mondays.map((d) => [d, date(mondayAt(world, d))]))}</div><div class="pa-form is-two">${choose('opens', 'Flights Leave From', hours(rules.opens, rules.shuts - rules.leastHours))}${choose('shuts', 'Until', hours(kept.opens + rules.leastHours, rules.shuts))}</div></section></div>
        <aside class="card pa-side"><h2>What It Is Worth</h2><div class="pa-terms">${slide('pay', 'Price', rules.pay)}${slide('missed', 'For Flights Not Flown', rules.missed)}</div><div class="pa-result" data-result aria-live="polite"></div></aside></div></div>`; says(); again();
    }
    const press = (key, value) => { for (const b of root.querySelectorAll(`[data-${key}]`)) b.setAttribute('aria-pressed', b.dataset[key] === value); };
    async function onClick(e) {
      const b = e.target.closest('button'), d = b?.dataset; if (!d) return;
      if (d.ours !== undefined) { kept.ours = Boolean(d.ours); kept.type = null; press('ours', d.ours); $('[data-trips]').innerHTML = tripsForm(); again(); } else if (d.flights) { kept.flights = Number(d.flights); settle(); $('[data-trips]').innerHTML = tripsForm(); $('[data-flights][aria-pressed="true"]').focus(); again(); } else if (d.least) { kept.least = Number(d.least); press('least', d.least); again(); }
      else if (d.add !== undefined) { kept.routes.push({ from: kept.routes.at(-1).from, dest: '' }); redraw(`#pa-dest-${kept.routes.length - 1}`); } else if (d.drop) { kept.routes.splice(Number(d.drop), 1); redraw('[data-add]'); } else if (d.weeks) { kept.weeks = Number(d.weeks); press('weeks', d.weeks); again(); }
      else if (d.send !== undefined) { const t = terms(); if (await doing(ctx, $('[data-result]'), (online) => online.offer(kept.to, t), `Offer sent to ${partner().name}.`)) { kept = null; if (root.isConnected) ctx.go(HOME[0]); } else if ($('[data-result]')) again(); }
    }
    function onInput({ target: t }) { const key = t.dataset.slide; if (!key) return; const { min, max, value } = t; kept[key] = Number(value); t.style.setProperty('--v', (value - min) / (max - min)); says(); $('[data-result]').innerHTML = result(); }
    function onChange({ target: t }) {
      const { choose: key, endOf } = t.dataset; if (t.name === 'pa-type') { kept.type = t.value; $('[data-result]').innerHTML = result(); }
      if (key) { kept[key] = key === 'to' ? t.value : Number(t.value); if (key === 'to') { kept.type = null; $('[data-trips]').innerHTML = tripsForm(); } if (key === 'opens') { kept.shuts = Math.max(kept.shuts, kept.opens + rules.leastHours); $('#pa-shuts').innerHTML = hours(kept.opens + rules.leastHours, rules.shuts).map(([value, text]) => `<option value="${value}" ${value === kept.shuts ? 'selected' : ''}>${text}</option>`).join(''); } again(); }
      if (endOf) { const text = t.value.trim().toLowerCase(), found = places.find((x) => x.toLowerCase() === text || labelOf(x).toLowerCase() === text) ?? places.find((x) => text && labelOf(x).toLowerCase().startsWith(text)); if (found) { kept.routes[Number(t.dataset.row)][endOf] = found; t.value = labelOf(found); again(); } else ctx.notice('No airport has that name.'); }
    }
    root.addEventListener('click', onClick); root.addEventListener('input', onInput); root.addEventListener('change', onChange); draw();
    return () => { root.removeEventListener('click', onClick); root.removeEventListener('input', onInput); root.removeEventListener('change', onChange); };
  }
}
