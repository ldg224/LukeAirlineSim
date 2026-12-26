// Groups of aircraft the player names. What this can plug into is listed at the top of sim/systems.js.
import { freeName } from '../cabin.js';

const DAY = 24 * 60 * 60 * 1000;
// The save keeps groups: [{ id, name, aircraft: [ids] }]. An aircraft is in one group or none.
export const subFleets = {
  data: ['sub-fleets'],
  fill: (world, save, mine) => ({ next: 1, groups: [], ...mine }),
  usable: (world, mine) => Number.isInteger(mine.next) && Array.isArray(mine.groups) && mine.groups.every((g) => Number.isInteger(g.id) && typeof g.name === 'string' && g.name.trim() !== '' && Array.isArray(g.aircraft) && g.aircraft.every(Number.isInteger)),
  changed: (world, save, what) => { if (what.kind === 'aircraft-left') for (const g of save.subFleets.groups) g.aircraft = g.aircraft.filter((id) => save.fleet.some((a) => a.id === id)); },
};
export const groupOf = (save, planeId) => save.subFleets.groups.find((g) => g.aircraft.includes(planeId)) ?? null;
const named = (world, mine, name, except) => freeName(name.trim().slice(0, world.subFleets.nameMax), mine.groups.filter((g) => g !== except).map((g) => g.name), world.subFleets.nameMax);

// For ctx.act('subFleets', ...). Every one changes only the groups, never an aircraft or its flights.
export function addGroup(world, mine, name) { if (!name.trim()) return { problem: { kind: 'name' } }; if (mine.groups.length >= world.subFleets.most) return { problem: { kind: 'most' } }; const group = { id: mine.next++, name: named(world, mine, name), aircraft: [] }; mine.groups.push(group); return group; }
export function renameGroup(world, mine, id, name) { const group = mine.groups.find((g) => g.id === id); if (!name.trim()) return { problem: { kind: 'name' } }; group.name = named(world, mine, name, group); return group; }
export function dropGroup(mine, id) { mine.groups = mine.groups.filter((g) => g.id !== id); }
export function moveTo(mine, planeId, id) { for (const g of mine.groups) { g.aircraft = g.aircraft.filter((x) => x !== planeId); if (g.id === id) g.aircraft.push(planeId); } }

// What some aircraft did together lately: flights that landed, how full they were and what they made.
export function resultsOf(world, save, planes, now) {
  const ids = new Set(planes.map((a) => a.id)), done = save.flights.filter((f) => ids.has(f.aircraft) && f.landed && f.landsAt > now - world.subFleets.resultDays * DAY), sum = (key) => done.reduce((n, f) => n + f[key], 0), seats = sum('seats');
  return { flights: done.length, full: seats ? sum('sold') / seats : null, profit: sum('profit') };
}
