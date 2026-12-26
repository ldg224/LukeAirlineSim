// Every message the game has sent, newest first, and which ones the player wants.
import { esc, pageHead } from '../dom.js';
import { messages, markRead, turn } from '../../sim/story.js';

export const styles = ['story.tokens', 'story'];
export const needs = ['story'];
let topic = '';

export function show(root, ctx) {
  const { world, save, fmt, home } = ctx, { rows, topics, otherTopic } = world.story, kinds = [...topics, otherTopic]; let most = rows, first = messages(world, save, fmt), fresh = new Set(first.filter((m) => m.fresh).map((m) => m.id));
  if (fresh.size) { markRead(save); ctx.keep(); ctx.refreshMenu(); }
  root.innerHTML = `<div class="page">${pageHead('Inbox', 'What has happened while you were running your airline.')}<div class="split"><section class="card"><header class="card-head story-tools"><h2>Messages</h2><span class="choose"><select data-topic aria-label="Show"></select><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#chevron-right"/></svg></span></header><div data-list></div></section>
    <section class="card"><header class="card-head"><div><h2>Messages You Want</h2><p>Untick a kind to stop seeing it.</p></div></header><div class="story-topics">${kinds.map((t) => `<label class="tick"><input type="checkbox" data-turn="${t.id}" ${save.inbox?.off?.includes(t.id) ? '' : 'checked'}><span><b>${esc(t.name)}</b><small>${esc(t.about)}</small></span></label>`).join('')}</div></section></div></div>`;
  const box = root.querySelector('[data-list]'), pick = root.querySelector('[data-topic]');
  function draw() {
    const all = messages(world, save, fmt), there = kinds.filter((t) => all.some((m) => m.topic === t.id)); if (!there.some((t) => t.id === topic)) topic = '';
    pick.innerHTML = `<option value="">Every Message</option>${there.map((t) => `<option value="${t.id}" ${t.id === topic ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}`; pick.closest('.choose').hidden = there.length < 2;
    const list = all.filter((m) => !topic || m.topic === topic);
    box.innerHTML = !list.length ? `<p class="empty"><b>No Messages Yet</b>You'll hear here when an aircraft arrives, a lease is about to end, or another airline joins one of your routes.</p>`
      : `<ul class="story-list">${list.slice(0, most).map((m) => `<li class="${fresh.has(m.id) ? 'is-fresh' : ''}"><time>${fmt.shortDay(m.at, home.zone)}<small>${fmt.time(m.at, home.zone)}</small></time><div>${m.page ? `<a class="row-button" href="#${esc(m.page)}">${esc(m.title)}</a>` : `<b>${esc(m.title)}</b>`}${fresh.has(m.id) ? '<em>New</em>' : ''}<p>${esc(m.text)}</p></div></li>`).join('')}</ul>${list.length > most ? `<p class="story-more"><button type="button" class="button" data-more>Show More</button><span>${fmt.whole(most)} of ${fmt.whole(list.length)}</span></p>` : ''}`;
  }
  pick.onchange = (e) => { topic = e.target.value; most = rows; draw(); };
  root.querySelector('.story-topics').onchange = (e) => { turn(save, e.target.dataset.turn, e.target.checked); ctx.keep(); ctx.refreshMenu(); draw(); };
  box.onclick = (e) => { if (e.target.closest('[data-more]')) { most += rows; draw(); } };
  draw();
}
