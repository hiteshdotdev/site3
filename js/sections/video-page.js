import { $, $$, isPlainClick } from '../lib/dom.js';

/** the cookie-less YouTube player (the site's frame-src allows it) */
const PLAYER = 'https://www.youtube-nocookie.com/embed/';
/** how far a finger has to travel across the player's bar to step to the next video */
const SWIPE = 48;
/** the sidebar's topic of every video (pages/video.tsx) */
const ALL = 'all';
/** between two cards of a row rising together */
const STAGGER_MS = 90;
/** a card's rise is over by then (its transition, inner.css) */
const RISE_MS = 750;

/**
 * The Videos page (pages/video.tsx).
 * - The sidebar's topics (`[data-video-tab]`) show that category's cards (`[data-video-card]`), All videos every card ;
 *   a screen reader hears which one is on show. `#<category>` in the address opens it. A topic picked from further
 *   down the page brings the videos' top back into view.
 * - The cards shown rise into place as the page scrolls to them, a row at a time (left to right), again after each
 *   topic picked. Without the script, or with less motion asked for, they are simply there.
 * - A card's cover or "Play video" (`[data-video-play]`) plays its video in the player (a <dialog>) : the arrows, the
 *   arrow keys and a swipe step through the topic's videos ; Esc, the close button or a click beside the video close
 *   it. A click with a key held (a new tab) opens YouTube, as without the script.
 */
export default function videoPage(host) {
    const cards = $$('[data-video-card]', host);
    tabs(host, cards, rising(cards));
    player(host, cards);
}

/**
 * The cards' rise : `rise(shown)` hides the cards shown until each scrolls into view ; the ones coming into view
 * together (a row) rise one after the other.
 */
function rising(cards) {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still || !('IntersectionObserver' in window)) return () => {};
    const timers = new Map();
    const settle = (card) => {
        clearTimeout(timers.get(card));
        timers.delete(card);
        card.classList.remove('is-wait', 'is-in');
        card.style.removeProperty('--in-delay');
    };
    const io = new IntersectionObserver(
        (entries) => {
            const coming = entries
                .filter((e) => e.isIntersecting)
                .map((e) => e.target)
                .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
            coming.forEach((card, n) => {
                io.unobserve(card);
                const delay = Math.min(n, 5) * STAGGER_MS;
                card.style.setProperty('--in-delay', `${delay}ms`);
                card.classList.add('is-in');
                // risen : the card's own transitions (the hover lift) are back
                timers.set(card, setTimeout(() => settle(card), delay + RISE_MS));
            });
        },
        { rootMargin: '0px 0px -6% 0px', threshold: 0.12 },
    );
    return (shown) => {
        for (const card of cards) {
            io.unobserve(card);
            settle(card);
        }
        for (const card of shown) {
            card.classList.add('is-wait');
            io.observe(card);
        }
    };
}

function tabs(host, cards, rise) {
    const tabs = $$('[data-video-tab]', host);
    const status = $('[data-video-status]', host);
    const library = $('[data-video-library]', host);
    const list = $('[data-video-tabs]', host);
    function pick(tab, quiet = false) {
        const cat = tab?.dataset['videoTab'] ?? ALL;
        for (const t of tabs) {
            t.classList.toggle('is-on', t === tab);
            t.setAttribute('aria-pressed', String(t === tab));
        }
        const shown = cards.filter((card) => cat === ALL || card.dataset['cat'] === cat);
        for (const card of cards) card.hidden = !shown.includes(card);
        if (status && !quiet) status.textContent = `${tab?.querySelector('.vtopics__label')?.textContent ?? ''} : ${shown.length}`;
        // (from further down the page : back to the top of the videos, the topic's first row)
        if (!quiet && library && library.getBoundingClientRect().top < 0) library.scrollIntoView({ block: 'start', behavior: 'smooth' });
        // (on a phone the topics are a row that scrolls sideways : the picked one is brought to its middle)
        if (tab && list && list.scrollWidth > list.clientWidth) {
            const at = tab.getBoundingClientRect().left - list.getBoundingClientRect().left;
            list.scrollTo({ left: list.scrollLeft + at - (list.clientWidth - tab.offsetWidth) / 2, behavior: quiet ? 'auto' : 'smooth' });
        }
        rise(shown);
    }
    for (const tab of tabs) tab.addEventListener('click', () => pick(tab));
    // a link to a category (/video#customer-speaks) ; else All videos
    const fromHash = () => {
        const key = decodeURIComponent(location.hash.slice(1));
        return (key && tabs.find((t) => t.dataset['videoTab'] === key)) || null;
    };
    pick(fromHash() ?? tabs[0], true);
    window.addEventListener('hashchange', () => {
        const tab = fromHash();
        if (tab) pick(tab, true);
    });
}

