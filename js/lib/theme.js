import { signal } from './dom.js';
/** the browser bar's colour in each theme */
const BAR = { light: '#0f0b0a', dark: '#0a0706' };
/** the device's colour scheme (Windows, macOS, Android... set to dark) */
const DEVICE_DARK = matchMedia('(prefers-color-scheme: dark)');
/**
 * Light or dark, as the device is set: no button on the site. The choice is the `data-theme` attribute on <html>,
 * which the styles key their dark palette off; the script in the head of the layout sets it before the first paint,
 * so a dark visitor never sees a white flash. A change of the device's setting switches the open page too.
 */
export const dark = signal(document.documentElement.dataset['theme'] === 'dark');
function apply(next) {
    dark.set(next);
    const root = document.documentElement;
    if (next)
        root.dataset['theme'] = 'dark';
    else
        delete root.dataset['theme'];
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next ? BAR.dark : BAR.light);
}
apply(DEVICE_DARK.matches);
DEVICE_DARK.addEventListener?.('change', (event) => apply(event.matches));
