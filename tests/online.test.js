import test from 'node:test';
import assert from 'node:assert/strict';
import { json, text as fileText } from './load.js';
import { squash, unsquash } from '../app/squash.js';
import { CloudError, makeCloud } from '../app/online/cloud.js';
import { makeBundle, makeHolder } from '../app/online/bundle.js';
import { cut } from '../app/online/pieces.js';
import { decide, freshNote, isWaiting, makeSync } from '../app/online/sync.js';

const rules = { ...json('config/online.json'), project: 'p', key: 'k' };
// An online store that behaves like the real one: a save goes in only if it replaces the copy it says it does.
function fakeCloud() {
  let kept = null, clock = 0; const check = (head) => { if ((head?.time ?? null) !== (kept?.head.time ?? null)) throw new CloudError('changed', ''); };
  const cloud = { down: false, loseAnswer: false, sends: 0, get kept() { return kept; },
    async head() { if (cloud.down) throw new CloudError('offline', ''); return kept && kept.head; },
    async load() { if (cloud.down) throw new CloudError('offline', ''); return kept; },
    async save(uid, { text, at, stamp, root }, head) { if (cloud.down) throw new CloudError('offline', ''); check(head); cloud.sends++; kept = { text, head: { time: `t${++clock}`, at, stamp, root, parts: 1 } }; if (cloud.loseAnswer) { cloud.loseAnswer = false; throw new CloudError('offline', ''); } return { time: kept.head.time, parts: 1 }; },
    async remove(uid, head) { check(head); kept = null; return null; } };
  return cloud;
}
function device(cloud, { usable = () => true } = {}) {
  const box = new Map(), d = { box, clock: 0, newer: [], lost: [] }; let stamps = 0;
  d.sync = makeSync({ cloud, uid: 'me', rules, airlines: { has: () => box.has('save'), text: async () => box.get('save') ?? null, place: (t) => { if (t === null) box.delete('save'); else box.set('save', t); } }, read: (k) => box.get(k) ?? null, write: (k, v) => { if (v === null) box.delete(k); else box.set(k, v); return true; }, now: () => d.clock, usable, newer: (t) => d.newer.push(t), lost: (there) => d.lost.push(there), makeStamp: () => `${d.id ??= ++devices}-${++stamps}` });
  d.play = (text) => { box.set('save', text); d.clock++; d.sync.changed(false); }; d.fly = (text) => { box.set('save', text); d.sync.changed(true); }; d.has = () => box.get('save') ?? null;
  return d;
}
let devices = 0;
test('a save comes back exactly as it was after being squashed', async () => { const s = JSON.stringify({ name: 'Müller “Air” 🛫', list: Array.from({ length: 5000 }, (_, i) => i) }); assert.equal(await unsquash(await squash(s)), s); });

