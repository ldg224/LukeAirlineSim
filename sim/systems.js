// Where each part of the airline plugs into the shared rules, so making one never means changing them. A part is one file in sim/systems/, and the save
// keeps what it needs under the same name: marketing is sim/systems/marketing.js and save.marketing. Leave out anything a part doesn't need.
//
//   data      names of its data files, loaded when the game starts: ['campaigns'] arrives as world.campaigns.
//   fill      (world, save, mine) => its part of the save. mine is undefined for a new airline and for a save from before the part existed, which must
//             go on making the same money. Called every time a save is opened, so new fields can be filled in here.
//   usable    (world, mine, save) => true if its part of a save or backup is sound.
//   daily     (world, save, at, out) => what changes with time. Midnight at home, also while the game is closed. out.day counts whole days since founding.
//   bills     (world, save, at, day) => [{ bill, amount }] due at one midnight. The same list pays them and shows what is coming up.
//   left      (world, save, flight, out), landed (the same): as each flight leaves and lands, in time order.
//   changed   (world, save, what, out): what.kind is aircraft-joined, aircraft-left, week-started, week-stopped, route-opened, route-closed or cancelled.
//   sway      (world, save, { from, to, day, at, craft }) => { pay, times }: dollars more a passenger would pay, and how many times likelier they are to choose us.
//   market    (world, save, market, { from, to, at, day, normal }) => the route's market, changed. When normal is true, leave out anything that only happens on some dates. Asked for often, so remember what is slow to work out.
//             A part that brings people of its own gives feeds, such as 1.02 for two in a hundred more. They are added once every part has had its say.
//   fare      (world, save, route, from, day, fare) => the fare for one day.
//   earns     (world, save, flight, sold) => { freight: 900 }, and costs (the same) => { crew: 700 }: money for one flight, both above zero.
//   replaces  names of money the shared rules only estimate, and this part really works out: ['freight'].
//   holds     (world, save, plane, flight) => null, { until, why } if the aircraft isn't free yet, or { cancel: why }. why is shown to the player: 'No Pilots'.
//   grounded  (world, save, plane, { from, leavesAt, landsAt }) => true if this flight of the week should never go on sale, such as one inside a long check. Fix its dates before flights go on sale.
//   standIn   (world, save, flight, why, out) => the id of an aircraft that flies it instead, just before a flight would be cancelled.
//   problems  (world, save, { aircraft, legs }, now) => [{ title, text }] that stop a week from starting. swapFree: true lets two aircraft swap weeks all the same.
//   notices   (world, save, now) => [{ title, text, page }] the player should fix.
//   owns      (world, save, now) => [{ bill, cost, at, kind, name, aircraft }] for everything bought that can be sold again. bill is what it was paid as, kind is how it loses value in data/accounts.json. When it is sold,
//             give out.receive the details { cost, boughtAt } so the accounts know what was made on it.
//   copy      (mine) => its part of the save, for a part that copies it itself, just before it changes anything in it.
//   tells     { kind: (world, save, note, fmt) => ({ title, text, page }) }: the words for each message it sends with out.tell(kind, details).
//
// save is a working copy: change it freely inside daily, left, landed and changed, and nowhere else. Never use a clock or Math.random: use the time given and
// chance(`${save.seed}:...`), so the same save always gives the same result. What passengers feel is read when flights go on sale, so say out.resell(...) after changing it.
//
// out: pay(bill, amount, details), receive(bill, amount, details), canPay(amount), tell(kind, details), resell(...routes) or resell() for every route,
//   fly(aircraft, to, earliest) for an empty flight, at and day. bill is an id in data/bills.json, where its name is.
// A page changes something with ctx.act('marketing', (mine, save, out) => { ... }). Return { problem } to change nothing.
import { company } from './systems/company.js';
import { brand } from './systems/brand.js';
import { orders } from './systems/orders.js';
import { auctions } from './systems/auctions.js';
import { subFleets } from './systems/sub-fleets.js';
import { regionalBrands } from './systems/regional-brands.js';
import { seats } from './systems/seats.js';
import { maintenance } from './systems/maintenance.js';
import { personnel } from './systems/personnel.js';
import { gates } from './systems/gates.js';
import { slots } from './systems/slots.js';
import { loans } from './systems/loans.js';
import { lounges } from './systems/lounges.js';
import { marketing } from './systems/marketing.js';
import { rewards } from './systems/rewards.js';
import { cargo } from './systems/cargo.js';
import { pricing } from './systems/pricing.js';
import { partnerships } from './systems/partnerships.js';
import { agreements } from './systems/agreements.js';
import { deals } from './systems/deals.js';
import { codeshares } from './systems/codeshares.js';
import { alliance } from './systems/alliance.js';
import { ratings } from './systems/ratings.js';
import { rivals } from './systems/rivals.js';
import { living } from './systems/living.js';
import { sisters } from './systems/sisters.js';
import { market } from './systems/market.js';
import { greatReset } from './systems/great-reset.js';
import { ladder } from './systems/ladder.js';
import { news } from './systems/news.js';
import { inbox } from './systems/inbox.js';
import { history } from './systems/history.js';

