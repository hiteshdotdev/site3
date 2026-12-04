import { $, $$ } from '../lib/dom.js';

/** how far a finger has to travel across the viewer to turn to the next advertisement */
const SWIPE = 48;

/**
 * The Advertisements page (pages/advertisements.tsx).
 * - The year tabs (`[data-ad-year]`) show that year's cards (`[data-ad]`), the ones shown coming in softly ; a screen
 *   reader hears which year is on show (`[data-ad-status]`).
 * - A card (`[data-ad-open]`) opens its advertisement large in the viewer (a <dialog>, styled as the Awards page's)
 *   with its year and words on the plate below : the arrows, the arrow keys and a swipe step through the year's
 *   advertisements ; Esc, the close button or a click beside the picture close it.
 */
export default function advertisements(host) {
    years(host);
    viewer(host);
}

function years(host) {
    const tabs = $$('[data-ad-year]', host);
    const cards = $$('[data-ad]', host);
    const status = $('[data-ad-status]', host);
    for (const tab of tabs)
        tab.addEventListener('click', () => {
            const year = tab.dataset['adYear'];
            for (const t of tabs) {
                t.classList.toggle('is-on', t === tab);
                t.setAttribute('aria-pressed', String(t === tab));
            }
            let n = 0;
            for (const card of cards) {
                const show = card.dataset['year'] === year;
                card.hidden = !show;
                card.classList.remove('is-shown');
                if (!show) continue;
                card.style.setProperty('--in-delay', `${Math.min(n++, 8) * 50}ms`);
                void card.offsetWidth;
                card.classList.add('is-shown');
            }
            if (status) status.textContent = `${tab.querySelector('.ad-year__label')?.textContent ?? year} : ${n}`;
            // (on a phone the tabs scroll sideways : the picked one is brought into view)
            tab.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
        });
}

function viewer(host) {
    const dialog = $('[data-viewer]', host);
    const cards = $$('[data-ad]', host);
    if (!dialog || !cards.length || typeof dialog.showModal !== 'function') return;
    const img = $('[data-viewer-img]', dialog);
    const title = $('[data-viewer-title]', dialog);
    /** the cards the year tab shows : the viewer steps through these */
    let pool = cards;
    let at = 0;
    let touchX = null;
    let touchY = 0;

    function show(i) {
        at = (i + pool.length) % pool.length;
        const card = pool[at];
        const caption = card.dataset['caption'] ?? '';
        img.src = card.dataset['src'] ?? '';
        img.width = Number(card.dataset['w']) || 0;
        img.height = Number(card.dataset['h']) || 0;
        img.alt = caption || card.dataset['meta'] || '';
        // (the page pops in again at each step)
        img.classList.remove('is-pop');
        void img.offsetWidth;
        img.classList.add('is-pop');
        $('[data-viewer-meta]', dialog).textContent = card.dataset['meta'] ?? '';
        title.textContent = caption;
        title.hidden = !caption;
        $('[data-viewer-at]', dialog).textContent = String(at + 1);
        $('[data-viewer-of]', dialog).textContent = String(pool.length);
        // the advertisements either side, fetched ahead so that stepping is instant
        for (const by of [-1, 1]) new Image().src = pool[(at + by + pool.length) % pool.length].dataset['src'] ?? '';
        if (!dialog.open) dialog.showModal();
    }

    // (the card's button, or anywhere on the card : the round arrow in its corner lies outside the button)
    host.addEventListener('click', (event) => {
        const target = event.target instanceof Element ? event.target : null;
        const opener = target?.closest('[data-ad-open]') ?? target?.closest('[data-ad] .card')?.querySelector('[data-ad-open]');
        const card = opener?.closest('[data-ad]');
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
    // back on the card of the last advertisement seen
    dialog.addEventListener('close', () => {
        $('[data-ad-open]', pool[at])?.focus({ preventScroll: true });
        img.removeAttribute('src');
    });
}
