// How people see the airline, how well each place knows it, and the adverts that change that.
import { esc, icon, pill, placeName, pageHead } from '../dom.js';
import { airportOf } from '../../sim/demand.js';
import { DAY } from '../../sim/clock.js';
import { daysSince } from '../../sim/live.js';
import { ratedCabins } from '../../sim/ratings.js';
import { wholeImage, imageOf, knownAt, wordFor, timesFor, planAdvert, knownAfter, stillToPay, weeksGone, flightsFrom, reachOf } from '../../sim/marketing.js';

export const styles = ['marketing.tokens', 'marketing'];
// The campaign being planned. It lasts while the game is open.
let kept = null;

export function show(root, ctx) {
  const { world, fmt, fig, isPhone } = ctx, { marketing: rules } = world, { adverts } = rules, countries = world.region.countries, labelOf = (iata) => { const a = airportOf(world, iata); return `${placeName(a)} (${iata})`; }, places = world.airports.map((a) => a.iata).sort((a, b) => labelOf(a).localeCompare(labelOf(b)));
  const look = (v) => (v < rules.words[2][0] ? 'is-bad' : v >= rules.words[2 + 1][0] ? 'is-good' : ''), meter = (v) => `<span class="meter ${look(v)}"><i style="--v:${v / rules.most}"></i></span>`, points = (v) => fmt.whole(Math.round(v)), today = () => daysSince(world, ctx.save, ctx.now()), weeksText = (n) => `${fmt.whole(n)} ${n === 1 ? 'Week' : 'Weeks'}`;
  if (kept?.founded !== ctx.save.foundedAt) kept = { founded: ctx.save.foundedAt, kind: 'near', at: ctx.save.airline.home, country: airportOf(world, ctx.save.airline.home).country, km: adverts.startKm, budget: adverts.budgetTimes.indexOf(1), weeks: adverts.weeks.indexOf(adverts.startWeeks), all: false };
  const crowd = (n) => fmt.whole(Number(n.toPrecision(2 + 1))), target = () => (kept.kind === 'near' ? { at: kept.at, km: kept.km } : { country: kept.country }), campaignName = (c) => (c.at ? `${esc(placeName(airportOf(world, c.at)))}, Within ${fmt.whole(c.km)} km` : esc(countries[c.country]));

  function strip() {
    const { campaigns, known } = ctx.save.marketing, image = wholeImage(world, ctx.save), list = Object.values(known), mean = list.reduce((n, x) => n + x.points, 0) / (list.length || 1), left = campaigns.reduce((n, c) => n + stillToPay(c, today()), 0), spend = campaigns.reduce((n, c) => n + c.weekly, 0);
    const shown = [['Airline Image', fig(points(image)), `${wordFor(world, image)[2]}, Out of ${rules.most}`], ['Places That Know You', fig(fmt.whole(list.length)), `${points(mean)} Points on Average`], ['Adverts a Week', fig(fmt.money(spend)), campaigns.length ? `${fmt.whole(campaigns.length)} ${campaigns.length === 1 ? 'Campaign' : 'Campaigns'}` : 'No Campaigns'], ['Still to Pay', fig(fmt.money(left)), 'If They Run to the End']];
    return `<dl class="card strip mk-strip">${shown.map(([name, value, note]) => `<div><dt>${name}</dt><dd>${value}</dd><p>${note}</p></div>`).join('')}</dl>`;
  }
  function image() {
    const cabins = ratedCabins(world, ctx.save), weeks = ctx.save.marketing.history.slice(-(isPhone() ? rules.phoneWeeksShown : rules.weeksShown));
    return `<section class="card"><header class="card-head"><div><h2>Image</h2><p>Moves a little each week towards what passengers think. ${rules.usual} is usual.</p></div></header>${cabins.length ? `<ul class="mk-cabins">${cabins.map((c) => { const v = imageOf(world, ctx.save, c.id); return `<li><b>${esc(c.name)}</b>${meter(v)}<b>${points(v)}</b></li>`; }).join('')}</ul>` : ''}
      ${weeks.length ? `<h3>At the End of Each Week</h3><ul class="chart mk-chart">${weeks.map((w) => `<li><b>${points(w.whole)}</b><i style="--v:${w.whole / rules.most}"></i><span>${fmt.day(w.day * DAY, 'UTC')}</span></li>`).join('')}</ul>` : '<p class="empty mk-gap">Each week is added here on Monday, once passengers have flown with you.</p>'}</section>`;
  }
  function running() {
    const { campaigns } = ctx.save.marketing; return `<section class="card"><header class="card-head"><h2>Campaigns</h2></header>${campaigns.length ? `<ul class="mk-running">${campaigns.map((c) => { const gone = weeksGone(c, today()); return `<li><div><b>${campaignName(c)}</b><small>${fmt.money(c.weekly)} a week. ${crowd(planAdvert(world, c).people)} people.</small></div><div><span>Week ${fmt.whole(Math.min(c.weeks, gone + 1))} of ${fmt.whole(c.weeks)}</span><span class="meter"><i style="--v:${gone / c.weeks}"></i></span></div><button type="button" class="button is-bad" data-stop="${c.id}" aria-label="Stop adverts for ${campaignName(c)}">Stop</button></li>`; }).join('')}</ul>` : '<p class="empty">None running. Adverts make places know you sooner than flying alone does.</p>'}</section>`;
  }
  // What the adverts do at the place with the most people that the airline flies to, or the biggest place.
  function outcome(plan, weekly, weeks) {
    const flights = flightsFrom(ctx.save), mine = plan.places.filter((p) => flights.has(p.iata)), list = (mine.length ? mine : plan.places).slice(0, rules.effectsShown), times = plan.people ? weekly / plan.suggested : 0;
    return `<table class="mk-after"><thead><tr><th scope="col">${mine.length ? 'Where You Fly' : 'Biggest Places'}</th><th scope="col">Known Now</th><th scope="col">Afterwards</th><th scope="col">Bookings</th></tr></thead><tbody>${list.map((p) => { const now = knownAt(world, ctx.save, p.iata), then = knownAfter(world, now, times, weeks), im = wholeImage(world, ctx.save), more = timesFor(world, im, (then + rules.usual) / 2) / timesFor(world, im, (now + rules.usual) / 2) - 1; return `<tr><th scope="row">${esc(placeName(airportOf(world, p.iata)))}</th><td>${points(now)}</td><td>${points(then)}</td><td class="good">+${fmt.one(more * 100)}%</td></tr>`; }).join('')}</tbody></table>`;
  }
  function form() {
    const plan = planAdvert(world, target()), weeks = adverts.weeks[kept.weeks], weekly = plan.budgets[Math.min(kept.budget, plan.budgets.length - 1)], at = (i, list) => i / (list.length - 1), usual = plan.budgets.indexOf(plan.suggested), full = ctx.save.marketing.campaigns.length >= adverts.atOnce, short = ctx.save.cash < weekly, same = ctx.save.marketing.campaigns.some((c) => (c.at ? kept.kind === 'near' && c.at === kept.at : kept.kind === 'country' && c.country === kept.country));
    const problem = same ? 'You already have a campaign for this place.' : full ? 'Stop another campaign first.' : short ? "There isn't enough cash for the first week." : '', button = (on, attr, text) => `<button type="button" ${attr} aria-pressed="${on}">${text}</button>`;
    return `<div class="mk-form"><div class="segment">${button(kept.kind === 'near', 'data-kind="near"', 'Around an Airport')}${button(kept.kind === 'country', 'data-kind="country"', 'Whole Country')}</div>
      ${kept.kind === 'near' ? `<div class="field"><label for="mk-at">Airport</label><input id="mk-at" list="mk-places" value="${esc(labelOf(kept.at))}" autocomplete="off"><datalist id="mk-places">${places.map((x) => `<option value="${esc(labelOf(x))}"></option>`).join('')}</datalist></div><div class="field"><span class="mk-label" id="mk-far">Distance</span><div class="segment" role="group" aria-labelledby="mk-far">${adverts.distancesKm.map((km) => button(km === kept.km, `data-km="${km}"`, `${fmt.whole(km)} km`)).join('')}</div></div>`
      : `<div class="field"><label for="mk-country">Country</label><select id="mk-country">${Object.entries(countries).map(([code, name]) => `<option value="${code}" ${code === kept.country ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select></div>`}
      <div class="fare"><label for="mk-budget">Budget</label><output class="price">${fmt.money(weekly)}<small> a week</small></output><div class="rail"><input type="range" id="mk-budget" min="0" max="${plan.budgets.length - 1}" value="${plan.budgets.indexOf(weekly)}" style="--v:${at(plan.budgets.indexOf(weekly), plan.budgets)}" aria-valuetext="${fmt.money(weekly)} a week"><u style="--at:${at(usual, plan.budgets)}"></u><span style="--at:${at(usual, plan.budgets)}">Usual</span></div></div>
      <div class="fare"><label for="mk-weeks">Length</label><output class="price">${weeksText(weeks)}</output><div class="rail"><input type="range" id="mk-weeks" min="0" max="${adverts.weeks.length - 1}" value="${kept.weeks}" style="--v:${at(kept.weeks, adverts.weeks)}" aria-valuetext="${weeksText(weeks)}"></div></div></div>
      <div class="mk-plan"><dl><div><dt>People Reached</dt><dd>${crowd(plan.people)}</dd></div><div><dt>Airports</dt><dd>${fmt.whole(plan.places.length)}</dd></div><div><dt>Whole Cost</dt><dd>${fmt.money(weekly * weeks)}</dd></div></dl>${outcome(plan, weekly, weeks)}
      <p class="hint">${plan.estimated ? 'Some places have no published population, so people reached is our estimate. ' : ''}Places forget adverts slowly once they stop. You pay each week and can stop at any time.</p>${problem ? `<p class="bad" role="status">${problem}</p>` : ''}<button type="button" class="button is-main" data-start ${problem ? 'disabled' : ''}>Start Campaign for ${fmt.money(weekly)} a Week</button></div>`;
  }
  function known() {
    const flights = flightsFrom(ctx.save), shown = new Set(ctx.save.marketing.campaigns.flatMap((c) => reachOf(world, c).map((p) => p.iata))), list = Object.entries(ctx.save.marketing.known).sort((a, b) => b[1].points - a[1].points || (a[0] < b[0] ? -1 : 1)), some = kept.all ? list : list.slice(0, rules.placesShown);
    const why = (iata, x) => (shown.has(iata) ? pill('Adverts Running', 'is-good') : flights.has(iata) ? `<span class="dim">${fmt.whole(flights.get(iata))} ${flights.get(iata) === 1 ? 'Flight' : 'Flights'} a Week</span>` : x.idle > rules.fading.afterWeeks ? pill('Forgetting You', 'is-warn') : '<span class="dim">No Flights</span>');
    return `<section class="card"><header class="card-head"><div><h2>Who Knows You</h2><p>Out of ${rules.most}. Flights and adverts raise it. After ${fmt.whole(rules.fading.afterWeeks)} weeks without either, it falls.</p></div></header><ul class="mk-known">${some.map(([iata, x]) => `<li><b>${esc(placeName(airportOf(world, iata)))}</b><span class="mk-score"><b>${points(x.points)}</b>${meter(x.points)}</span><span>${wordFor(world, x.points)[1]}</span><span class="mk-why">${why(iata, x)}</span></li>`).join('')}</ul>${list.length > rules.placesShown ? `<p class="mk-more"><button type="button" class="button" data-all>${kept.all ? 'Show Fewer' : `Show All ${fmt.whole(list.length)}`}</button></p>` : ''}</section>`;
  }
  const $ = (s) => root.querySelector(s), drawForm = (focus) => { $('[data-form]').innerHTML = form(); if (focus) $(focus)?.focus({ preventScroll: true }); };
  function draw() {
    root.innerHTML = `<div class="page mk-page">${pageHead('Marketing', 'What people think of your airline, and how many have heard of it. Both bring in bookings.')}${strip()}<div class="pair">${image()}${running()}</div>
      <section class="card"><header class="card-head"><div><h2>New Campaign</h2><p>Adverts work best where you have empty seats to fill.</p></div></header><div class="mk-new" data-form>${form()}</div></section>${known()}</div>`;
  }
  function onClick(e) {
    const b = e.target.closest('button'), d = b?.dataset; if (!d) return;
    if (d.kind) { kept.kind = d.kind; drawForm(`[data-kind="${d.kind}"]`); } else if (d.km) { kept.km = Number(d.km); drawForm(`[data-km="${d.km}"]`); } else if ('all' in d) { kept.all = !kept.all; draw(); $('[data-all]').focus({ preventScroll: true }); }
    else if (d.stop) { ctx.act('marketing', (mine) => { mine.campaigns = mine.campaigns.filter((c) => c.id !== Number(d.stop)); }); draw(); ctx.notice('Campaign stopped. Nothing more will be charged.'); }
    else if ('start' in d) {
      const t = target(), plan = planAdvert(world, t), weekly = plan.budgets[Math.min(kept.budget, plan.budgets.length - 1)], weeks = adverts.weeks[kept.weeks];
      const done = ctx.act('marketing', (mine, save, out) => { if (!out.canPay(weekly)) return { problem: { kind: 'cash' } }; mine.campaigns.push({ id: mine.nextId, ...t, weekly, weeks, from: out.day }); mine.nextId += 1; out.pay('marketing', weekly); });
      draw(); ctx.notice(done?.problem ? "There isn't enough cash for the first week." : `Campaign started. ${fmt.money(weekly)} paid for the first week.`);
    }
  }
  function onInput(e) { const { id, value } = e.target; if (id === 'mk-budget') kept.budget = Number(value); else if (id === 'mk-weeks') kept.weeks = Number(value); else return; drawForm(`#${id}`); }
  function onChange(e) {
    const { id, value } = e.target; if (id === 'mk-country') { kept.country = value; drawForm('#mk-country'); } if (id !== 'mk-at') return;
    const text = value.trim().toLowerCase(), found = places.find((x) => labelOf(x).toLowerCase() === text || x.toLowerCase() === text) ?? places.find((x) => text && labelOf(x).toLowerCase().startsWith(text)); if (found) kept.at = found; else ctx.notice('No airport has that name.'); drawForm();
  }
  const events = { click: onClick, input: onInput, change: onChange }; for (const [name, run] of Object.entries(events)) root.addEventListener(name, run);
  ctx.relayout = draw; draw(); return () => { for (const [name, run] of Object.entries(events)) root.removeEventListener(name, run); };
}
