// The website's own analytics: what visitors do, never who they are. Page and product views, likes, add to cart,
// "View in your room", the Finder, the popups. A random id for this browser tab (sessionStorage) groups a visit;
// no name, email, phone or account is sent. Batches go to `/api/shop/event` (pages/api/shop/[action].ts → the
// backend's Track Event, littlenap/Analytics), every few seconds and when the page is left. Nothing is sent when
// the browser asks not to be tracked (Do Not Track, Global Privacy Control), nor from a draft preview.
import { storage } from './dom.js';
import { emit } from './marketing.js';

const SESSION_KEY = 'lnVisit';
const MAX_BATCH = 25;
const SEND_AFTER_MS = 5000;

const queue = [];
let timer = null;

/** The page's path without the website's base path (`/living-room-recliners/helios_pocket`). */
export function pagePath() {
    const base = String(window.__AM_SSR__?.base ?? '').replace(/\/$/, '');
    const path = location.pathname;
    return (base && path.startsWith(base) ? path.slice(base.length) : path) || '/';
}

function off() {
    return navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true || pagePath().startsWith('/preview');
}

/** This tab's visit: a random id, kept until the tab closes. */
function visit() {
    let id = storage.get('session', SESSION_KEY);
    if (!id || !/^[\w-]{8,64}$/.test(id)) {
        const bytes = new Uint8Array(12);
        crypto.getRandomValues(bytes);
        id = 'v-' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
        storage.set('session', SESSION_KEY, id);
    }
    return id;
}

/** the popups the backend counts (the sign-in and photo popups are not) */
const COUNTED_POPUPS = ['enquiry', 'finder', 'franchise', 'visit'];

/** Notes one event (`type`, and its `key`: a product id, a popup, a path…); it goes out with the next batch. */
export function track(type, key = '') {
    // the ad tags of Settings → Website plugins count some of these too (public/js/lib/plugins.js, its own consent)
    emit(type, { key: String(key ?? '') });
    try {
        if (off()) return;
        if (type.startsWith('popup_') && !COUNTED_POPUPS.includes(key)) return;
        queue.push({ type, key: String(key ?? ''), at: new Date().toISOString() });
        if (queue.length >= MAX_BATCH) flush();
        else if (!timer) timer = setTimeout(() => flush(), SEND_AFTER_MS);
    } catch {
        // analytics never break the page
    }
}

/** Sends what is waiting; `leaving`: the page is going away (the request is kept alive past it). */
export function flush(leaving = false) {
    if (timer) clearTimeout(timer);
    timer = null;
    while (queue.length) {
        const events = queue.splice(0, MAX_BATCH);
        const ssr = window.__AM_SSR__ ?? {};
        fetch(`${ssr.base ?? ''}/api/shop/event`, {
            method: 'POST',
            credentials: 'same-origin',
            keepalive: leaving,
            headers: { 'content-type': 'application/json', accept: 'application/json', 'x-csrf-token': ssr.csrf ?? '' },
            body: JSON.stringify({ session: visit(), events }),
        }).catch(() => undefined);
    }
}

/** Every page: its view, and what is waiting sent when the tab is hidden or left. */
export function bindAnalytics() {
    track('page_view', pagePath());
    addEventListener('pagehide', () => flush(true));
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flush(true);
    });
}
