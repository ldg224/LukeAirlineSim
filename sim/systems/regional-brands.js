// The airline's regional brands, as the player sets them. What they do is in sim/regional-brands.js. What this can plug into is listed at the top of sim/systems.js.
// save.regionalBrands is { next, list, flights, plain, aircraft }. list is [{ id, name, livery, logo }], with livery one of the airline's own or null. flights is { contract: brand id } for flights under contracts, whichever side this airline is on, plain the contracts whose flights keep this airline's own name though the one that flies them has a brand for them, and aircraft { aircraft id: brand id } for its own.
import { bare } from '../airline.js';
import { airlinesIn } from '../airlines.js';
import { contractsOf } from '../contract-flights.js';
import { isLogo } from './company.js';
import { liveryOf, wear } from './brand.js';

const has = (mine, id) => mine.list.some((b) => b.id === id), whole = Number.isInteger, problem = (kind) => ({ problem: { kind } }), without = (all, id) => Object.fromEntries(Object.entries(all).filter(([, x]) => x !== id));
export const regionalBrands = {
  data: ['regional-brands'],
  fill: (world, save, mine) => (mine || world.agreements.on ? { next: 1, list: [], flights: {}, plain: [], aircraft: {}, ...mine } : undefined),
  usable: (world, mine) => whole(mine.next) && Array.isArray(mine.list) && mine.list.length <= world.regionalBrands.most && mine.list.every((b) => whole(b.id) && typeof b.name === 'string' && b.name.trim() !== '' && b.name.length <= world.founding.name.max && (b.livery === null || whole(b.livery)) && (b.logo === undefined || isLogo(world, b.logo))) && (mine.plain === undefined || (Array.isArray(mine.plain) && mine.plain.every((x) => typeof x === 'string'))) && [mine.flights, mine.aircraft].every((x) => x && typeof x === 'object' && Object.values(x).every((id) => has(mine, id))),
  changed(world, save, { kind, aircraft }) { if (kind === 'aircraft-left' && save.regionalBrands) delete save.regionalBrands.aircraft[aircraft.id]; },
};

// Why a brand can't have a name, or null. It is never the name of an airline, or of another brand the game knows of.
function nameProblem(world, save, mine, name, own) {
  const { min, max } = world.founding.name; if (name.length < min || name.length > max || !bare(name)) return problem('name');
  const others = [save.airline, ...airlinesIn(world), ...mine.list.filter((b) => b !== own), ...Object.values(save.living?.airlines ?? {}).flatMap((x) => x.brands ?? [])]; return others.some((x) => bare(x.name) === bare(name)) ? problem('taken') : null;
}
// For ctx.act('regionalBrands', ...). all is the whole save.
export function addBrand(world, mine, all, text) { const name = text.trim(); if (mine.list.length >= world.regionalBrands.most) return problem('most'); const wrong = nameProblem(world, all, mine, name); if (wrong) return wrong; const id = mine.next++; mine.list = [...mine.list, { id, name, livery: null }]; return { id }; }
export function nameBrand(world, mine, all, id, text) { const own = mine.list.find((b) => b.id === id), name = text.trim(), wrong = nameProblem(world, all, mine, name, own); if (wrong) return wrong; own.name = name; return {}; }
export function setBrandLogo(world, mine, id, logo) { const own = mine.list.find((b) => b.id === id); if (logo && !isLogo(world, logo)) return problem('picture'); if (logo) own.logo = logo; else delete own.logo; return {}; }
// An aircraft that wears a brand's livery goes back to what the fleet wears. One the player has painted otherwise since keeps that.
const unpaint = (all, plane, livery) => { if (livery !== null && all.brand.own[plane] === livery) delete all.brand.own[plane]; };
// Its own aircraft are painted in it at once.
export function setBrandLivery(mine, all, id, livery) { const own = mine.list.find((b) => b.id === id); for (const [plane, brand] of Object.entries(mine.aircraft)) if (brand === id) { unpaint(all, plane, own.livery); if (livery !== null) wear(all.brand, livery, Number(plane)); } own.livery = livery; return {}; }
// Puts one of the airline's own aircraft in a brand, or in none with null.
export function putAircraft(mine, all, plane, id) {
  if (!all.fleet.some((a) => a.id === plane)) return problem('gone'); const was = mine.list.find((b) => b.id === mine.aircraft[plane]), next = mine.list.find((b) => b.id === id); if (was) { unpaint(all, plane, was.livery); delete mine.aircraft[plane]; }
  if (next) { mine.aircraft[plane] = id; if (liveryOf(all, plane)?.id !== next.livery && all.brand.liveries.some((l) => l.id === next.livery)) wear(all.brand, next.livery, plane); } return {};
}
// Puts the flights of one contract in a brand, or in none with null. Either side of it can.
export function putFlights(world, mine, all, ref, id) { const here = contractsOf(world, all).map((c) => c.ref); if (!here.includes(ref)) return problem('gone'); mine.flights = Object.fromEntries(Object.entries(mine.flights).filter(([x]) => x !== ref && here.includes(x))); if (id !== null) mine.flights[ref] = id; return {}; }
// Whether the flights of a contract that others fly for this airline take the brand those others made, or keep this airline's own name.
export function takeBrand(world, mine, all, ref, take) { const here = contractsOf(world, all).filter((c) => !c.flies).map((c) => c.ref); if (!here.includes(ref)) return problem('gone'); mine.plain = [...mine.plain.filter((x) => x !== ref && here.includes(x)), ...(take ? [] : [ref])]; return {}; }
// Everything in it goes on as before, under the airline's own name.
export function dropBrand(mine, all, id) { setBrandLivery(mine, all, id, null); mine.list = mine.list.filter((b) => b.id !== id); mine.flights = without(mine.flights, id); mine.aircraft = without(mine.aircraft, id); }
