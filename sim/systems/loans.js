// Borrowing and paying back, and what happens when the money runs out. What this can plug into is listed at the top of sim/systems.js.
// save.loans is { list, nextId, shortSince, closedAt }. A loan is { id, at, amount, base, rate, weeks, weekly, start }: base is what was owed on day start (whole days since founding), to be paid back over weeks.
import { isPromised, rentedUnder } from '../aircraft-deals.js';
import { profitAWeek, worthOf } from '../finance.js';
import { daysSince } from '../live.js';
import { DAY } from '../clock.js';
import { ownedBy } from '../systems.js';

const fresh = () => ({ list: [], nextId: 1, shortSince: null, closedAt: null }), mineOf = (save) => save.loans ?? fresh();
const add = (list, of) => list.reduce((sum, x) => sum + of(x), 0), aWeek = (world, rate) => rate / world.loans.weeksAYear;
export const weeklyFor = (world, amount, rate, weeks) => { const r = aWeek(world, rate); return Math.round(r ? (amount * r) / (1 - (1 + r) ** -weeks) : amount / weeks); };
const weeksGone = (world, loan, day) => Math.min(loan.weeks, Math.max(0, Math.floor((day - loan.start) / world.loans.everyDays)));
// What is owed after some payments. Worked out afresh each time, so nothing can drift.
function owedAfter(world, loan, paid) { const r = aWeek(world, loan.rate), grown = (1 + r) ** paid; return paid >= loan.weeks ? 0 : Math.max(0, Math.round(r ? loan.base * grown - (loan.weekly * (grown - 1)) / r : loan.base - loan.weekly * paid)); }
export const owed = (world, loan, day) => owedAfter(world, loan, weeksGone(world, loan, day));
export const weeksLeft = (world, loan, day) => loan.weeks - weeksGone(world, loan, day);
export const debtOf = (world, save, day) => add(mineOf(save).list, (x) => owed(world, x, day));
// Payment number n: some of it is interest and the rest pays back the loan.
export function payment(world, loan, n) { const before = owedAfter(world, loan, n - 1), back = before - owedAfter(world, loan, n); return { back, interest: Math.round(before * aWeek(world, loan.rate)), left: before - back }; }

// What the bank would lend in all, and why.
export function creditOf(world, save, now) {
  const { limit, roundTo } = world.loans, debt = debtOf(world, save, daysSince(world, save, now)), profit = profitAWeek(world, save, now, limit.profitOverWeeks), owned = add(ownedBy(world, save, now), (x) => worthOf(world, x, now));
  const parts = { cash: (save.cash - debt) * limit.cashShare, profit: Math.max(0, profit) * limit.profitWeeks, owned: owned * limit.ownedShare }, most = Math.max(0, Math.min(limit.most, Math.floor((parts.cash + parts.profit + parts.owned) / roundTo) * roundTo));
  return { limit: Math.max(most, debt), debt, left: Math.max(0, most - debt), parts };
}
// The average rate over the part of the limit a loan would use.
export function rateFor(world, credit, amount) { const { lowestRate: low, highestRate: high, rateSteps } = world.loans, used = (x) => (credit.limit ? Math.min(1, x / credit.limit) : 1); return Math.round((low + ((high - low) * (used(credit.debt) + used(credit.debt + amount))) / 2) * rateSteps) / rateSteps; }
export const payOffCost = (world, loan, day) => { const left = owed(world, loan, day); return { left, interest: Math.round(left * aWeek(world, loan.rate) * world.loans.payOffWeeks) }; };

export function borrow(world, save, mine, out, { amount, weeks }) {
  const credit = creditOf(world, save, out.at); if (!Number.isInteger(amount) || amount < world.loans.least || amount > credit.left || !Number.isInteger(weeks) || weeks < world.loans.weeksLeast || weeks > world.loans.weeksMost) return { problem: 'limit' };
  const rate = rateFor(world, credit, amount), loan = { id: mine.nextId, at: out.at, amount, base: amount, rate, weeks, weekly: weeklyFor(world, amount, rate, weeks), start: out.day };
  mine.nextId += 1; mine.list.push(loan); out.receive('loans', amount, { loan: loan.id }); return { loan };
}
// Paying some back early costs nothing and makes every later payment smaller. Paying it all off costs a little more.
export function repay(world, save, mine, out, id, amount) {
  const loan = mine.list.find((x) => x.id === id); if (!loan) return { problem: 'gone' };
  const { left, interest } = payOffCost(world, loan, out.day), whole = amount >= left, pays = whole ? left : amount; if (!Number.isInteger(pays) || pays <= 0) return { problem: 'amount' }; if (!out.canPay(pays + (whole ? interest : 0))) return { problem: 'cash' };
  out.pay('loan-payments', pays, { loan: id }); if (whole) { out.pay('interest', interest, { loan: id }); mine.list = mine.list.filter((x) => x !== loan); return { done: true }; }
  const gone = weeksGone(world, loan, out.day); loan.start += gone * world.loans.everyDays; loan.weeks -= gone; loan.base = left - pays; loan.weekly = weeklyFor(world, loan.base, loan.rate, loan.weeks); return { weekly: loan.weekly };
}

