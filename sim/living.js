// The airlines that run themselves after The Great Reset: each has its own money, aircraft, routes and fares, and plays by the player's rules. What they have is kept in save.living, which only this part writes.
// An airline from before then has no save.living, and its world goes by sim/airlines.js alone.
import { airlinesIn } from './airlines.js';

export const isLiving = (save) => Boolean(save?.living);
// The world as it is on the day everything starts again. day is a whole day at the player's home.
export const newWorld = (day) => ({ day, began: day, airlines: {}, gone: [], awake: {}, moves: [], table: [] });

// The ids of the airlines flying now. Not every one is there at every moment.
export const airlinesNow = (world, save) => (isLiving(save) ? Object.keys(save.living.airlines) : airlinesIn(world).map((x) => x.id));
export const planesOf = (world, save, id) => save.living?.airlines[id]?.planes ?? [];

// What the airlines offer for one aircraft when a round closes: [{ airline, weekly }], never below its listed rent. day is the same for every aircraft of a round.
export const offersFrom = (world, save, listing, day) => [];
// Puts an aircraft an airline has won or had delivered into its fleet, and takes the deposit.
export function giveTo(world, save, id, aircraft, day) {}
// Who takes which of the first aircraft on one day of the first week: [{ airline, listing }]. The player always chooses first.
export const firstPicks = (world, save, day) => [];
