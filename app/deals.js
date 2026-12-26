// The parts every Partnerships page shares: the terms of a deal, asking an airline for it, and saying what a deal is about.
import { esc, icon, placeName } from './dom.js';
import { named } from './tail.js';
import { airlineOf } from '../sim/airlines.js';
import { airportOf } from '../sim/demand.js';
import { DAY, WEEK, localAt } from '../sim/clock.js';
import { gatesAt, windowsOf } from '../sim/gates.js';
import { daysSince } from '../sim/live.js';
import { chanceOf, chanceWord } from '../sim/partnerships.js';
import { askProblem, propose, signingFor } from '../sim/systems/partnerships.js';

export const NAMES = { interline: 'Interline', codeshare: 'Codeshare', regional: 'Regional', flying: 'Regional', lounge: 'Lounge', host: 'Lounge Guests', gate: 'Gate', swap: 'Gate Swap' };
export const WRONG = { have: 'You already have this deal.', waiting: 'They are still thinking about it.', refused: 'They said no a short while ago. Ask again later.', cash: "There isn't enough cash to sign.", most: 'You have as many regional routes as you can run.', gate: 'You no longer rent this gate.', clash: 'You have already offered this gate at some of those hours.', own: 'You fly this route yourself.', taken: 'This route already has a regional deal.', ally: 'You are in the same alliance, so they already sell your flights. A codeshare would add more.', hours: 'Add some hours first.', dates: 'The last day must be after the first.', lent: 'Another airline uses this gate. End that deal first.', much: 'They would never pay that much.', late: 'That has already been answered.' };
export const dayText = (day) => (Number.isFinite(day) ? new Date(day * DAY).toISOString().split('T')[0] : ''), dayOf = (text) => (text ? Date.parse(text) / DAY : undefined);

