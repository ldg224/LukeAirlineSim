// Slot Holdings: the slots the airline has at each busy airport, which ones no flight uses, and every half hour of the week with how many are left.
// #slot-holdings/SYD opens on one airport.
import { esc, icon, pill, placeName, pageHead } from '../dom.js';
import { MINUTE, WEEK } from '../../sim/clock.js';
import { airportOf } from '../../sim/demand.js';
import { daysSince } from '../../sim/live.js';
import { slotAirport, boxesADay, boxStart, boxClosed, slotsLeft, slotPrice, othersPrice, slotsInUse, getSlots } from '../../sim/slots.js';
import { takeSlots, fromOthers, swapsFor, giveBack } from '../../sim/systems/slots.js';
import { strip, block } from '../money.js';
import { dayName } from '../ground.js';

export const styles = ['routes', 'network.tokens', 'network', 'finance.tokens', 'finance', 'stations.tokens', 'stations'];
let view = null;

export function show(root, ctx, id) {
  const { world, fmt, fig } = ctx, rules = world.slots, boxes = [...Array(boxesADay(world)).keys()], city = (iata) => esc(placeName(airportOf(world, iata))), clock = (m) => fmt.time(m * MINUTE, 'UTC'), from = (box) => clock(boxStart(world, box)), span = (box) => `${from(box)} to ${from((box + 1) % boxes.length)}`, today = () => daysSince(world, ctx.save, ctx.now());
  const served = () => new Set(ctx.save.timetables.flatMap((t) => t.legs.filter((x) => x.days.length).flatMap((x) => [x.from, x.to]))), places = rules.airports.map((a) => a.iata);
  if (view?.founded !== ctx.save.foundedAt) view = { founded: ctx.save.foundedAt, at: null, day: 0, box: null, days: [], ask: null };
  if (id && places.includes(id) && id !== view.at) Object.assign(view, { at: id, box: null, days: [], ask: null });

  const priceNow = (s) => slotPrice(world, s.at, s.day, s.box), sum = (list, of) => list.reduce((n, x) => n + of(x), 0);
  function yours({ used, spare }) {
    const list = ctx.save.slots.list, at = [...new Set(list.map((s) => s.at))].sort((a, b) => spare.filter((s) => s.at === b).length - spare.filter((s) => s.at === a).length || (a < b ? -1 : 1));
    if (!at.length) return block('Your Slots', `<p class="empty"><b>No Slots Yet</b>${served().size ? 'None of your flights use a busy airport.' : 'You get them by themselves when you fly to a busy airport.'} The first ${fmt.whole(rules.newAirline.freeADay)} a day at each airport are free.</p>`);
    return block('Your Slots', `<ul class="slot-places">${at.map((iata) => { const here = list.filter((s) => s.at === iata), idle = spare.filter((s) => s.at === iata).sort((a, b) => a.day - b.day || a.box - b.box);
      return `<li><div class="slot-place"><button type="button" class="text-button" data-at="${iata}"><b>${city(iata)}</b></button><span>${fmt.count(here.length, 'Slot', 'Slots')} a Week</span>${idle.length ? pill(`${fmt.whole(idle.length)} Not Used`, 'is-warn') : pill('All Used', 'is-good', 'check')}</div>
        ${idle.length ? `<ul class="slot-idle">${idle.map((s) => `<li><span><b>${dayName(fmt, s.day)}, ${span(s.box)}</b><small>${s.idleSince === undefined ? 'Not used by a flight yet' : `Goes back in ${fmt.count(Math.max(0, rules.idle.loseDays - (today() - s.idleSince)), 'day', 'days')} unless a flight uses it`}</small></span><button type="button" class="button" data-back="${s.id}">Hand Back</button></li>`).join('')}</ul>` : ''}</li>`; }).join('')}</ul>`);
  }
  // Every half hour of the week. The number is how many slots are left, and a mark shows where you have one.
  function grid(at) {
    const list = ctx.save.slots.list, mine = (day, box) => list.filter((s) => s.at === at && s.day === day && s.box === box).length;
    const cell = (day, box) => { const shut = boxClosed(world, at, box), left = shut ? 0 : slotsLeft(world, list, at, day, box), have = mine(day, box), on = view.box === box && view.day === day, say = `${dayName(fmt, day)} ${span(box)}: ${shut ? 'closed' : left ? `${fmt.whole(left)} left` : 'full'}${have ? `, you have ${fmt.whole(have)}` : ''}`;
      return `<button type="button" class="${shut ? 'is-shut' : !left ? 'is-full' : left <= rules.few ? 'is-few' : ''} ${have ? 'is-mine' : ''}" data-cell="${day}-${box}" aria-pressed="${on}" ${shut ? 'disabled' : ''} tabindex="${on || (view.box === null && !shut && day === view.day && box === boxes.find((b) => !boxClosed(world, at, b))) ? 0 : -1}" aria-label="${say}" title="${say}">${ctx.isPhone() ? `<small>${from(box)}</small>` : ''}<span>${shut ? '' : fmt.whole(left)}</span></button>`; };
    if (ctx.isPhone()) return `<div class="segment slot-days" role="group" aria-label="Day">${WEEK.map((_, d) => `<button type="button" data-day="${d}" aria-pressed="${d === view.day}">${dayName(fmt, d, true)}</button>`).join('')}</div><div class="slot-list">${boxes.filter((b) => !boxClosed(world, at, b)).map((b) => cell(view.day, b)).join('')}</div>`;
    return `<div class="slot-grid"><span></span><div class="slot-hours">${boxes.filter((b) => !(boxStart(world, b) % (world.settings.ui.axisHours * 60))).map((b) => `<span style="--at:${b / boxes.length}">${from(b)}</span>`).join('')}</div>${WEEK.map((_, d) => `<b>${dayName(fmt, d, true)}</b><div class="slot-row">${boxes.map((b) => cell(d, b)).join('')}</div>`).join('')}</div>`;
  }
  function panel(at) {
    if (view.box === null) return '<p class="slot-panel hint">Choose a time to see its price.</p>'; const { box, day } = view, list = ctx.save.slots.list, open = (d) => slotsLeft(world, list, at, d, box) > 0;
    const days = `<div class="days" role="group" aria-label="Days">${WEEK.map((_, d) => `<button type="button" data-on="${d}" aria-pressed="${view.days.includes(d)}" ${open(d) ? '' : 'disabled'}>${dayName(fmt, d, true)}</button>`).join('')}</div>`;
    if (open(day)) {
      const got = getSlots(world, list, [...list, ...view.days.map((d) => ({ at, day: d, box }))], today()), free = got.takes.filter((t) => t.how === 'free').length, short = got.cost > ctx.save.cash;
      return `<div class="slot-panel"><div><h3>${span(box)}</h3><p class="hint">The same time on more days:</p>${days}</div><div class="slot-buy"><p><b class="fin-big">${got.cost ? fmt.money(got.cost) : 'Free'}</b><small>${got.cost ? `Paid once${free ? `. ${fmt.count(free, 'is', 'are')} free` : ''}` : `Your first ${fmt.whole(rules.newAirline.freeADay)} a day here are free`}</small></p><button type="button" class="button is-main" data-take ${view.days.length && !short ? '' : 'disabled'}>Get ${fmt.count(view.days.length, 'Slot', 'Slots')}</button>${short ? '<p class="hint">You do not have enough cash.</p>' : ''}</div></div>`;
    }
    const cost = othersPrice(world, at, day, box), swaps = swapsFor(world, ctx.save, { at, day, box }, ctx.now()), short = cost > ctx.save.cash;
    return `<div class="slot-panel"><div><h3>${dayName(fmt, day)}, ${span(box)}</h3><p>None left. Another airline will sell you one, or swap it for one of yours that no flight uses.</p>${swaps.length ? `<ul class="slot-idle">${swaps.map(({ slot, fair }) => `<li><span><b>Your ${dayName(fmt, slot.day)}, ${span(slot.box)}</b>${fair ? '' : '<small>They want a busier time than this</small>'}</span><button type="button" class="button" data-swap="${slot.id}" ${fair ? '' : 'disabled'}>Swap</button></li>`).join('')}</ul>` : '<p class="hint">You have no unused slot here to swap.</p>'}</div><div class="slot-buy"><p><b class="fin-big">${fmt.money(cost)}</b><small>Paid once</small></p><button type="button" class="button is-main" data-buy ${short ? 'disabled' : ''}>Buy It</button>${short ? '<p class="hint">You do not have enough cash.</p>' : ''}</div></div>`;
  }
  function draw() {
    const use = slotsInUse(world, ctx.save, ctx.now()), list = ctx.save.slots.list, held = new Set(list.map((s) => s.at)), flown = served(), first = [...places].sort((a, b) => held.has(b) - held.has(a) || flown.has(b) - flown.has(a) || (placeName(airportOf(world, a)) < placeName(airportOf(world, b)) ? -1 : 1)); view.at ??= first[0];
    const at = view.at, a = slotAirport(world, at), guess = a.guessed?.includes('perHour'), focus = document.activeElement?.closest?.('[data-cell], [data-on], [data-day], #slot-at'), again = focus && (focus.id ? `#${focus.id}` : [...focus.attributes].filter((x) => x.name.startsWith('data-')).map((x) => `[${x.name}="${x.value}"]`).join(''));
    root.innerHTML = `<div class="page">${pageHead('Slot Holdings', 'At the busiest airports, every landing and take-off needs a slot. Your flights get theirs when you start a week.')}
      ${strip([['Slots a Week', fig(fmt.whole(list.length)), `At ${fmt.count(held.size, 'Airport', 'Airports')}`], ['Used by Flights', fig(list.length ? fmt.percent(use.used.size / list.length) : fmt.percent(0)), `${fmt.whole(use.used.size)} of ${fmt.whole(list.length)}`], ['Not Used', fig(fmt.whole(use.spare.length)), `Go Back After ${fmt.whole(rules.idle.loseDays)} Days`], ['Price Today', fig(fmt.money(sum(list, priceNow))), 'To Get Them All Again']])}
      ${yours(use)}
      ${block(`Times at ${city(at)}`, `<p class="slot-about">${a.needs === 'all' ? 'Every flight needs a slot.' : 'Only flights to and from other countries need a slot.'} ${guess ? 'About ' : ''}${fmt.whole(a.perHour)} flights an hour${guess ? ' (estimate)' : ''}. Times are local. Prices and what is left are estimates.</p>${grid(at)}<div class="net-key slot-key"><span class="is-open">Slots Left</span><span class="is-few">${fmt.whole(rules.few)} or Fewer</span><span class="is-full">Full</span><span class="is-shut">Closed</span><span class="is-mine">Yours</span></div>${panel(at)}`, '', `<label class="choose"><span class="only-read">Airport</span><select id="slot-at">${first.map((x) => `<option value="${x}" ${x === at ? 'selected' : ''}>${city(x)} (${x})</option>`).join('')}</select>${icon('chevron-right')}</label>`)}</div>`;
    if (again) root.querySelector(again)?.focus({ preventScroll: true });
  }
  const problems = { full: 'That time has just filled up.', cash: 'You do not have enough cash.', used: 'A flight uses that slot now.', swap: 'The other airline turned that swap down.', free: 'That time has slots left, so you can get one directly.' };
  function run(change, done) { const { problem, answer } = ctx.act('slots', change); ctx.notice(problem ? problems[problem.kind] ?? 'That could not be done.' : done(answer)); if (!problem) { view.box = null; view.days = []; } draw(); }
  const pick = (day, box) => { Object.assign(view, { day, box, days: slotsLeft(world, ctx.save.slots.list, view.at, day, box) > 0 ? [day] : [] }); draw(); };
  root.onclick = (e) => {
    const b = e.target.closest('button'), d = b?.dataset; if (!d) return; const { at, box, day, days } = view;
    if (d.cell) pick(...d.cell.split('-').map(Number)); else if (d.at) { Object.assign(view, { at: d.at, box: null, days: [] }); draw(); root.querySelector('#slot-at').scrollIntoView({ block: 'center' }); }
    else if (d.day) { Object.assign(view, { day: Number(d.day), box: null, days: [] }); draw(); } else if (d.on) { const n = Number(d.on); view.days = days.includes(n) ? days.filter((x) => x !== n) : [...days, n].sort(); draw(); }
    else if (d.take !== undefined) run((mine, save, out) => takeSlots(world, save, mine, out, { at, box, days }), (x) => `${fmt.count(x.count, 'slot', 'slots')} at ${placeName(airportOf(world, at))} ${x.count > 1 ? 'are' : 'is'} yours. Give ${x.count > 1 ? 'them' : 'it'} a flight within ${fmt.count(rules.idle.loseDays, 'day', 'days')}.`);
    else if (d.buy !== undefined) run((mine, save, out) => fromOthers(world, save, mine, out, { at, box, day }), () => 'The slot is yours.');
    else if (d.swap) run((mine, save, out) => fromOthers(world, save, mine, out, { at, box, day, give: Number(d.swap) }), () => 'Swapped.');
    else if (d.back) run((mine, save, out) => giveBack(world, save, mine, out, [Number(d.back)]), () => 'The slot went back.');
  };
  root.onchange = (e) => { if (e.target.id === 'slot-at') { Object.assign(view, { at: e.target.value, box: null, days: [] }); draw(); } };
  root.onkeydown = (e) => {
    const cell = e.target.closest?.('[data-cell]'), by = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key]; if (!cell || !by || ctx.isPhone()) return; e.preventDefault();
    let [day, box] = cell.dataset.cell.split('-').map(Number); do { day += by[0]; box += by[1]; } while (boxes.includes(box) && boxClosed(world, view.at, box)); const next = root.querySelector(`[data-cell="${day}-${box}"]`); if (next && !next.disabled) next.focus();
  };
  draw();
}
