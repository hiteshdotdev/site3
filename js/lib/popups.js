import { track } from './analytics.js';
import { signal, storage } from './dom.js';
/** sessionStorage: the popup that has opened by itself in this visit */
const SLOT_KEY = 'lnAutoPopupSlot';
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([type=hidden]), textarea, select, [tabindex]:not([tabindex="-1"])';
/**
 * Runs the page's centre popups — Enquire Now, the Recliner Finder and the sign-in / sign-up popup. They share one
 * shell (the .popup classes of the global styles): only one is open at a time, the page behind it does not scroll,
 * Tab stays inside it, Esc closes it and focus returns to whatever opened it. Each is `<div class="popup"
 * data-popup="<name>">`.
 *
 * It also owns the "auto-open slot": only one popup may open by itself in a visit, so a first-time visitor never gets
 * two in a row.
 */
export const open = signal(null);
/** the Recliner Finder's answers, which "Talk to an expert" hands to the enquiry form's Message field */
export const note = signal('');
/** sessionStorage: a coupon was claimed in this visit (each page is a page load of its own) */
const CLAIMED_KEY = 'lnEnqClaimed';
/** a coupon was claimed in this visit: the Enquire Now button has done its job and goes away */
export const claimed = signal(storage.get('session', CLAIMED_KEY) === '1');
claimed.watch((done) => done && storage.set('session', CLAIMED_KEY, '1'));
/** what had focus before a popup opened: it gets focus back */
let opener = null;
const dialog = () => document.querySelector('.popup.is-open');
/** the controls of the open popup that Tab can reach */
function focusables() {
    const all = dialog()?.querySelectorAll(FOCUSABLE) ?? [];
    // (not the controls of an inert part, such as the side of the sign-in popup that is not on show)
    return Array.from(all).filter((el) => (el.offsetWidth > 0 || el.offsetHeight > 0) && !el.closest('[inert]'));
}
export function showPopup(name) {
    if (open.get() === name)
        return;
    // (one popup handing over to the other keeps the first one's opener)
    if (!open.get())
        opener = document.activeElement;
    open.set(name);
    track('popup_shown', name);
    document.body.classList.add('popup-lock');
    // once it is on screen: into the control it marks for this, or failing that its first one
    setTimeout(() => {
        const marked = dialog()?.querySelector('[data-popup-focus]');
        (marked ?? focusables()[0])?.focus();
    }, 60);
}
export function closePopup() {
    if (!open.get())
        return;
    track('popup_closed', open.get());
    open.set(null);
    document.body.classList.remove('popup-lock');
    opener?.focus?.();
    opener = null;
}
/**
 * Lets a popup open by itself: after `delay` ms, or once the visitor has scrolled `depth` of the way down the page,
 * whichever comes first — but never over another popup, and only if no popup has done so in this visit.
 */
export function autoOpen(name, delay, depth) {
    if (storage.get('session', SLOT_KEY))
        return;
    let done = false;
    const fire = () => {
        if (done || open.get())
            return;
        const holder = storage.get('session', SLOT_KEY);
        if (holder && holder !== name)
            return;
        storage.set('session', SLOT_KEY, name);
        done = true;
        showPopup(name);
    };
    const onScroll = () => {
        const room = document.body.scrollHeight - window.innerHeight;
        if (room > 0 && window.scrollY / room > depth) {
            window.removeEventListener('scroll', onScroll);
            fire();
        }
    };
    setTimeout(fire, delay);
    window.addEventListener('scroll', onScroll, { passive: true });
}
function onKey(event) {
    if (!open.get())
        return;
    if (event.key === 'Escape') {
        closePopup();
        return;
    }
    if (event.key !== 'Tab')
        return;
    const all = focusables();
    if (!all.length)
        return;
    const first = all[0];
    const last = all[all.length - 1];
    const active = document.activeElement;
    // Tab off either end wraps round — as it does when focus has slipped out of the popup altogether
    const outside = !dialog()?.contains(active);
    if (event.shiftKey ? active === first || outside : active === last || outside) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
    }
}
/**
 * The shell : `[data-popup-open="<name>"]` opens a popup, `[data-popup-close]` closes the one open, the popups get
 * `.is-open`, and `[data-unless-claimed]` goes once a coupon is claimed.
 */
export function bindPopups() {
    document.addEventListener('keydown', onKey);
    document.addEventListener('click', (event) => {
        const target = event.target;
        const opening = target?.closest('[data-popup-open]');
        if (opening) {
            event.preventDefault();
            showPopup(opening.dataset['popupOpen']);
            return;
        }
        if (target?.closest('[data-popup-close]'))
            closePopup();
    });
    open.watch((name) => {
        for (const popup of document.querySelectorAll('[data-popup]')) {
            popup.classList.toggle('is-open', popup.dataset['popup'] === name);
            popup.setAttribute('aria-hidden', String(popup.dataset['popup'] !== name));
        }
    });
    claimed.watch((done) => {
        for (const el of document.querySelectorAll('[data-unless-claimed]'))
            el.hidden = done;
    });
}
