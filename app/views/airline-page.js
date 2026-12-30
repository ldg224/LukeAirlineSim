// One airline's page, in four parts: overview, routes, cabins and fleet. #airlines/<id>/<part> opens one, and #airlines/<id>/fleet/<type> shows only that type. #airlines/<id>/aircraft/<registration> is one aircraft, where a real player's can be asked for (app/ask.js).
import { esc, icon, pill, placeName } from '../dom.js';
import { tail } from '../tail.js';
import { askBox } from '../ask.js';
import { ageOf } from '../../sim/aircraft-market.js';
import { craftOf, typeFacts } from '../../sim/fleet.js';
import { allyLooks } from '../ally.js';
import { routeName } from '../money.js';
import { airlineOf } from '../../sim/airlines.js';
import { brandsShown } from '../../sim/regional-brands.js';
import { pictureOfTheirs } from '../aircraft-picture.js';
import { createLiveMap } from '../livemap.js';
import { drawPlan } from '../plan.js';
import { feelingsCard } from '../wish.js';
import { fleetOf, networkOf, saleOf, seatsIn, typeOf, weekNumber } from '../../sim/airlines.js';
import { groupOf, hasAlliances } from '../../sim/alliances.js';
import { DAY, localAt } from '../../sim/clock.js';
import { airportOf } from '../../sim/demand.js';
import { distanceKm } from '../../sim/geo.js';
import { find as findIn, joined, planCabin } from '../../sim/cabin.js';
import { cabinOf, planesOf } from '../../sim/rival-planes.js';
import { news } from '../../sim/story.js';
import { openRoutes } from '../../sim/open-routes.js';
import { airlineWeek } from '../../sim/world.js';

const PARTS = [['', 'Overview'], ['routes', 'Routes'], ['cabins', 'Cabins'], ['fleet', 'Fleet']];
const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const pageOf = (x, registration) => `#airlines/${esc(x.id)}/aircraft/${encodeURIComponent(registration)}`;
// Where one of its aircraft is, in two lines. link gives an airport's name with its page.
const placeOf = ({ world, fmt }, link) => { const when = (ms, iata) => fmt.time(ms, airportOf(world, iata).zone), city = (c) => esc(placeName(airportOf(world, c))); return (p) => (p.flight ? `Flying ${link(p.flight.from)} to ${link(p.flight.to)}<small>${esc(p.flight.number)}, lands at ${when(p.flight.landsAt, p.flight.to)}</small>` : `At ${link(p.at)}<small>${p.next?.from === p.at ? `${esc(p.next.number)} to ${city(p.next.to)}, leaves at ${when(p.next.leavesAt, p.at)}` : 'Waiting for its next flight'}</small>`); };
// The address of an aircraft, which anybody can type.
const lettersIn = (text) => { try { return decodeURIComponent(text); } catch { return text; } };