export function dealParts(root, ctx, draw) {
  const { world, fmt, home } = ctx, day = () => localAt(ctx.now(), home.zone).day, today = () => daysSince(world, ctx.save, ctx.now()), mine = () => ctx.save.partnerships, city = (iata) => esc(placeName(airportOf(world, iata)));
  const signed = (n) => `${n > 0 ? '+' : ''}${fmt.whole(n)}`, row = (name, value, note = '') => `<div><dt>${name}</dt><dd>${value}${note ? `<small>${note}</small>` : ''}</dd></div>`, dateOf = (n) => fmt.date((day() + n - today()) * DAY, 'UTC');
  const gateName = (at, id) => { const g = gatesAt(world, at).find((x) => x.id === id); return `Gate ${esc(g.name)}, ${esc(g.terminal)}`; }, daysText = (days) => (days.length === WEEK.length ? 'Every Day' : WEEK.filter((d) => days.includes(d)).join(', '));
  const chance = ({ percent, parts }) => `<div class="pa-chance"><b>${fmt.whole(percent)}%</b><span>${chanceWord(world, percent)}<small>Chance They Say Yes</small></span></div><span class="meter"><i style="--v:${percent / 100}"></i></span><details class="pa-why" data-why ${root.querySelector('[data-why]')?.open ? 'open' : ''}><summary>What They Think About</summary><ul>${parts.map((p) => `<li><span>${p.name}</span><b>${signed(p.points)}</b></li>`).join('')}</ul></details>`;
  const lounge = (id) => esc(ctx.save.lounges.list.find((x) => x.id === id)?.name ?? 'A Closed Lounge');
  return {
    day, today, city, row, mine, gateName, dateOf, lounge,
    hours: (d) => windowsOf(d).map((w) => `${daysText(w.days)} ${w.from} to ${w.until}`).join('; '),
    // What a deal is about, in a few words.
    about(d) {
      if (d.kind === 'gate') return `${d.lent ? 'They use yours' : 'You use theirs'}: ${gateName(d.airport, d.gate)}, ${city(d.airport)}`; if (d.kind === 'swap') return `${d.takes && d.gives ? `${gateName(d.airport, d.gives)} for ${gateName(d.airport, d.takes)}` : d.takes ? `Take over ${gateName(d.airport, d.takes)}` : `Hand over ${gateName(d.airport, d.gives)}`}, ${city(d.airport)}`;
      if (d.kind === 'regional') return `They fly ${city(d.from)} to ${city(d.to)} for you`; if (d.kind === 'flying') return `You fly ${city(d.from)} to ${city(d.to)} for them`; if (d.kind === 'lounge') return `You use their lounge, ${city(d.at)}`; if (d.kind === 'host') return `They use ${lounge(d.lounge)}`; return world.partnerships.kinds[d.kind].line;
    },
    see: (d) => `<a class="button" href="#partnerships/${d.id}">See Deal${icon('chevron-right')}</a>`,
    // The parts of a proposal: sliders and dates, which stay put while the rest is worked out again.
    slide: (key, label, { least, most, step }, value, text) => `<div class="fare"><label for="pa-${key}">${label}</label><output class="price" data-says="${key}">${text(value)}</output><div class="rail"><input type="range" id="pa-${key}" data-term="${key}" min="${least}" max="${most}" step="${step}" value="${value}" style="--v:${(value - least) / (most - least || 1)}"></div></div>`,
    slid(input, text) { const { min, max, value } = input; input.style.setProperty('--v', (value - min) / (max - min || 1)); root.querySelector(`[data-says="${input.dataset.term}"]`).innerHTML = text(Number(value)); return Number(value); },
    dates: (kept) => `<div class="pa-dates">${[['begins', 'First Day', 'When They Agree'], ['ends', 'Last Day', 'No Last Day']].map(([key, label, none]) => `<div class="field"><label for="pa-${key}">${label}</label><input type="date" id="pa-${key}" data-date="${key}" min="${dayText(day() + 1)}" max="${dayText(day() + world.partnerships.daysAhead)}" value="${kept[key] ?? ''}"><small>${kept[key] ? '' : none}</small></div>`).join('')}</div>`,
    dated(input, kept) { kept[input.dataset.date] = input.value || undefined; input.nextElementSibling.textContent = input.value ? '' : input.dataset.date === 'begins' ? 'When They Agree' : 'No Last Day'; },
    // Dates as the save counts them, in days since the airline started.
    termDates: (kept) => Object.fromEntries(['begins', 'ends'].filter((k) => kept[k]).map((k) => [k, dayOf(kept[k]) - day() + today()])),
    chance: (ask) => chance(chanceOf(world, ctx.save, { ...ask, day: day() })),
    more: (kept) => `<label class="tick"><input type="checkbox" data-more ${kept.generous ? 'checked' : ''}><span>Offer ${fmt.whole(world.partnerships.generous.times)} Times the Signing Fee</span></label>`,
    signing: (ask) => row('Signing', fmt.money(signingFor(world, ask)), 'once, when they agree'),
    // The button that asks, or why it can't be pressed.
    send(ask) { const wrong = askProblem(world, ctx.save, ask); return `${wrong ? `<p class="${['waiting', 'have'].includes(wrong) ? 'hint' : 'bad'}" role="status">${WRONG[wrong]}</p>` : ''}<button type="button" class="button is-main" data-send ${wrong ? 'disabled' : ''}>Send Proposal</button>`; },
    ask(ask) { const { problem } = ctx.act('partnerships', (part, save, out) => propose(world, save, part, out, ask, day())) ?? {}; ctx.notice(problem ? WRONG[problem.kind] ?? "That didn't work." : `Proposal sent to ${airlineOf(world, ask.airline).name}. It waits in Partnerships Overview, where you can take it back.`); draw(); },
    strip: (list) => `<dl class="card strip pa-strip">${list.map(([name, value, note]) => `<div><dt>${name}</dt><dd>${ctx.fig(value)}</dd><p>${note}</p></div>`).join('')}</dl>`,
    // Deals of one page's kinds that are running or signed to start later.
    running(title, kinds, money) { const all = [...mine().deals, ...mine().signed].filter((d) => kinds.includes(d.kind)); return all.length ? `<section class="card"><header class="card-head"><h2>${title}</h2></header><ul class="pa-list">${all.map((d) => `<li><span><b>${named(airlineOf(world, d.airline))}</b><small>${this.about(d)}</small></span><span class="pa-kind"><small>${this.when(d)}</small></span><span class="pa-money">${money(d)}</span><span class="pa-end">${this.see(d)}</span></li>`).join('')}</ul></section>` : ''; },
    when(d) { const n = today() - d.since; return d.since === undefined && d.begins === undefined ? '' : d.since === undefined ? `Starts ${dateOf(d.begins)}` : d.ends ? `Until ${dateOf(d.ends)}` : n ? `Started ${fmt.count(n, 'day', 'days')} ago` : 'Started today'; },
  };
}