test('what to do, given what the account has', () => {
  const n = { ...freshNote('me'), base: 't1', root: 'r1' }, waiting = { ...n, changes: 1 }, same = { time: 't1', root: 'r1' }, flown = { time: 't2', root: 'r1' }, other = { time: 't2', root: 'r2' };
  assert.equal(decide(true, same, n), 'nothing'); assert.equal(decide(true, same, waiting), 'send'); assert.equal(decide(false, same, n), 'fetch'); assert.equal(decide(false, same, waiting), 'send');
  assert.equal(decide(true, flown, n), 'same'); assert.equal(decide(true, flown, waiting), 'send'); assert.equal(decide(false, flown, freshNote('me')), 'fetch');
  // Whatever another device has saved is right, even over a change made here.
  for (const here of [true, false]) for (const mine of [n, waiting]) { assert.equal(decide(here, other, mine), 'fetch'); assert.equal(decide(here, null, mine), 'fetch'); }
  assert.equal(decide(false, null, freshNote('me')), 'nothing');
});
test('an airline goes from one device to another and back', async () => {
  const cloud = fakeCloud(), pc = device(cloud), phone = device(cloud);
  pc.play('one'); await pc.sync.settle(); await phone.sync.settle(); assert.equal(phone.has(), 'one');
  phone.play('two'); await phone.sync.settle(); pc.fly('one, flown on'); await pc.sync.settle(); assert.equal(pc.has(), 'two'); assert.deepEqual(pc.newer, ['two']);
});
test('when two devices both change it, the first one saved is kept, and the other is told', async () => {
  const cloud = fakeCloud(), pc = device(cloud), phone = device(cloud); pc.play('start'); await pc.sync.settle(); await phone.sync.settle();
  phone.play('phone'); pc.play('pc'); await pc.sync.settle(); await phone.sync.settle(); assert.equal(cloud.kept.text, 'pc'); assert.equal(phone.has(), 'pc'); assert.deepEqual(phone.lost, [true]); assert.deepEqual(pc.lost, []); assert.ok(!isWaiting(phone.sync.note()));
  phone.play('phone again'); await phone.sync.settle(); assert.equal(cloud.kept.text, 'phone again'); assert.deepEqual(phone.lost, [true]);
});
test('with no connection a change waits, says so, and goes up when it is back', async () => {
  const cloud = fakeCloud(), pc = device(cloud); cloud.down = true; pc.play('one'); await assert.rejects(pc.sync.settle(), { kind: 'offline' }); assert.ok(isWaiting(pc.sync.note()));
  cloud.down = false; await pc.sync.settle(); assert.equal(cloud.kept.text, 'one'); assert.ok(!isWaiting(pc.sync.note()));
});
test('a save whose answer was lost is not mistaken for another device', async () => {
  const cloud = fakeCloud(), pc = device(cloud); pc.play('one'); cloud.loseAnswer = true; await assert.rejects(pc.sync.settle()); await pc.sync.settle(); assert.equal(cloud.sends, 1); assert.ok(!isWaiting(pc.sync.note()));
  pc.play('two'); cloud.loseAnswer = true; await assert.rejects(pc.sync.settle()); pc.play('three'); await pc.sync.settle(); assert.equal(cloud.kept.text, 'three'); assert.deepEqual(pc.lost, []);
});
test('a change made while saving still goes up', async () => {
  const cloud = fakeCloud(), pc = device(cloud), save = cloud.save; pc.play('one'); cloud.save = async (...a) => { const t = await save(...a); if (a[1].text === 'one') pc.play('two'); return t; };
  await pc.sync.settle(); assert.ok(isWaiting(pc.sync.note())); await pc.sync.settle(); assert.equal(cloud.kept.text, 'two');
});
test('an airline removed while it is being saved goes from the account too, and a slow old save never lands on a newer one', async () => {
  const cloud = fakeCloud(), pc = device(cloud), save = cloud.save; pc.play('one'); cloud.save = async (...a) => { const done = await save(...a); pc.box.delete('save'); pc.sync.changed(false); return done; }; await pc.sync.settle(); assert.ok(isWaiting(pc.sync.note())); cloud.save = save; await pc.sync.settle(); assert.equal(cloud.kept, null); assert.ok(!isWaiting(pc.sync.note())); assert.deepEqual(pc.lost, []);
  // The PC's save is held up on the way until the phone has saved: it is refused, and the PC says so.
  const phone = device(cloud); pc.play('two'); await pc.sync.settle(); await phone.sync.settle(); let letGo; cloud.save = async (...a) => { cloud.save = save; await new Promise((go) => { letGo = go; }); return save(...a); };
  pc.play('old'); const slow = pc.sync.settle(); while (!letGo) await new Promise(setImmediate); phone.play('new'); await phone.sync.settle(); letGo(); await slow; assert.equal(cloud.kept.text, 'new'); assert.equal(pc.has(), 'new'); assert.deepEqual(pc.lost, [true]);
});
test('a change made while a newer copy is on its way is told about, never dropped in silence', async () => {
  const cloud = fakeCloud(), pc = device(cloud), phone = device(cloud), load = cloud.load; pc.play('one'); await pc.sync.settle(); await phone.sync.settle(); pc.play('two'); await pc.sync.settle();
  let once = true; cloud.load = async () => { const got = await load(); if (once) { once = false; phone.play('mine'); } return got; }; await phone.sync.settle(); assert.deepEqual(phone.lost, [true]); assert.equal(phone.has(), 'two'); assert.equal(cloud.kept.text, 'two');
});
test('starting again removes the online copy, but not one played since on another device', async () => {
  const cloud = fakeCloud(), pc = device(cloud), phone = device(cloud); pc.play('one'); await pc.sync.settle(); await phone.sync.settle();
  pc.box.delete('save'); pc.sync.changed(false); await pc.sync.settle(); assert.equal(cloud.kept, null);
  pc.play('new'); await pc.sync.settle(); assert.equal(cloud.kept.text, 'new');
  const late = device(cloud); await late.sync.settle(); pc.play('newer'); await pc.sync.settle(); late.box.delete('save'); late.sync.changed(false); await late.sync.settle(); assert.equal(late.has(), 'newer'); assert.deepEqual(late.lost, [true]);
});
test('an airline removed on another device goes from here too, and says so', async () => {
  const cloud = fakeCloud(), pc = device(cloud), phone = device(cloud); pc.play('one'); await pc.sync.settle(); await phone.sync.settle();
  pc.box.delete('save'); pc.sync.changed(false); await pc.sync.settle(); await phone.sync.settle(); assert.equal(phone.has(), null); assert.deepEqual(phone.lost, [false]); assert.equal(cloud.kept, null); assert.deepEqual(pc.lost, []);
});
test('a copy this version can’t read is never written over', async () => {
  const cloud = fakeCloud(), pc = device(cloud), old = device(cloud, { usable: () => false }); pc.play('from the future'); await pc.sync.settle(); await assert.rejects(old.sync.settle(), { kind: 'unreadable' }); assert.equal(old.has(), null); assert.equal(cloud.kept.text, 'from the future');
});

