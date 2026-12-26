import test from 'node:test';
import assert from 'node:assert/strict';
import { json, text as fileText } from './load.js';
import { squash, unsquash } from '../app/squash.js';
import { CloudError, makeCloud } from '../app/online/cloud.js';
import { makeBundle } from '../app/online/bundle.js';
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
function device(cloud, { pick = () => assert.fail('asked the player'), usable = () => true } = {}) {
  const box = new Map(), d = { box, asked: 0, clock: 0, newer: [] }; let stamps = 0;
  d.sync = makeSync({ cloud, uid: 'me', rules, airlines: { has: () => box.has('save'), text: async () => box.get('save') ?? null, prepare: async (t) => t, place: (t) => { if (t === null) box.delete('save'); else box.set('save', t); return true; } }, read: (k) => box.get(k) ?? null, write: (k, v) => { if (v === null) box.delete(k); else box.set(k, v); return true; }, now: () => d.clock, usable, nameOf: () => 'Test', ask: async (x) => { d.asked++; return pick(x); }, newer: (t) => d.newer.push(t), makeStamp: () => `${d.id ??= Math.random()}-${stamps++}` });
  d.play = (text) => { box.set('save', text); d.clock++; d.sync.changed(false); }; d.fly = (text) => { box.set('save', text); d.sync.changed(true); }; d.has = () => box.get('save') ?? null;
  return d;
}

test('a save comes back exactly as it was after being squashed', async () => { const s = JSON.stringify({ name: 'Müller “Air” 🛫', list: Array.from({ length: 5000 }, (_, i) => i) }); assert.equal(await unsquash(await squash(s)), s); });

test('what to do about two copies', () => {
  const n = { ...freshNote('me'), base: 't1' }, waiting = { ...n, changes: 1 }, same = { time: 't1' }, other = { time: 't2' };
  assert.equal(decide(true, same, n), 'nothing'); assert.equal(decide(true, same, waiting), 'send'); assert.equal(decide(false, same, n), 'fetch'); assert.equal(decide(false, same, waiting), 'send');
  assert.equal(decide(true, other, n), 'fetch'); assert.equal(decide(true, other, waiting), 'ask'); assert.equal(decide(false, other, waiting), 'fetch');
  assert.equal(decide(true, null, n), 'ask'); assert.equal(decide(false, null, n), 'fetch'); assert.equal(decide(false, null, freshNote('me')), 'nothing');
});
test('an airline goes from one device to another and back', async () => {
  const cloud = fakeCloud(), pc = device(cloud), phone = device(cloud);
  pc.play('one'); await pc.sync.settle(); await phone.sync.settle(); assert.equal(phone.has(), 'one');
  phone.play('two'); await phone.sync.settle(); pc.fly('one, flown on'); await pc.sync.settle(); assert.equal(pc.has(), 'two'); assert.deepEqual(pc.newer, ['two']);
});
test('two devices that both changed it ask, and either answer sticks', async () => {
  for (const answer of ['here', 'there']) {
    const cloud = fakeCloud(), pc = device(cloud), phone = device(cloud, { pick: ({ here, there }) => { assert.equal(here.text, 'phone'); assert.equal(there.text, 'pc'); assert.ok(here.at && there.at); return answer; } });
    pc.play('start'); await pc.sync.settle(); await phone.sync.settle(); phone.play('phone'); pc.play('pc'); await pc.sync.settle(); await phone.sync.settle();
    const want = answer === 'here' ? 'phone' : 'pc'; assert.equal(phone.asked, 1); assert.equal(phone.has(), want); assert.equal(cloud.kept.text, want); await phone.sync.settle(); assert.equal(phone.asked, 1);
    await pc.sync.settle(); assert.equal(pc.has(), want);
  }
});
test('no connection keeps the airline here, and it goes up later', async () => {
  const cloud = fakeCloud(), pc = device(cloud); cloud.down = true; pc.play('one'); await assert.rejects(pc.sync.settle(), { kind: 'offline' }); assert.equal(pc.has(), 'one'); assert.ok(isWaiting(pc.sync.note()));
  cloud.down = false; await pc.sync.settle(); assert.equal(cloud.kept.text, 'one'); assert.ok(!isWaiting(pc.sync.note()));
});
test('a save whose answer was lost is not mistaken for another device', async () => {
  const cloud = fakeCloud(), pc = device(cloud); pc.play('one'); cloud.loseAnswer = true; await assert.rejects(pc.sync.settle()); await pc.sync.settle(); assert.equal(cloud.sends, 1); assert.ok(!isWaiting(pc.sync.note()));
  pc.play('two'); cloud.loseAnswer = true; await assert.rejects(pc.sync.settle()); pc.play('three'); await pc.sync.settle(); assert.equal(cloud.kept.text, 'three'); assert.equal(pc.asked, 0);
});
test('a change made while saving still goes up', async () => {
  const cloud = fakeCloud(), pc = device(cloud), save = cloud.save; pc.play('one'); cloud.save = async (...a) => { const t = await save(...a); if (a[1].text === 'one') pc.play('two'); return t; };
  await pc.sync.settle(); assert.ok(isWaiting(pc.sync.note())); await pc.sync.settle(); assert.equal(cloud.kept.text, 'two');
});
test('a change made while fetching a newer copy asks instead of vanishing', async () => {
  const cloud = fakeCloud(), pc = device(cloud), phone = device(cloud, { pick: () => 'here' }), load = cloud.load; pc.play('one'); await pc.sync.settle(); await phone.sync.settle(); pc.play('two'); await pc.sync.settle();
  let once = true; cloud.load = async () => { const got = await load(); if (once) { once = false; phone.play('mine'); } return got; }; await phone.sync.settle(); assert.equal(phone.asked, 1); assert.equal(cloud.kept.text, 'mine');
});
test('starting again removes the online copy, but not one played since on another device', async () => {
  const cloud = fakeCloud(), pc = device(cloud), phone = device(cloud); pc.play('one'); await pc.sync.settle(); await phone.sync.settle();
  pc.box.delete('save'); pc.sync.changed(false); await pc.sync.settle(); assert.equal(cloud.kept, null);
  pc.play('new'); await pc.sync.settle(); assert.equal(cloud.kept.text, 'new');
  const late = device(cloud); await late.sync.settle(); pc.play('newer'); await pc.sync.settle(); late.box.delete('save'); late.sync.changed(false); await late.sync.settle(); assert.equal(late.has(), 'newer');
});
test('an airline removed on another device is not removed here without asking', async () => {
  const cloud = fakeCloud(), pc = device(cloud), phone = device(cloud, { pick: ({ there }) => { assert.equal(there, null); return 'here'; } }); pc.play('one'); await pc.sync.settle(); await phone.sync.settle();
  pc.box.delete('save'); pc.sync.changed(false); await pc.sync.settle(); await phone.sync.settle(); assert.equal(phone.has(), 'one'); assert.equal(cloud.kept.text, 'one');
});
test('a copy this version can’t read is never written over', async () => {
  const cloud = fakeCloud(), pc = device(cloud), old = device(cloud, { usable: () => false }); pc.play('from the future'); await pc.sync.settle(); await assert.rejects(old.sync.settle(), { kind: 'unreadable' }); assert.equal(old.has(), null); assert.equal(cloud.kept.text, 'from the future');
});

