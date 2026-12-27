// The engines on one of your aircraft: how old they are, when they go to the workshop, putting another set on, taking them off, and when they are inspected.
import { esc, icon } from '../dom.js';
import { dueAt, recordOf } from '../../sim/maintenance.js';
import { setApart, weekOf } from '../../sim/systems/maintenance.js';
import { ageOfSet, engineMake, fitsOn, isReady, usedOf } from '../../sim/engines.js';
import { stateOf } from '../../sim/aircraft-market.js';
import { cantTouch, engineDue, fitSet, hasWeek, spareSets, strip } from '../../sim/engine-visits.js';

// How old a set is, in words. A young one is told in months.
export const setYears = (world, fmt, set, at) => { const years = Math.floor(ageOfSet(world, set, at)), { monthsAYear } = world.maintenance; return years ? fmt.count(years, 'year', 'years') : fmt.count(Math.floor(ageOfSet(world, set, at) * monthsAYear), 'month', 'months'); };

export function showEngines(box, ctx, plane, says) {
  const { world, fmt, home } = ctx, rules = world.maintenance.engines, id = plane.id, date = (ms) => fmt.date(ms, home.zone), row = (name, value) => `<tr><th scope="row">${name}</th><td>${value}</td></tr>`; let asking = false, problem = '';
  const words = (p) => ({ week: 'It has a week to fly. Stop its week in Schedules first.', away: 'Its own engines are at the workshop. Wait until they are back.', auction: 'It is up for auction. Take it back first.', coming: 'That set isn’t ready yet.', gone: 'That set isn’t in storage any more.', leased: 'Its engines belong to the company you lease it from.' })[p.kind] ?? says(p);
  function draw() {
    const { save } = ctx, now = ctx.now(), r = recordOf(save, plane), { set, out, visit } = r, week = weekOf(world, save, plane, now), years = Math.floor(stateOf(world, plane, now).years), own = out?.set ?? set, used = set && !out ? usedOf(world, set, now) : 0, due = set && !out ? engineDue(world, save, plane, now, week) : Infinity;
    const why = cantTouch(world, save, plane, now), stopStrip = r.bare ? null : why ?? (hasWeek(save, plane) ? 'week' : null), sets = plane.bought ? spareSets(save).filter((s) => fitsOn(world, s, plane) && isReady(s, now)) : [], small = r.job?.kind === 'small' && !r.apart ? r.job.startsAt : null, inspected = r.apart ? r.job?.kind === rules.inspection.id ? r.job.startsAt : dueAt(world, save, plane, rules.inspection.id, now, week) : small ?? dueAt(world, save, plane, 'small', now, week);
    const visitText = out ? `They are there now, back about ${date(out.backAt)}` : visit ? `${date(visit.startsAt)}, for ${fmt.count(rules.visit.days, 'day', 'days')}${visit.withCheck ? ', in the same stay as its check' : ''}` : Number.isFinite(due) ? `About ${date(due)}, for ${fmt.count(rules.visit.days, 'day', 'days')}` : 'Not while it is parked';
    box.innerHTML = `<h2>Engines</h2>${set ? `<table class="facts"><tbody>${row('Make', esc(engineMake(world, plane)))}${row('Age', `${setYears(world, fmt, own, now)} old, on ${years ? `a ${fmt.whole(years)}-year-old` : 'a new'} aircraft`)}${row('History', own.first ? 'On it since it was built' : 'Put on later')}${row('Flown', fmt.count(Math.round(own.hours), 'hour', 'hours'))}${row('Engine Workshop', visitText)}${out ? '' : row('Time Used', `<span class="am-condition"><span class="meter ${used >= rules.visit.lookFrom ? 'is-warn' : ''}"><i style="--v:${Math.min(1, used)}"></i></span><b>${fmt.percent(Math.min(1, used))}</b></span>`)}${out ? row('On It Now', out.spare ? 'Your spare set' : 'A hired set') : ''}${row('Next Inspection', `${r.apart ? '' : 'With its Small Check, '}about ${date(inspected)}`)}</tbody></table>`
      : `<p><b>No Engines</b></p><p class="dim">It was stripped on ${date(r.bare)}. It can’t fly, and nothing falls due on it. ${sets.length ? 'Any set below goes on it in two days.' : 'Get a set in Engine Storage to fly it again.'}</p>`}
      ${set ? `<div><h3>Inspections</h3><div class="am-choices is-pair" role="radiogroup" aria-label="Inspections">${[['', 'With the Small Check', 'One longer night'], ['yes', 'Apart', 'Two shorter nights, for the same price']].map(([value, title, text]) => `<label class="am-choice"><input type="radio" name="apart" value="${value}" ${Boolean(value) === Boolean(r.apart) ? 'checked' : ''}><span><b>${title}</b></span><small>${text}</small></label>`).join('')}</div></div>` : ''}
      ${sets.length ? `<div><h3>From Engine Storage</h3><ul class="fo-sets">${sets.map((s) => `<li><span><b>${setYears(world, fmt, s, now)} old</b><small>${esc(s.make)}${s.was ? `, from ${esc(s.was)}` : ''}. ${fmt.percent(Math.max(0, 1 - usedOf(world, s, now)))} of its time left</small></span><button type="button" class="button" data-fit="${s.id}" ${why ? 'disabled' : ''}>Put It On</button></li>`).join('')}</ul>${why ? `<p class="hint">${words({ kind: why })}</p>` : ''}</div>` : ''}
      ${problem ? `<p class="problem" role="alert">${icon('circle-alert')}<span>${problem}</span></p>` : ''}
      ${!set || !plane.bought ? '' : asking ? `<div><h3>Strip ${esc(plane.registration)}?</h3><p class="dim">Its engines go to Engine Storage in ${fmt.count(rules.swapDays, 'day', 'days')}, once any flights already sold have flown. It stays parked, free, and can’t fly until a set goes back on.</p><p class="actions"><button type="button" class="button is-main" data-strip>Strip Engines</button><button type="button" class="button" data-keep>Keep Them On</button></p></div>` : `<p class="actions"><button type="button" class="button" data-ask ${stopStrip ? 'disabled' : ''}>Strip Engines</button></p>${stopStrip ? `<p class="hint">${words({ kind: stopStrip })}</p>` : ''}`}`;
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
