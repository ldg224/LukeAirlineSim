// The tabs of one menu line, under a page's heading. Each is a link to a page of its own, so every tab has its own address.
import { esc, pageHead } from './dom.js';
import { isOn, linesIn } from './pages.js';

// The line this page is a tab of, or null.
export const lineOf = (menu, page) => linesIn(menu).find((x) => x.tabs && isOn(x, page)) ?? null;
export function pageTabs({ world, page }) {
  const line = lineOf(world.menu, page.page);
  return line ? `<nav class="segment page-tabs" aria-label="${esc(line.name)}">${line.tabs.filter((x) => !x.hidden).map((x) => `<a href="#${esc(x.page)}" ${x.page === page.page ? 'aria-current="page"' : ''}>${esc(x.name)}</a>`).join('')}</nav>` : '';
}
// The heading of a page that is a tab: the line's name, then the tabs. Without a line it is the page's own heading.
export const tabbedHead = (ctx, title, text = '', actions = '') => `${pageHead(esc(lineOf(ctx.world.menu, ctx.page.page)?.name ?? title), text, actions)}${pageTabs(ctx)}`;