// The connection itself, against a stand-in for Firebase that keeps documents the way Firestore does.
function fakeFirebase() {
  const docs = new Map(), log = [], fire = { docs, log, asked: 0, wrote: 0 }; let clock = 0; const answer = (status, body) => ({ ok: status < 400, status, json: async () => body });
  return Object.assign(fire, { async fetch(url, { body }) {
    const what = url.split(':').at(-1).split('?')[0]; log.push(what);
    if (url.startsWith(rules.addresses.tokens)) return answer(200, { id_token: 'id2', refresh_token: 'r1', expires_in: '3600' });
    const sent = JSON.parse(body);
    if (what === 'signInWithPassword') return sent.password === 'rightpass' ? answer(200, { localId: 'me', email: sent.email, idToken: 'id1', refreshToken: 'r1', expiresIn: '3600' }) : answer(400, { error: { code: 400, message: 'INVALID_LOGIN_CREDENTIALS' } });
    if (what === 'signUp') return sent.email === 'taken@example.com' ? answer(400, { error: { code: 400, message: 'EMAIL_EXISTS' } }) : answer(200, { localId: 'fresh', email: sent.email, idToken: 'id1', refreshToken: 'r1', expiresIn: '3600' });
    if (what === 'runQuery') return answer(200, [{ readTime: 'now' }]);
    if (what === 'batchGet') fire.asked += sent.documents.length;
    if (what === 'batchGet') return answer(200, sent.documents.map((name) => (docs.has(name) ? { found: docs.get(name) } : { missing: name })));
    if (what === 'commit') {
      for (const w of sent.writes) if (w.currentDocument) { const had = docs.get(w.update?.name ?? w.delete); if (w.currentDocument.exists === false ? had : had?.updateTime !== w.currentDocument.updateTime) return answer(400, { error: { code: 400, status: 'FAILED_PRECONDITION', message: 'no' } }); }
      const updateTime = `t${++clock}`; fire.wrote += sent.writes.length; for (const w of sent.writes) if (w.delete) docs.delete(w.delete); else docs.set(w.update.name, { ...w.update, updateTime }); return answer(200, { writeResults: sent.writes.map(() => ({ updateTime })), commitTime: updateTime });
    }
    return answer(200, {});
  } });
}
// Rows like a real airline's flights, so many that they take up lots of pieces.
const rowsOf = (n, from = 0) => Array.from({ length: n }, (_, i) => [0, `${from + i}`, 'MEL-HBA', ((from + i) * 7919) % 100003, `QF${((from + i) * 104729) % 9973}`]), textOf = (rows, end = 'x') => JSON.stringify({ rows, end });
test('an airline is cut into pieces that join back exactly, and a change near the front leaves the rest as they were', () => {
  const rows = rowsOf(20000), text = textOf(rows), all = cut(text, rules.pieces); assert.equal(all.join(''), text); assert.ok(all.length > 15, `${all.length}`); assert.ok(all.every((x) => x.length <= rules.pieces.most + 1));
  const had = new Set(all), fresh = cut(textOf([...rows.slice(3, 500), [9, 'new'], ...rows.slice(500)]), rules.pieces).filter((x) => !had.has(x)); assert.ok(fresh.length <= 5, `${fresh.length} new pieces`);
  // Nothing to cut at, and signs that are two letters long inside, in every position.
  for (const shift of ['', 'a', 'ab']) { const odd = shift + '✈️🛫'.repeat(400), bits = cut(odd, { ...rules.pieces, least: 5, window: 1, most: 7 }); assert.equal(bits.join(''), odd); assert.equal(new TextDecoder().decode(new TextEncoder().encode(bits.join('|'))), bits.join('|')); for (const x of bits) assert.ok(!/^[\udc00-\udfff]|[\ud800-\udbff]$/.test(x)); }
  assert.deepEqual(cut('', rules.pieces), []);
});
const signedIn = async (own = {}) => { const fire = fakeFirebase(), cloud = makeCloud({ rules: { ...rules, ...own }, now: () => 0, fetch: (...a) => fire.fetch(...a) }); await cloud.signIn(' me@example.com ', 'rightpass'); return { fire, cloud }; }, stamped = (text, stamp) => ({ text, stamp, root: stamp });
test('a big airline is sent in pieces, a change sends only what it touched, and nothing is left behind', async () => {
  const { fire, cloud } = await signedIn(), rows = rowsOf(20000), big = textOf(rows), { time } = await cloud.save('me', stamped(big, 's1'), null), head = await cloud.head('me'), first = fire.docs.size;
  assert.equal(head.time, time); assert.ok(first > 15); assert.equal((await cloud.load('me', head)).text, big);
  await assert.rejects(cloud.save('me', stamped('x', 's2'), null), { kind: 'changed' });
  // Many small changes, as a player makes them. Each is a few pieces, and pieces nobody needs are gone.
  let at = head, now = rows; for (let i = 0; i < 12; i++) { now = [...now.slice(40), ...rowsOf(40, 30000 + i * 40)]; fire.wrote = 0; await cloud.save('me', stamped(textOf(now, `${i}`), `c${i}`), at); assert.ok(fire.wrote <= 8, `${fire.wrote} writes`); at = await cloud.head('me'); assert.equal(fire.docs.size - 1, new Set(at.parts.split(' ')).size); }
  const elsewhere = makeCloud({ rules, now: () => 0, fetch: fire.fetch }); elsewhere.use({ uid: 'me', refresh: 'r1' }); assert.equal((await elsewhere.load('me', at)).text, textOf(now, '11'));
  // The other device then only fetches what it hasn't got.
  await cloud.save('me', stamped(textOf(now, 'last'), 'z'), at); fire.asked = 0; const last = await elsewhere.head('me'); assert.equal((await elsewhere.load('me', last)).text, textOf(now, 'last')); assert.ok(fire.asked <= 4, `${fire.asked} fetched`);
  fire.asked = 0; await elsewhere.load('me', last, { whole: true }); assert.ok(fire.asked > 15, 'every piece again, to be sure');
  await cloud.save('me', stamped('small', 's3'), last); assert.equal(fire.docs.size, 2); assert.equal((await elsewhere.load('me', await cloud.head('me'))).text, 'small');
  await cloud.remove('me', await cloud.head('me')); assert.equal(fire.docs.size, 0);
  await cloud.save('me', stamped(big, 's4'), null); await cloud.deleteAccount('rightpass'); assert.equal(fire.docs.size, 0);
});
test('pieces that are online already are used again, so a change in one place sends only what is near it', () => {
  const was = cut(textOf(rowsOf(20000)), rules.pieces), text = textOf(rowsOf(20000)).replace('"9999"', '"new"'), now = cut(text, rules.pieces, was), had = new Set(was); assert.equal(now.join(''), text); assert.ok(now.some((x) => !had.has(x))); assert.ok(now.filter((x) => !had.has(x)).length <= 2);
  // Not starting where the old ones did, and with the pieces in no order.
  const moved = `{"new":"${'x'.repeat(rules.pieces.least)}",${text.slice(1)}`; assert.equal(cut(moved, rules.pieces, was.toReversed()).join(''), moved); assert.deepEqual(cut(text, rules.pieces, []), cut(text, rules.pieces));
});
test('opening says how much has come, up to all of it', async () => {
  const { fire, cloud } = await signedIn({ partsAtOnce: 5 }), big = textOf(rowsOf(20000)); await cloud.save('me', stamped(big, 's1'), null); const head = await cloud.head('me'), said = [], phone = makeCloud({ rules: { ...rules, partsAtOnce: 5 }, now: () => 0, fetch: fire.fetch }); phone.use({ uid: 'me', refresh: 'r1' });
  assert.equal((await phone.load('me', head, { arrived: (here, all) => said.push(here / all) })).text, big); assert.ok(said.length > 3); assert.deepEqual(said, said.toSorted((a, b) => a - b)); assert.equal(said.at(-1), 1);
});
test('a lost connection carries on where it stopped, and a piece that isn’t right is never opened', async () => {
  const { fire, cloud } = await signedIn({ partsAtOnce: 5 }), big = textOf(rowsOf(20000)); await cloud.save('me', stamped(big, 's1'), null); const head = await cloud.head('me'), count = fire.docs.size - 1;
  const phone = makeCloud({ rules: { ...rules, partsAtOnce: 5 }, now: () => 0, fetch: async (url, o) => { if (url.endsWith('batchGet') && left-- <= 0) throw new TypeError('Failed to fetch'); return fire.fetch(url, o); } }); let left = 3; phone.use({ uid: 'me', refresh: 'r1' });
  await assert.rejects(phone.load('me', head), { kind: 'offline' }); left = Infinity; fire.asked = 0; assert.equal((await phone.load('me', head)).text, big); assert.equal(fire.asked, count - 15);
  // Another device saves while this one is still fetching.
  const slow = makeCloud({ rules, now: () => 0, fetch: fire.fetch }); slow.use({ uid: 'me', refresh: 'r1' }); await cloud.save('me', stamped(textOf(rowsOf(20000, 7)), 's2'), head); await assert.rejects(slow.load('me', head), { kind: 'changed' });
  const newest = await cloud.head('me'), [name] = [...fire.docs.keys()].filter((x) => x.includes('/parts/')); fire.docs.get(name).fields.data.bytesValue = await squash('not what was sent'); await assert.rejects(slow.load('me', newest, { whole: true }), { kind: 'broken' }); fire.docs.get(name).fields.data.bytesValue = 'AAAA'; await assert.rejects(slow.load('me', newest, { whole: true }), { kind: 'broken' }); fire.docs.delete(name); await assert.rejects(slow.load('me', newest, { whole: true }), { kind: 'broken' });
});
test('a new account is signed in straight away, and an email address that has one already says so', async () => {
  const fire = fakeFirebase(), cloud = makeCloud({ rules, now: () => 0, fetch: fire.fetch }); await assert.rejects(cloud.signUp('taken@example.com', 'rightpass'), { kind: 'wrong', message: 'Another account already uses that email address.' }); assert.equal(cloud.account(), null);
  assert.deepEqual(await cloud.signUp(' new@example.com ', 'rightpass'), { uid: 'fresh', email: 'new@example.com', refresh: 'r1' }); assert.equal(await cloud.head('fresh'), null); assert.deepEqual(fire.log, ['signUp', 'signUp', 'batchGet']);
});
test('a wrong password, no internet and a cancelled account each say so', async () => {
  const cloud = makeCloud({ rules, now: () => 0, fetch: fakeFirebase().fetch }); await assert.rejects(cloud.signIn('a@b.c', 'nope'), { kind: 'wrong' }); await assert.rejects(cloud.head('me'), { kind: 'signed-out' });
  const down = makeCloud({ rules, now: () => 0, fetch: async () => { throw new TypeError('Failed to fetch'); } }); await assert.rejects(down.signIn('a@b.c', 'x'), { kind: 'offline' });
  const gone = makeCloud({ rules, now: () => 0, fetch: async () => ({ ok: false, status: 400, json: async () => ({ error: { message: 'USER_NOT_FOUND', status: 'INVALID_ARGUMENT' } }) }) }); gone.use({ uid: 'me', refresh: 'r' }); await assert.rejects(gone.head('me'), { kind: 'signed-out' });
});
test('sign-in stays off until it is turned on, and no private key is in the settings', () => { assert.equal(typeof rules.on, 'boolean'); assert.doesNotMatch(fileText('config/online.json'), /BEGIN|private_key|secret/i); });