// Every payment still to come: { n, day, back, interest, left }, with day counted from the founding.
export const paymentsLeft = (world, loan, day) => { const gone = weeksGone(world, loan, day); return Array.from({ length: loan.weeks - gone }, (_, i) => ({ n: gone + i + 1, day: loan.start + (gone + i + 1) * world.loans.everyDays, ...payment(world, loan, gone + i + 1) })); };
// What paying some back early would change: the weekly payment, and the interest that is no longer owed.
export function afterPaying(world, loan, day, amount) {
  const { left, interest: fee } = payOffCost(world, loan, day), due = (x, at) => add(paymentsLeft(world, x, at), (p) => p.interest), before = due(loan, day); if (amount >= left) return { all: true, pays: left + fee, weekly: 0, saves: before - fee };
  const weeks = weeksLeft(world, loan, day), next = { ...loan, start: day, weeks, base: left - amount, weekly: weeklyFor(world, left - amount, loan.rate, weeks) }; return { all: false, pays: amount, left: next.base, weekly: next.weekly, saves: before - due(next, day) };
}
// Every loan there has been, from the ledger: what was borrowed, what has been paid, and when the last payment was.
export function loanHistory(save) {
  const loans = new Map(), open = new Set(mineOf(save).list.map((x) => x.id)); for (const x of save.ledger) { if (!x.loan) continue; if (x.bill === 'loans') loans.set(x.loan, { id: x.loan, at: x.at, amount: x.amount, paid: 0, interest: 0, last: null, open: open.has(x.loan) }); const l = loans.get(x.loan); if (!l || x.bill === 'loans') continue; l[x.bill === 'interest' ? 'interest' : 'paid'] -= x.amount; l.last = Math.max(l.last ?? x.at, x.at); }
  return [...loans.values()].sort((a, b) => b.at - a.at);
}

// How long the airline has been below $0, and what happens next.
export function shortOf(world, save, now) {
  const { shortSince } = mineOf(save), { takeBackDays, closeDays } = world.loans.short; if (save.cash >= 0) return null;
  const since = shortSince ?? now; return { since, takeBackAt: since + takeBackDays * DAY, closesAt: since + closeDays * DAY };
}
// The aircraft the bank takes first, never one that is another player's or promised to one: one with nothing planned, then the one whose week flies the least.
function nextToGo(save) {
  const busy = (a) => add(save.timetables.find((t) => t.aircraft === a.id)?.legs ?? [], (x) => x.days.length), free = save.fleet.filter((a) => !rentedUnder(a) && !isPromised(save, a) && !save.flights.some((f) => f.aircraft === a.id && f.left && !f.landed));
  return free.sort((a, b) => busy(a) - busy(b) || b.id - a.id)[0];
}
export const loans = {
  data: ['loans', 'accounts'],
  fill: (world, save, mine) => ({ ...fresh(), ...mine }),
  usable: (world, mine) => Array.isArray(mine.list) && Number.isInteger(mine.nextId) && mine.list.every((x) => Number.isInteger(x.id) && [x.at, x.amount, x.base, x.rate, x.weeks, x.weekly, x.start].every(Number.isFinite) && x.weeks > 0) && [mine.shortSince, mine.closedAt].every((x) => x === null || Number.isFinite(x)),
  daily(world, save, at, out) {
    const mine = (save.loans ??= fresh()), { short, everyDays } = world.loans; mine.list = mine.list.filter((x) => out.day <= x.start + x.weeks * everyDays);
    if (save.cash >= 0) { mine.shortSince = null; return; } if (mine.closedAt) return;
    if (mine.shortSince === null) { mine.shortSince = at; out.tell('short', {}); return; }
    if (at >= mine.shortSince + short.closeDays * DAY) { mine.closedAt = at; out.tell('closed', {}); return; } if (at < mine.shortSince + short.takeBackDays * DAY) return;
    const plane = nextToGo(save); if (!plane) return;
    const item = ownedBy(world, save, at).find((x) => x.aircraft === plane.id); save.fleet = save.fleet.filter((a) => a !== plane); save.drafts = save.drafts.filter((d) => d.aircraft !== plane.id);
    if (item) out.receive('aircraft-sold', worthOf(world, item, at) * short.saleShare, { aircraft: plane.id, registration: plane.registration, cost: item.cost, boughtAt: item.at }); else out.receive('deposits-back', plane.deposit, { aircraft: plane.id, registration: plane.registration });
    out.tell('taken', { registration: plane.registration });
  },
  bills: (world, save, at, day) => mineOf(save).list.flatMap((x) => { const since = day - x.start, n = since / world.loans.everyDays; if (n < 1 || n > x.weeks || !Number.isInteger(n)) return []; const { back, interest } = payment(world, x, n); return [{ bill: 'loan-payments', amount: back, loan: x.id }, { bill: 'interest', amount: interest, loan: x.id }]; }),
  notices: (world, save, now) => (shortOf(world, save, now) ? [{ title: 'Your Cash Is Below $0', text: `After ${world.loans.short.takeBackDays} days the bank takes back an aircraft each night. After ${world.loans.short.closeDays} days your airline closes.`, page: 'loans' }] : []),
  tells: {
    short: (world) => ({ title: 'Your Cash Is Below $0', text: `You have ${world.loans.short.takeBackDays} days before the bank starts to take back aircraft.`, page: 'loans' }),
    taken: (world, save, note) => ({ title: `The Bank Took Back ${note.registration}`, text: 'Your cash was below $0 for too long. Its flights have stopped.', page: 'loans' }),
    closed: () => ({ title: 'Your Airline Has Closed', text: 'Its cash was below $0 for too long.', page: 'loans' }),
  },
};
