// What each codeshare does: the people it brings to each of our routes, and the seats of theirs we sell. New ones are asked for in Partnerships Overview.
import { pageHead } from '../dom.js';
import { named } from '../tail.js';
import { dealParts } from '../deals.js';
import { airlineOf, networkOf } from '../../sim/airlines.js';
import { weekByRoute } from '../../sim/routes.js';
import { askedIn, commissionFrom, commissionTo, dealsOf, rateOf } from '../../sim/partnerships.js';

export const styles = ['partners.tokens', 'partners'];

export function show(root, ctx) {
  const { world, fmt } = ctx, { partnerships: rules } = world, part = dealParts(root, ctx, draw), { city } = part, week = (deals) => weekByRoute(world, { ...ctx.save, partnerships: { ...ctx.save.partnerships, deals } }, ctx.now());
  function draw() {
    const list = dealsOf(ctx.save, 'codeshare'), all = part.mine().deals, now = list.length ? week(all) : [], day = part.day(), ends = new Set(ctx.save.routes.flatMap((r) => r.ends));
    const one = (d) => {
      const a = airlineOf(world, d.airline), without = week(all.filter((x) => x !== d)), brings = now.map((r) => { const old = without.find((x) => x.route.id === r.route.id); return { route: r.route, people: Math.round(askedIn(r.week) - askedIn(old.week)), profit: r.week.profit - old.week.profit }; }).sort((x, y) => y.people - x.people), profit = Math.round(brings.reduce((n, x) => n + x.profit, 0)), sells = commissionFrom(world, ctx.save, a.id, day, d), pays = commissionTo(world, ctx.save, d, day), theirs = networkOf(world, ctx.save, a.id, day).filter((r) => r.route.split('-').some((x) => ends.has(x))).sort((x, y) => y.flights - x.flights), fee = rules.kinds.codeshare.weekly, table = (title, head, rows) => `<div><h3>${title}</h3><ul class="pa-lines"><li class="is-head"><span>Route</span><span>${head}</span></li>${rows.join('')}</ul></div>`;
      return `<section class="card"><header class="card-head pa-head"><div><h2>${named(a)}</h2><p>${part.when(d)}. ${fmt.one(rateOf(world, d))}% commission${d.nonstop ? ', nonstop flights included' : ''}.</p></div>${part.see(d)}</header>
        <dl class="pa-facts"><div><dt>Their Passengers</dt><dd>${fmt.change(profit)}</dd><small>a week</small></div><div><dt>You Keep on Their Seats</dt><dd>${fmt.change(sells)}</dd><small>a week</small></div><div><dt>They Keep on Yours</dt><dd>${fmt.change(-pays)}</dd><small>a week</small></div><div><dt>Fee</dt><dd>${fmt.change(-fee)}</dd><small>a week</small></div><div><dt>Worth to You</dt><dd>${fmt.change(profit + sells - pays - fee)}</dd><small>a week</small></div></dl>
        <div class="pa-two">${table('Your Flights They Sell', 'More People Asking', brings.slice(0, rules.routesShown).map((x) => `<li><span>${x.route.ends.map(city).join(' to ')}</span><b>+${fmt.whole(x.people)}</b></li>`))}${table('Their Flights You Sell', 'Flights a Week', theirs.slice(0, rules.routesShown).map((r) => `<li><span>${r.route.split('-').map(city).join(' to ')}</span><b>${fmt.whole(2 * r.flights)}</b></li>`))}</div><p class="hint">Our estimate, for a normal week.</p></section>`;
    };
    root.innerHTML = `<div class="page pa-page">${pageHead('Codeshares', 'Your code on their flights, and theirs on yours.')}${list.map(one).join('') || '<section class="card"><header class="card-head"><h2>No Codeshares Yet</h2></header><p class="empty">With a codeshare, another airline sells your seats as its own and you keep a commission on theirs. Ask for one in the menu under Partnerships, in Overview.</p></section>'}</div>`;
  }
  ctx.relayout = draw; draw();
}
