// Profit & Loss: up to six weeks side by side, or four weeks at a time, in dollars or as a share of revenue.
import { esc, icon, pageHead } from '../dom.js';
import { block, financeStyles, segment, signed, strip } from '../money.js';
import { DAY } from '../../sim/clock.js';
import { flightResults, lineName, pairToCompare, perSeat, periodsOf, profitAndLoss } from '../../sim/finance.js';

export const styles = financeStyles;
const view = { weeks: 1, as: 'money', open: new Set(['revenue', 'flights', 'fixed', 'assets']), at: null };
export function show(root, ctx) {
  const { world, save, fmt, isPhone } = ctx, { weeksShown, routeDays, longWeeks } = world.accounts;
  function draw() {
    const now = ctx.now(), periods = periodsOf(world, save, now, view.weeks, weeksShown), pnl = profitAndLoss(world, save, periods), pair = pairToCompare(periods), begins = (p) => fmt.shortDay(p.from * DAY, 'UTC'), share = view.as === 'share';
    const cell = (x, i, plain) => (share ? (pnl.revenue[i] ? fmt.percent(x / pnl.revenue[i]) : '-') : plain ? fmt.money(x) : signed(fmt, x)), delta = (list) => (pair ? (([a, b]) => (share ? (pnl.revenue[a] && pnl.revenue[b] ? `${fmt.signed((list[a] / pnl.revenue[a] - list[b] / pnl.revenue[b]) * 100)} pts` : '-') : signed(fmt, list[a] - list[b])))(pair) : '-');
    const heads = periods.map((p, i) => `<th scope="col" class="num ${p.running ? 'is-running' : ''}">${begins(p)}${p.running ? '<small>So Far</small>' : ''}</th>`).join(''), only = isPhone() ? Math.min(view.at ?? periods.length - 1, periods.length - 1) : null, cells = (list, plain) => list.map((x, i) => (only === null || only === i ? `<td class="num">${cell(x, i, plain)}</td>` : '')).join('') + (only === null && pair ? `<td class="num">${delta(list)}</td>` : '');
    const group = (g) => `<tbody><tr class="fin-group"><th scope="row"><button type="button" class="net-group" data-group="${g.id}" aria-expanded="${view.open.has(g.id)}">${icon('chevron-right')}<span>${esc(g.name)}${g.about ? `<small>${esc(g.about)}</small>` : ''}</span></button></th>${cells(g.totals, true)}</tr>${view.open.has(g.id) ? g.lines.map((x) => `<tr><th scope="row">${esc(lineName(world, x.side, x.bill))}</th>${cells(x.amounts, true)}</tr>`).join('') : ''}</tbody>`;
    const total = (name, list) => `<tbody><tr class="fin-total"><th scope="row">${name}</th>${cells(list)}</tr></tbody>`, by = (id) => pnl.groups.find((g) => g.id === id), seat = perSeat(flightResults(world, save, now, routeDays)), cents = (x) => `<b class="fin-big">${fmt.one(x * 100)}c</b>`;
    const moved = pair && [['Revenue', by('revenue').totals], ['Flight Costs', by('flights').totals], ['Fixed Costs', by('fixed').totals]].map(([name, list]) => [name, list[pair[0]] - list[pair[1]]]), most = moved && Math.max(1, ...moved.map(([, x]) => Math.abs(x)));
    root.innerHTML = `<div class="page">${pageHead('Profit & Loss', 'What came in, what went out, and what was left.')}
      <section class="card"><div class="net-tools">${segment('weeks', [[1, 'Weekly'], [longWeeks, `${longWeeks} Weeks`]], view.weeks, 'Length')}${segment('as', { money: 'Dollars', share: '% of Revenue' }, view.as, 'Show as')}${only === null ? '' : `<span class="choose"><select data-at aria-label="Week">${periods.map((p, i) => `<option value="${i}" ${i === only ? 'selected' : ''}>${view.weeks > 1 ? 'From' : 'Week of'} ${begins(p)}${p.running ? ', So Far' : ''}</option>`).join('')}</select>${icon('chevron-right')}</span>`}</div>
        <div class="fin-wide" tabindex="-1"><table class="net-table fin-table">${only === null ? `<thead><tr><th scope="col">${view.weeks > 1 ? '4 Weeks From' : 'Week Of'}</th>${heads}${pair ? `<th scope="col" class="num">Change<small>${begins(periods[pair[0]])} on ${begins(periods[pair[1]])}</small></th>` : ''}</tr></thead>` : ''}
        ${group(by('revenue'))}${group(by('flights'))}${group(by('fixed'))}${total('Operating Profit', pnl.operating)}${group(by('assets'))}${total('Change in Cash', pnl.change)}</table></div></section>
      ${seat ? strip([['Earned', cents(seat.earns), 'Each Seat, Each Kilometre'], ['Spent', cents(seat.costs), 'Each Seat, Each Kilometre'], ['Ticket', cents(seat.ticket), 'Each Passenger, Each Kilometre'], ['Seats to Fill', `<b class="fin-big">${fmt.percent(seat.needs)}</b>`, `To Pay for Everything. You Filled ${fmt.percent(seat.load)}`]]) : ''}
      ${moved ? block('What Moved Your Profit', `<ul class="fin-fall">${moved.map(([name, x]) => `<li><span>${name}</span><i><u class="${x < 0 ? 'is-out' : 'is-in'}" style="left:0;width:${(Math.abs(x) / most) * 100}%"></u></i><b>${signed(fmt, x)}</b></li>`).join('')}<li class="is-total"><span>Operating Profit</span><i></i><b>${signed(fmt, moved.reduce((sum, [, x]) => sum + x, 0))}</b></li></ul>`, `${view.weeks > 1 ? '4 Weeks From' : 'Week Of'} ${begins(periods[pair[0]])} Against ${begins(periods[pair[1]])}${periods[pair[0]].running ? ', Still Running' : ''}`) : ''}</div>`;
  }
  root.onclick = (e) => { const d = e.target.closest('button')?.dataset; if (!d) return; if (d.weeks) { view.weeks = Number(d.weeks); view.at = null; } else if (d.as) view.as = d.as; else if (d.group) { if (!view.open.delete(d.group)) view.open.add(d.group); } else return; const [key, value] = Object.entries(d)[0]; draw(); root.querySelector(`[data-${key}="${value}"]`)?.focus({ preventScroll: true }); };
  root.onchange = (e) => { if (e.target.matches('[data-at]')) { view.at = Number(e.target.value); draw(); } };
  ctx.relayout = draw; draw(); return () => { root.onclick = root.onchange = null; };
}