// The connection itself, against a stand-in for Firebase that keeps documents the way Firestore does.
function fakeFirebase() {
  const docs = new Map(), log = []; let clock = 0; const answer = (status, body) => ({ ok: status < 400, status, json: async () => body });
  return { docs, log, async fetch(url, { body }) {
    const what = url.split(':').at(-1).split('?')[0]; log.push(what);
    if (url.startsWith(rules.addresses.tokens)) return answer(200, { id_token: 'id2', refresh_token: 'r1', expires_in: '3600' });
    const sent = JSON.parse(body);
    if (what === 'signInWithPassword') return sent.password === 'rightpass' ? answer(200, { localId: 'me', email: sent.email, idToken: 'id1', refreshToken: 'r1', expiresIn: '3600' }) : answer(400, { error: { code: 400, message: 'INVALID_LOGIN_CREDENTIALS' } });
    if (what === 'batchGet') return answer(200, sent.documents.map((name) => (docs.has(name) ? { found: docs.get(name) } : { missing: name })));
    if (what === 'commit') {
      for (const w of sent.writes) if (w.currentDocument) { const had = docs.get(w.update?.name ?? w.delete); if (w.currentDocument.exists === false ? had : had?.updateTime !== w.currentDocument.updateTime) return answer(400, { error: { code: 400, status: 'FAILED_PRECONDITION', message: 'no' } }); }
      const updateTime = `t${++clock}`; for (const w of sent.writes) if (w.delete) docs.delete(w.delete); else docs.set(w.update.name, { ...w.update, updateTime }); return answer(200, { writeResults: sent.writes.map(() => ({ updateTime })), commitTime: updateTime });
    }
    return answer(200, {});
  } };
}
test('a big airline is sent in parts, comes back whole, and leaves nothing behind', async () => {
  const fire = fakeFirebase(), cloud = makeCloud({ rules: { ...rules, partLetters: 400 }, now: () => 0, fetch: fire.fetch }); await cloud.signIn(' me@example.com ', 'rightpass');
  const big = Array.from({ length: 400 }, (_, i) => (i * 7919) % 1009).join(), { time } = await cloud.save('me', { text: big, name: 'A', at: 5, stamp: 's1', root: 's1' }, null), head = await cloud.head('me');
  assert.equal(head.time, time); assert.ok(head.parts > 1); assert.equal((await cloud.load('me', head)).text, big);
  await assert.rejects(cloud.save('me', { text: 'x', name: 'A', at: 6, stamp: 's2', root: 's2' }, null), { kind: 'changed' });
  await cloud.save('me', { text: 'small', name: 'A', at: 6, stamp: 's3', root: 's3' }, head); assert.equal(fire.docs.size, 2); assert.equal((await cloud.load('me', await cloud.head('me'))).text, 'small');
  await cloud.remove('me', await cloud.head('me')); assert.equal(fire.docs.size, 0);
});
test('a wrong password, no internet and a cancelled account each say so', async () => {
  const cloud = makeCloud({ rules, now: () => 0, fetch: fakeFirebase().fetch }); await assert.rejects(cloud.signIn('a@b.c', 'nope'), { kind: 'wrong' }); await assert.rejects(cloud.head('me'), { kind: 'signed-out' });
  const down = makeCloud({ rules, now: () => 0, fetch: async () => { throw new TypeError('Failed to fetch'); } }); await assert.rejects(down.signIn('a@b.c', 'x'), { kind: 'offline' });
  const gone = makeCloud({ rules, now: () => 0, fetch: async () => ({ ok: false, status: 400, json: async () => ({ error: { message: 'USER_NOT_FOUND', status: 'INVALID_ARGUMENT' } }) }) }); gone.use({ uid: 'me', refresh: 'r' }); await assert.rejects(gone.head('me'), { kind: 'signed-out' });
});
test('sign-in stays off until it is turned on, and no private key is in the settings', () => { assert.equal(typeof rules.on, 'boolean'); assert.doesNotMatch(fileText('config/online.json'), /BEGIN|private_key|secret/i); });

