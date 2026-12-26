// Ledger: every movement of cash, newest first, a day at a time. The flights of one day are one line.
import { esc, icon, pageHead } from '../dom.js';
import { financeStyles, paymentName, segment, signed } from '../money.js';
import { DAY, localAt } from '../../sim/clock.js';
import { billOf } from '../../sim/finance.js';

export const styles = financeStyles;
const view = { kind: 'all', way: 'both', text: '', days: 0 };
export function show(root, ctx) {
  const { world, save, fmt, home } = ctx, { kinds, ledgerDays } = world.accounts, kindOf = (x) => (x.kind === 'flight' ? 'flights' : kinds.find((k) => k.bills.includes(billOf(x)))?.id ?? 'other'); view.days = ledgerDays;
  root.innerHTML = `<div class="page">${pageHead('Ledger', 'Every dollar in and out, newest first.')}<section class="card"><div class="net-tools fin-tools"><div class="field is-find"><div class="picker search">${icon('search')}<input type="search" data-find placeholder="Payment, Aircraft or City" aria-label="Find a payment" autocomplete="off" spellcheck="false"></div></div><span class="choose"><select data-kind aria-label="Kind">${[{ id: 'all', name: 'Everything' }, ...kinds].map((k) => `<option value="${k.id}" ${k.id === view.kind ? 'selected' : ''}>${k.name}</option>`).join('')}</select>${icon('chevron-right')}</span><div data-ways></div></div><div data-days></div></section></div>`;
  const $ = (s) => root.querySelector(s); $('[data-find]').value = view.text;
  function draw() {
    const days = new Map(); let cash = 0; for (const x of [...save.ledger].sort((a, b) => a.at - b.at)) { cash += x.amount; const day = localAt(x.at, home.zone).day, d = days.get(day) ?? { day, net: 0, rows: [] }; days.set(day, d); d.net += x.amount; const flown = x.kind === 'flight' && d.rows.find((r) => r.x.kind === 'flight'); if (flown) { flown.count += x.flight ? 1 : 0; flown.amount += x.amount; flown.at = x.at; flown.cash = cash; } else d.rows.push({ x, at: x.at, amount: x.amount, count: x.flight ? 1 : 0, cash }); }
    const typed = view.text.trim().toLowerCase(), named = (r) => { if (r.x.kind !== 'flight') return paymentName(ctx, r.x); const book = save.books[localAt(r.at, home.zone).day] ?? {}, came = Object.values(book).filter((v) => v > 0).reduce((a, b) => a + b, 0); return [r.count ? fmt.count(r.count, 'Flight Landed', 'Flights Landed') : 'Flights Landed', came ? `Revenue ${fmt.money(came)}, Costs ${fmt.money(came - r.amount)}` : '']; };
    const fits = (r) => (view.kind === 'all' || kindOf(r.x) === view.kind) && (view.way === 'both' || (view.way === 'in' ? r.amount > 0 : r.amount < 0)) && (!typed || named(r).join(' ').toLowerCase().includes(typed)), all = [...days.values()].reverse().map((d) => ({ ...d, rows: d.rows.filter(fits).reverse().sort((a, b) => b.at - a.at) })).filter((d) => d.rows.length), shown = all.slice(0, view.days);
    $('[data-ways]').innerHTML = segment('way', { both: 'In and Out', in: 'In', out: 'Out' }, view.way, 'Direction');
    $('[data-days]').innerHTML = shown.length ? `<table class="net-table fin-ledger"><thead><tr><th scope="col">Time</th><th scope="col">Payment</th><th scope="col" class="num">Amount</th><th scope="col" class="num fin-after">Cash After</th></tr></thead>${shown.map((d) => `<tbody><tr class="fin-group"><th scope="rowgroup" colspan="2">${fmt.day(d.day * DAY, 'UTC')}</th><td class="num fin-net">${signed(fmt, d.net)}</td><td class="fin-after"></td></tr>${d.rows.map((r) => { const [name, about] = named(r); return `<tr><td>${fmt.time(r.at, home.zone)}</td><td>${name}${about ? `<small>${about}</small>` : ''}</td><td class="num">${signed(fmt, r.amount)}</td><td class="num fin-after">${fmt.money(r.cash)}</td></tr>`; }).join('')}</tbody>`).join('')}</table>${all.length > shown.length ? '<p class="fin-more"><button type="button" class="button" data-more>Show Earlier Days</button></p>' : ''}` : '<p class="empty"><b>Nothing Matches</b>Try another search, or show everything.</p>';
  }
  root.onclick = (e) => { const d = e.target.closest('button')?.dataset; if (d?.way) { view.way = d.way; draw(); $(`[data-way="${d.way}"]`).focus({ preventScroll: true }); } else if (d?.more !== undefined) { view.days += ledgerDays; draw(); $('[data-more]')?.focus({ preventScroll: true }); } };
  root.oninput = (e) => { if (e.target.matches('[data-find]')) { view.text = e.target.value; draw(); } }; root.onchange = (e) => { if (e.target.matches('[data-kind]')) { view.kind = e.target.value; draw(); } };
  draw(); return () => { root.onclick = root.oninput = root.onchange = null; };
}
