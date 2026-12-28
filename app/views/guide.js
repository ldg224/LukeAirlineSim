// How each part of the game works, one topic at a time. The words are in data/guide.json. #guide/<topic> opens one.
import { backTo, esc, icon, pageHead } from '../dom.js';
import { isLiving } from '../../sim/living.js';
import { inShared } from '../../sim/living-skies.js';

export const styles = ['guide.tokens', 'guide'];
export const needs = ['guide', 'loans', 'orders', 'ratings', 'accounts', 'slots'];
const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// Puts the game's own figures into the text: {money:economy.startingCash}.
export const fill = (world, fmt, text) => text.replace(/\{(\w+):([\w.]+)\}/g, (_, look, path) => { const value = path.split('.').reduce((x, key) => x?.[key], world); return look === 'money' ? fmt.money(value) : look === 'percent' ? fmt.percent(value) : look === 'cents' ? fmt.cents(value) : fmt.whole(value); });
// Where a page is in the menu: ["Commercial", "Pricing"].
export function trail(menu, page, above = []) { for (const x of menu) { const tab = x.tabs?.find((t) => t.page === page); if (tab) return [...above, x.name, ...(tab.hidden ? [] : [tab.name])]; if (x.page === page) return [...above, x.name]; const found = x.holds && trail(x.holds, page, [...above, x.name]); if (found) return found; } return null; }

export function show(root, ctx, id) {
  const { world, fmt, isPhone } = ctx, groups = world.guide.groups.map((g) => ({ ...g, topics: g.topics.filter((t) => !t.pages.length || t.pages.some((p) => p === 'settings' || trail(world.menu, p))).map((t) => (isLiving(ctx.save) ? { ...t, ...t.afterReset, ...(inShared(ctx.save) ? t.withPlayers : {}) } : t)) })), all = groups.flatMap((g) => g.topics), chosen = all.find((t) => t.id === id), topic = chosen ?? all[0], words = (s) => esc(fill(world, fmt, s)), where = topic.pages.map((p) => trail(world.menu.items ?? world.menu, p)).filter(Boolean), next = all[all.indexOf(topic) + 1], head = isPhone() ? 'h1' : 'h2';
  const list = `<nav class="card guide-list" aria-label="Topics"><div class="picker search">${icon('search')}<input type="search" id="guide-find" autocomplete="off" spellcheck="false" placeholder="Find a Topic" aria-label="Find a topic"></div><div data-topics></div></nav>`;
  const page = `<article class="card guide-topic">${isPhone() ? backTo('#guide', 'Guide') : ''}<${head}>${esc(topic.name)}</${head}>${topic.text.map((p) => `<p>${words(p)}</p>`).join('')}${topic.tips.map((t) => `<p class="guide-tip"><b>Tip</b>${words(t)}</p>`).join('')}${topic.table ? `<h3>${esc(topic.table.name)}</h3><table><tbody>${topic.table.rows.map(([name, value]) => `<tr><th scope="row">${words(name)}</th><td class="num">${words(value)}</td></tr>`).join('')}</tbody></table>` : ''}${where.length ? `<h3>Where to Find It</h3><ul>${where.map((t) => `<li>${t.map(esc).join(`<span aria-hidden="true">${icon('chevron-right')}</span>`)}</li>`).join('')}</ul>` : ''}${next ? `<p class="guide-next"><a class="button" href="#guide/${next.id}">Next: ${esc(next.name)}</a></p>` : ''}</article>`;
  root.innerHTML = `<div class="page">${isPhone() && chosen ? '' : pageHead('Guide', 'How each part of the game works.')}<div class="guide">${isPhone() ? (chosen ? page : list) : list + page}</div></div>`;
  const find = root.querySelector('#guide-find'); if (!find) return;
  // The first sentence with the words looked for, with them marked.
  const line = (t, wanted) => { const said = [...t.text, ...t.tips].flatMap((s) => fill(world, fmt, s).split(/(?<=[.!?])\s+/)).find((s) => plain(s).includes(wanted)), at = said ? plain(said).indexOf(wanted) : -1; return at < 0 ? '' : `<small>${esc(said.slice(0, at))}<mark>${esc(said.slice(at, at + wanted.length))}</mark>${esc(said.slice(at + wanted.length))}</small>`; };
  const draw = () => {
    const wanted = plain(find.value.trim()), shown = groups.map((g) => ({ ...g, topics: g.topics.filter((t) => plain(fill(world, fmt, `${t.name} ${t.text.join(' ')} ${t.tips.join(' ')}`)).includes(wanted)) })).filter((g) => g.topics.length);
    root.querySelector('[data-topics]').innerHTML = shown.length ? shown.map((g) => `<h3>${esc(g.name)}</h3><ul>${g.topics.map((t) => `<li><a href="#guide/${t.id}" ${t === topic && !isPhone() ? 'aria-current="page"' : ''}>${esc(t.name)}${wanted ? line(t, wanted) : ''}</a></li>`).join('')}</ul>`).join('') : '<p class="empty"><b>Nothing Found</b>Try another word.</p>';
  };
  find.oninput = draw; draw();
}