test('a copy that has only flown on never counts as someone else’s change', async () => {
  const cloud = fakeCloud(), pc = device(cloud), phone = device(cloud); pc.play('one'); await pc.sync.settle(); await phone.sync.settle();
  pc.clock = rules.flownEveryMs * 2; pc.fly('one, flown on'); await pc.sync.settle(); assert.equal(cloud.kept.text, 'one, flown on');
  phone.play('two'); await phone.sync.settle(); assert.equal(phone.asked, 0); assert.equal(cloud.kept.text, 'two'); await pc.sync.settle(); assert.equal(pc.has(), 'two'); assert.equal(pc.asked, 0);
});
test('back and forth between two devices ten times, nothing lost and nothing asked', async () => {
  const cloud = fakeCloud(), both = [device(cloud), device(cloud)]; let last = null;
  for (let i = 0; i < 20; i++) { const d = both[i % 2]; await d.sync.settle(); assert.equal(d.has(), last); d.fly(`${last} flown`); d.play(last = `turn ${i}`); if (i % 3) d.play(last += ' again'); await d.sync.settle(); assert.equal(cloud.kept.text, last); }
  assert.equal(both[0].asked + both[1].asked, 0);
});
test('three airlines travel together, a big one squashed, and go back as they were if the browser has no room', async () => {
  const start = rules.keys.others, big = JSON.stringify({ airline: { name: 'Big' }, list: Array.from({ length: 3000 }, (_, i) => i) }), from = new Map([['save', '{"a":1}'], [`${start}2`, big], [`${start}list`, '{"open":1}'], ['other', 'x']]);
  const over = (box, room = Infinity) => makeBundle({ saveKey: 'save', others: start, squashFrom: 1000, read: (k) => box.get(k) ?? null, names: () => [...box.keys()], write: (k, v) => { if (v === null) { box.delete(k); return true; } if ([...box.values()].join('').length + v.length > room) return false; box.set(k, v); return true; } });
  const text = await over(from).text(), to = new Map([['save', '{"old":1}'], [`${start}3`, '{"old":3}'], ['other', 'y']]), box = over(to); assert.ok(box.place(await box.prepare(text)));
  assert.equal(await box.text(), text); assert.ok(!to.get(`${start}2`).startsWith('{') && to.get(`${start}2`).length < big.length); assert.equal(to.has(`${start}3`), false); assert.equal(to.get('other'), 'y');
  const small = new Map([['save', '{"old":1}'], [`${start}3`, '{"old":3}']]), full = over(small, 100); assert.equal(full.place(await full.prepare(text)), false); assert.deepEqual([...small], [['save', '{"old":1}'], [`${start}3`, '{"old":3}']]);
});
test('three big airlines fit online, and squashed in a browser', async () => {
  // The size measured on real flights: 40 busy aircraft in each airline, about 285 flights kept for each aircraft.
  const flight = (i, k) => ({ id: `${100 + (i % 900)}-${20000 + i}`, number: 100 + (i % 900), aircraft: i % 40, from: 'MEL', to: 'HBA', km: 617.4, seats: 137, sold: (i * 7919 + k) % 138, want: ((i * 104729) % 9973) / 37, leavesAt: 1800000000000 + i * 5400000, profit: ((i * 15485863) % 90001) / 7, money: { tickets: ((i * 32452843) % 700001) / 11, fuel: -((i * 49979687) % 200003) / 13 } });
  const airline = (k) => JSON.stringify({ version: 1, airline: { name: `Air ${k}` }, flights: Array.from({ length: 11400 }, (_, i) => flight(i, k)) }), text = JSON.stringify({ parts: { a: airline(1), b: airline(2), c: airline(3) } }), small = await squash(text);
  assert.ok(text.length > 9e6); assert.ok(small.length < 5e6, `${small.length}`); assert.ok(small.length < rules.partLetters * rules.mostParts); assert.equal(await unsquash(small), text);
});
