import { base } from '../lib/dom.js';
/**
 * Back of a page's banner (components/PageBanner.tsx `back`, a blog post's) : the page before, when it is one of this
 * website, so the Blogs page opens again on the category and page it showed ; else the link (the Blogs page). A new
 * tab, or a ctrl-click, keeps the link.
 */
export default function back(a) {
    a.addEventListener('click', (event) => {
        const plain = event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
        if (plain && cameFromSite()) {
            event.preventDefault();
            history.back();
        }
    });
}
/** the page before is one of this website's */
function cameFromSite() {
    if (history.length < 2 || !document.referrer)
        return false;
    try {
        const before = new URL(document.referrer);
        return before.origin === location.origin && (before.pathname + '/').startsWith(base() + '/');
    }
    catch {
        return false;
    }
}
