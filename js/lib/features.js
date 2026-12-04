// What the backend has on for the website (lib/data/features.ts writes it in the page, script[data-ln-features]):
// true or false only. Without it, everything is off.
import { base, link } from './dom.js';

let read = null;

export function features() {
    if (read) return read;
    try {
        read = JSON.parse(document.querySelector('script[data-ln-features]')?.textContent || '{}') || {};
    } catch {
        read = {};
    }
    return read;
}

/** This page's path and query without the website's base path: where a sign-in comes back to. */
export function herePath() {
    const b = base();
    const p = location.pathname;
    return ((b && p.startsWith(b) ? p.slice(b.length) : p) || '/') + location.search;
}

/** "Continue with Google": the website's start page, back to this page afterwards (pages/auth/google/start.ts). */
export const googleStartUrl = () => link(`/auth/google/start?next=${encodeURIComponent(herePath())}`);

/** "Sign in with Apple": the same, through pages/auth/apple/start.ts. */
export const appleStartUrl = () => link(`/auth/apple/start?next=${encodeURIComponent(herePath())}`);