function player(host, cards) {
    const dialog = $('[data-vplayer]', host);
    if (!dialog || !cards.length || typeof dialog.showModal !== 'function') return;
    const frame = $('[data-vplayer-frame]', dialog);
    /** the cards the tab shows : the player steps through these */
    let pool = cards;
    let at = 0;
    let opener = null;
    let touchX = null;
    let touchY = 0;

    function show(i) {
        at = (i + pool.length) % pool.length;
        const card = pool[at];
        const id = card.dataset['video'] ?? '';
        const title = card.dataset['title'] ?? '';
        const iframe = document.createElement('iframe');
        // (the ids are the page's own : YouTube ids only, read on the server)
        iframe.src = `${PLAYER}${encodeURIComponent(id)}?autoplay=1&rel=0&playsinline=1`;
        iframe.title = title;
        iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
        iframe.allowFullscreen = true;
        iframe.referrerPolicy = 'strict-origin-when-cross-origin';
        frame.replaceChildren(iframe);
        $('[data-vplayer-meta]', dialog).textContent = card.dataset['meta'] ?? '';
        $('[data-vplayer-title]', dialog).textContent = title;
        $('[data-vplayer-at]', dialog).textContent = String(at + 1);
        $('[data-vplayer-of]', dialog).textContent = String(pool.length);
        for (const b of $$('[data-vplayer-step]', dialog)) b.hidden = pool.length < 2;
        if (!dialog.open) {
            dialog.showModal();
            document.documentElement.classList.add('is-vplayer');
        }
    }

    host.addEventListener('click', (event) => {
        const play = event.target instanceof Element ? event.target.closest('[data-video-play]') : null;
        const card = play?.closest('[data-video-card]');
        if (!card || !isPlainClick(event)) return;
        event.preventDefault();
        opener = play;
        pool = cards.filter((c) => !c.hidden);
        show(pool.indexOf(card));
    });
    dialog.addEventListener('click', (event) => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        const stepper = target.closest('[data-vplayer-step]');
        if (stepper) show(at + Number(stepper.dataset['vplayerStep']));
        else if (target.closest('[data-vplayer-close]') || target.hasAttribute('data-vplayer-close-out') || target === dialog) dialog.close();
    });
    dialog.addEventListener('keydown', (event) => {
        const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (!by || pool.length < 2) return;
        event.preventDefault();
        show(at + by);
    });
    // (a swipe over the video itself goes to the player : the bar and the space round it step)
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
        if (pool.length > 1 && Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy)) show(at + (dx < 0 ? 1 : -1));
    });
    // the video stops with the player ; back on the card it was opened from (or the one it stepped to)
    dialog.addEventListener('close', () => {
        frame.replaceChildren();
        document.documentElement.classList.remove('is-vplayer');
        const back = opener && !opener.closest('[data-video-card]')?.hidden && pool[at]?.contains(opener) ? opener : $('[data-video-play]', pool[at]);
        back?.focus({ preventScroll: true });
    });
}
