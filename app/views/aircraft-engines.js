// The engines on one of your aircraft: how old they are, when they go to the workshop, putting another set on, taking them off, and when they are inspected.
import { esc, icon, pill } from '../dom.js';
import { ENGINES, dueAt, recordOf } from '../../sim/maintenance.js';
import { setApart, weekOf } from '../../sim/systems/maintenance.js';
import { ageOfSet, engineMake, fitsOn, isReady, usedOf } from '../../sim/engines.js';
import { stateOf } from '../../sim/aircraft-market.js';
import { cantTouch, engineDue, fitSet, hasWeek, spareSets, strip } from '../../sim/engine-visits.js';
import { yourZone } from '../your-time.js';

// An age in words, for engines and aircraft. A young one is told in months.
const agedWords = (world, fmt, years) => { const months = Math.floor(years * world.maintenance.monthsAYear); return years >= 1 ? `${fmt.count(Math.floor(years), 'year', 'years')} old` : months ? `${fmt.count(months, 'month', 'months')} old` : 'new'; };
export const setYears = (world, fmt, set, at) => agedWords(world, fmt, ageOfSet(world, set, at));
// A family with its maker, as the numbers alone can be mixed up: Saab 340, Airbus A340. A type sold without its maker's name goes without it here too.
export const familyName = (world, family) => { const type = world.aircraftTypes.types.find((t) => t.family === family); return type.name.startsWith(type.maker) && !family.startsWith(type.maker) ? `${type.maker} ${family}` : family; };

// What a piece of work cost. An engine change is paid for a little with each flight, and gives money back when nothing had to be hired.
export const workCost = (fmt, x) => (x.kind !== ENGINES ? fmt.money(x.cost) : x.cost < 0 ? `${fmt.money(-x.cost)} Back` : x.cost ? `${fmt.money(x.cost)} More` : 'Already Paid');

