// The website's actions, for the ad tags of Settings → Website plugins: public/js/lib/plugins.js turns them into
// conversions. Only what a conversion needs travels: a product id, which form, an order's number and value, never a
// name, a phone or an email. A page without plugins (no #ln-plugins, components/Plugins.tsx) keeps nothing.

let on = null;

/** Notes one action (`name`, and what it is about) for the plugins of the page. */
export function emit(name, data = {}) {
    try {
        if (on === null) on = !!document.getElementById('ln-plugins');
        if (!on) return;
        (window.lnMarketing = window.lnMarketing || []).push({ name, data });
    } catch {
        // the plugins never break the page
    }
}
