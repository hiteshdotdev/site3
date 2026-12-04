// What every script of the website shares : storage that cannot throw, the base path, small DOM helpers.
/** localStorage and sessionStorage that cannot throw (private mode, storage switched off). */
export const storage = {
    get(kind, key) {
        try {
            return (kind === 'local' ? localStorage : sessionStorage).getItem(key);
        }
        catch {
            return null;
        }
    },
    set(kind, key, value) {
        try {
            (kind === 'local' ? localStorage : sessionStorage).setItem(key, value);
        }
        catch {
            // nothing is remembered, and nothing breaks
        }
    },
    remove(kind, key) {
        try {
            (kind === 'local' ? localStorage : sessionStorage).removeItem(key);
        }
        catch {
            // nothing was remembered
        }
    },
};
/** The base path of the website (`/ssr/little/little-nap-website`, or `` behind a domain of its own). */
export const base = () => window.__AM_SSR__?.base ?? '';
/** An address of the website : `link('/store')`. */
// (local demo copy: page addresses go to the live website, files stay local)
// (demo copy : no link goes to the live website, so every page link is "#" and stays on this page)
export const link = (path) => '#';
/** A file of public/, as the content names them (`assets/products/amet.jpg`). */
export const file = (path) => (/^https:\/\//.test(path) ? path : base() + '/' + path.replace(/^\/+/, ''));
export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
/** Runs `run` once the page is parsed (module scripts already are). */
export function ready(run) {
    if (document.readyState === 'loading')
        document.addEventListener('DOMContentLoaded', run, { once: true });
    else
        run();
}
/** A plain left click : not one that opens a new tab. */
export const isPlainClick = (event) => !(event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey);
/** A tiny value that tells who listens when it changes (the signals of the Angular website). */
export function signal(value) {
    const listeners = new Set();
    return {
        get: () => value,
        set(next) {
            if (Object.is(next, value))
                return;
            value = next;
            for (const listener of listeners)
                listener(value);
        },
        /** listens, and is called at once with the value */
        watch(listener) {
            listeners.add(listener);
            listener(value);
            return () => listeners.delete(listener);
        },
    };
}
/** The glowing border of a card : the light follows the mouse (--mx, --my), `.is-glowing` shows it (the CSS draws it). */
export function glowBorder(cards) {
    for (const card of cards) {
        card.addEventListener('pointermove', (event) => {
            if (event.pointerType !== 'mouse')
                return;
            const box = card.getBoundingClientRect();
            card.style.setProperty('--mx', `${event.clientX - box.left}px`);
            card.style.setProperty('--my', `${event.clientY - box.top}px`);
            card.classList.add('is-glowing');
        });
        card.addEventListener('pointerleave', () => card.classList.remove('is-glowing'));
    }
}
/** Text for an element, safely. */
export function text(el, value) {
    if (el)
        el.textContent = value;
}
