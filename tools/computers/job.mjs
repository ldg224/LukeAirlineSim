// The job that flies the computer airlines (sim/computers.js) and puts their cards online. Not part of the web page.
// It reads every player's card and the airlines' own state, computers/state, and changes only that and players/{account} of the airlines in data/computer-airlines.json. No player's card or airline is ever written.
// The state and all the cards go up in one write that is refused if another run got there first. So a run that stops half way has changed nothing, and the next one carries on from where the last finished one was.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const STATE = 'computers/state';
export async function openGame(folder) {
  const root = pathToFileURL(`${folder.replace(/[\\/]$/, '')}/`), from = (path) => import(new URL(path, root)), web = globalThis.fetch;
  // The game loads its data files as a web page does. Here they come from the folder.
  globalThis.fetch = async (path, options) => (/^https?:/.test(String(path)) ? web(path, options) : { ok: true, json: async () => JSON.parse(await readFile(new URL(path, root), 'utf8')) });
  try { const [store, squash, players, computers] = await Promise.all(['app/store.js', 'app/squash.js', 'sim/players.js', 'sim/computers.js'].map(from)), world = await store.loadWorld(); return { world: { ...world, version: world.settings.game.saveVersion }, online: await store.read('config/online.json'), ...squash, readCard: players.readCard, runComputers: computers.runComputers }; } finally { globalThis.fetch = web; }
}
const airlinesOn = (text) => { try { const { airlines } = JSON.parse(text); return Array.isArray(airlines) ? airlines.filter((x) => x && typeof x === 'object') : []; } catch { return []; } };

// store is { players(), get(path), commit(writes) }: see store.mjs. Gives what was done; write false only looks.
export async function run({ game, store, now = Date.now(), write = true, say = console.log }) {
  const { world } = game, accounts = new Set(world.computerAirlines.airlines.map((x) => x.account)), done = { players: 0, damaged: 0, flying: 0, aircraft: 0, cards: 0, late: false };
  // The state first: if another run finishes while the cards are read, this one is refused.
  const kept = await store.get(STATE), state = kept ? JSON.parse(await game.unsquash(kept.fields.data.bytesValue)) : null, docs = new Map((await store.players()).map((d) => [d.name, d])), cards = [];
  for (const [uid, d] of docs) { if (accounts.has(uid)) continue; for (const raw of airlinesOn(await game.unsquash(d.fields.data.bytesValue).catch(() => ''))) { const card = game.readCard(world, `${uid}-${raw.founded}`, raw); if (card) cards.push(card); else done.damaged += 1; } }
  // The same order whatever the store gives them in, so the same cards always give the same result.
  cards.sort((a, b) => (a.id < b.id ? -1 : 1)); done.players = cards.length;
  const next = game.runComputers(world, state, cards, now), writes = [];
  for (const { account, id, card } of next.cards) {
    const text = JSON.stringify({ airlines: card ? [card] : [] }); if (card && game.readCard(world, id, JSON.parse(text).airlines[0])?.planes.length !== card.planes.length) throw new Error('a card could not be read back');
    if (card) { done.flying += 1; done.aircraft += card.planes.length; } const had = docs.get(account); if (had ? await game.unsquash(had.fields.data.bytesValue).catch(() => '') === text : !card) continue;
    const data = await game.squash(text); if (data.length > world.players.sending.mostLetters) throw new Error('a card is too big'); writes.push({ path: `players/${account}`, data });
  }
  const data = await game.squash(JSON.stringify(next.state)); if (data.length > world.players.sending.mostLetters) throw new Error('the state is too big'); done.cards = writes.length;
  if (write && !(await store.commit([{ path: STATE, data, time: kept?.updateTime ?? null }, ...writes]))) { done.late = true; done.cards = 0; say('Another run got there first. Nothing was changed.'); return done; }
  say(`${write ? '' : 'Only looking. '}${done.players} real airlines${done.damaged ? `, ${done.damaged} unreadable` : ''}. ${done.flying} computer airlines with ${done.aircraft} aircraft, ${done.cards} cards ${write ? 'sent' : 'would be sent'}.`); return done;
}
