// What the Finance pages share: signed money, a strip of figures, names for payments, and the line of cash.
import { esc, placeName } from './dom.js';
import { DAY } from '../sim/clock.js';
import { airportOf } from '../sim/demand.js';
import { billOf, lineName } from '../sim/finance.js';

export const financeStyles = ['network.tokens', 'network', 'finance.tokens', 'finance'];
export const signed = (fmt, x) => `<span class="${x < 0 ? 'bad' : x > 0 ? 'good' : ''}">${x ? fmt.change(x) : fmt.money(0)}</span>`;
export const strip = (list) => `<dl class="card strip fin-strip">${list.map(([name, value, note]) => `<div><dt>${name}</dt><dd>${value}</dd><p>${note}</p></div>`).join('')}</dl>`;
// The one figure that matters most, then the quieter ones beside it. The name leads each, so it reads well aloud.
export const lead = (list) => `<dl class="fin-lead">${list.map(([name, value, note]) => `<div><dt>${name}</dt><dd>${value}</dd><dd class="fin-note">${note}</dd></div>`).join('')}</dl>`;
export const block = (title, body, note = '', side = '') => `<section class="card"><header class="card-head"><div><h2>${title}</h2>${note && `<p>${note}</p>`}</div>${side}</header>${body}</section>`;
export const segment = (key, names, now, label) => `<div class="segment" role="group" aria-label="${label}">${(Array.isArray(names) ? names : Object.entries(names)).map(([id, name]) => `<button type="button" data-${key}="${id}" aria-pressed="${String(id) === String(now)}">${name}</button>`).join('')}</div>`;
export const routeName = (world, id, ends) => (ends ?? id.split('-')).map((x) => esc(placeName(airportOf(world, x)))).join(' - ');
// Headings that sort: list is [key, name, class], and sort is { by, down }. turn changes a sort when a heading is pressed.
export const sortHeads = (list, sort) => list.map(([key, name, cls = '']) => (key ? `<th scope="col" class="${cls}" aria-sort="${key !== sort.by ? 'none' : sort.down ? 'descending' : 'ascending'}"><button type="button" data-order="${key}">${name}</button></th>` : `<th scope="col" class="${cls}">${name}</th>`)).join('');
export const turn = (sort, key, words = []) => ({ by: key, down: sort.by === key ? !sort.down : !words.includes(key) });
export const inOrder = (list, of, down) => [...list].sort((a, b) => { const p = of(a), q = of(b); return (typeof p === 'string' ? p.localeCompare(q) : p - q) * (down ? -1 : 1); });
// A payment in words: what it was, and for which aircraft, airport or loan.
export function paymentName({ world, save }, x) {
  const plane = x.registration ?? save.fleet.find((a) => a.id === x.aircraft)?.registration, about = [plane ?? (x.aircraft ? 'An Aircraft You No Longer Have' : ''), x.airport ? placeName(airportOf(world, x.airport)) : '', x.loan ? `Loan ${x.loan}` : '', x.order ? 'New Aircraft' : '', x.flight && x.kind === 'bill' ? `Flight ${x.flight.split('-')[0]}` : ''].filter(Boolean)[0] ?? '';
  return [x.kind === 'founding' ? 'Starting Money' : esc(lineName(world, 'other', billOf(x))), esc(about)];
}

