// The player's alliance. What this can plug into is listed at the top of sim/systems.js. The people it brings in come through sim/partnerships.js, with the other partners.
import { airlineOf } from '../airlines.js';
import { allianceOf } from '../alliances.js';
import { localAt } from '../clock.js';
import { airportOf } from '../demand.js';
import { hasAlliances, playerAlliance, codeFor, duesFor, hasRoom, needsOf, newRequest, joinChance, inviteChance } from '../alliance.js';
import { isLogo } from './company.js';
import { answerFor, isWeekDay } from '../partnerships.js';
import { airlinesNow, isLiving } from '../living.js';

// A save from before a part existed doesn't have it yet: it is checked first and filled in after.
const whole = Number.isInteger, text = (x) => typeof x === 'string', maybe = (x, test) => x === undefined || test(x), listOf = (test) => (list) => Array.isArray(list) && list.every(test);
export const alliance = {
  data: ['alliance-rules'],
  // joined is one of the alliances in alliances.json. own is one the player started. asks wait for an answer from others, and requests for one from the player. open lets other airlines ask. log is what News tells: { at, kind, ally, airline }.
  fill: (world, save, mine) => ({ joined: null, since: 0, asks: [], refused: [], open: true, requests: [], log: [], ...mine, own: mine?.own ? { about: '', code: codeFor(world, mine.own.name), ...mine.own } : null }),
  usable: (world, mine) => (mine.joined === null || world.alliances.alliances.some((x) => x.id === mine.joined)) && whole(mine.since) && Array.isArray(mine.asks) && Array.isArray(mine.refused) && maybe(mine.open, (x) => typeof x === 'boolean') && maybe(mine.requests, listOf((r) => Boolean(airlineOf(world, r.airline)) && whole(r.until))) && maybe(mine.log, listOf((x) => Number.isFinite(x.at) && text(x.kind) && text(x.ally) && (x.airline === null || Boolean(airlineOf(world, x.airline))))) && (mine.own === null || ([mine.own.name, mine.own.motto, mine.own.colour].every(text) && [mine.own.code, mine.own.about].every((x) => maybe(x, text)) && maybe(mine.own.logo, (x) => isLogo(world, x)) && Array.isArray(mine.own.members) && mine.own.members.every((id) => Boolean(airlineOf(world, id))))),
  daily(world, save, at, out) {
    const mine = save.alliance; if (!mine || !hasAlliances(world)) return; mine.refused = mine.refused.filter((r) => r.again > out.day); let changed = false; const { joining, askAgainDays } = world.allianceRules;
    // An airline that has closed is no longer a member, and can't join.
    if (isLiving(save)) {
      const open = new Set(airlinesNow(world, save)), gone = mine.own?.members.filter((id) => !open.has(id)) ?? []; for (const airline of gone) out.tell('shut', { airline }); if (gone.length) { mine.own.members = mine.own.members.filter((id) => open.has(id)); changed = true; }
      mine.requests = mine.requests.filter((r) => open.has(r.airline)); mine.asks = mine.asks.filter((a) => !a.invite || open.has(a.invite));
    }
    for (const ask of mine.asks.filter((a) => a.answers <= out.day)) {
      mine.asks = mine.asks.filter((a) => a !== ask); const { id, invite, yes } = ask;
      if (!yes) { mine.refused.push({ id: id ?? null, invite: invite ?? null, again: out.day + askAgainDays }); out.tell(id ? 'refused' : 'declined', { alliance: id ?? null, airline: invite ?? null }); continue; }
      if (id) { if (mine.joined || mine.own) continue; if (!out.canPay(joining)) { out.tell('unpaid', { alliance: id }); continue; } mine.joined = id; mine.since = out.day; mine.asks = []; out.pay('alliance', joining); out.tell('joined', { alliance: id }); write(mine, out, 'allyJoined', named(world, { alliance: id })); changed = true; }
      else if (mine.own && !mine.own.members.includes(invite)) { welcome(mine, out, invite); out.tell('accepted', { airline: invite }); changed = true; }
    }
    mine.requests = mine.requests.filter((r) => r.until > out.day); const asker = newRequest(world, save, localAt(at, airportOf(world, save.airline.home).zone).day); if (asker) { mine.requests.push({ airline: asker, until: out.day + world.allianceRules.requests.waitDays }); out.tell('request', { airline: asker }); }
    if (changed) out.resell();
  },
  bills: (world, save, at, day) => { const a = playerAlliance(world, save); return a && hasAlliances(world) && isWeekDay(save.alliance.since, day) ? [{ bill: 'alliance', amount: duesFor(world, save, a.members.length) }] : []; },
  tells: {
    joined: (world, save, note) => ({ title: `Welcome to ${named(world, note)}`, text: 'Its members now sell your flights with theirs, and you can use each other\'s lounges.', page: 'alliance' }), refused: (world, save, note) => ({ title: `${named(world, note)} Said No`, text: 'You can ask again in a few weeks.', page: 'alliance' }), unpaid: (world, save, note) => ({ title: 'Not Joined', text: `${named(world, note)} agreed, but there wasn't enough cash for the joining fee.`, page: 'alliance' }),
    shut: (world, save, note) => { const { name } = airlineOf(world, note.airline); return { title: `${name} Left Your Alliance`, text: `${name} has closed, so it’s no longer a member.`, page: 'alliance-members' }; },
    accepted: (world, save, note) => ({ title: `${airlineOf(world, note.airline).name} Joined Your Alliance`, text: 'Its passengers can now connect to your flights.', page: 'alliance-members' }), request: (world, save, note) => ({ title: `${airlineOf(world, note.airline).name} Wants to Join`, text: 'It has asked to join your alliance. Say yes or no in Alliance Members.', page: 'alliance-members' }), declined: (world, save, note) => ({ title: `${airlineOf(world, note.airline).name} Said No`, text: 'It does not want to join your alliance now. You can ask again in a few weeks.', page: 'alliance-members' }),
  },
};
const write = (mine, out, kind, ally, airline = null) => mine.log.push({ at: out.at, kind, ally, airline });
function welcome(mine, out, airline) { mine.own.members.push(airline); write(mine, out, 'allyMember', mine.own.name, airline); }
const named = (world, note) => world.alliances.alliances.find((x) => x.id === note.alliance).name, wait = (world, save, name, percent, out) => { const a = answerFor(world, save, `${name} ${out.day}`, percent, world.allianceRules.answerDays); return { answers: out.day + a.wait, yes: a.yes }; };
export function askToJoin(world, save, mine, out, id, day) {
  if (mine.joined || mine.own) return { problem: { kind: 'have' } }; if (mine.asks.some((a) => a.id === id)) return { problem: { kind: 'waiting' } }; if (mine.refused.some((r) => r.id === id)) return { problem: { kind: 'refused' } }; if (needsOf(world, save).some((n) => !n.ok)) return { problem: { kind: 'needs' } }; if (!out.canPay(world.allianceRules.joining)) return { problem: { kind: 'cash' } };
  mine.asks.push({ id, ...wait(world, save, id, joinChance(world, save, world.alliances.alliances.find((x) => x.id === id), day).percent, out) }); return {};
}
const looks = (world, { name, motto, colour, code = '', about = '' }) => ({ name: name.trim(), motto: motto.trim(), colour, code: codeFor(world, name, code), about: about.trim() });
// What is wrong with a new name or code, or null.
const lookProblem = (world, x) => (!x.name.trim() ? { problem: { kind: 'name' } } : codeFor(world, x.name, x.code).length < world.allianceRules.codeLength[0] ? { problem: { kind: 'code' } } : null);
export function found(world, mine, out, look) { const { founding } = world.allianceRules; if (mine.joined || mine.own) return { problem: { kind: 'have' } }; const wrong = lookProblem(world, look); if (wrong) return wrong; if (!out.canPay(founding)) return { problem: { kind: 'cash' } }; Object.assign(mine, { own: { ...looks(world, look), members: [] }, since: out.day, asks: [], open: true, requests: [] }); out.pay('alliance', founding); write(mine, out, 'allyStarted', mine.own.name); return {}; }
export function inviteAirline(world, save, mine, out, airline) {
  if (!mine.own || allianceOf(world, airline) || mine.own.members.includes(airline)) return { problem: { kind: 'have' } }; if (mine.requests.some((r) => r.airline === airline)) return { problem: { kind: 'asked' } }; if (!hasRoom(world, mine)) return { problem: { kind: 'full' } }; if (mine.asks.some((a) => a.invite === airline)) return { problem: { kind: 'waiting' } }; if (mine.refused.some((r) => r.invite === airline)) return { problem: { kind: 'refused' } }; if (!out.canPay(world.allianceRules.invite)) return { problem: { kind: 'cash' } };
  mine.asks.push({ invite: airline, ...wait(world, save, airline, inviteChance(world, save, airline).percent, out) }); out.pay('alliance', world.allianceRules.invite); return {};
}
// Says yes or no to an airline that asked to join. One that is turned down can't be invited, and won't ask again, for a while.
export function answerRequest(world, mine, out, airline, yes) {
  if (!mine.own || !mine.requests.some((r) => r.airline === airline)) return { problem: { kind: 'gone' } }; if (yes && !hasRoom(world, mine)) return { problem: { kind: 'full' } };
  mine.requests = mine.requests.filter((r) => r.airline !== airline); if (yes) { welcome(mine, out, airline); out.resell(); } else mine.refused.push({ id: null, invite: airline, again: out.day + world.allianceRules.askAgainDays, ours: true }); return {};
}
// Whether other airlines may ask to join. Ones already waiting stay until they are answered.
export const setOpen = (mine, open) => { mine.open = open; };
// The name, code, words and colour of an alliance the player started.
export function rename(world, mine, look) { const wrong = lookProblem(world, look); if (wrong) return wrong; Object.assign(mine.own, looks(world, look)); return {}; }
// A picture for an alliance the player started, or none to go back to its colour.
export function setLogo(world, mine, logo) { if (logo && !isLogo(world, logo)) return { problem: { kind: 'picture' } }; if (logo) mine.own.logo = logo; else delete mine.own.logo; return {}; }
export function leave(world, save, mine, out) { const { name, own } = playerAlliance(world, save); write(mine, out, own ? 'allyClosed' : 'allyLeft', name); Object.assign(mine, { joined: null, own: null, since: 0, asks: [], requests: [] }); out.resell(); }
