// Flight numbers of our own on a codeshare partner's flights, such as SK101 on KW111. They change nothing about who earns what: they are what a ticket sold by us says.
// Each airline keeps its own, as [{ ref, n, code, from, to }] in save.codeshares.numbers: the codeshare, the partner's number and ours. They go on its public card, so the partner sees them too.
import { routeId } from './demand.js';
import { isBound, partnerIn, partnersOn, partnersAt, shareFor, shareStanding } from './codeshares.js';
import { emptyNumbers, inRange } from './network.js';
import { nextNumber, numbersTaken } from './timetable.js';

export const ownNumbers = (save) => save.codeshares?.numbers ?? [];
export const numberFor = (save, ref, n) => ownNumbers(save).find((x) => x.ref === ref && x.n === n)?.code ?? null;
// The next number nothing of ours has.
export const freeNumber = (world, save) => nextNumber(world, new Set([...numbersTaken(save), ...emptyNumbers(world, save)]));
// Why the partner's flight can't have a number, or null.
export function codeProblem(world, save, ref, n, wanted) {
  if (!inRange(world, wanted)) return 'range'; if (numberFor(save, ref, n) === wanted) return null; if (emptyNumbers(world, save).includes(wanted)) return 'empty';
  return ownNumbers(save).some((x) => x.code === wanted) ? 'shared' : numbersTaken(save).has(wanted) ? 'used' : null;
}
// Gives a flight of the partner's a number, or takes it away when code is null. flight is { n, from, to }. For ctx.act('codeshares', ...).
export function setCode(world, save, mine, ref, { n, from, to }, code) {
  if (code !== null) { const kind = codeProblem(world, save, ref, n, code); if (kind) return { problem: { kind } }; }
  mine.numbers = [...mine.numbers.filter((x) => x.ref !== ref || x.n !== n), ...(code === null ? [] : [{ ref, n, code, from, to }])]; return {};
}
// What others may know of them.
export const codesToTell = (save) => ownNumbers(save).map(({ ref, n, code }) => ({ ref, n, code }));

// The numbers one flight is also sold under: [{ airline, number }]. flight is { airline, n, from, to }, and airline is null for this airline here and in the answer. day is when it leaves.
export function alsoSoldAs(world, save, { airline, n, from, to }, day) {
  if (!save.codeshares?.list.length) return []; const route = routeId(from, to), partners = partnersOn(world, save, day), counts = (p, ref, theirs) => shareFor(p.shares, theirs, route)?.ref === ref;
  if (airline) { const p = partners.find((x) => x.id === airline); return p ? ownNumbers(save).filter((x) => x.n === n && x.from === from && x.to === to && counts(p, x.ref, true)).map((x) => ({ airline: null, number: `${save.airline.iata}${x.code}` })) : []; }
  return partners.flatMap((p) => { const { face, codes = [] } = save.living.airlines[p.id]; return codes.filter((x) => x.n === n && counts(p, x.ref, false)).map((x) => ({ airline: p.id, number: `${face.iata}${x.code}` })); });
}
// Every flight of a partner's that has a number of ours now: [{ ref, n, code, from, to, airline }].
export const codesNow = (world, save, now) => { const on = new Map(partnersAt(world, save, now).flatMap((p) => p.shares.map((s) => [s.ref, p.id]))); return ownNumbers(save).filter((x) => on.has(x.ref)).map((x) => ({ ...x, airline: on.get(x.ref) })).sort((a, b) => a.code - b.code); };

// Whether an airline still has a flight with this number between these airports, now or in a week that waits for its date. A new time or other days change nothing.
const stillFlies = ({ planes }, { n, from, to }) => planes.some((p) => [p, ...(p.next ?? [])].some(({ legs }) => legs.some((x) => x.n === n && x.from === from && x.to === to)));
// Which numbers are no use any more, and why: over when the codeshare has ended, or gone when the partner's flight has.
export function codesToFree(world, save, at) {
  const list = new Map((save.codeshares?.list ?? []).map((c) => [c.ref, c])), me = save.living?.me; return ownNumbers(save).flatMap((x) => {
    const c = list.get(x.ref); if (!c || !isBound(save, c) || !['signed', 'running'].includes(shareStanding(world, c, at))) return [{ ...x, why: 'over', airline: c ? partnerIn(c, me) : null }];
    const airline = partnerIn(c, me), theirs = save.living.airlines[airline]; return theirs && !stillFlies(theirs, x) ? [{ ...x, why: 'gone', airline }] : [];
  });
}
export function freeCodes(world, save, out) {
  const freed = codesToFree(world, save, out.at); if (!freed.length) return; const mine = save.codeshares; mine.numbers = mine.numbers.filter((x) => !freed.some((y) => y.ref === x.ref && y.n === x.n));
  for (const { code, n, from, to, why, airline } of freed) { const face = save.living.airlines[airline]?.face; out.tell('freed', { airline, ...(face && { name: face.name, was: `${face.iata} ${n}` }), code: `${save.airline.iata} ${code}`, from, to, why }); }
}
