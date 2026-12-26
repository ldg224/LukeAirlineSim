// The player's alliance. What this can plug into is listed at the top of sim/systems.js. The people it brings in come through sim/partnerships.js, with the other partners.
import { airlineOf } from '../airlines.js';
import { allianceOf } from '../alliances.js';
import { playerAlliance, duesFor, needsOf, joinChance, inviteChance } from '../alliance.js';
import { answerFor, isWeekDay } from '../partnerships.js';

const whole = Number.isInteger, text = (x) => typeof x === 'string';
export const alliance = {
  data: ['alliance-rules'],
  // joined is one of the alliances in alliances.json. own is one the player started. asks wait for an answer.
  fill: (world, save, mine) => ({ joined: null, own: null, since: 0, asks: [], refused: [], ...mine }),
  usable: (world, mine) => (mine.joined === null || world.alliances.alliances.some((x) => x.id === mine.joined)) && whole(mine.since) && Array.isArray(mine.asks) && Array.isArray(mine.refused) && (mine.own === null || ([mine.own.name, mine.own.motto, mine.own.colour].every(text) && Array.isArray(mine.own.members) && mine.own.members.every((id) => Boolean(airlineOf(world, id))))),
  daily(world, save, at, out) {
    const mine = save.alliance; if (!mine) return; mine.refused = mine.refused.filter((r) => r.again > out.day); let changed = false; const { joining, askAgainDays } = world.allianceRules;
    for (const ask of mine.asks.filter((a) => a.answers <= out.day)) {
      mine.asks = mine.asks.filter((a) => a !== ask); const { id, invite, yes } = ask;
      if (!yes) { mine.refused.push({ id: id ?? null, invite: invite ?? null, again: out.day + askAgainDays }); out.tell(id ? 'refused' : 'declined', { alliance: id ?? null, airline: invite ?? null }); continue; }
      if (id) { if (mine.joined || mine.own) continue; if (!out.canPay(joining)) { out.tell('unpaid', { alliance: id }); continue; } mine.joined = id; mine.since = out.day; mine.asks = []; out.pay('alliance', joining); out.tell('joined', { alliance: id }); changed = true; }
      else if (mine.own && !mine.own.members.includes(invite)) { mine.own.members.push(invite); out.tell('accepted', { airline: invite }); changed = true; }
    }
    if (changed) out.resell();
  },
  bills: (world, save, at, day) => { const a = playerAlliance(world, save); return a && isWeekDay(save.alliance.since, day) ? [{ bill: 'alliance', amount: duesFor(world, save, a.members.length) }] : []; },
  tells: {
    joined: (world, save, note) => ({ title: `Welcome to ${named(world, note)}`, text: 'Its members now sell your flights with theirs, and you can use each other\'s lounges.', page: 'alliance' }), refused: (world, save, note) => ({ title: `${named(world, note)} Said No`, text: 'You can ask again in a few weeks.', page: 'alliance' }), unpaid: (world, save, note) => ({ title: 'Not Joined', text: `${named(world, note)} agreed, but there wasn't enough cash for the joining fee.`, page: 'alliance' }),
    accepted: (world, save, note) => ({ title: `${airlineOf(world, note.airline).name} Joined Your Alliance`, text: 'Its passengers can now connect to your flights.', page: 'alliance-members' }), declined: (world, save, note) => ({ title: `${airlineOf(world, note.airline).name} Said No`, text: 'It does not want to join your alliance now. You can ask again in a few weeks.', page: 'alliance-members' }),
  },
};
const named = (world, note) => world.alliances.alliances.find((x) => x.id === note.alliance).name, wait = (world, save, name, percent, out) => { const a = answerFor(world, save, `${name} ${out.day}`, percent, world.allianceRules.answerDays); return { answers: out.day + a.wait, yes: a.yes }; };
export function askToJoin(world, save, mine, out, id, day) {
  if (mine.joined || mine.own) return { problem: { kind: 'have' } }; if (mine.asks.some((a) => a.id === id)) return { problem: { kind: 'waiting' } }; if (mine.refused.some((r) => r.id === id)) return { problem: { kind: 'refused' } }; if (needsOf(world, save).some((n) => !n.ok)) return { problem: { kind: 'needs' } }; if (!out.canPay(world.allianceRules.joining)) return { problem: { kind: 'cash' } };
  mine.asks.push({ id, ...wait(world, save, id, joinChance(world, save, world.alliances.alliances.find((x) => x.id === id), day).percent, out) }); return {};
}
export function found(world, mine, out, { name, motto, colour }) { const { founding } = world.allianceRules; if (mine.joined || mine.own) return { problem: { kind: 'have' } }; if (!name.trim()) return { problem: { kind: 'name' } }; if (!out.canPay(founding)) return { problem: { kind: 'cash' } }; Object.assign(mine, { own: { name: name.trim(), motto: motto.trim(), colour, members: [] }, since: out.day, asks: [] }); out.pay('alliance', founding); return {}; }
export function inviteAirline(world, save, mine, out, airline) {
  if (!mine.own || allianceOf(world, airline) || mine.own.members.includes(airline)) return { problem: { kind: 'have' } }; if (mine.asks.some((a) => a.invite === airline)) return { problem: { kind: 'waiting' } }; if (mine.refused.some((r) => r.invite === airline)) return { problem: { kind: 'refused' } }; if (!out.canPay(world.allianceRules.invite)) return { problem: { kind: 'cash' } };
  mine.asks.push({ invite: airline, ...wait(world, save, airline, inviteChance(world, save, airline).percent, out) }); out.pay('alliance', world.allianceRules.invite); return {};
}
// The name, motto and colour of an alliance the player started.
export function rename(mine, { name, motto, colour }) { if (!name.trim()) return { problem: { kind: 'name' } }; Object.assign(mine.own, { name: name.trim(), motto: motto.trim(), colour }); return {}; }
export function leave(mine, out) { Object.assign(mine, { joined: null, own: null, since: 0, asks: [] }); out.resell(); }
