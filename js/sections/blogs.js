import { $, $$ } from '../lib/dom.js';
/**
 * Blogs (pages/blogs/index.tsx): the posts of the picked category (all of them at first), one page of `step` at a
 * time. The pager's numbers are drawn again for the picked category. A category of the sidebar picks its posts ;
 * pressed again, all of them. `?cat=<key>` (the categories of a post's page) picks one as the page opens.
 */
/** the width from which the grid has three columns, one more post under the sidebar (inner.css, .journal__layout--fill) */
const WIDE = '(min-width: 1001px)';
export default function blogs(list) {
    const narrowStep = Number(list.dataset['posts']) || 6;
    const wideStep = Number(list.dataset['postsWide']) || narrowStep;
    const wide = matchMedia(WIDE);
    let step = wide.matches ? wideStep : narrowStep;
    const posts = $$(':scope > li', list);
    const pager = $('[data-pager]');
    const nums = $('[data-page-nums]', pager);
    const prev = $('[data-page-prev]', pager);
    const next = $('[data-page-next]', pager);
    const picks = $$('[data-cat-pick]');
    let cat = '';
    let page = 1;
    /** the numbers to show, `0` for a gap : all of them up to 7 pages, else the first, the last and the ones round `page` */
    const numbers = (count) => {
        if (count <= 7)
            return Array.from({ length: count }, (_, i) => i + 1);
        const from = Math.max(2, Math.min(page - 1, count - 4));
        const to = Math.min(count - 1, Math.max(page + 1, 5));
        const middle = Array.from({ length: to - from + 1 }, (_, i) => from + i);
        return [1, ...(from > 2 ? [0] : []), ...middle, ...(to < count - 1 ? [0] : []), count];
    };
    const number = (n) => {
        if (!n) {
            const gap = document.createElement('span');
            gap.className = 'pager__gap';
            gap.textContent = '…';
            return gap;
        }
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'pager__num';
        b.dataset['page'] = String(n);
        b.textContent = String(n);
        b.setAttribute('aria-label', `Page ${n}`);
        if (n === page)
            b.setAttribute('aria-current', 'page');
        return b;
    };
    const draw = () => {
        const pool = cat ? posts.filter((li) => li.dataset['cat'] === cat) : posts;
        const count = Math.max(1, Math.ceil(pool.length / step));
        page = Math.min(Math.max(page, 1), count);
        const visible = new Set(pool.slice((page - 1) * step, page * step));
        for (const li of posts)
            li.hidden = !visible.has(li);
        pager.hidden = count <= 1;
        prev.disabled = page <= 1;
        next.disabled = page >= count;
        nums.replaceChildren(...numbers(count).map(number));
        for (const b of picks)
            b.setAttribute('aria-pressed', String(b.dataset['catPick'] === cat));
    };
    // the top of the posts back into view (on phones the sidebar is under them). On a wide screen the list has no box
    // of its own (its posts sit in the page's grid) : the first post shown stands for it.
    const reveal = () => {
        const target = list.getClientRects().length ? list : (posts.find((li) => !li.hidden) ?? list);
        const top = target.getBoundingClientRect().top;
        if (top < 0 || top > innerHeight * 0.6)
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    const go = (n) => {
        page = n;
        draw();
        reveal();
    };
    nums.addEventListener('click', (event) => {
        const b = event.target.closest('[data-page]');
        if (!b)
            return;
        go(Number(b.dataset['page']));
        // the pressed button was drawn again : the keyboard stays on the current page
        $('[aria-current="page"]', nums)?.focus({ preventScroll: true });
    });
    prev.addEventListener('click', () => go(page - 1));
    next.addEventListener('click', () => go(page + 1));
    for (const b of picks) {
        b.addEventListener('click', () => {
            cat = cat === b.dataset['catPick'] ? '' : (b.dataset['catPick'] ?? '');
            go(1);
        });
    }
    // a category asked for by the address : only a known one
    const asked = new URLSearchParams(location.search).get('cat');
    if (asked && picks.some((b) => b.dataset['catPick'] === asked))
        cat = asked;
    // (the server shows the narrow page : a wide screen gets its extra post at once)
    draw();
    // the screen turning wide or narrow : the same first post stays on the page shown
    wide.addEventListener('change', () => {
        const pool = cat ? posts.filter((li) => li.dataset['cat'] === cat) : posts;
        const first = (page - 1) * step;
        step = wide.matches ? wideStep : narrowStep;
        page = Math.floor(Math.min(first, Math.max(0, pool.length - 1)) / step) + 1;
        draw();
    });
}
