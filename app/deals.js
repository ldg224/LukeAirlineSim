// The parts every Partnerships page shares: asking an airline for a deal, waiting for its answer, and ending one.
import { esc, pill, placeName } from './dom.js';
import { named } from './tail.js';
import { airlineOf } from '../sim/airlines.js';
import { airportOf } from '../sim/demand.js';
import { localAt } from '../sim/clock.js';
import { gatesAt } from '../sim/gates.js';
import { daysSince } from '../sim/live.js';
import { chanceWord } from '../sim/partnerships.js';
import { askProblem, propose, endDeal, signingFor } from '../sim/systems/partnerships.js';

export function dealParts(root, ctx, draw) {
  const { world, fmt, home } = ctx, day = () => localAt(ctx.now(), home.zone).day, today = () => daysSince(world, ctx.save, ctx.now()), mine = () => ctx.save.partnerships, city = (iata) => esc(placeName(airportOf(world, iata))), days = (n) => fmt.count(Math.max(1, n), 'day', 'days');
  const WRONG = { have: 'You already have this deal.', waiting: 'They are still thinking about it.', refused: 'They said no a short while ago. Ask again later.', cash: "There isn't enough cash to sign.", most: 'You have as many regional routes as you can run.', gate: 'You no longer rent this gate.', clash: 'You have already offered this gate at some of those hours.', own: 'You fly this route yourself.', ally: 'You are in the same alliance, so they already sell your flights. A codeshare would add more.' };
  const signed = (n) => `${n > 0 ? '+' : ''}${fmt.whole(n)}`, row = (name, value, note = '') => `<div><dt>${name}</dt><dd>${value}${note ? `<small>${note}</small>` : ''}</dd></div>`;
  let sure = null;
  return {
    day, city, row, mine, today,
    // How likely a yes is, and what makes it so.
    chance: ({ percent, parts }) => `<div class="pa-chance"><b>${fmt.whole(percent)}%</b><span>${chanceWord(world, percent)}<small>Chance They Say Yes</small></span></div><span class="meter"><i style="--v:${percent / 100}"></i></span><details class="pa-why"><summary>What They Think About</summary><ul>${parts.map((p) => `<li><span>${p.name}</span><b>${signed(p.points)}</b></li>`).join('')}</ul></details>`,
    more: (ask) => `<label class="tick"><input type="checkbox" data-more ${ask.generous ? 'checked' : ''}><span>Offer ${fmt.whole(world.partnerships.generous.times)} Times the Signing Fee</span></label>`,
    // The button that asks, or why it can't be pressed.
    send(ask) { const wrong = askProblem(world, ctx.save, ask); return `${wrong ? `<p class="${wrong === 'waiting' || wrong === 'have' ? 'hint' : 'bad'}" role="status">${WRONG[wrong]}</p>` : ''}<button type="button" class="button is-main" data-send ${wrong ? 'disabled' : ''}>Send Proposal</button>`; },
    ask(ask) { const { problem } = ctx.act('partnerships', (part, save, out) => propose(world, save, part, out, ask, day())) ?? {}; ctx.notice(problem ? WRONG[problem.kind] ?? "That didn't work." : `Proposal sent to ${airlineOf(world, ask.airline).name}. They will answer in a few days.`); draw(); },
    waiting(kinds, words) { const list = mine().asks.filter((a) => kinds.includes(a.kind)); return list.length ? `<section class="card"><header class="card-head"><h2>Waiting for an Answer</h2></header><ul class="pa-list">${list.map((a) => `<li><span><b>${named(airlineOf(world, a.airline))}</b><small>${words(a)}</small></span><span class="pa-kind"></span><span class="pa-money">${signingFor(world, a) ? `<b>${fmt.money(signingFor(world, a))}</b><small>to Sign</small>` : ''}</span><span class="pa-end">${pill(`Within ${days(world.partnerships.answerDays[1])}`)}</span></li>`).join('')}</ul></section>` : ''; },
    // Ending takes two presses, so one slip doesn't lose a deal.
    end: (id) => `<button type="button" class="button ${sure === id ? 'is-bad' : ''}" data-end="${id}">${sure === id ? 'Yes, End It' : 'End Deal'}</button>`,
    onEnd(target) { const button = target.closest('[data-end]'); if (!button) { if (sure !== null) { sure = null; draw(); } return false; } const id = Number(button.dataset.end); if (sure !== id) { sure = id; draw(); root.querySelector(`[data-end="${id}"]`)?.focus(); return true; } sure = null; ctx.act('partnerships', (part, save, out) => { endDeal(world, save, part, out, id); }); ctx.notice('Deal ended.'); draw(); return true; },
    strip: (list) => `<dl class="card strip pa-strip">${list.map(([name, value, note]) => `<div><dt>${name}</dt><dd>${ctx.fig(value)}</dd><p>${note}</p></div>`).join('')}</dl>`,
    gateOf(d) { const g = gatesAt(world, d.airport).find((x) => x.id === d.gate); return `Gate ${esc(g.name)}, ${esc(g.terminal)}, ${city(d.airport)}`; },
    since: (d) => { const n = today() - d.since; return n ? `Started ${days(n)} ago` : 'Started today'; },
  };
}