// One aircraft of another airline: what it is, where it is, and an offer for it.
function showPlane(root, ctx, x, registration) {
  const { world, save, fmt } = ctx, now = ctx.now(), p = planesOf(world, save, x.id, now).find((y) => y.registration === registration), back = `<a href="#airlines/${esc(x.id)}/fleet">${icon('arrow-left')}${esc(x.name)}’s Fleet</a>`;
  if (!p) { root.innerHTML = `<div class="page"><header class="page-head"><div><p class="crumb">${back}</p><h1>${esc(registration)}</h1></div></header><section class="card"><p class="empty"><b>No Aircraft Here</b>${esc(x.name)} doesn’t have an aircraft with this registration now.</p></section></div>`; return () => {}; }
  const living = save.living?.airlines[x.id], held = [...(living?.planes ?? []), ...(living?.freight ?? [])].find((y) => y.registration === registration), facts = typeFacts(world, p.type), years = ageOf(world, p.builtAt, now), link = (c) => `<a href="#airports/${c}">${esc(placeName(airportOf(world, c)))}</a>`;
  const seats = held?.freighter ? null : held?.engines ? craftOf(world, { id: 0, ...held, engines: held.engines.make, weekly: 0 }).seats : seatsIn(world, x, typeOf(world, p.type)), row = (name, value) => `<tr><th scope="row">${name}</th><td>${value}</td></tr>`;
  root.innerHTML = `<div class="page"><header class="page-head"><div><p class="crumb">${back}</p><h1>${esc(registration)}</h1><p><a href="#manufacturers/${p.type}">${esc(facts.name)}</a>, ${p.brand ? `flies as ${esc(p.brand.name)} for ` : 'flies for '}<a href="#airlines/${esc(x.id)}">${esc(x.name)}</a></p></div></header>
    <section class="card al-hero">${pictureOfTheirs(world, x, p, '', { small: false })}</section>
    <div class="split al-one"><section class="card am-step"><h2>The Aircraft</h2><table class="facts"><tbody>${row('Where It Is', `<span class="al-where">${placeOf(ctx, link)(p)}</span>`)}${seats === null ? row('Carries', 'Freight') : row('Seats', fmt.whole(seats))}${row('Age', years < 1 ? 'Under 1 Year' : fmt.count(Math.floor(years), 'Year', 'Years'))}${row('Flown', `${fmt.whole(p.hours)} Hours`)}${held?.cycles === undefined ? '' : row('Landings', fmt.whole(held.cycles))}${row('Range', fmt.km(facts.rangeKm))}</tbody></table></section><section class="card am-step" data-ask-box hidden></section></div></div>`;
  const box = root.querySelector('[data-ask-box]'), ask = () => { box.hidden = !askBox(box, ctx, x, registration); }; ask();
  // An answer may have come. A form somebody is filling in stays as it is.
  ctx.heard = () => { if (!box.contains(document.activeElement)) ask(); }; return () => {};
}

