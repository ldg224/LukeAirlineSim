// Every message the game has sent, newest first. Opening one marks it read, and the player can mark any of them read or unread. #inbox/12 opens message 12.
import { esc, icon, listMore, pageHead } from '../dom.js';
import { segment } from '../money.js';
import { pagesIn } from '../pages.js';
import { showWish, styles as wishStyles, wishOf } from '../wish.js';
import { contractOf, showContract } from '../contract.js';
import { dealOf, showDealCard } from '../deal.js';
import { mark, markAllRead, messages, turn, unread } from '../../sim/story.js';
import { yourZone } from '../your-time.js';

export const styles = ['story.tokens', 'story', ...wishStyles];
export const needs = ['story'];
// A letter from somebody says who it is from, and has a line left empty between its paragraphs.
const PARAGRAPH = '\n\n';
let topic = '', only = 'all', wants = false;

export function show(root, ctx, id) {
  const { world, save, fmt, home } = ctx, { rows, topics, otherTopic } = world.story, kinds = [...topics, otherTopic], nameOf = (key) => kinds.find((t) => t.id === key).name; let most = rows;
  // Reading is a change like any other. Kept as though only the clock had moved, it went to the account once an hour, and loading the page again brought every message back unread.
  const change = (id, isRead) => { mark(save, id, isRead); ctx.keep(); ctx.refreshMenu(); };
  const one = id && messages(world, save, fmt).find((m) => m.id === Number(id)); if (one) return showOne(one);

  function showOne(m) {
    if (m.fresh) change(m.id, true);
    // An airline that waits for an answer gets it here.
    if (m.offer && wishOf(save, m.offer)) { root.innerHTML = `<div class="page">${pageHead(esc(m.title), '', '', ['#inbox', 'Inbox'])}<div data-wish></div></div>`; showWish(root.querySelector('[data-wish]'), ctx, m.offer, m); return; }
    if (m.agreement && contractOf(save, m.agreement)) { root.innerHTML = `<div class="page">${pageHead(esc(m.title), '', '', ['#inbox', 'Inbox'])}<div data-contract></div></div>`; const box = root.querySelector('[data-contract]'), draw = showContract(box, ctx, m.agreement, () => ctx.go('#inbox')); ctx.heard = () => { if (contractOf(ctx.save, m.agreement)) draw(); }; return; }
    if (m.agreement && dealOf(save, m.agreement)) { root.innerHTML = `<div class="page">${pageHead(esc(m.title), '', '', ['#inbox', 'Inbox'])}<div data-deal></div></div>`; const draw = showDealCard(root.querySelector('[data-deal]'), ctx, m.agreement, () => ctx.go('#inbox')); ctx.heard = () => { if (dealOf(ctx.save, m.agreement)) draw(); }; return; }
    const page = m.page && pagesIn(world.menu).find((p) => p.page === m.page.split('/')[0]);
    root.innerHTML = `<div class="page">${pageHead(esc(m.title), `${m.from ? `From ${esc(m.from)}` : esc(nameOf(m.topic))}, ${fmt.day(m.at, yourZone())}, ${fmt.time(m.at, yourZone())}`, '', ['#inbox', 'Inbox'])}
      <section class="card story-one">${m.text.split(PARAGRAPH).map((t) => `<p>${esc(t)}</p>`).join('')}<p class="actions">${page ? `<a class="button is-main" href="#${esc(m.page)}">Open ${esc(page.title ?? page.name)}</a>` : ''}<button type="button" class="button" data-unread>Mark as Unread</button></p></section></div>`;
    root.querySelector('[data-unread]').onclick = () => { change(m.id, false); ctx.go('#inbox'); };
  }

  root.innerHTML = `<div class="page">${pageHead('Inbox', 'What has happened while you were running your airline.')}<section class="card"><header class="card-head story-tools"><div data-only></div><span class="choose"><select data-topic aria-label="Kind"></select>${icon('chevron-right')}</span><button type="button" class="button" data-all>Mark All as Read</button></header><div data-list></div></section>
    <details class="card story-kinds" ${wants ? 'open' : ''}><summary><h2>Messages You Want</h2>${icon('chevron-right')}</summary><p>Untick a kind to stop seeing it.</p><div class="story-topics">${kinds.map((t) => `<label class="tick"><input type="checkbox" data-turn="${t.id}" ${save.inbox?.off?.includes(t.id) ? '' : 'checked'}><span><b>${esc(t.name)}</b><small>${esc(t.about)}. For example, "${esc(t.example)}"</small></span></label>`).join('')}</div></details></div>`;
  const $ = (s) => root.querySelector(s), box = $('[data-list]'), pick = $('[data-topic]');
  function draw() {
    const all = messages(world, save, fmt), fresh = all.filter((m) => m.fresh).length, there = kinds.filter((t) => all.some((m) => m.topic === t.id)); if (!there.some((t) => t.id === topic)) topic = '';
    $('.story-tools').hidden = !all.length;
    $('[data-only]').innerHTML = segment('only', [['all', 'All'], ['unread', `Unread (${fmt.whole(fresh)})`]], only, 'Messages'); $('[data-all]').disabled = !unread(world, save);
    pick.innerHTML = `<option value="">Every Kind</option>${there.map((t) => `<option value="${t.id}" ${t.id === topic ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}`; pick.closest('.choose').hidden = there.length < 2;
    const list = all.filter((m) => (!topic || m.topic === topic) && (only === 'all' || m.fresh));
    box.innerHTML = !all.length ? `<p class="empty"><b>No Messages Yet</b>You'll hear here when an aircraft arrives, a lease is about to end, or another airline joins one of your routes.</p>`
      : !list.length ? `<p class="empty"><b>Nothing Unread</b>You have read every message${topic ? ' of this kind' : ''}.</p>`
      : `<ul class="story-list">${list.slice(0, most).map((m) => `<li class="${m.fresh ? 'is-fresh' : ''}"><time>${fmt.shortDay(m.at, yourZone())}<small>${fmt.time(m.at, yourZone())}</small></time><div><a class="row-button" href="#inbox/${m.id}">${esc(m.title)}</a>${m.fresh ? '<em>Unread</em>' : ''}<p>${m.from ? `From ${esc(m.from)}` : esc(m.text)}</p></div><button type="button" class="text-button" data-mark="${m.id}" aria-label="Mark ${esc(m.title)} as ${m.fresh ? 'read' : 'unread'}">Mark as ${m.fresh ? 'Read' : 'Unread'}</button></li>`).join('')}</ul>${listMore(fmt, most, list.length)}`;
  }
  pick.onchange = (e) => { topic = e.target.value; most = rows; draw(); };
  $('.story-kinds').ontoggle = (e) => { wants = e.target.open; };
  $('.story-topics').onchange = (e) => { turn(save, e.target.dataset.turn, e.target.checked); ctx.keep(); ctx.refreshMenu(); draw(); };
  $('.page').onclick = (e) => {
    const d = e.target.closest('button')?.dataset; if (!d) return;
    if (d.only) { only = d.only; most = rows; draw(); $(`[data-only="${only}"]`).focus(); } else if (d.more !== undefined) { most += rows; draw(); }
    else if (d.all !== undefined) { markAllRead(save); ctx.keep(); ctx.refreshMenu(); draw(); }
    else if (d.mark) { const m = messages(world, save, fmt).find((x) => x.id === Number(d.mark)); change(m.id, m.fresh); draw(); $(`[data-mark="${d.mark}"]`)?.focus(); }
  };
  draw();
}
