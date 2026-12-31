import { readFileSync, readdirSync } from 'node:fs';
const root = new URL('../', import.meta.url);
export const text = (path) => readFileSync(new URL(path, root), 'utf8');
export const json = (path) => JSON.parse(text(path));
export const files = (dir, ending) => readdirSync(new URL(dir, root), { recursive: true }).map((f) => dir + String(f).replaceAll('\\', '/')).filter((f) => f.endsWith(ending));
// Everything a save is checked against, as it was before The Great Reset. Most rules are the same after it, and quicker to test without 44 airlines running themselves, or real players (tests/players.test.js). The tests of the new world switch it on for themselves. Nobody has started again either: tests/fresh-start.test.js looks at that.
const camel = (name) => name.replace(/-(.)/g, (_, letter) => letter.toUpperCase());
const data = Object.fromEntries(files('data/', '.json').filter((f) => !f.includes('sources/')).map((f) => { const name = f.slice('data/'.length, -'.json'.length); return [camel(name), json(f)]; }));
export const world = { ...data, living: { ...data.living, on: false }, players: { ...data.players, on: false, since: null } };
