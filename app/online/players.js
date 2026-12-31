// The other players: sends the player's own card when something on it changes, and looks for everyone else's (sim/players.js says what is on one). Only with accounts on.
// saves() gives every airline of the player, met(cards) is told whenever others' cards have come, lostGates which gates turned out to be somebody else's, and all are main.js's. A look or a card that fails is tried again later: the game goes on without it.
import { cardOf, idFor, readCard } from '../../sim/players.js';
import { worldFor } from '../../sim/faces.js';
import { hasStopped } from '../../sim/range.js';
import { DAY, MINUTE } from '../../sim/clock.js';
import { makeClaims } from './claims.js';
import { makeNames } from './names.js';
import { makeGates } from './gates.js';

export function makePlayers({ world, cloud, now, saves, met, lostGates, cardArt = (save, card) => card }) {
  const rules = world.players.sending, uid = () => cloud.account()?.uid, all = new Map(), claims = makeClaims({ world, cloud, now }), names = makeNames({ cloud, now, keptMs: rules.namesKeptMs }), gates = makeGates({ cloud, now, keptMs: rules.namesKeptMs }); let called = '', rented = null, checked = 0, lookedAt = -Infinity, wholeAt = 0, since = null, looked = false, last = { text: '', plain: '', news: '', at: 0 }, timer, busy = Promise.resolve();
  const inTurn = (job) => { const next = busy.then(job); busy = next.catch(() => {}); return next; }, quiet = (error) => { if (!error.kind) console.error(error); };
  const airlinesOf = (text) => { try { const { airlines } = JSON.parse(text); return Array.isArray(airlines) ? airlines.slice(0, world.sisters.most).filter((x) => x && typeof x === 'object') : []; } catch { return []; } };
  // Each card is read once, when it comes. Two sent together may be seen in either order, so a look goes a little further back than the newest one it has.
  const take = ({ player, at, text }) => { if (all.get(player)?.at === at) return; all.set(player, { at, cards: airlinesOf(text).map((raw) => readCard(world, `${player}-${raw.founded}`, raw)).filter(Boolean) }); if (!since || at > since) since = at; };
  const mine = () => all.get(uid())?.cards ?? [], sentOf = (id) => Object.fromEntries((mine().find((c) => c.id === id)?.rounds ?? []).map((r) => [`${r.season}.${r.round}`, r.at]));
  // What its results said when they first went up. They stay as they were then, on the card and on the player's own ladder, so that everybody's is the same.
  const toldOf = (id) => Object.fromEntries((mine().find((c) => c.id === id)?.rounds ?? []).map(({ season, round, people, values }) => [`${season}.${round}`, { people, values }]));
  // What one of the player's airlines should know: others' cards, and the player's own others.
  function forSave(save) { const id = idFor(uid(), save), others = [...all].filter(([player]) => player !== uid()).flatMap(([, x]) => x.cards); return { others, me: { id, sent: sentOf(id), told: toldOf(id), kin: mine().filter((c) => c.id !== id), taken: claims.others(id), stamp: `${[...all].map(([player, { at }]) => `${player}${at}`).sort().join(' ')} ${Math.floor(save.advancedTo / DAY)} ${claims.stamp(id)}${hasStopped(world, save.living?.day) ? ' far' : ''}` } }; }
  // One that fails doesn't stop the other.
  const lookAtClaims = async (whole) => { checked = now(); try { await claims.look(whole); } catch (error) { quiet(error); } };
  // met is told every time: a new day changes the Used Market though nobody sent anything, and it does nothing when all is as it was.
  // Nothing says when a card is taken down, so now and then all of them are looked at again.
  const look = () => inTurn(async () => {
    const at = now(), whole = !looked || at - wholeAt >= rules.everyoneMs, from = whole || !since ? null : new Date(Date.parse(since) - rules.claimsAgainMinutes * MINUTE).toISOString(); lookedAt = -Infinity;
    const [found] = await Promise.all([cloud.cards(from, rules.mostPlayers), lookAtClaims(looked && whole)]); if (whole) { const there = new Set(found.map((x) => x.player)); for (const player of [...all.keys()]) if (!there.has(player)) all.delete(player); wholeAt = at; }
    for (const x of found) take(x); looked = true; lookedAt = at; await met();
  }).catch(quiet);

  // What only creeps along isn't worth a card of its own. Flights that are late, cancelled or out of the ordinary are worth one, but not each time.
  const plain = (airlines) => JSON.stringify(airlines.map(({ planes, freight = [], week, routes, quality, onTime, awake, ...x }) => ({ ...x, planes: [...planes, ...freight].map(({ hours, cycles, engines, at, off, extra, ...p }) => p), routes: Object.entries(routes).map(([id, { filled, ...r }]) => [id, r]) })));
  const flightNews = (airlines) => JSON.stringify(airlines.map((x) => [...x.planes, ...(x.freight ?? [])].map(({ off, extra }) => [off, extra])));
  // The names and codes of the player's airlines are written down as theirs. Only when one has changed.
  const settleNames = async (list) => { const now_ = list.map((save) => ({ airline: save.airline, by: idFor(uid(), save) })), text = JSON.stringify(now_.map(({ airline: { name, iata, icao }, by }) => [name, iata, icao, by])); if (!list.length || text === called) return; try { await names.settle(now_); if (!names.waits()) called = text; } catch (error) { quiet(error); } };
  // The same for the gates they rent.
  const settleGates = async (list) => { const all = list.map((save) => ({ by: idFor(uid(), save), list: save.gates?.list ?? [] })), text = JSON.stringify(all.map((x) => x.list.map(({ at, gate }) => [at, gate]))); if (!list.length || text === rented) return; try { const lost = await gates.settle(all); if (lost.length) lostGates(lost); else if (!gates.waits()) rented = text; } catch (error) { quiet(error); } };
  // Flight news that has to wait goes by itself, even if nothing else happens by then.
  let later; const again = (ms) => { clearTimeout(later); later = setTimeout(send, ms); };
  const send = () => inTurn(async () => {
    // Without having seen the last one, nobody could tell when its rounds went up.
    if (!looked) { again(rules.everyMs); return; } const at = now(), list = await saves(); await settleNames(list); await settleGates(list); const airlines = await Promise.all(list.map(async (save) => { const card = await cardArt(save, cardOf(worldFor(world, save), save, at), save.living?.day), known = sentOf(idFor(uid(), save)), told = toldOf(idFor(uid(), save)); return { ...card, rounds: card.rounds.map((r) => ({ ...r, ...told[`${r.season}.${r.round}`] })), sent: Object.fromEntries(card.rounds.map((r) => { const key = `${r.season}.${r.round}`; return [key, known[key] ?? at]; })) }; }));
    const text = JSON.stringify({ airlines }), short = plain(airlines), news = flightNews(airlines), wait = short !== last.plain ? 0 : last.at + (news !== last.news ? rules.flightsMs : rules.hourlyMs) - at; if (text === last.text) return; if (wait > 0) { if (news !== last.news) again(wait); return; }
    await cloud.sendCard(uid(), text, rules.mostLetters); last = { text, plain: short, news, at }; all.set(uid(), { at: String(at), cards: airlines.map((raw) => readCard(world, `${uid()}-${raw.founded}`, raw)).filter(Boolean) }); await met();
  }).catch((error) => { quiet(error); if (error.kind !== 'changed') again(rules.everyMs); });
  // Every so often, sooner after one that failed, and at once when the player comes back to the game or is online again.
  const lookIfDue = () => { if (!document.hidden && now() - lookedAt >= rules.lookMs) return look(); }, lookOn = () => setTimeout(async () => { await lookIfDue(); lookOn(); }, lookedAt === -Infinity ? rules.everyMs : rules.lookMs);
  lookOn(); document.addEventListener('visibilitychange', lookIfDue); globalThis.addEventListener?.('online', lookIfDue);
  return {
    look, forSave,
    // The Used Market, as it is this moment: asked for when somebody opens it, but not again straight after.
    freshMarket: () => inTurn(async () => { if (now() - checked > rules.marketMs) await lookAtClaims(); await met(); }).catch(quiet),
    // One used aircraft for one of the player's airlines, before it is paid for. Gives false when somebody else was first. Throws when nobody can tell.
    takeUsed: (save, x) => inTurn(async () => { const mine = await claims.take(x, idFor(uid(), save)); if (!mine) await met(); return mine; }), giveBack: (x) => inTurn(() => claims.giveBack(x)).catch(quiet), everyone: () => [...all.values()].flatMap((x) => x.cards),
    // One airport gate, in the same way. When somebody else has it, their card is looked for at once.
    takeGate: async (save, x) => { const mine = await inTurn(() => gates.take(x, idFor(uid(), save))); if (!mine) await look(); return mine; }, giveGate: (x) => inTurn(() => gates.giveBack(x)).catch(quiet), idOf: (save) => idFor(uid(), save),
    // A name and codes for an airline that starts, or changes them. Gives which of them another player has: ['iata'].
    takeNames: (airline, foundedAt) => inTurn(() => names.take(airline, `${uid()}-${foundedAt}`)),
    // The player has closed their last airline: its card, names and gates go. isEmpty says whether the account really has none, so nothing goes because an airline couldn't be opened.
    closed: (isEmpty) => inTurn(async () => { if (!await isEmpty()) return; if (all.has(uid())) { await cloud.removeCard(uid()); all.delete(uid()); } await names.settle([]); await gates.settle([]); called = ''; rented = null; }).catch(quiet),
    // Something may have changed. Soon after, and never too often.
    changed() { if (timer) return; timer = setTimeout(() => { timer = null; send(); }, Math.max(rules.afterMs, last.at + rules.everyMs - now())); },
  };
}