test('a copy that has only flown on never counts as someone else’s change, and doesn’t disturb an open page', async () => {
  const cloud = fakeCloud(), pc = device(cloud), phone = device(cloud); pc.play('one'); await pc.sync.settle(); await phone.sync.settle(); const shown = phone.newer.length;
  pc.clock = rules.flownEveryMs * 2; pc.fly('one, flown on'); await pc.sync.settle(); assert.equal(cloud.kept.text, 'one, flown on'); await phone.sync.settle(); assert.equal(phone.newer.length, shown);
  phone.play('two'); await phone.sync.settle(); assert.deepEqual(phone.lost, []); assert.equal(cloud.kept.text, 'two'); await pc.sync.settle(); assert.equal(pc.has(), 'two'); assert.deepEqual(pc.lost, []);
});
test('back and forth between two devices ten times, nothing lost', async () => {
  const cloud = fakeCloud(), both = [device(cloud), device(cloud)]; let last = null;
  for (let i = 0; i < 20; i++) { const d = both[i % 2]; await d.sync.settle(); assert.equal(d.has(), last); d.fly(`${last} flown`); d.play(last = `turn ${i}`); if (i % 3) d.play(last += ' again'); await d.sync.settle(); assert.equal(cloud.kept.text, last); }
  assert.deepEqual([...both[0].lost, ...both[1].lost], []);
});
test('three airlines travel together, and take the place of whatever was there', async () => {
  const start = rules.keys.others, big = JSON.stringify({ airline: { name: 'Big' }, list: Array.from({ length: 3000 }, (_, i) => i) }), over = (all) => { const store = makeHolder(() => true); for (const [key, value] of all) store.write(key, value); return { store, box: makeBundle({ saveKey: 'save', others: start, store }) }; };
  // One squashed in the browser, from before there were accounts, comes out whole.
  const from = over([['save', '{"a":1}'], [`${start}2`, await squash(big)], [`${start}list`, '2'], ['other', 'x']]), text = await from.box.text(); assert.equal(from.box.partsOf(text)[`${start}2`], big); assert.equal(from.box.listOf(text)[from.box.playedIn(text)], big); assert.equal(from.box.listOf(text).length, 2);
  const to = over([['save', '{"old":1}'], [`${start}3`, '{"old":3}'], ['other', 'y']]); to.box.place(text); assert.equal(await to.box.text(), text); assert.equal(to.store.read(`${start}3`), null); assert.equal(to.store.read('other'), 'y'); to.box.place(null); assert.deepEqual(to.store.names(), ['other']);
});
test('three big airlines fit online, and squashed in a browser', async () => {
  // The size measured on real flights: 40 busy aircraft in each airline, about 285 flights kept for each aircraft.
  const flight = (i, k) => ({ id: `${100 + (i % 900)}-${20000 + i}`, number: 100 + (i % 900), aircraft: i % 40, from: 'MEL', to: 'HBA', km: 617.4, seats: 137, sold: (i * 7919 + k) % 138, want: ((i * 104729) % 9973) / 37, leavesAt: 1800000000000 + i * 5400000, profit: ((i * 15485863) % 90001) / 7, money: { tickets: ((i * 32452843) % 700001) / 11, fuel: -((i * 49979687) % 200003) / 13 } });
  const airline = (k) => JSON.stringify({ version: 1, airline: { name: `Air ${k}` }, flights: Array.from({ length: 11400 }, (_, i) => flight(i, k)) }), text = JSON.stringify({ parts: { a: airline(1), b: airline(2), c: airline(3) } }), small = await squash(text);
  assert.ok(text.length > 9e6); assert.ok(small.length < 5e6, `${small.length}`); assert.equal(await unsquash(small), text);
  const pieces = cut(text, rules.pieces), sizes = await Promise.all(pieces.map(squash)); assert.ok(pieces.length < rules.mostParts / 2, `${pieces.length}`); assert.ok(sizes.reduce((n, x) => n + x.length, 0) < rules.mostLetters / 1.5); assert.ok(Math.max(...sizes.map((x) => x.length)) < 400000 / 2, 'the rules allow 400,000 bytes a piece');
});
test('the day’s free limit says so, and when it ends', async () => {
  const at = Date.parse('2026-12-27T03:15:00Z'), cloud = makeCloud({ rules, now: () => at, fetch: async (url) => (url.startsWith(rules.addresses.tokens) ? { ok: true, json: async () => ({ id_token: 'i', refresh_token: 'r', expires_in: '3600' }) } : { ok: false, status: 429, json: async () => ({ error: { status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded.' } }) }) });
  cloud.use({ uid: 'me', refresh: 'r' }); await assert.rejects(cloud.head('me'), { kind: 'limit' }); assert.equal(new Date(cloud.limitEnds()).toISOString(), '2026-12-27T08:00:00.000Z');
});
