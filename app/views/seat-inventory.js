// Seat Inventory: the seats taken out of your aircraft, what they would save on the next cabin, and selling the ones you don't want.
import { esc, icon, pageHead } from '../dom.js';
import { seatPicture } from '../seat.js';
import { find, layoutsFor } from '../../sim/cabin.js';
import { stillHere } from '../../sim/aircraft-market.js';
import { typeOf } from '../../sim/fleet.js';
import { resaleOf } from '../../sim/fitting.js';
import { sellSeats } from '../../sim/systems/seats.js';

export const styles = ['seat-explorer.tokens', 'seat-explorer', 'seat-inventory.tokens', 'seat-inventory'];

export function show(root, ctx) {
  const { world, save, fmt } = ctx, cat = world.cabin; let selling = null;
  const rows = () => save.seats.store.map(({ seat, count }) => ({ ...find(cat.seats, seat), count })).sort((a, b) => b.price * b.count - a.price * a.count);
  // A seat can fit dozens of types, so a long list opens when it is asked for.
  const mine = new Set(save.fleet.map((p) => typeOf(world, p))), types = world.aircraft.filter(stillHere(world, save)).sort((a, b) => mine.has(b.id) - mine.has(a.id) || a.short.localeCompare(b.short));
  const fits = (s) => { const all = types.filter((a) => layoutsFor(s, a, cat).length).map((a) => esc(a.short)); return all.length <= 2 ? all.join(', ') || 'None' : `<details><summary>${fmt.whole(all.length)} Types${icon('chevron-right')}</summary><p>${all.join(', ')}</p></details>`; };
  const sell = (s) => (selling !== s.id ? `<button type="button" class="button" data-ask="${esc(s.id)}">Sell<span class="only-read"> ${esc(s.name)}</span></button>`
    : `<form class="si-sell" data-form="${esc(s.id)}" novalidate><label class="only-read" for="si-count">How many to sell</label><input id="si-count" type="number" inputmode="numeric" min="1" max="${s.count}" value="${s.count}"><button type="submit" class="button">Sell for <span data-worth>${fmt.money(resaleOf(world, s.id, s.count))}</span></button><button type="button" class="button" data-keep>Keep</button></form>`);
  function draw() {
    const list = rows(), sum = (value) => list.reduce((n, s) => n + value(s), 0);
    root.innerHTML = `<div class="page si">${pageHead('Seat Inventory', 'Seats taken out of your aircraft. The next cabin you fit uses these first, so you only pay to put them in.')}
      <section class="card">${!list.length ? `<div class="si-none"><div aria-hidden="true">${cat.classes.map(({ id }) => cat.seats.find((s) => s.picture && s.classes.includes(id))).filter(Boolean).map((s) => seatPicture(s)).join('')}</div><h2>No Seats in Storage</h2><p>When you change a cabin you fitted before, the seats that come out are kept here. Seats an aircraft was leased with go back to its owner.</p></div>`
        : `<table class="si-table"><thead><tr><th scope="col" class="si-pic"></th><th scope="col">Seat</th><th scope="col" class="si-fits">Fits</th><th scope="col" class="si-count">Stored</th><th scope="col" class="si-new">Cost New</th><th scope="col" class="si-worth">Sells For</th><th scope="col"></th></tr></thead>
        <tbody>${list.map((s) => `<tr class="${selling === s.id ? 'is-open' : ''}"><td class="si-pic">${s.picture ? seatPicture(s) : ''}</td><th scope="row" class="si-seat"><b>${esc(s.name)}</b><small>${esc(s.maker ?? cat.seatComfort.kinds[s.kind]?.name ?? '')}</small></th><td class="si-fits">${fits(s)}</td><td class="si-count">${fmt.whole(s.count)}</td><td class="si-new">${fmt.money(s.price * s.count)}</td><td class="si-worth">${fmt.money(resaleOf(world, s.id, s.count))}</td><td class="si-do">${sell(s)}</td></tr>`).join('')}</tbody>
        ${list.length > 1 ? `<tfoot><tr><td class="si-pic"></td><th scope="row" class="si-seat">Total</th><td class="si-fits"></td><td class="si-count">${fmt.whole(sum((s) => s.count))}</td><td class="si-new">${fmt.money(sum((s) => s.price * s.count))}</td><td class="si-worth">${fmt.money(sum((s) => resaleOf(world, s.id, s.count)))}</td><td class="si-do"></td></tr></tfoot>` : ''}</table><p class="hint si-note">Prices are estimates. Used seats sell for ${fmt.percent(world.refits.resaleShare)} of the price of new ones.</p>`}</section></div>`;
  }
  const amount = (box) => { const n = Number(box.value), { count } = save.seats.store.find((s) => s.seat === selling); return Number.isInteger(n) && n >= 1 && n <= count ? n : 0; };
  const onClick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.ask) { selling = b.dataset.ask; draw(); root.querySelector('#si-count').select(); } else if ('keep' in b.dataset) { const was = selling; selling = null; draw(); root.querySelector(`[data-ask="${CSS.escape(was)}"]`)?.focus(); }
  };
  const onInput = (e) => { if (e.target.id !== 'si-count') return; const n = amount(e.target), b = root.querySelector('.si-sell [type="submit"]'); b.disabled = !n; e.target.setAttribute('aria-invalid', String(!n)); root.querySelector('[data-worth]').textContent = fmt.money(resaleOf(world, selling, n)); };
  const onSubmit = (e) => {
    e.preventDefault(); const seat = selling, n = amount(root.querySelector('#si-count')); if (!n) return;
    const done = ctx.act('seats', (_, copy, out) => sellSeats(world, copy, out, seat, n)); ctx.notice(done.problem ? 'Those seats could not be sold.' : `Sold ${fmt.count(n, 'seat', 'seats')} for ${fmt.money(done.answer.amount)}.`); selling = null; draw(); (root.querySelector('[data-ask]') ?? root.querySelector('h1')).focus?.();
  };
  root.addEventListener('click', onClick); root.addEventListener('input', onInput); root.addEventListener('submit', onSubmit); draw();
  return () => { root.removeEventListener('click', onClick); root.removeEventListener('input', onInput); root.removeEventListener('submit', onSubmit); };
}