export function showEngines(box, ctx, plane, says) {
  const { world, fmt, home } = ctx, rules = world.maintenance.engines, id = plane.id, date = (ms) => fmt.date(ms, yourZone()), row = (name, value) => `<tr><th scope="row">${name}</th><td>${value}</td></tr>`; let asking = false, problem = '';
  const words = (p) => ({ week: 'It has a week to fly. Stop its week in Schedules first.', away: 'Its own engines are at the workshop. Wait until they are back.', auction: 'It is up for auction. Take it back first.', coming: 'That set isn’t ready yet.', gone: 'That set isn’t in storage any more.', leased: 'Its engines belong to the company you lease it from.' })[p.kind] ?? says(p);
  function draw() {
    const { save } = ctx, now = ctx.now(), r = recordOf(save, plane), { set, out, visit } = r, week = weekOf(world, save, plane, now), years = stateOf(world, plane, now).years, big = (text) => text.charAt(0).toUpperCase() + text.slice(1), own = out?.set ?? set, used = set && !out ? usedOf(world, set, now) : 0, due = set && !out ? engineDue(world, save, plane, now, week) : Infinity;
    const why = cantTouch(world, save, plane, now), stopStrip = r.bare ? null : why ?? (hasWeek(save, plane) ? 'week' : null), sets = plane.bought ? spareSets(save).filter((s) => fitsOn(world, s, plane)).sort((a, b) => (a.readyAt ?? 0) - (b.readyAt ?? 0)) : [], small = r.job?.kind === 'small' && !r.apart ? r.job.startsAt : null, inspected = r.apart ? r.job?.kind === rules.inspection.id ? r.job.startsAt : dueAt(world, save, plane, rules.inspection.id, now, week) : small ?? dueAt(world, save, plane, 'small', now, week);
    const visitText = out ? `They are there now, back about ${date(out.backAt)}` : visit ? `${date(visit.startsAt)}, for ${fmt.count(rules.visit.days, 'day', 'days')}${visit.withCheck ? ', in the same stay as its check' : ''}` : Number.isFinite(due) ? `About ${date(due)}, for ${fmt.count(rules.visit.days, 'day', 'days')}` : 'Not while it is parked';
    box.innerHTML = `<h2>Engines</h2>${set ? `<table class="facts"><tbody>${row('Make', esc(engineMake(world, plane)))}${row('Their Age', big(setYears(world, fmt, own, now)))}${row('The Aircraft’s Age', big(agedWords(world, fmt, years)))}${row('History', own.first ? 'On it since it was built' : 'Put on later')}${row('Flown', fmt.count(Math.round(own.hours), 'hour', 'hours'))}${row('Engine Workshop', visitText)}${out ? '' : row('Time Used', `<span class="am-condition"><span class="meter ${used >= rules.visit.lookFrom ? 'is-warn' : ''}"><i style="--v:${Math.min(1, used)}"></i></span><b>${fmt.percent(Math.min(1, used))}</b></span>`)}${out ? row('On It Now', out.spare ? 'Your spare set' : 'A hired set') : ''}${row('Next Inspection', `${r.apart ? '' : 'With its Small Check, '}about ${date(inspected)}`)}</tbody></table>`
      : `<p><b>No Engines</b></p><p class="dim">It was stripped on ${date(r.bare)}. It can’t fly, and nothing falls due on it. ${sets.length ? `Any set below goes on it in ${fmt.count(rules.swapHours, 'hour', 'hours')}, once it is ready.` : 'Get a set in Engine Storage to fly it again.'}</p>`}
      ${set ? `<div><h3>Inspections</h3><div class="am-choices is-pair" role="radiogroup" aria-label="Inspections">${[['', 'With the Small Check', 'One longer night'], ['yes', 'Apart', 'Two shorter nights, for the same price']].map(([value, title, text]) => `<label class="am-choice"><input type="radio" name="apart" value="${value}" ${Boolean(value) === Boolean(r.apart) ? 'checked' : ''}><span><b>${title}</b></span><small>${text}</small></label>`).join('')}</div></div>` : ''}
      ${sets.length ? `<div><h3>From Engine Storage</h3><ul class="fo-sets">${sets.map((s) => `<li><span><b>${big(setYears(world, fmt, s, now))}</b><small>${esc(s.make)}${s.was ? `, from ${esc(s.was)}` : ''}. ${fmt.percent(Math.max(0, 1 - usedOf(world, s, now)))} of its time left</small></span>${isReady(s, now) ? `<button type="button" class="button" data-fit="${s.id}" ${why ? 'disabled' : ''}>Put It On</button>` : pill(`Ready ${fmt.shortDay(s.readyAt, yourZone())}`)}</li>`).join('')}</ul>${why ? `<p class="hint">${words({ kind: why })}</p>` : ''}</div>` : ''}
      ${problem ? `<p class="problem" role="alert">${icon('circle-alert')}<span>${problem}</span></p>` : ''}
      ${!set || !plane.bought ? '' : asking ? `<div><h3>Strip ${esc(plane.registration)}?</h3><p class="dim">Its engines go to Engine Storage in ${fmt.count(rules.swapHours, 'hour', 'hours')}, once any flights already sold have flown. It stays parked, free, and can’t fly until a set goes back on.</p><p class="actions"><button type="button" class="button is-main" data-strip>Strip Engines</button><button type="button" class="button" data-keep>Keep Them On</button></p></div>` : `<p class="actions"><button type="button" class="button" data-ask ${stopStrip ? 'disabled' : ''}>Strip Engines</button></p>${stopStrip ? `<p class="hint">${words({ kind: stopStrip })}</p>` : ''}`}`;
  }
  const act = (change, said) => { const done = ctx.act('maintenance', change); asking = false; if (done.problem) { problem = words(done.problem); draw(); return; } problem = ''; ctx.notice(said(done.answer)); ctx.redraw(); };
  box.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return; const { fit } = b.dataset; e.stopPropagation();
    if ('ask' in b.dataset) { asking = true; draw(); box.querySelector('[data-keep]').focus(); } else if ('keep' in b.dataset) { asking = false; draw(); box.querySelector('[data-ask]').focus(); }
    else if ('strip' in b.dataset) act((_, copy, out) => strip(world, copy, out, id, ctx.now()), (x) => `${plane.registration}’s engines are in storage on ${date(x.readyAt)}.`);
    else if (fit) act((_, copy, out) => fitSet(world, copy, out, id, Number(fit), ctx.now()), (x) => `${plane.registration} can fly on them from ${date(x.readyAt)}.`);
  };
  box.addEventListener('change', (e) => { if (e.target.name !== 'apart') return; e.stopPropagation(); const apart = Boolean(e.target.value); ctx.act('maintenance', (_, copy) => setApart(world, copy, id, apart)); draw(); box.querySelector('[name="apart"]:checked').focus(); });
  draw();
}
