import { $, $$ } from '../lib/dom.js';
/** how far a finger has to travel across the viewer to turn to the next picture */
const SWIPE = 48;
/**
 * The Awards page (pages/awards.tsx). The chips keep one kind of honour, or all ; the grid shows them a page of `step`
 * at a time, and the pager's numbers are drawn again for the kind picked. A card opens its picture large in the viewer
 * (a <dialog>) : the arrows, the arrow keys and a swipe step through every card the chip keeps, Esc, the close button
 * or a click beside the picture shut it ; the grid then turns to the page of the last card seen, and focus goes to it.
 */
export default function awards(host) {
    const list = $('[data-award-list]', host);
    const step = Number(list.dataset['awardList']) || 6;
    const cells = $$(':scope > .cell', list);
    const filters = $$('[data-filter]', host);
    const status = $('[data-awards-status]', host);
    const pager = $('[data-awards-pager]', host);
    const nums = $('[data-page-nums]', pager);
    const prev = $('[data-page-prev]', pager);
    const next = $('[data-page-next]', pager);
    const viewer = $('[data-viewer]', host);
    const img = $('[data-viewer-img]', viewer);
    let pool = cells;
    let page = 1;
    let at = -1;
    let opener = null;
    let touchX = null;
    let touchY = 0;
    // ── the grid : a page of the cards the chip keeps ───────────────────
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
    function draw() {
        const count = Math.max(1, Math.ceil(pool.length / step));
        page = Math.min(Math.max(page, 1), count);
        const first = (page - 1) * step;
        const shown = pool.slice(first, first + step);
        for (const cell of cells)
            cell.hidden = !shown.includes(cell);
        // (the cards of a new page rise in one after the other)
        shown.forEach((cell, i) => cell.style.setProperty('--i', String(i)));
        pager.hidden = count <= 1;
        prev.disabled = page <= 1;
        next.disabled = page >= count;
        nums.replaceChildren(...numbers(count).map(number));
        const total = `${pool.length} ${pool.length === 1 ? 'honour' : 'honours'}`;
        const range = count <= 1 ? `Showing all ${total}` : `Showing ${first + 1}–${first + shown.length} of ${total}`;
        status.textContent = range + (count > 1 ? `, page ${page} of ${count}` : '');
    }
    // the top of the grid back into view, when a page is turned from below it
    const reveal = () => {
        const top = host.querySelector('.honours__head').getBoundingClientRect().top;
        if (top < 0 || top > innerHeight * 0.6)
            $('#honours', host)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    const go = (n) => {
        page = n;
        draw();
        reveal();
    };
    function pick(chip) {
        const kind = chip.dataset['filter'];
        for (const f of filters) {
            const on = f === chip;
            f.classList.toggle('is-on', on);
            f.setAttribute('aria-pressed', String(on));
        }
        pool = kind === 'all' ? cells : cells.filter((c) => c.dataset['kind'] === kind);
        page = 1;
        draw();
        // The chips (phones) are one scrolling row : bring the chosen one into it.
        const row = chip.parentElement;
        if (row.scrollWidth > row.clientWidth) {
            const gap = chip.getBoundingClientRect().left - row.getBoundingClientRect().left;
            row.scrollTo({ left: row.scrollLeft + gap - (row.clientWidth - chip.offsetWidth) / 2, behavior: 'smooth' });
        }
    }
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
    // ── the viewer ──────────────────────────────────────────────────────
    const pictureOf = (cell) => $('.card__media img', cell);
    function paint() {
        const cell = pool[at];
        const pic = pictureOf(cell);
        img.src = pic.src;
        img.alt = pic.alt;
        img.width = Number(cell.dataset['w']);
        img.height = Number(cell.dataset['h']);
        // (the picture pops in again at each step)
        img.classList.remove('is-pop');
        void img.offsetWidth;
        img.classList.add('is-pop');
        $('[data-viewer-meta]', viewer).textContent = cell.dataset['meta'] ?? '';
        $('[data-viewer-title]', viewer).textContent = $('.card__title', cell).textContent;
        $('[data-viewer-by]', viewer).textContent = cell.dataset['by'] ?? '';
        $('[data-viewer-text]', viewer).textContent = cell.dataset['text'] ?? '';
        $('[data-viewer-at]', viewer).textContent = String(at + 1);
        $('[data-viewer-of]', viewer).textContent = String(pool.length);
        for (const b of $$('[data-viewer-step]', viewer))
            b.hidden = pool.length < 2;
        // the pictures either side, fetched ahead so that stepping is instant
        if (pool.length > 1)
            for (const d of [1, -1])
                new Image().src = pictureOf(pool[(at + d + pool.length) % pool.length]).src;
    }
    function open(cell, from) {
        at = pool.indexOf(cell);
        if (at < 0)
            return;
        opener = from;
        paint();
        if (!viewer.open)
            viewer.showModal();
        document.body.classList.add('popup-lock');
    }
    function stepBy(by) {
        if (at < 0 || pool.length < 2)
            return;
        at = (at + by + pool.length) % pool.length;
        paint();
    }
    // (Esc, the close button, a click beside the picture : the dialog's own close)
    viewer.addEventListener('close', () => {
        document.body.classList.remove('popup-lock');
        const cell = pool[at];
        at = -1;
        // stepped onto another page's card : turn the grid to it, and give it the focus
        if (cell && cell.hidden) {
            page = Math.floor(pool.indexOf(cell) / step) + 1;
            draw();
            cell.scrollIntoView({ block: 'nearest' });
        }
        (cell ? $('[data-award-open]', cell) : opener)?.focus({ preventScroll: true });
        opener = null;
    });
    viewer.addEventListener('click', (event) => {
        const target = event.target;
        const stepper = target.closest('[data-viewer-step]');
        if (stepper)
            stepBy(Number(stepper.dataset['viewerStep']));
        else if (target.closest('[data-viewer-close]') || target.hasAttribute('data-close'))
            viewer.close();
    });
    viewer.addEventListener('keydown', (event) => {
        const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (!by)
            return;
        event.preventDefault();
        stepBy(by);
    });
    viewer.addEventListener('pointerdown', (event) => {
        if (event.pointerType === 'mouse')
            return;
        touchX = event.clientX;
        touchY = event.clientY;
    });
    viewer.addEventListener('pointerup', (event) => {
        if (touchX === null)
            return;
        const dx = event.clientX - touchX;
        const dy = event.clientY - touchY;
        touchX = null;
        if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy))
            stepBy(dx < 0 ? 1 : -1);
    });
    // ── the page's clicks ───────────────────────────────────────────────
    host.addEventListener('click', (event) => {
        const target = event.target;
        // (the whole card opens it : its button, or the round arrow in the corner beside it)
        const opening = target.closest('[data-award-open]') ?? target.closest('.cell .card')?.querySelector('[data-award-open]');
        if (opening) {
            open(opening.closest('.cell'), opening);
            return;
        }
        const chip = target.closest('[data-filter]');
        if (chip && !chip.classList.contains('is-on'))
            pick(chip);
    });
}
