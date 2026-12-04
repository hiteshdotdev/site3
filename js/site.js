// The script of every page (pages/_layout.tsx) : the header, the floating buttons, the loader, the popups' shell, the
// likes, the signed-in parts, the reveals and the "#section" links. The code of a section is loaded only on the pages
// that have it (SECTIONS) : public/js/sections/<name>.js.
//
// Plain ES modules, sent as they are : a relative import names its file with `.js`.
import { bindAccount } from './lib/account.js';
import { bindAnalytics } from './lib/analytics.js';
import { bindCart } from './lib/cart.js';
import { bindHashLinks, bindPreloader, bindReveal } from './lib/chrome.js';
import { $$, ready } from './lib/dom.js';
import { bindFabs } from './lib/fabs.js';
import { bindHeader } from './lib/header.js';
// the dark theme follows the device's setting, also when it changes while the page is open
import './lib/theme.js';
import { bindLikes } from './lib/liked.js';
import { bindPopups } from './lib/popups.js';
import { bindTopbar } from './lib/topbar.js';
/** what a page holds, and the code that makes it work */
const SECTIONS = [
    ['[data-posts]', () => import('./sections/blogs.js')],
    ['[data-share-post]', () => import('./sections/share.js')],
    ['[data-page-back]', () => import('./sections/back.js')],
    ['[data-grid]', () => import('./sections/grid.js')],
    ['[data-gallery]', () => import('./sections/product.js')],
    ['[data-reviews]', () => import('./sections/reviews.js')],
    ['[data-stats]', () => import('./sections/stats.js')],
    ['[data-glow]', () => import('./sections/glow.js')],
    ['[data-enquire]', () => import('./sections/enquire.js')],
    ['[data-contact]', () => import('./sections/contact.js')],
    ['[data-faqs]', () => import('./sections/faqs.js')],
    ['[data-awards]', () => import('./sections/awards.js')],
    ['[data-legal]', () => import('./sections/legal.js')],
    ['[data-hero-slider]', () => import('./sections/hero-slider.js')],
    ['[data-film]', () => import('./sections/film.js')],
    ['[data-collections]', () => import('./sections/collections.js')],
    ['[data-videos]', () => import('./sections/videos.js')],
    ['[data-shop-look]', () => import('./sections/shop-look.js')],
    ['[data-franchise]', () => import('./sections/franchise.js')],
    ['[data-careers]', () => import('./sections/careers.js')],
    ['[data-advertisements]', () => import('./sections/advertisements.js')],
    ['[data-video-page]', () => import('./sections/video-page.js')],
    ['[data-ar]', () => import('./sections/ar.js')],
    ['app-enquiry-popup', () => import('./sections/enquiry-popup.js')],
    ['[data-finder]', () => import('./sections/finder.js')],
    ['[data-auth]', () => import('./sections/auth-popup.js')],
    ['[data-account-layout]', () => import('./sections/account.js')],
    ['[data-service]', () => import('./sections/service.js')],
    ['[data-showrooms]', () => import('./sections/store.js')],
    ['[data-atlas]', () => import('./sections/atlas-map.js')],
    ['[data-projects]', () => import('./sections/projects.js')],
    ['[data-setup]', () => import('./sections/setup.js')],
    ['[data-cart]', () => import('./sections/cart.js')],
    ['[data-order-placed]', () => import('./sections/order-placed.js')],
    ['[data-track-order]', () => import('./sections/track-order.js')],
    ['[data-invoice]', () => import('./sections/invoice.js')],
    ['[data-shop-form]', () => import('./sections/forms.js')],
];
ready(() => {
    bindAnalytics();
    bindPreloader();
    bindPopups();
    bindHeader();
    bindTopbar();
    bindAccount();
    bindCart();
    bindLikes();
    bindFabs();
    bindReveal();
    bindHashLinks();
    for (const [selector, load] of SECTIONS) {
        const roots = $$(selector);
        if (!roots.length)
            continue;
        load()
            .then((section) => roots.forEach((root) => section.default(root)))
            .catch((error) => console.error(`${selector} :`, error));
    }
});