export function showAirline(root, ctx, x, part = '', only = '') {
  if (part === 'aircraft') return showPlane(root, ctx, x, lettersIn(only));
  const { world, save, fmt, home } = ctx, rules = world.airlinePages, now = ctx.now(), day = localAt(now, home.zone).day, base = airportOf(world, x.home), week = airlineWeek(world, save, x.id, day), fleet = fleetOf(world, save, x.id, day), sale = saleOf(world, save, x.id, weekNumber(day)), city = (c) => esc(placeName(airportOf(world, c))), land = (c) => world.region.countries[airportOf(world, c).country], typeName = (t) => esc(typeOf(world, t).name);
  const mine = new Set(openRoutes(save).map((r) => r.id)), bases = new Map(), found = networkOf(world, save, x.id, day); for (const r of found) for (const c of r.route.split('-')) bases.set(c, (bases.get(c) ?? 0) + 2 * r.flights);
  // Every route starts at whichever end the airline uses more.
  const net = found.map((r) => { const [a, b] = r.route.split('-'), [from, to] = bases.get(b) > bases.get(a) ? [b, a] : [a, b]; return { ...r, from, to, km: distanceKm(airportOf(world, a), airportOf(world, b), world.astronomy), own: mine.has(r.route) }; }), busy = [...bases].sort((a, b) => b[1] - a[1]), lands = new Set([...bases.keys()].map(land)), usual = Math.round(x.farePercent - 100);
  const view = PARTS.some(([key]) => key === part) ? part : '', fact = (name, value, note) => `<div><dt>${name}</dt><dd>${value}</dd><p>${note}</p></div>`, link = (c) => `<a href="#airports/${c}">${city(c)}</a>`;
  root.innerHTML = `<div class="page"><header class="page-head"><div class="al-who">${tail(x)}<div><p class="crumb"><a href="#airlines">${icon('arrow-left')}Airlines</a></p><h1>${esc(x.name)}</h1><p>${esc(x.iata)}, ${esc(x.icao)}. ${world.airlines.kinds[x.kind].name}, from ${link(x.home)}, ${esc(land(x.home))}</p>${x.why ? `<p>${esc(x.why)}</p>` : ''}</div></div>${sale ? pill(`Sale, ${fmt.percent(sale / 100)} Off`, 'is-warn') : ''}</header>
      <dl class="card strip al-strip">${fact('Aircraft', fmt.whole(week.aircraft), fmt.count(fleet.length, 'Type', 'Types'))}${fact('Flies To', fmt.count(bases.size, 'Place', 'Places'), fmt.count(lands.size, 'Country', 'Countries'))}${fact('Flights a Week', fmt.whole(week.flights), 'Both Ways')}${fact('Passengers a Week', fmt.whole(week.passengers), `${fmt.percent(week.filled ?? 0)} of Seats Filled`)}</dl>
      <nav class="page-tabs" aria-label="About this airline">${PARTS.map(([key, name]) => `<a href="#airlines/${x.id}${key && `/${key}`}" ${key === view ? 'aria-current="page"' : ''}>${name}</a>`).join('')}</nav><div class="al-part" data-part></div></div>`;
  const box = root.querySelector('[data-part]'), $ = (s) => box.querySelector(s), nothing = (title, text) => `<p class="empty"><b>${title}</b>${text}</p>`;
  const mapIn = () => createLiveMap($('.live-map'), { ...world, settings: { ...world.settings, liveMap: { ...world.settings.liveMap, ...rules.map } } });
  function plot(map, routes, label) { const drawn = [...routes].sort((a, b) => b.flights - a.flights).slice(0, rules.mapRoutes).map((r) => [r.from, r.to].map((c) => airportOf(world, c))); map.draw({ places: [...new Set(drawn.length ? drawn.flat() : [base])], routes: drawn, flying: [], label }); }
  const choose = (id, label, options, chosen) => `<select id="${id}" aria-label="${label}">${options.map(([key, name]) => `<option value="${esc(key)}" ${key === chosen ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select>`, more = (most, all) => (all > most ? `<p class="list-more"><button type="button" class="button" data-more>Show More</button><span>${fmt.whole(most)} of ${fmt.whole(all)}</span></p>` : ''), search = (label) => `<div class="picker search">${icon('search')}<input type="search" id="line-find" autocomplete="off" spellcheck="false" placeholder="${label}" aria-label="${label}"></div>`;
  return { '': overview, routes, cabins, fleet: planes }[view]();

  function overview() {
    const bar = (v) => `<span class="meter"><i style="--v:${v}"></i></span>`, ally = hasAlliances(world) && groupOf(world, save.alliance, x.id), names = (ids) => { const list = ids.slice(0, rules.newsRoutes).map((id) => `<a href="#market-overview/${id}">${id.split('-').map(city).join(' to ')}</a>`); return `${list.join(', ')}${ids.length > list.length ? ` and ${fmt.whole(ids.length - list.length)} more` : ''}`; };
    const said = { opened: (n) => `Started flying ${names(n.routes)}.`, closed: (n) => `Stopped flying ${names(n.routes)}.`, sale: (n) => `Took ${fmt.percent(n.percentOff / 100)} off every fare for a week.` }, lately = news(world, save, now).flatMap((w) => w.items.filter((n) => n.airline === x.id).map((n) => ({ ...n, monday: w.monday }))).slice(0, rules.newsItems);
    const doing = `<section class="card"><header class="card-head"><div><h2>What It Has Been Doing</h2><p>Since you started your airline.</p></div></header>${lately.length ? `<ul class="al-news">${lately.map((n) => `<li><small>${fmt.shortDay(n.monday * DAY, 'UTC')}</small><p>${said[n.kind](n)}</p></li>`).join('')}</ul>` : nothing('Nothing New', 'New routes, dropped routes and sales are listed here.')}</section>`, feel = x.player ? '' : feelingsCard(ctx, x.id);
    box.innerHTML = `<div class="split"><section class="card al-map"><header class="card-head"><div><h2>Where It Flies</h2>${net.length > rules.mapRoutes ? `<p>Its ${fmt.whole(rules.mapRoutes)} busiest routes.</p>` : ''}</div></header><div class="live-map"></div></section>
        <section class="card"><header class="card-head"><h2>What It Is Like</h2></header><ul class="al-bars">${[['Liked by Passengers', x.quality / 100, `${fmt.whole(x.quality)} of 100`], ['On Time', x.onTimePercent / 100, fmt.percent(x.onTimePercent / 100)]].map(([name, v, text]) => `<li><span>${name}</span>${bar(v)}<b>${text}</b></li>`).join('')}<li><span>Fares</span><b>${usual ? `${fmt.percent(Math.abs(usual) / 100)} ${usual > 0 ? 'Above' : 'Below'} Usual` : 'The Usual Fare'}</b></li>${hasAlliances(world) ? `<li><span>Alliance</span><b>${ally ? `<a class="ally-name" href="#alliances/${ally.id}">${allyLooks(ctx).badge(ally)}<span>${esc(ally.name)}</span></a>` : 'None'}</b></li>` : ''}</ul>
        <header class="card-head"><div><h2>Busiest Airports</h2><p>Flights a week, both ways.</p></div></header><ul class="al-bars">${busy.slice(0, rules.ranked / 2).map(([c, n]) => `<li>${link(c)}${bar(n / busy[0][1])}<b>${fmt.whole(n)}</b></li>`).join('')}</ul></section></div>
      ${feel ? `<div class="split">${doing}${feel}</div>` : doing}${brandsCard()}`;
    const map = mapIn(); plot(map, net, `Map of where ${x.name} flies`); return () => map.destroy();
  }

  // The names some of its flights go under, and who flies them.
  function brandsCard() {
    const list = x.player ? brandsShown(world, save, x.id) : []; if (!list.length) return ''; const by = (f) => (f.by === null ? 'You' : `<a href="#airlines/${esc(f.by)}">${esc(airlineOf(world, f.by).name)}</a>`);
    return `<section class="card"><header class="card-head"><h2>Regional Brands</h2></header><ul class="al-brands">${list.map(({ brand, aircraft, flights }) => `<li>${tail({ ...brand, colour: x.colour })}<div><b>${esc(brand.name)}</b>${flights.map((f) => `<small>${routeName(world, f.route)}, Flown by ${by(f)}</small>`).join('')}${aircraft ? `<small>${fmt.whole(aircraft)} Aircraft of Its Own</small>` : ''}</div></li>`).join('')}</ul></section>`;
  }

  function routes() {
    let find = '', at = '', sort = 'own', picked = null, most = rules.rows; const sorts = { own: (a, b) => b.own - a.own || b.flights - a.flights, flights: (a, b) => b.flights - a.flights, long: (a, b) => b.km - a.km, name: (a, b) => `${city(a.from)}${city(a.to)}`.localeCompare(`${city(b.from)}${city(b.to)}`) };
    box.innerHTML = `<div class="al-routes"><section class="card"><header class="al-tools">${search('City or Airport Code')}${choose('line-at', 'Airport', [['', 'Any Airport'], ...busy.map(([c, n]) => [c, `${placeName(airportOf(world, c))}, ${fmt.whole(n)}`])], at)}${choose('line-sort', 'Order', [['own', 'Yours First'], ['flights', 'Most Flights'], ['long', 'Longest'], ['name', 'A to Z']], sort)}</header><div data-list></div></section>
      <section class="card al-map"><header class="card-head" data-about></header><div class="live-map"></div></section></div>`;
    const map = mapIn();
    function draw() {
      const list = net.filter((r) => (!at || r.from === at || r.to === at) && plain(`${placeName(airportOf(world, r.from))} ${placeName(airportOf(world, r.to))} ${r.route} ${land(r.from)} ${land(r.to)}`).includes(plain(find.trim()))).sort((a, b) => sorts[sort](a, b) || b.flights - a.flights); if (!list.includes(picked)) picked = null;
      $('[data-list]').innerHTML = list.length ? `<p class="al-heads"><span>Route</span><span>Flights a Week</span></p><ul>${list.slice(0, most).map((r) => `<li class="al-route ${r === picked ? 'is-picked' : ''}"><button type="button" data-route="${r.route}" aria-expanded="${r === picked}"><span><b>${city(r.from)} to ${city(r.to)}</b><small>${typeName(r.type)}</small></span><span>${r.own ? pill('You Fly This', 'is-good') : ''}</span><b>${fmt.whole(2 * r.flights)}</b></button>${r === picked ? `<div class="al-picked"><p>${fmt.km(Math.round(r.km))}. ${fmt.whole(r.flights)} flights a week each way, ${fmt.whole(r.seats)} seats on each.</p><p class="al-links">${link(r.from)}${link(r.to)}<a href="#market-overview/${r.from}-${r.to}">Who Else Flies It</a></p></div>` : ''}</li>`).join('')}</ul>${more(most, list.length)}` : nothing('No Route Found', 'Try a city, a code or a country.');
      $('[data-about]').innerHTML = picked ? `<div><h2>${city(picked.from)} to ${city(picked.to)}</h2></div><button type="button" class="text-button" data-all>Show All Routes</button>` : `<div><h2>${at ? `From ${city(at)}` : 'All Its Routes'}</h2><p>${fmt.count(list.length, 'route', 'routes')}${list.length > rules.mapRoutes ? `, the ${fmt.whole(rules.mapRoutes)} busiest on the map` : ''}. Pick one to see it alone.</p></div>`;
      plot(map, picked ? [picked] : list, picked ? `Map of ${placeName(airportOf(world, picked.from))} to ${placeName(airportOf(world, picked.to))}` : `Map of ${fmt.count(list.length, 'route', 'routes')}`);
    }
    $('#line-find').oninput = (e) => { find = e.target.value; most = rules.rows; draw(); }; $('#line-at').onchange = (e) => { at = e.target.value; most = rules.rows; draw(); }; $('#line-sort').onchange = (e) => { sort = e.target.value; draw(); };
    box.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.route) { const id = b.dataset.route; picked = picked?.route === id ? null : net.find((r) => r.route === id); draw(); $(`[data-route="${id}"]`)?.focus(); } else if ('more' in b.dataset) { most += rules.rows; draw(); } else if ('all' in b.dataset) { picked = null; draw(); } };
    draw(); return () => map.destroy();
  }

  function cabins() {
    const cat = world.cabin, name = (id) => cat.classes.find((c) => c.id === id).name;
    function draw() {
      box.innerHTML = fleet.map(({ type, aircraft }) => {
        const c = cabinOf(world, x, type), seats = x.player && c ? c.plan.seats : seatsIn(world, x, typeOf(world, type)), head = `<header class="card-head"><div><h2>${typeName(type)}</h2><p>${fmt.count(seats, 'Seat', 'Seats')}${c && c.plan.seats !== seats ? `, ${fmt.whole(c.plan.seats)} in This Drawing` : ''}</p></div><a href="#airlines/${x.id}/fleet/${type}">See ${fmt.whole(aircraft)} Aircraft</a></header>`;
        if (!c) return `<section class="card">${head}${nothing('No Seat Plan Yet', 'There is no drawing of this aircraft\'s cabin.')}</section>`;
        // A class with a food space in the middle is still one line.
        const together = joined(c.design), seatsOf = planCabin(together, c.body, cat).cabins;
        return `<section class="card">${head}<div class="al-plan">${drawPlan(c.plan, c.design, c.body, cat, world.settings.drawing, { upright: ctx.isPhone(), label: `Seat plan of the ${typeOf(world, type).name}, ${c.plan.seats} seats` })}</div><ul class="al-classes">${together.cabins.map((one, i) => { const seat = findIn(cat.seats, one.seat); return `<li style="--c:var(--class-${esc(one.class)})"><b>${esc(name(one.class))}</b><span>${fmt.count(seatsOf[i].seats, 'Seat', 'Seats')}, ${esc(one.layout)}</span><small>${esc([seat.maker, seat.name].filter(Boolean).join(' '))}, ${fmt.whole(Math.round(one.pitchM * cat.cmPerM))} cm Between Rows</small></li>`; }).join('')}</ul></section>`;
      }).join('');
    }
    ctx.relayout = draw; draw(); return () => {};
  }

  function planes() {
    const list = planesOf(world, save, x.id, now), types = fleet.map((f) => f.type); let find = '', kind = types.includes(only) ? only : '', sort = 'reg', most = rules.planes; const sorts = { reg: (a, b) => a.registration.localeCompare(b.registration), old: (a, b) => a.builtAt - b.builtAt, young: (a, b) => b.builtAt - a.builtAt };
    const where = placeOf(ctx, link);
    // Each type as most of them look.
    const lookOf = (type) => { const looks = new Map(); for (const p of list) if (p.type === type && p.wears !== undefined) looks.set(p.wears, [...(looks.get(p.wears) ?? []), p]); const [best] = [...looks.values()].sort((a, b) => b.length - a.length); return best ? { type, wears: best[0].wears, freighter: best[0].freighter } : { type }; };
    box.innerHTML = `<div class="al-types" role="group" aria-label="Type of aircraft">${fleet.map((f) => `<button type="button" data-type="${f.type}">${pictureOfTheirs(world, x, { ...lookOf(f.type), registration: '' })}<b>${typeName(f.type)}</b><small>${fmt.whole(f.aircraft)} Aircraft</small></button>`).join('')}</div><section class="card"><header class="al-tools">${search('Registration, City or Code')}${choose('line-sort', 'Order', [['reg', 'Registration'], ['old', 'Oldest First'], ['young', 'Newest First']], sort)}</header><div data-list></div></section>`;
    function draw() {
      const shown = list.filter((p) => (!kind || p.type === kind) && plain(`${p.registration} ${typeOf(world, p.type).name} ${[p.at, p.flight?.from, p.flight?.to].filter(Boolean).map((c) => `${c} ${placeName(airportOf(world, c))}`).join(' ')}`).includes(plain(find.trim()))).sort(sorts[sort]);
      const built = (p) => new Date(p.builtAt).getUTCFullYear(), who = (p) => `<div class="al-plane">${pictureOfTheirs(world, x, p)}<div><b><a href="${pageOf(x, p.registration)}">${esc(p.registration)}</a></b><small><a href="#manufacturers/${p.type}">${typeName(p.type)}</a></small></div></div>`; for (const b of box.querySelectorAll('[data-type]')) b.setAttribute('aria-pressed', b.dataset.type === kind);
      $('[data-list]').innerHTML = !shown.length ? nothing('No Aircraft Found', 'Try a registration or a city.') : (ctx.isPhone() ? `<ul>${shown.slice(0, most).map((p) => `<li class="al-craft"><div>${who(p)}</div><div>Built ${built(p)}<small>${fmt.whole(p.hours)} Hours Flown</small></div><div>${where(p)}</div></li>`).join('')}</ul>` : `<table class="al-table al-fleet"><thead><tr><th scope="col">Aircraft</th><th scope="col">Where It Is Now</th><th scope="col" class="num">Built</th><th scope="col" class="num">Hours Flown</th></tr></thead><tbody>${shown.slice(0, most).map((p) => `<tr><td>${who(p)}</td><td>${where(p)}</td><td class="num">${built(p)}</td><td class="num">${fmt.whole(p.hours)}</td></tr>`).join('')}</tbody></table>`) + more(most, shown.length);
    }
    $('#line-find').oninput = (e) => { find = e.target.value; most = rules.planes; draw(); }; $('#line-sort').onchange = (e) => { sort = e.target.value; draw(); };
    // Pressing the chosen type again shows them all.
    box.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.type) { kind = kind === b.dataset.type ? '' : b.dataset.type; most = rules.planes; draw(); } else if ('more' in b.dataset) { most += rules.planes; draw(); } }; ctx.relayout = draw; draw(); return () => {};
  }
}
