// Finance Overview: how much there is, how this week went from sales to cash, which routes earn, and what is due.
import { esc, pageHead } from '../dom.js';
import { block, cashChart, financeStyles, fuelChart, paymentName, routeName, segment, signed } from '../money.js';
import { DAY } from '../../sim/clock.js';
import { byRoute, cashAhead, comingUp, flightResults, periodsOf, profitAndLoss } from '../../sim/finance.js';
import { perLitre, pricesBetween, usualPerLitre, weekAt } from '../../sim/fuel.js';
import { GROUPS, headcount } from '../../sim/personnel.js';
import { creditOf } from '../../sim/systems/loans.js';

export const styles = financeStyles;
let back = null;
export function show(root, ctx) {
  const { world, save, fmt, fig, home } = ctx, { aheadDays, routeDays, topRoutes } = world.accounts;
  function fuelBlock(now, share) {
    const { graphDays, nearUsual } = world.flightCosts.fuel, price = perLitre(world, now), usual = usualPerLitre(world), off = price / usual - 1, prices = pricesBetween(world, Math.max(save.foundedAt, now - graphDays * DAY), now), cent = weekAt(world, save, now, 1 / 100);
    const facts = [['Usual Price', `${fmt.cents(usual)} a Litre`], ...(cent ? [['Each Cent More Costs You', `${fmt.money(cent)} a Week`], ['Share of Your Flight Costs', fmt.percent(share)]] : [])];
    return block('Fuel Price', `<div class="fin-side"><p class="fin-read"><b>${fmt.cents(price)}</b><span>a Litre Today, ${Math.abs(off) < nearUsual ? 'About Usual' : `${fmt.percent(Math.abs(off))} ${off < 0 ? 'Below' : 'Above'} Usual`}</span></p>${now - save.foundedAt > DAY ? fuelChart(ctx, prices, usual) : '<p class="fin-none"><b>No Graph Yet</b>It starts after your first day.</p>'}<ul class="fin-list">${facts.map(([name, value]) => `<li><span>${name}</span><small></small><b>${value}</b></li>`).join('')}</ul><p class="hint">Every airline pays the same. Flights pay the price on the day they leave, and forecasts use today's.</p></div>`);
  }
  back ??= routeDays;
  // What the bills of one kind on one day are for.
  function covers(g, about) { const many = (key, one, more) => { const n = new Set(g.map((b) => b[key]).filter(Boolean)).size; return n > 1 ? fmt.count(n, one, more) : ''; }; return (g[0].bill === 'wages' && save.personnel ? fmt.count(GROUPS.reduce((n, x) => n + headcount(save.personnel, x), 0), 'Person', 'People') : '') || many('aircraft', 'Aircraft', 'Aircraft') || many('airport', 'Airport', 'Airports') || many('loan', 'Loan', 'Loans') || about || (g.length > 1 ? fmt.count(g.length, 'Bill', 'Bills') : ''); }
  function draw() {
    const now = ctx.now(), week = profitAndLoss(world, save, periodsOf(world, save, now, 1, 1)), group = (id) => week.groups.find((g) => g.id === id).totals[0], [revenue] = week.revenue, [operating] = week.operating, [change] = week.change, credit = creditOf(world, save, now), rows = flightResults(world, save, now, routeDays), due = comingUp(world, save, now, aheadDays);
    const steps = [['Revenue', 0, revenue], ['Flight Costs', revenue, group('flights')], ['Fixed Costs', revenue + group('flights'), group('fixed')], ['Operating Profit', 0, operating, true], ['Loans and Aircraft', operating, group('assets')], ['Change in Cash', 0, change, true]], edges = steps.flatMap(([, from, by]) => [from, from + by]), low = Math.min(...edges), span = Math.max(...edges) - low || 1;
    const fall = `<ul class="fin-fall">${steps.map(([name, from, by, total]) => `<li class="${total ? 'is-total' : ''}"><span>${name}</span><i>${by ? `<u class="${total ? '' : by < 0 ? 'is-out' : 'is-in'}" style="left:${((Math.min(from, from + by) - low) / span) * 100}%;width:${(Math.abs(by) / span) * 100}%"></u>` : ''}</i><b>${total ? signed(fmt, by) : by ? fmt.change(by) : fmt.money(0)}</b></li>`).join('')}</ul>`;
    const routes = byRoute(rows).filter((r) => r.route).map((r) => ({ ...r, made: r.profit - r.shared })).sort((a, b) => b.made - a.made), best = routes.slice(0, topRoutes), worst = routes.slice(topRoutes).slice(-topRoutes).reverse(), list = (title, items) => (items.length ? `${title && `<h3>${title}</h3>`}<ul class="fin-list">${items.map((r) => `<li><a href="#routes/${r.route}">${routeName(world, r.route)}</a><small>${r.seatKm ? `${fmt.percent(r.filledKm / r.seatKm)} Full` : 'Freight Only'}</small><b>${signed(fmt, r.made)}</b></li>`).join('')}</ul>` : '');
    /* Flights from before costs were kept by name don't say what fuel cost, so they are left out of its share. */ const named = rows.filter((x) => x.f.money?.fuel), fuel = -named.reduce((sum, x) => sum + x.f.money.fuel, 0), spent = named.reduce((sum, x) => sum + x.cost, 0), days = new Map(); for (const b of due) { const key = `${fmt.day(b.at, home.zone)}|${b.bill}`; days.set(key, [...(days.get(key) ?? []), b]); }
    const bill = (g) => { const [name, about] = paymentName(ctx, g[0]), what = covers(g, about); return `<li><span>${name}</span><small>${what}</small><b>${fmt.change(g.reduce((sum, b) => sum + b.amount, 0))}</b></li>`; }, dates = new Map(); for (const g of days.values()) { const key = fmt.day(g[0].at, home.zone); dates.set(key, [...(dates.get(key) ?? []), g]); }
    const beside = (name, value, note) => `<div><dt>${name}</dt><dd>${fig(value)}</dd><dd class="fin-note">${note}</dd></div>`;
    root.innerHTML = `<div class="page">${pageHead('Finance Overview')}
      <section class="card fin-cash"><div class="fin-main"><header><h2>Cash</h2>${save.cash < 0 ? '<b class="bad">Below $0</b>' : ''}${segment('back', world.accounts.backDays, back, 'How far back')}</header><div data-cash></div></div>
        <dl>${beside('Profit This Week', fmt.money(operating), revenue ? `Operating, ${fmt.percent(operating / revenue)} of Revenue` : 'Operating, Since Monday')}${beside('Revenue This Week', fmt.money(revenue), 'Tickets, Extras and Freight')}${beside('You Can Borrow', fmt.money(credit.left), `of ${fmt.money(credit.limit)}`)}</dl></section>
      <div class="fin-columns"><div>${block('This Week, Start to Finish', fall, 'From Sales to Cash Since Monday')}
        ${block(`Bills, Next ${fmt.whole(aheadDays)} Days`, dates.size ? `<ul class="fin-dated">${[...dates].map(([day, list]) => `<li><h3>${day}</h3><ul class="fin-list">${list.map(bill).join('')}</ul></li>`).join('')}</ul>` : '<p class="empty"><b>No Bills Due</b>Rent on an aircraft starts with its first flight.</p>', '', dates.size ? `<b class="fin-sum">${fmt.change(due.reduce((sum, b) => sum + b.amount, 0))}</b>` : '')}</div>
      <div>${block(`Routes, Last ${fmt.whole(routeDays)} Days`, routes.length ? `<div class="fin-side">${list(worst.length ? 'Earning Most' : '', best)}${list('Earning Least', worst)}</div>` : '<p class="empty"><b>No Flights Yet</b>Each route you fly is listed here once a flight lands.</p>', 'By Profit, After Rent, Airport Bills and Other Fixed Costs')}
        ${fuelBlock(now, fuel / spent)}</div></div></div>`;
    cashChart(root.querySelector('[data-cash]'), ctx, cashAhead(world, save, now, back, aheadDays));
  }
  draw(); const timer = setInterval(() => { if (!root.contains(document.activeElement) && !root.querySelector('.is-read')) draw(); }, world.settings.ui.daylightRefreshMs); root.onclick = (e) => { const days = e.target.closest('[data-back]')?.dataset.back; if (days) { back = Number(days); draw(); root.querySelector(`[data-back="${days}"]`).focus({ preventScroll: true }); } }; return () => { clearInterval(timer); root.onclick = null; };
}
