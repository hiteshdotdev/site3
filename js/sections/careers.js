import { $, $$ } from '../lib/dom.js';

/** how far a finger has to travel across the viewer to turn to the next photo */
const SWIPE = 48;

/**
 * The Careers page (pages/careers.tsx).
 * - An Apply button (`[data-apply-role]`) opens the application popup (the popup shell does that) with its role put in :
 *   the hidden `role` field and the line under the title ; the general application leaves the role empty. Each opening
 *   starts a fresh form.
 * - The year tabs (`[data-year-tab]`) show that year's photo cards (`[data-shot]`), the ones shown coming in softly.
 * - A photo of Life at Little Nap (its photo, View photo or its arrow : `[data-shot-open]`) opens large in the viewer
 *   (a <dialog>, styled as the Awards page's) with its date, place and words on the plate below : the arrows, the arrow
 *   keys and a swipe step through the photos the tab shows ; Esc, the close button or a click beside the photo close it.
 */
export default function careers(host) {
    apply(host);
    years(host);
    viewer(host);
}

function apply(host) {
    const popup = $('[data-popup="career"]');
    const form = popup && $('form', popup);
    const role = form && $('input[name="role"]', form);
    const line = popup && $('[data-apply-for] span', popup);
    if (!form || !role) return;

    host.addEventListener('click', (event) => {
        const button = event.target instanceof Element ? event.target.closest('[data-apply-role]') : null;
        if (!button) return;
        form.reset();
        role.value = button.getAttribute('data-apply-role') ?? '';
        if (line) line.textContent = role.value || line.parentElement?.dataset['general'] || '';
    });
}

function years(host) {
    const tabs = $$('[data-year-tab]', host);
    const cards = $$('[data-shot]', host);
    for (const tab of tabs)
        tab.addEventListener('click', () => {
            const year = tab.dataset['yearTab'];
            for (const t of tabs) {
                t.classList.toggle('is-on', t === tab);
                t.setAttribute('aria-pressed', String(t === tab));
            }
            let n = 0;
            for (const card of cards) {
                const show = year === 'all' || card.dataset['year'] === year;
                card.hidden = !show;
                card.classList.remove('is-shown');
                if (!show) continue;
                card.style.setProperty('--in-delay', `${Math.min(n++, 8) * 50}ms`);
                void card.offsetWidth;
                card.classList.add('is-shown');
            }
        });
}

function viewer(host) {
    const dialog = $('[data-viewer]', host);
    const cards = $$('[data-shot]', host);
    if (!dialog || !cards.length || typeof dialog.showModal !== 'function') return;
    const img = $('[data-viewer-img]', dialog);
    /** the cards the year tab shows : the viewer steps through these */
    let pool = cards;
    let at = 0;
    let touchX = null;
    let touchY = 0;

    function show(i) {
        at = (i + pool.length) % pool.length;
        const card = pool[at];
        img.src = card.dataset['src'] ?? '';
        img.width = Number(card.dataset['w']) || 0;
        img.height = Number(card.dataset['h']) || 0;
        img.alt = card.dataset['caption'] ?? '';
        // (the photo pops in again at each step)
        img.classList.remove('is-pop');
        void img.offsetWidth;
        img.classList.add('is-pop');
        $('[data-viewer-meta]', dialog).textContent = card.dataset['date'] ?? '';
        $('[data-viewer-title]', dialog).textContent = card.dataset['caption'] ?? '';
        $('[data-viewer-at]', dialog).textContent = String(at + 1);
        $('[data-viewer-of]', dialog).textContent = String(pool.length);
        // the photos either side, fetched ahead so that stepping is instant
        for (const by of [-1, 1]) new Image().src = pool[(at + by + pool.length) % pool.length].dataset['src'] ?? '';
        if (!dialog.open) dialog.showModal();
    }

    host.addEventListener('click', (event) => {
        const opener = event.target instanceof Element ? event.target.closest('[data-shot-open]') : null;
        const card = opener?.closest('[data-shot]');
        if (!card) return;
        pool = cards.filter((c) => !c.hidden);
        show(pool.indexOf(card));
    });
    dialog.addEventListener('click', (event) => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        const stepper = target.closest('[data-viewer-step]');
        if (stepper) show(at + Number(stepper.dataset['viewerStep']));
        else if (target.closest('[data-viewer-close]') || target.hasAttribute('data-close')) dialog.close();
    });
    dialog.addEventListener('keydown', (event) => {
        const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (!by) return;
        event.preventDefault();
        show(at + by);
    });
    dialog.addEventListener('pointerdown', (event) => {
        if (event.pointerType === 'mouse') return;
        touchX = event.clientX;
        touchY = event.clientY;
    });
    dialog.addEventListener('pointerup', (event) => {
        if (touchX === null) return;
        const dx = event.clientX - touchX;
        const dy = event.clientY - touchY;
        touchX = null;
        if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy)) show(at + (dx < 0 ? 1 : -1));
    });
    // back on the card of the last photo seen
    dialog.addEventListener('close', () => {
        $('[data-shot-open]', pool[at])?.focus({ preventScroll: true });
        img.removeAttribute('src');
    });
}
