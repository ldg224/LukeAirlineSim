// One contract with another real player: what it says, what it is worth, and the answers. The Contracts page shows it, and so does the Inbox when a message is about one that waits for an answer.
import { esc, placeName } from './dom.js';
import { tail } from './tail.js';
import { airlineOf } from '../sim/airlines.js';
import { airportOf } from '../sim/demand.js';
import { typeFacts } from '../sim/fleet.js';
import { flightsAWeek, hourText, mondayAt, operatorOf, otherOf, signProblem, spanOf, standingOf, weekOf } from '../sim/agreements.js';
import { DAY } from '../sim/clock.js';

export const styles = ['wish.tokens', 'wish'];
export const contractOf = (save, ref) => save.agreements?.list.find((a) => a.ref === ref);
export const WRONG = { self: 'You can’t make a contract with your own airline.', terms: 'This aircraft can’t fly that route.', starts: 'Choose a later Monday.', have: 'You already have a contract for this route with this airline.', waiting: 'You have already offered this. Take that offer back first.', most: 'You have as many contracts and offers as you can. Take one back first.', late: 'This has just changed. Here is how it stands now.' };
// The other airline, even when it has closed since.
export const otherIn = (world, save, a) => airlineOf(world, otherOf(a, save.living.me)) ?? { id: null, name: 'An Airline That Has Closed', colour: 'var(--sunk)' };
export const routeText = (world, { route }) => route.map((x) => placeName(airportOf(world, x))).join(' to ');
// Notice given early enough ends one before its first day.
export const never = (span) => Boolean(span) && span.begins >= span.ends;
export const LOOKS = { offered: 'Waiting', late: 'Not Answered', declined: 'Turned Down', withdrawn: 'Taken Back', signed: 'Signed', running: 'Running', over: 'Ended' };
// Runs one change online, and says what went wrong if it couldn't be done. Gives whether it worked.
export async function doing(ctx, box, job, done) {
  for (const b of box.querySelectorAll('button')) b.disabled = true;
  try { const { problem } = await job(ctx.agreements); ctx.notice(problem ? WRONG[problem.kind] : done); return !problem; } catch (error) { ctx.notice(error.message); return false; }
}

// Draws one into box and answers it there. again is called when something about it has changed.
export function showContract(box, ctx, ref, again) {
  const { world, fmt } = ctx, { zone, noticeDays } = world.agreements, date = (ms) => fmt.date(ms, zone), money = (n) => fmt.money(Math.round(n)); let sure = false;
  function draw() {
    const a = contractOf(ctx.save, ref), me = ctx.save.living.me, { terms: t } = a, other = otherIn(world, ctx.save, a), flies = operatorOf(a) === me, name = esc(other.name), at = ctx.now(), standing = standingOf(world, a, at), span = spanOf(world, a), route = esc(routeText(world, t)), week = weekOf(t);
    const lead = flies ? `You fly ${route} for ${name}, in its name. It sets the fares and sells the seats, and pays you for each flight.` : `${name} flies ${route} for you, in your name. You set the fares and sell the seats, and pay for each flight.`;
    const rows = [['Flights a Week', `${fmt.whole(flightsAWeek(t))}<small>${fmt.whole(t.flights)} each way</small>`], ['Paid for Each Flight', money(t.fee)], ['Flights Not Flown', t.missed ? `${flies ? 'You Pay' : 'They Pay'} ${money(t.missed)}<small>each</small>` : 'Not Paid']];
    const facts = [['Aircraft', esc(typeFacts(world, t.type).name)], ['Seats', `At Least ${fmt.whole(t.seats)}`], ['Flights Leave Between', `${hourText(t.opens)} and ${hourText(t.shuts)}`], ['First Day', never(span) ? 'Never Starts' : date(mondayAt(world, t.starts))], ['Last Day', never(span) ? 'Never Starts' : `${date((span?.ends ?? a.over) - DAY / 2)}${a.notice ? '' : `<small>${fmt.count(t.weeks, 'week', 'weeks')}</small>`}`], ['Ending It Early', `${fmt.count(noticeDays, 'Day', 'Days')} of Notice`]];
    const early = sure && spanOf(world, { ...a, notice: at, by: me }), problem = standing === 'offered' && a.to === me && signProblem(world, ctx.save.agreements.list, a, at);
    const answer = standing === 'offered' ? (a.to === me ? `${problem ? `<p class="bad" role="status">${WRONG[problem]}</p>` : ''}<button type="button" class="button is-main" data-do="sign" ${problem ? 'disabled' : ''}>Accept</button><button type="button" class="button" data-do="decline">Decline</button><small>Answer by ${date(a.until)}</small>` : `<button type="button" class="button" data-do="takeBack">Take Offer Back</button><small>They have until ${date(a.until)} to answer</small>`)
      : ['signed', 'running'].includes(standing) && !a.notice ? (sure ? `<p>${never(early) ? 'It would never start.' : `Its last day would be ${date(early.ends - DAY / 2)}.`} You can’t undo this.</p><button type="button" class="button is-bad" data-do="giveNotice">Give Notice</button><button type="button" class="button" data-keep>Keep the Contract</button>` : '<button type="button" class="button" data-sure>End This Contract</button>')
        : `<b tabindex="-1">${a.notice && (standing !== 'over' || never(span)) ? `${a.by === me ? 'You' : name} gave notice on ${date(a.notice)}.` : { late: 'Nobody answered in time.', declined: a.to === me ? 'You said no.' : `${name} said no.`, withdrawn: a.from === me ? 'You took this offer back.' : `${name} took this offer back.`, over: 'This contract has ended.' }[standing]}</b>`;
    box.innerHTML = `<div class="wish-page"><article class="card wish" style="--c:${esc(other.colour)}"><header class="wish-band">${other.id ? `${tail(other)}<a href="#airlines/${esc(other.id)}">${name}</a>` : `<span>${name}</span>`}<time>${LOOKS[standing]}</time></header>
      <div class="wish-body"><p>${lead}</p></div><div class="wish-gets"><p><b>${flies ? fmt.change(week) : fmt.change(-week)}</b><span>a Week, If Every Flight Is Flown</span></p><dl>${rows.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl></div><footer class="wish-answer" role="status">${answer}</footer></article>
      <section class="card wish-about"><header class="card-head"><h2>Terms</h2></header><dl>${facts.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl></section></div>`;
  }
  const SAID = { sign: 'Contract signed.', decline: 'You turned the offer down.', takeBack: 'You took the offer back.', giveNotice: 'You gave notice.' };
  box.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return; if ('sure' in b.dataset || 'keep' in b.dataset) { sure = 'sure' in b.dataset; draw(); box.querySelector('.wish-answer button').focus(); return; }
    const how = b.dataset.do; if (!how) return; await doing(ctx, box, (online) => online[how](ref), SAID[how]); sure = false; if (!box.isConnected) return; if (contractOf(ctx.save, ref)) { draw(); box.querySelector('.wish-answer :is(button, b)')?.focus(); } else again?.();
  };
  draw(); return draw;
}
