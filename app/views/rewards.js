// The airline's own rewards program: what members get, how strong it is, and what it costs.
import { esc, pageHead } from '../dom.js';
import { DAY } from '../../sim/clock.js';
import { startOf } from '../../sim/airline.js';
import { workShare } from '../../sim/service.js';
import { opensOn, isOpenYet, isUsableProgram, firstChoice, wordFor, weekBefore, settled, timesWith, startProgram, changeProgram, closeProgram } from '../../sim/rewards.js';

export const styles = ['routes', 'market-overview.tokens', 'market-overview', 'marketing.tokens', 'marketing', 'rewards.tokens', 'rewards'];
// The program being planned. It lasts while the game is open.
let kept = null;
const PARTS = { back: 'Points Given Back', perks: 'Perks for Members', seats: 'Reward Seats', places: 'Places to Use Points', marks: 'Passenger Rating' };
const choiceOf = ({ name, back, seats, tiers }) => structuredClone({ name, back, seats, tiers });

export function show(root, ctx) {
  const { world, fmt, fig } = ctx, { rewards: rules } = world, now = () => ctx.now(), running = () => ctx.save.rewards?.program ?? null, whole = (n) => fmt.whole(Math.round(n)), $ = (s) => root.querySelector(s);
  const fresh = () => (running() ? choiceOf(running()) : { ...firstChoice(world), name: `${ctx.save.airline.name} ${rules.first.name}`.slice(0, rules.nameLength).trim() });
  if (kept?.founded !== startOf(ctx.save)) kept = { founded: startOf(ctx.save), draft: fresh(), asking: false };
  const bar = (x, most) => `<span class="meter"><i style="--v:${x / most}"></i></span>`, button = (on, attr, text) => `<button type="button" ${attr} aria-pressed="${on}">${text}</button>`, same = () => JSON.stringify(kept.draft) === JSON.stringify(choiceOf(running()));

  function strip() {
    const p = running(), last = ctx.save.rewards.weeks.at(-1), shown = [['Members', fig(fmt.percent(p.members)), 'Of the People Who Fly With You'], ['Program Strength', fig(whole(p.felt)), last ? `${wordFor(world, p.felt)}, Out of ${rules.strength.most}` : 'Grows From Monday'], ['Points Owed', fig(fmt.money(p.owed)), 'What Members Can Still Use'], ['Last Week’s Cost', fig(last ? fmt.money(last.cost) : '-'), last ? `${fmt.count(last.flew, 'Reward Seat', 'Reward Seats')} Used` : 'First Bill on Monday']];
    return `<dl class="card strip mk-strip">${shown.map(([name, value, note]) => `<div><dt>${name}</dt><dd>${value}</dd><p>${note}</p></div>`).join('')}</dl>`;
  }
  function form() {
    const { draft } = kept, list = rules.perks.list;
    return `<div class="mk-form"><div class="field"><label for="rw-name">Program Name</label><input id="rw-name" value="${esc(draft.name)}" maxlength="${rules.nameLength}" autocomplete="off"></div>
      <div class="field"><span class="mk-label" id="rw-back">Points Given Back</span><div class="segment" role="group" aria-labelledby="rw-back">${rules.back.map((x) => button(x.id === draft.back, `data-back="${x.id}"`, `${x.name} ${fmt.percent(x.share)}`)).join('')}</div><small>The share of each fare a member gets back as points.</small></div>
      <div class="field"><span class="mk-label" id="rw-seats">Reward Seats on Each Flight</span><div class="segment" role="group" aria-labelledby="rw-seats">${rules.seats.map((x) => button(x.percent === draft.seats, `data-seats="${x.percent}"`, x.name)).join('')}</div><small>Only seats that would have left empty. Points not used on flights go on gift cards, which cost you more.</small></div>
      <table class="rw-perks"><thead><tr><td></td>${draft.tiers.map((t, i) => `<th scope="col"><input data-tier="${i}" value="${esc(t.name)}" maxlength="${rules.tierNameLength}" autocomplete="off" aria-label="Name of Level ${fmt.whole(i + 1)}"></th>`).join('')}</tr></thead><tbody>${list.map((p) => `<tr><th scope="row">${esc(p.name)}<small>${fmt.cents(p.cost)} a Trip</small></th>${draft.tiers.map((t, i) => `<td><label class="rw-tick"><input type="checkbox" data-perk="${p.id}" data-of="${i}" ${t.perks.includes(p.id) ? 'checked' : ''} aria-label="${esc(p.name)} for ${esc(t.name)}"></label></td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  // What the program in the form would come to, from the last seven days of flying.
  function plan() {
    const { draft } = kept, { save } = ctx, p = running(), at = now(), week = weekBefore(world, save, at, draft.seats), then = settled(world, save, draft, week), work = save.routes.map((r) => workShare(world, ...r.ends)), usual = work.length ? work.reduce((n, x) => n + x, 0) / work.length : world.travellers.defaultHome / 100;
    const more = timesWith(world, then.strength, then.members, usual) - 1, early = !isOpenYet(world, save, at), named = isUsableProgram(world, draft), short = !p && save.cash < rules.start, lounge = draft.tiers.some((t) => t.perks.includes('lounge')) && week.people && !week.lounge;
    const problem = !named ? 'Give the program and both levels a name.' : early ? `Rewards programs open on ${fmt.day(opensOn(world) * DAY, 'UTC')}, before Season 2. You can plan yours now.` : short ? 'There isn’t enough cash to start.' : '';
    return `<div class="mk-plan"><div class="rw-score"><h3>Strength Once Settled</h3><p><b>${whole(then.strength)}</b><span>${wordFor(world, then.strength)}</span></p><ul>${then.parts.map((x) => `<li><span>${PARTS[x.id]}</span>${bar(x.points, x.most)}<b>${whole(x.points)} of ${whole(x.most)}</b></li>`).join('')}</ul></div>
      <dl><div><dt>People Likelier to Choose You</dt><dd>+${fmt.one(more * 100)}%</dd></div><div><dt>Members</dt><dd>${fmt.percent(then.members)}</dd></div><div><dt>Cost a Week</dt><dd>${fmt.money(Math.round(then.cost))}</dd></div></dl>
      <p class="hint">Estimates for once it has settled, after about two months. ${week.people ? 'They use your last seven days of flights.' : 'You haven’t flown anyone in the last seven days, so the cost will grow with your sales.'} A program pays off best when you have empty seats to fill.</p>${lounge ? '<p class="hint">Lounge visits don’t count yet, because your passengers have no lounge where you fly.</p>' : ''}${problem ? `<p class="${early && named ? 'hint' : 'bad'}" role="status">${problem}</p>` : ''}
      ${p ? `<button type="button" class="button is-main" data-save ${problem || same() ? 'disabled' : ''}>Save Changes</button>` : `<button type="button" class="button is-main" data-start ${problem ? 'disabled' : ''}>Start Program for ${fmt.money(rules.start)}</button>`}</div>`;
  }
  function history() {
    const weeks = ctx.save.rewards.weeks.slice(-rules.chartWeeks); if (!weeks.length) return '<p class="empty">Each week is added here on Monday.</p>';
    return `<ul class="chart mk-chart">${weeks.map((w) => `<li title="${fmt.day(w.day * DAY, 'UTC')}: ${fmt.percent(w.members)}"><b>${fmt.percent(w.members)}</b><i style="--v:${w.members / Math.max(...weeks.map((x) => x.members), rules.members.full)}"></i><span>${fmt.shortDay(w.day * DAY, 'UTC')}</span></li>`).join('')}</ul>`;
  }
  function closing() {
    const p = running();
    return `<section class="card"><header class="card-head"><h2>Close the Program</h2></header><div class="side-card rw-close"><p>${p.closes ? `${esc(p.name)} is closing. Members have ${fmt.count(p.left, 'week', 'weeks')} left to use their points.` : `No more points are earned, and members get ${fmt.count(rules.closing.weeks, 'week', 'weeks')} to use the ${fmt.money(p.owed)} they have. You pay for that.`}</p>${p.closes ? '' : kept.asking ? `<div class="mk-ask" role="group" aria-label="Close the Program?"><button type="button" class="button is-bad" data-close>Yes, Close It</button><button type="button" class="button" data-keep>Keep It</button></div>` : '<button type="button" class="button is-bad" data-ask>Close Program</button>'}</div></section>`;
  }
  const drawPlan = () => { $('[data-plan]').innerHTML = plan(); }, drawForm = (focus) => { $('[data-form]').innerHTML = form(); drawPlan(); if (focus) $(focus)?.focus({ preventScroll: true }); };
  function draw() {
    const p = running();
    root.innerHTML = `<div class="page mk-page rw-page">${pageHead('Rewards Program', 'Members earn points when they fly with you, and choose you more often because of it.')}${p ? strip() : ''}
      ${p?.closes ? '' : `<section class="card"><header class="card-head"><div><h2>${p ? 'Your Program' : 'New Program'}</h2><p>A strong program brings in far more people than an ordinary one, and costs more to run.</p></div></header><div class="mk-new"><div data-form>${form()}</div><div data-plan>${plan()}</div></div></section>`}
      ${p ? `<div class="pair"><section class="card"><header class="card-head"><h2>Members, Week by Week</h2></header>${history()}</section>${closing()}</div>` : ''}</div>`;
  }
  function onClick(e) {
    const b = e.target.closest('button'), d = b?.dataset; if (!d) return; const { draft } = kept;
    if (d.back) { draft.back = d.back; drawForm(`[data-back="${d.back}"]`); } else if (d.seats) { draft.seats = Number(d.seats); drawForm(`[data-seats="${d.seats}"]`); }
    else if ('ask' in d) { kept.asking = true; draw(); $('[data-close]').focus({ preventScroll: true }); } else if ('keep' in d) { kept.asking = false; draw(); }
    else if ('start' in d) { const done = ctx.act('rewards', (mine, save, out) => startProgram(world, save, mine, out, draft, now())); if (!done?.problem) kept.draft = fresh(); draw(); ctx.notice(done?.problem ? 'The program couldn’t be started.' : `${draft.name} has started. ${fmt.money(rules.start)} paid.`); }
    else if ('save' in d) { const done = ctx.act('rewards', (mine) => changeProgram(world, mine, draft)); if (!done?.problem) kept.draft = fresh(); draw(); ctx.notice(done?.problem ? 'The changes couldn’t be saved.' : 'Changes saved. Members notice over the next few weeks.'); }
    else if ('close' in d) { ctx.act('rewards', (mine, save, out) => closeProgram(world, save, mine, out, now())); kept.asking = false; draw(); ctx.notice('The program is closing. Members have been told.'); }
  }
  function onInput(e) { const { id, value, dataset: d } = e.target; if (id === 'rw-name') kept.draft.name = value; else if (d.tier) kept.draft.tiers[d.tier].name = value; else return; drawPlan(); }
  function onChange(e) { const { checked, dataset: d } = e.target; if (!d.perk) return; const tier = kept.draft.tiers[d.of], on = new Set(tier.perks); if (checked) on.add(d.perk); else on.delete(d.perk); tier.perks = rules.perks.list.map((x) => x.id).filter((x) => on.has(x)); drawPlan(); }
  const events = { click: onClick, input: onInput, change: onChange }; for (const [name, run] of Object.entries(events)) root.addEventListener(name, run);
  ctx.relayout = draw; draw(); return () => { for (const [name, run] of Object.entries(events)) root.removeEventListener(name, run); };
}
