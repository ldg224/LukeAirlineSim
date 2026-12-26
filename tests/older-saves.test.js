// Saves written by earlier versions of the game, opened the way the game opens them: checked first, then what is new is filled in, then time moves on.
// When a change adds something to the save, its usable() must accept a save that doesn't have it yet. Keep a save from before a big change in tests/saves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { world } from './load.js';
import { bringForward, isUsableSave } from '../sim/airline.js';
import { advance } from '../sim/live.js';
import { DAY } from '../sim/clock.js';

const folder = new URL('./saves/', import.meta.url), read = (file) => JSON.parse(readFileSync(new URL(file, folder), 'utf8')), opens = (save) => isUsableSave(save, 1, world);
for (const file of readdirSync(folder)) test(`a save from an earlier version opens and carries on: ${file}`, () => {
  const old = read(file), blame = opens(old) ? [] : Object.keys(old).filter((key) => { const { [key]: _, ...rest } = old; return opens(rest); }); assert.ok(opens(old), `refused because of: ${blame.join(', ') || 'more than one part'}`);
  const now = bringForward(read(file), world); assert.equal(now.cash, old.cash); assert.equal(now.fleet.length, old.fleet.length); assert.ok(opens(JSON.parse(JSON.stringify(now))));
  const later = advance(now, now.advancedTo + 3 * DAY, world); assert.ok(Number.isFinite(later.cash) && later.flights.some((f) => f.landed)); assert.ok(opens(JSON.parse(JSON.stringify(later))));
});
