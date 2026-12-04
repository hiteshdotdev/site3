import { $, isPlainClick, link } from './dom.js';
import { showPopup } from './popups.js';
/** how long the loader stays before it lifts away, counted from the page starting to load */
const SHOW_MS = 1000;
/** how long the lifting-away takes (the same figure is in the loader's styles) */
const LEAVE_MS = 600;
/**
 * The loader (components/Preloader.tsx): about a second, counted from the start of the page load, then it lifts away.
 * The head of the layout hides it after the first page of a visit.
 */
export function bindPreloader() {
    const host = $('app-preloader');
    if (!host || document.documentElement.hasAttribute('data-seen'))
        return;
    const wait = Math.max(0, SHOW_MS - performance.now());
    setTimeout(() => host.classList.add('is-leaving'), wait);
    setTimeout(() => (host.hidden = true), wait + LEAVE_MS);
}
/** a reveal is over by then (its longest transition, the side one, is 1 s ; site.css) */
const DONE_MS = 1100;
/**
 * Fades an element into place the first time it scrolls into view : `data-reveal` (its value an optional stagger in
 * milliseconds) rises from below, with `data-reveal-from="left|right"` it slides in from that side. Content is
 * visible by default, so it never depends on the script having run.
 */
export function bindReveal(root = document) {
    if (!('IntersectionObserver' in window))
        return;
    const io = new IntersectionObserver((entries) => {
        for (const entry of entries) {
            if (!entry.isIntersecting)
                continue;
            const el = entry.target;
            el.classList.add('is-in');
            io.unobserve(el);
            // played : the element's own transition (a card's hover) is back, without the stagger's delay
            setTimeout(() => el.classList.add('is-done'), (Number(el.dataset['reveal']) || 0) + DONE_MS);
        }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    for (const el of root.querySelectorAll('[data-reveal]:not(.reveal)')) {
        const delay = el.dataset['reveal'];
        if (delay)
            el.style.setProperty('--reveal-delay', `${delay}ms`);
        const from = el.dataset['revealFrom'];
        if (from === 'left' || from === 'right')
            el.classList.add(`reveal--${from}`);
        // the hidden state is only applied once we know we can reveal it again
        el.classList.add('reveal');
        io.observe(el);
    }
    bindSectionReveal(root);
}
/** a section's rise is over by then (site.css) */
const SECTION_DONE_MS = 1000;
/** shows a section at once, with no transition (one a "#link" goes to : it must be where the scroll ends) */
export function settle(el) {
    el.classList.add('is-in', 'is-done');
}
/**
 * Every page, section by section : the outermost `<section>`s of `main` rise into place one by one, as the page is
 * scrolled to each (`.reveal-section`, site.css). The ones on screen when the page opens are left as they are, so is
 * the one the address's "#section" points to, and one that is hidden (it shows when the page shows it).
 */
function bindSectionReveal(root) {
    const io = new IntersectionObserver((entries) => {
        for (const entry of entries) {
            if (!entry.isIntersecting)
                continue;
            const el = entry.target;
            el.classList.add('is-in');
            io.unobserve(el);
            setTimeout(() => el.classList.add('is-done'), SECTION_DONE_MS);
        }
    },
    // (no ratio : a tall section, the FAQs or a scrolled film, starts as soon as its top is well on screen)
    { rootMargin: '0px 0px -10% 0px', threshold: 0 });
    const fold = window.innerHeight * 0.9;
    const target = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
    for (const el of root.querySelectorAll('main section')) {
        if (el.parentElement?.closest('section') || el.hasAttribute('data-reveal') || el.classList.contains('reveal-section'))
            continue;
        // (a hidden section measures 0 : on screen, so left alone)
        if (el.getBoundingClientRect().top < fold || (target && (el.contains(target) || target.contains(el))))
            continue;
        el.classList.add('reveal-section');
        io.observe(el);
    }
}
/**
 * The page's own "#section" links. "#enquire" is not a place on the page: it opens the Enquire Now popup. A section
 * of the landing page, followed from one of the other pages: go there, then down to it.
 */
export function bindHashLinks() {
    document.addEventListener('click', (event) => {
        if (!isPlainClick(event))
            return;
        const anchor = event.target.closest('a[href^="#"]');
        const id = anchor?.getAttribute('href')?.slice(1);
        if (id === 'enquire') {
            event.preventDefault();
            showPopup('enquiry');
            return;
        }
        if (!id)
            return;
        const section = document.getElementById(id);
        if (!section) {
            event.preventDefault();
            if (id === 'top')
                window.scrollTo({ top: 0 });
            else
                location.href = link('/') + '#' + id;
            return;
        }
        event.preventDefault();
        // a section still waiting to rise would be off by its rise : it is put in place first
        const waiting = section.closest('.reveal-section:not(.is-in)');
        if (waiting)
            settle(waiting);
        history.pushState(null, '', `${location.pathname}${location.search}#${id}`);
        // (smooth, and clear of the header: both come from the global styles)
        section.scrollIntoView();
        // a link followed with the keyboard: carry on tabbing from the section, as the browser would
        if (event.detail === 0) {
            if (!section.hasAttribute('tabindex'))
                section.setAttribute('tabindex', '-1');
            section.focus({ preventScroll: true });
        }
    });
}
