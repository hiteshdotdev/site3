import { profile, signOut } from './account.js';
import { $, $$, isPlainClick, link, storage } from './dom.js';
import { showPopup } from './popups.js';
import { toast } from './toast.js';
import { ROLE_LABELS } from './validators.js';
/** sessionStorage: a category chosen in the Collections menu of another page, for the landing page to open */
export const RANGE_KEY = 'lnRangeTab';
/**
 * The site header (components/Header.tsx): docks to the top edge once the page scrolls; on tablets and phones the
 * links are a drawer from the right. The pill under the desktop links glides to the one hovered and settles on the
 * page you are on.
 */
export function bindHeader() {
    const host = $('app-header');
    if (!host)
        return;
    bindCats(host);
    const bar = $('.hdr', host);
    const nav = $('.hdr__nav', host);
    const backdrop = $('.hdr__backdrop', host);
    const burger = $('.hdr__burger', host);
    const list = $('.hdr__list', host);
    const pill = $('.hdr__glider', host);
    /** the links with a menu under them (Collections, Segments) */
    const subs = $$('.hdr__item--sub', host);
    const me = $('.hdr__me', host);
    const meToggle = $('[data-me-toggle]', host);
    const menu = $('#account-menu', host);
    // ── state ──
    const setOpen = (open) => {
        nav.classList.toggle('is-open', open);
        backdrop.classList.toggle('is-visible', open);
        burger.setAttribute('aria-expanded', String(open));
    };
    /** Fold one menu open in the drawer (the others fold shut) ; null folds them all shut. */
    const setExpanded = (open) => {
        for (const sub of subs) {
            const on = sub === open;
            sub.classList.toggle('is-open', on);
            $('[data-hdr-expand]', sub)?.setAttribute('aria-expanded', String(on));
        }
    };
    const setMenu = (open) => {
        menu.hidden = !open;
        meToggle.setAttribute('aria-expanded', String(open));
    };
    const close = () => {
        setOpen(false);
        setMenu(false);
    };
    /** Shut whichever menu the choice was made in. */
    const dismiss = () => {
        close();
        for (const sub of subs)
            sub.classList.add('is-dismissed');
        // (the hover menu also stays open while something inside it has focus)
        document.activeElement?.blur();
    };
    // ── docked once scrolled ──
    const onScroll = () => bar.classList.toggle('is-stuck', window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('keydown', (event) => event.key === 'Escape' && close());
    // ── clicks ──
    burger.addEventListener('click', () => setOpen(true));
    for (const sub of subs) {
        $('[data-hdr-expand]', sub)?.addEventListener('click', () => setExpanded(sub.classList.contains('is-open') ? null : sub));
        sub.addEventListener('mouseleave', () => sub.classList.remove('is-dismissed'));
    }
    meToggle.addEventListener('click', () => setMenu(menu.hidden));
    host.addEventListener('click', (event) => {
        const target = event.target;
        // a category of the Collections menu : shown in the range browser of the landing page (the link goes there)
        const range = target.closest('[data-range]');
        if (range) {
            storage.set('session', RANGE_KEY, range.dataset['range']);
            document.dispatchEvent(new CustomEvent('ln:range', { detail: range.dataset['range'] }));
            dismiss();
            return;
        }
        const login = target.closest('[data-login]');
        if (login) {
            // Login opens the sign-in popup over the page (its link, My Account, is for a new tab)
            if (!isPlainClick(event))
                return;
            event.preventDefault();
            close();
            showPopup('auth');
            return;
        }
        if (target.closest('[data-logout]')) {
            close();
            toast('Signed out');
            // (an account page goes home once the server ended the session)
            const done = signOut();
            if (location.pathname.startsWith(link('/account')))
                done.then(() => (location.href = link('/')));
            return;
        }
        if (target.closest('[data-hdr-dismiss]'))
            dismiss();
        else if (target.closest('[data-hdr-close]'))
            close();
    });
    // A click anywhere outside the account menu shuts it ; so does tabbing out of it.
    document.addEventListener('click', (event) => {
        if (!menu.hidden && !me.contains(event.target))
            setMenu(false);
    });
    me.addEventListener('focusout', (event) => {
        const into = event.relatedTarget;
        if (into && !me.contains(into))
            setMenu(false);
    });
    profile.watch((p) => {
        // the account button's icon says who signed in (a customer, a dealer...) ; the menu's head only the name and contact
        const role = p?.role && ROLE_LABELS[p.role] ? p.role : 'customer';
        me.dataset['role'] = role;
        meToggle.setAttribute('aria-label', 'Account menu for ' + (p?.name ?? '') + ' (' + ROLE_LABELS[role] + ')');
        menu.setAttribute('aria-label', p?.name ?? '');
        if (!p)
            setMenu(false);
    });
    // ── the gliding pill under the menu (desktop) ──
    /** the link the pill is under, -1 for none */
    let glidingTo = -1;
    const links = () => $$(':scope > .hdr__item > .hdr__link', list);
    const glideTo = (target, slide = true) => {
        // (the drawer has no pill: the links there are a plain list)
        if (!window.matchMedia('(min-width: 1101px)').matches)
            return;
        const all = links();
        const index = target ? all.indexOf(target) : -1;
        if (index === glidingTo && slide)
            return;
        const from = glidingTo;
        glidingTo = index;
        all.forEach((each, i) => each.classList.toggle('is-lit', i === index));
        if (index < 0) {
            pill.classList.remove('is-on');
        }
        else {
            const box = target.getBoundingClientRect();
            const origin = list.getBoundingClientRect();
            // a first appearance, or a resize, places it at once; a move from one link to another slides
            const jump = !slide || from < 0;
            pill.classList.toggle('no-slide', jump);
            pill.style.setProperty('--x', `${box.left - origin.left}px`);
            pill.style.setProperty('--y', `${box.top - origin.top}px`);
            pill.style.setProperty('--w', `${box.width}px`);
            pill.style.setProperty('--h', `${box.height}px`);
            pill.classList.add('is-on');
            if (!jump) {
                // the liquid squash and stretch, started over for each move
                pill.classList.remove('is-moving');
                void pill.offsetWidth;
                pill.classList.add('is-moving');
            }
        }
        list.classList.add('has-glider');
    };
    /** Back to the page you are on (or out of sight, on a page the menu has no link to). */
    const glideHome = (slide = true) => glideTo($(':scope > .hdr__item > .hdr__link.is-active', list), slide);
    const onMenuOver = (event) => {
        const item = event.target?.closest('.hdr__list > .hdr__item');
        const target = item?.querySelector(':scope > .hdr__link');
        if (target)
            glideTo(target);
    };
    list.addEventListener('mouseover', onMenuOver);
    list.addEventListener('focusin', onMenuOver);
    list.addEventListener('mouseleave', () => glideHome());
    list.addEventListener('focusout', (event) => {
        const into = event.relatedTarget;
        if (!into || !list.contains(into))
            glideHome();
    });
    // the window changed size: the pill is measured again where it is, without a slide
    window.addEventListener('resize', () => glideTo(links()[glidingTo] ?? null, false));
    // placed without a slide at first, and again once the web fonts have set the links' widths
    glideHome(false);
    void document.fonts?.ready.then(() => glideHome(false));
}
/**
 * The row of categories under the header (components/Header.tsx) : when more than fit, it scrolls sideways - its
 * arrows on a desktop (each turns most of the row, by whole tiles), a drag with the mouse, a swipe or the trackpad.
 * On a desktop the row is as wide as the header's bar, and once they do not all fit its gap is set (--cats-gap) so
 * that as many whole tiles as fit, at least CATS_GAP apart, fill it from side to side. The row knows whether it
 * scrolls and is at an end (.is-scrollable, .at-start, .at-end), for its arrows.
 */
const CATS_GAP = 20;
function bindCats(host) {
    const nav = $('[data-cats]', host);
    const list = nav && $('.hdr__cats-list', nav);
    if (!list)
        return;
    const desktop = window.matchMedia('(min-width: 901px)');
    /** the width of one tile and the gap after it */
    const step = () => {
        const first = list.firstElementChild;
        return first ? first.getBoundingClientRect().width + (parseFloat(getComputedStyle(list).columnGap) || 0) : 0;
    };
    /** on a desktop, when they do not all fit : the gap with which the whole tiles that fit fill the row */
    const fitGap = () => {
        list.style.removeProperty('--cats-gap');
        const first = list.firstElementChild;
        if (!first || !desktop.matches)
            return;
        const tile = first.getBoundingClientRect().width;
        const room = list.clientWidth;
        const count = list.children.length;
        const fit = Math.floor((room + CATS_GAP) / (tile + CATS_GAP));
        if (fit < 2)
            return;
        if (count > fit)
            list.style.setProperty('--cats-gap', `${(room - fit * tile) / (fit - 1)}px`);
        // (they all fit, but not with the usual gap : a smaller one, so none scrolls for a few pixels)
        else if (count > 1 && list.scrollWidth > room + 1)
            list.style.setProperty('--cats-gap', `${(room - count * tile) / (count - 1)}px`);
    };
    const update = () => {
        const max = list.scrollWidth - list.clientWidth;
        const scrollable = max > 2;
        nav.classList.toggle('is-scrollable', scrollable);
        nav.classList.toggle('at-start', !scrollable || list.scrollLeft <= 2);
        nav.classList.toggle('at-end', !scrollable || list.scrollLeft >= max - 2);
    };
    const layout = () => {
        fitGap();
        update();
    };
    const turn = (way) => {
        const by = step();
        const tiles = by ? Math.max(1, Math.floor((list.clientWidth * 0.6) / by)) : 0;
        list.scrollBy({ left: way * (tiles ? tiles * by : Math.max(160, list.clientWidth * 0.6)), behavior: 'smooth' });
    };
    $('[data-cats-prev]', nav)?.addEventListener('click', () => turn(-1));
    $('[data-cats-next]', nav)?.addEventListener('click', () => turn(1));
    list.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', layout);
    if ('ResizeObserver' in window)
        new ResizeObserver(layout).observe(list);
    void document.fonts?.ready.then(layout);
    layout();
    // ── a drag with the mouse (a touch scrolls on its own) ; a drag is not a click on the tile it ends on ──
    let start = null;
    let dragged = false;
    list.addEventListener('pointerdown', (event) => {
        if (event.pointerType !== 'mouse' || event.button !== 0 || !nav.classList.contains('is-scrollable'))
            return;
        start = { x: event.clientX, left: list.scrollLeft };
        dragged = false;
    });
    window.addEventListener('pointermove', (event) => {
        if (!start)
            return;
        const dx = event.clientX - start.x;
        if (!dragged && Math.abs(dx) < 6)
            return;
        dragged = true;
        list.classList.add('is-dragging');
        list.scrollLeft = start.left - dx;
    });
    window.addEventListener('pointerup', () => {
        if (!start)
            return;
        start = null;
        list.classList.remove('is-dragging');
    });
    list.addEventListener('click', (event) => {
        if (!dragged)
            return;
        event.preventDefault();
        event.stopPropagation();
        dragged = false;
    }, true);
    // (the pictures are not dragged out as files)
    list.addEventListener('dragstart', (event) => event.preventDefault());
}
