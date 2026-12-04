import { $, $$ } from './dom.js';
/** how long an offer stays : its ride in (2.2 s, site.css) and its stop in the middle */
const EVERY = 6500;
/** how long the truck takes to drive out and fade (site.css .topbar__offer.is-out) : the next waits for it */
const OUT = 1450;
/**
 * The black bar above the header (components/Topbar.tsx).
 *
 * The bar is fixed at the top ; once the page scrolls it slides up whole (html.is-topbar-away of site.css) and the
 * header rises to the top with it - never a half cut bar.
 *
 * The offers : each rides in from the left behind the little delivery truck, parks in the middle, then drives on and
 * fades out on the right (before Blog) ; only then does the next one come in from the left - never two at once. It waits while the pointer or the focus
 * is on it, and while the tab is hidden. With reduced motion the offers only cross-fade (site.css).
 */
export function bindTopbar() {
    const bar = $('.topbar');
    const box = $('[data-topbar]');
    if (!bar || !box)
        return;
    // ── the header under the bar ──
    const root = document.documentElement;
    const place = () => root.classList.toggle('is-topbar-away', window.scrollY > 4);
    place();
    window.addEventListener('scroll', place, { passive: true });
    window.addEventListener('resize', place, { passive: true });
    // ── the room the fixed header takes at the top of the page : its bar's height (+ the icons, --cats-h) ──
    const hdrBar = $('app-header .hdr__bar');
    const room = () => hdrBar && root.style.setProperty('--hdr-bar', Math.round(hdrBar.offsetHeight) + 'px');
    room();
    window.addEventListener('resize', room, { passive: true });
    window.addEventListener('load', room, { once: true });
    // ── the offers ──
    const track = $('.topbar__track', box);
    const offers = $$('[data-topbar-offer]', box);
    if (!track || offers.length < 2)
        return;
    /** how far a ride starts and ends from the middle : the track's width, so it starts and ends out of sight */
    const measure = () => track.style.setProperty('--dist', Math.ceil(track.offsetWidth) + 'px');
    measure();
    window.addEventListener('resize', measure, { passive: true });
    let index = 0;
    let timer = 0;
    let held = false;
    const outTimers = new Map();
    /** the one coming in, once the one before has gone */
    let arrive = 0;
    const next = () => {
        const from = offers[index];
        index = (index + 1) % offers.length;
        const to = offers[index];
        window.clearTimeout(arrive);
        // the one parked drives on and fades out to the right…
        from.classList.remove('is-on');
        from.classList.add('is-out');
        window.clearTimeout(outTimers.get(from));
        outTimers.set(from, window.setTimeout(() => from.classList.remove('is-out'), OUT + 200));
        for (const offer of offers) {
            offer.setAttribute('aria-hidden', 'true');
            const a = $('a', offer);
            if (a)
                a.setAttribute('tabindex', '-1');
        }
        // …and once it is gone, the next comes in from the left (a reflow : it starts from there)
        arrive = window.setTimeout(() => {
            window.clearTimeout(outTimers.get(to));
            to.classList.remove('is-out');
            void to.offsetWidth;
            to.classList.add('is-on');
            to.removeAttribute('aria-hidden');
            $('a', to)?.removeAttribute('tabindex');
            start();
        }, OUT);
    };
    const start = () => {
        window.clearTimeout(timer);
        if (!held && !document.hidden)
            timer = window.setTimeout(next, EVERY);
    };
    const hold = (on) => {
        held = on;
        box.classList.toggle('is-held', on);
        start();
    };
    box.addEventListener('mouseenter', () => hold(true));
    box.addEventListener('mouseleave', () => hold(false));
    box.addEventListener('focusin', () => hold(true));
    box.addEventListener('focusout', () => hold(false));
    document.addEventListener('visibilitychange', start);
    // the first offer drives in too
    offers[0].classList.remove('is-on');
    box.classList.add('is-ready');
    void offers[0].offsetWidth;
    offers[0].classList.add('is-on');
    start();
}
