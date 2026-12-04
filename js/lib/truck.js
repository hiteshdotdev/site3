import { raw } from './view.js';

/**
 * The little delivery truck of a `.truck-btn` (site.css), a recliner on its bed, facing right: it drives in beside the
 * button's label under the pointer and away with the chair on a click. Used by Login and Place order; the
 * server draws the same one for Buy now (components/Truck.tsx) : change both together.
 */
export const TRUCK = raw(`<svg class="truck" viewBox="0 0 64 36" aria-hidden="true" focusable="false">
    <circle class="truck__puff" cx="3" cy="25" r="2.4" />
    <circle class="truck__puff" cx="3" cy="25" r="2.4" />
    <circle class="truck__puff" cx="3" cy="25" r="2.4" />
    <g class="truck__body">
        <path class="truck__chair" d="M11.2 22 9.4 9a3.8 3.8 0 0 1 3.7-4.4h2.2a3.8 3.8 0 0 1 3.8 3.6l.3 5.2h12.2a3.4 3.4 0 0 1 3.4 3.4V22Z" />
        <path class="truck__seam" d="M10.2 10.6q4.4-1.6 8.8-.2M19.8 17h13.4" />
        <rect class="truck__bed" x="5" y="22" width="36" height="4.5" rx="1.2" />
        <rect class="truck__pipe" x="2.5" y="24.2" width="3" height="1.6" rx="0.6" />
        <path class="truck__cab" d="M40 26.5V13a2 2 0 0 1 2-2h8.6a2 2 0 0 1 1.6.8l5.2 6.6a2 2 0 0 1 .4 1.2v4.9a2 2 0 0 1-2 2Z" />
        <path class="truck__window" d="M44 14h6.2l4.2 5.4H44Z" />
        <rect class="truck__light" x="56.4" y="21" width="1.8" height="2.2" rx="0.6" />
    </g>
    <g class="truck__wheel"><circle cx="15" cy="28.6" r="4.6" /><circle class="truck__hub" cx="15" cy="28.6" r="1.6" /><path class="truck__spoke" d="M15 28.6v-3.6" /></g>
    <g class="truck__wheel"><circle cx="49" cy="28.6" r="4.6" /><circle class="truck__hub" cx="49" cy="28.6" r="1.6" /><path class="truck__spoke" d="M49 28.6v-3.6" /></g>
</svg>`);

/** how long the truck takes to drive off (site.css, truck--away) */
const DRIVE_OFF_MS = 600;

/**
 * Sends a `.truck-btn`'s truck off with its chair (aria-busy), then goes to `href`; without motion, straight there.
 * Back on the page (kept in memory by the browser), the button is ready again. Returns false while it is already
 * going.
 */
export function driveOff(button, href) {
    if (button.getAttribute('aria-busy') === 'true') return false;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        location.href = href;
        return true;
    }
    button.setAttribute('aria-busy', 'true');
    window.addEventListener('pageshow', (event) => event.persisted && button.removeAttribute('aria-busy'), { once: true });
    setTimeout(() => (location.href = href), DRIVE_OFF_MS);
    return true;
}