// Lines across a chart at round amounts, each saying how much it is. It starts at zero unless every amount is well above it, and a small change never fills the whole height.
export function scaleOf({ cashChart: { lines, steps, zeroUnder, leastSpan } }, values) {
  const most = Math.max(...values), least = Math.min(...values, most - Math.abs(most) * leastSpan), from = least > 0 && least < most * zeroUnder ? 0 : least, rough = (most - from || Math.abs(most) || 1) / lines, ten = steps.at(-1) ** Math.floor(Math.log10(rough)), step = ten * steps.find((x) => x * ten >= rough), low = Math.floor(from / step) * step, top = Math.max(low + step, Math.ceil(most / step) * step);
  return { low, top, marks: Array.from({ length: Math.round((top - low) / step) + 1 }, (_, i) => low + i * step) };
}
// The price of fuel each day since the airline began, with the usual price as a dashed line.
export function fuelChart({ world, fmt, home }, prices, usual) {
  const { widthPx: w, heightPx: h } = world.settings.cashChart, values = [usual, ...prices.map((p) => p.price)], top = Math.max(...values), low = Math.min(...values), y = (v) => h - ((v - low) / (top - low || 1)) * h, day = (p) => fmt.shortDay(p.at, home.zone);
  return `<div class="fin-chart is-small" role="img" aria-label="Fuel from ${day(prices[0])} to today, between ${fmt.cents(Math.min(...prices.map((p) => p.price)))} and ${fmt.cents(Math.max(...prices.map((p) => p.price)))} a litre"><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path class="is-usual" d="M0 ${y(usual)}L${w} ${y(usual)}"/><path d="M${prices.map((p, i) => `${(i / (prices.length - 1)) * w} ${y(p.price)}`).join('L')}"/></svg></div><p class="fin-ends"><span>${day(prices[0])}</span><span>Dashed Line: Usual Price</span><span>Today</span></p>`;
}
// Cash at the end of each day: a full line for what it was, a dashed one for what is likely. Moving over it, or the arrow keys, reads one day at a time.
export function cashChart(box, { world, fmt }, { was, next }) {
  const { widthPx: w, heightPx: h } = world.settings.cashChart, all = [...was, ...next], { low, top, marks } = scaleOf(world.settings, all.map((d) => d.cash)), x = (i) => (all.length > 1 ? (i / (all.length - 1)) * w : 0), y = (v) => h - ((v - low) / (top - low)) * h, line = (list, from) => list.map((d, i) => `${x(from + i)} ${y(d.cash)}`).join('L'), last = was.length - 1, name = (d) => fmt.day(d.day * DAY, 'UTC');
  const put = (i) => `left:${(x(i) / w) * 100}%;top:${(y(all[i].cash) / h) * 100}%`, end = all.length - 1, floor = y(Math.max(low, Math.min(0, top)));
  box.innerHTML = `<p class="fin-read"><b></b><span></span></p><div class="fin-chart is-wide" tabindex="0" role="slider" aria-label="Cash by day" aria-valuemin="0" aria-valuemax="${end}">${marks.map((m) => `<em style="top:${(y(m) / h) * 100}%">${fmt.short(m)}</em>`).join('')}<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${marks.map((m) => `<path class="is-zero" d="M0 ${y(m)}L${w} ${y(m)}"/>`).join('')}<path class="is-under" d="M${x(0)} ${floor}L${line(was, 0)}L${x(last)} ${floor}Z"/><path d="M${line(was, 0)}"/><path class="is-likely" d="M${line([was[last], ...next], last)}"/></svg><u></u><i class="is-now" style="${put(last)}"></i><i class="is-end" style="${put(end)}"></i></div>
    <p class="fin-ends"><span>${name(all[0])}</span><span style="left:${(x(last) / w) * 100}%">Today</span><span>${name(all[end])}</span></p>`;
  // In an airline's first days, or on a phone, Today sits on top of the date at one end. That date steps aside.
  const [first, today, final] = box.querySelectorAll('.fin-ends span'), touch = (a, b) => { const [p, q] = [a, b].map((x) => x.getBoundingClientRect()); return p.left < q.right && q.left < p.right; };
  new ResizeObserver(() => { for (const end of [first, final]) end.style.visibility = touch(end, today) ? 'hidden' : ''; }).observe(today.parentElement);
  const chart = box.querySelector('.fin-chart'), read = (i) => { const d = all[i]; chart.dataset.at = i; chart.setAttribute('aria-valuenow', i); chart.setAttribute('aria-valuetext', `${name(d)}, ${fmt.money(d.cash)}`); box.querySelector('.fin-read b').textContent = fmt.money(d.cash); box.querySelector('.fin-read span').textContent = i === last ? `Now. Likely ${fmt.money(all[end].cash)} on ${name(all[end])}` : i > last ? `Likely on ${name(d)}` : `End of ${name(d)}`; chart.querySelector('u').style.left = `${(x(i) / w) * 100}%`; chart.classList.toggle('is-read', i !== last); };
  chart.onpointermove = (e) => { const r = chart.getBoundingClientRect(); read(Math.max(0, Math.min(end, Math.round(((e.clientX - r.left) / r.width) * end)))); }; chart.onpointerleave = () => read(last);
  chart.onkeydown = (e) => { const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (by) { e.preventDefault(); read(Math.max(0, Math.min(end, Number(chart.dataset.at) + by))); } }; read(last);
}