// In the order they are asked. The ones that only report what happened come last.
let list; const asked = new Map();
export const systems = () => (list ??= Object.entries({ company, brand, orders, auctions, subFleets, seats, maintenance, personnel, gates, slots, loans, lounges, marketing, rewards, cargo, pricing, partnerships, agreements, deals, regionalBrands, alliance, codeshares, ratings, rivals, living, sisters, market, greatReset, ladder, news, inbox, history }));
export function having(hook) { if (!asked.has(hook)) asked.set(hook, systems().filter(([, s]) => s[hook])); return asked.get(hook); }

export const dataNames = () => having('data').flatMap(([, s]) => s.data);
export function fillAll(world, save) { for (const [id, s] of having('fill')) { const mine = s.fill(world, save, save[id]); if (mine !== undefined) save[id] = mine; } return save; }
export const allUsable = (world, save) => having('usable').every(([id, s]) => save[id] === undefined || s.usable(world, save[id], save));

export const isEstimated = (kind) => !having('replaces').some(([, s]) => s.replaces.includes(kind));
// Money from every part for one flight, added up by its name.
export function moneyFrom(hook, world, save, flight, sold) {
  const all = {};
  for (const [, s] of having(hook)) for (const [kind, amount] of Object.entries(s[hook](world, save, flight, sold) ?? {})) all[kind] = (all[kind] ?? 0) + amount;
  return all;
}
export function swayOf(world, save, flight) {
  let pay = 0, times = 1;
  for (const [, s] of having('sway')) { const more = s.sway(world, save, flight); pay += more?.pay ?? 0; times *= more?.times ?? 1; }
  return { pay, times };
}
// The same, one part at a time: [{ id, pay, times }], for showing why people choose a flight.
export const swaysOf = (world, save, flight) => having('sway').map(([id, s]) => ({ id, pay: 0, times: 1, ...s.sway(world, save, flight) }));
export function marketWith(world, save, market, flight) { const { feeds, ...all } = having('market').reduce((m, [, s]) => s.market(world, save, m, flight) ?? m, market); return feeds === undefined ? all : { ...all, peopleAWeek: all.peopleAWeek * feeds }; }
export const fareWith = (world, save, route, from, day, fare) => having('fare').reduce((f, [, s]) => s.fare(world, save, route, from, day, f) ?? f, fare);
export const isGrounded = (world, save, plane, flight) => having('grounded').some(([, s]) => s.grounded(world, save, plane, flight));
// The first reason to cancel, or the latest time the aircraft is free.
export function holdOn(world, save, plane, flight) {
  let held = null;
  for (const [, s] of having('holds')) { const x = s.holds(world, save, plane, flight); if (x?.cancel) return x; if (x && x.until > (held?.until ?? 0)) held = x; }
  return held;
}
const everyone = (hook) => (world, save, ...rest) => having(hook).flatMap(([id, s]) => (s[hook](world, save, ...rest) ?? []).map((x) => ({ ...x, system: id })));
export const problemsWith = everyone('problems'), noticesFrom = everyone('notices'), billsOn = everyone('bills'), ownedBy = everyone('owns');
export const wordsFor = (world, save, note, fmt) => systems().find(([id]) => id === note.system)?.[1].tells?.[note.kind]?.(world, save, note, fmt) ?? null;
