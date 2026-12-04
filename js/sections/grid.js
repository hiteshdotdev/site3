import { $, $$ } from '../lib/dom.js';
import { dropdown } from '../lib/dropdown.js';
/** 24999 → "₹24,999" */
const money = (n) => '₹' + n.toLocaleString('en-IN');
/**
 * A collection's grid (components/ReclinerGrid.tsx) : the filters in a sidebar (wide screens) or a panel from the side
 * — the price when the chairs have one (a slider and two lists), and the tick boxes of the page's filters — shown as
 * chips once chosen ; the sort orders in a listbox ; the cards the server wrote, hidden and put in order. A grid with no
 * filters (a plain grid) has only the count, the views and the sort.
 */
export default function grid(host) {
    /** `price` : the slider's ends and step (null : no prices) ; `modes` : how each part of the filters matches ; `unit` : one card, many */
    const { price, modes, unit, all } = JSON.parse(host.dataset['grid']);
    const floor = price?.floor ?? 0;
    const ceil = price?.ceil ?? 0;
    const step = price?.step ?? 1;
    const rail = $('[data-rail]', host);
    const cards = $$('li.product', rail);
    const lo = $('[data-lo]', host);
    const hi = $('[data-hi]', host);
    const drawer = $('[data-drawer]', host);
    const backdrop = $('.drawer-backdrop', host);
    const openButton = $('[data-filters-open]', host);
    /** the dropdowns (Sort by, Min, Max), made further down */
    const dropdowns = [];
    /** `picked` : the ticked options, `kind:value` (`tag:New`, `off:25`, `range:Premium`), in the order they were ticked */
    const state = { lo: floor, hi: ceil, picked: new Set(), sort: 'featured' };
    const priceSet = () => !!price && (state.lo > floor || state.hi < ceil);
    const activeCount = () => (priceSet() ? 1 : 0) + state.picked.size;
    const pct = (n) => ((n - floor) / (ceil - floor)) * 100 + '%';
    const chosen = (kind) => [...state.picked].filter((k) => k.startsWith(kind + ':')).map((k) => k.slice(kind.length + 1));
    /**
     * A card is shown when it is in the price range, and matches each part of the filters something is ticked in : one
     * of its values ticked (`any`), or its number at least the smallest ticked (`min`, the discount).
     */
    function matches(li) {
        if (price) {
            const amount = Number(li.dataset['price']);
            if (amount < state.lo || amount > state.hi)
                return false;
        }
        for (const [kind, mode] of Object.entries(modes)) {
            const ticked = chosen(kind);
            if (!ticked.length)
                continue;
            const value = li.getAttribute('data-f-' + kind) ?? '';
            if (mode === 'min') {
                if (!(Number(value) >= Math.min(...ticked.map(Number))))
                    return false;
            }
            else {
                const has = value.split('|');
                if (!ticked.some((v) => has.includes(v)))
                    return false;
            }
        }
        return true;
    }
    // ── the cards ──
    /** the cards not yet in view rise in row by row as the page scrolls, each a little after the one on its left */
    function stagger(order) {
        const cols = Math.max(1, getComputedStyle(rail).gridTemplateColumns.split(' ').filter(Boolean).length);
        order.forEach((li, i) => {
            if (!li.classList.contains('is-in'))
                li.style.setProperty('--reveal-delay', `${(i % cols) * 90}ms`);
        });
    }
    // a card's photo shimmers until it has loaded, then fades in (a photo that fails shows the plain box)
    for (const img of $$('.product__media img', rail)) {
        if (img.complete && img.naturalWidth)
            continue;
        const media = img.parentElement;
        media.classList.add('is-loading');
        const done = () => media.classList.remove('is-loading');
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
    }
    const n = (li, key) => Number(li.dataset[key]);
    /** the sort orders : by price (when the chairs have one), by discount, by name, or as the server wrote them */
    const SORTS = {
        low: (a, b) => n(a, 'price') - n(b, 'price'),
        high: (a, b) => n(b, 'price') - n(a, 'price'),
        off: (a, b) => n(b, 'off') - n(a, 'off'),
        az: (a, b) => a.dataset['name'].localeCompare(b.dataset['name']),
        za: (a, b) => b.dataset['name'].localeCompare(a.dataset['name']),
        featured: (a, b) => n(a, 'order') - n(b, 'order'),
    };
    function paint() {
        const shown = cards.filter(matches);
        const order = [...shown].sort(SORTS[state.sort] ?? SORTS.featured);
        for (const li of cards)
            li.hidden = !shown.includes(li);
        rail.append(...order);
        rail.hidden = !shown.length;
        stagger(order);
        $('[data-empty]', host).hidden = !!shown.length;
        for (const el of $$('[data-shown]', host)) {
            if (el.textContent === String(shown.length))
                continue;
            el.textContent = String(shown.length);
            // the toolbar's number pops as it changes
            if (el.classList.contains('count__num')) {
                el.classList.remove('is-bump');
                void el.offsetWidth;
                el.classList.add('is-bump');
            }
        }
        // what the number in the toolbar counts: the whole range, or the ones that match the filters
        const count = activeCount();
        $('[data-count-unit]', host).textContent = shown.length === 1 ? unit[0] : unit[1];
        $('[data-count-sub]', host).textContent = count ? `Match your ${count === 1 ? 'filter' : 'filters'}, out of ${cards.length}` : all;
        sortDropdown.set(state.sort);
        // (a plain grid stops here : no filters)
        if (!drawer)
            return;
        // the chips
        for (const badge of $$('[data-active-count]', host)) {
            badge.hidden = !count;
            badge.textContent = String(count);
        }
        const sub = $('[data-filters-sub]', host);
        sub.hidden = !count;
        sub.textContent = count ? `${count} applied` : '';
        const priceChip = $('[data-chip-price]', host);
        if (priceChip) {
            priceChip.hidden = !priceSet();
            $('[data-chip-price-text]', priceChip).textContent = `${money(state.lo)} – ${money(state.hi)}`;
            priceChip.setAttribute('aria-label', `Remove price filter, ${money(state.lo)} to ${money(state.hi)}`);
        }
        // (in the order they were picked)
        const chips = $('.chips', host);
        chips.classList.toggle('is-empty', !count);
        for (const key of state.picked) {
            const chip = $(`[data-chip="${key}"]`, chips);
            chip.hidden = false;
            chips.insertBefore(chip, $('[data-clear-all-chip]', chips));
        }
        for (const chip of $$('[data-chip]', chips))
            if (!state.picked.has(chip.dataset['chip']))
                chip.hidden = true;
        $('[data-clear-all-chip]', host).hidden = count <= 1;
        // the panel
        if (price) {
            lo.value = String(state.lo);
            hi.value = String(state.hi);
            lo.setAttribute('aria-valuetext', money(state.lo));
            hi.setAttribute('aria-valuetext', money(state.hi));
            const track = $('[data-range-track]', host);
            track.style.setProperty('--lo', pct(state.lo));
            track.style.setProperty('--hi', pct(state.hi));
            minDropdown.set(state.lo, state.lo === floor ? 'Min' : money(state.lo));
            maxDropdown.set(state.hi, state.hi === ceil ? 'Max' : money(state.hi));
        }
        for (const box of $$('input[data-opt]', host))
            box.checked = state.picked.has(box.dataset['opt']);
        for (const clear of $$('button.drawer__clear', host))
            clear.disabled = !count;
        $('.drawer__reset', host).disabled = !count;
    }
    const resetPrice = () => {
        state.lo = floor;
        state.hi = ceil;
    };
    const clearAll = () => {
        resetPrice();
        state.picked.clear();
    };
    const toggle = (key) => {
        if (!state.picked.delete(key))
            state.picked.add(key);
    };
    // ── the filter panel ──
    // (a sidebar always there on wide screens ; on smaller ones a panel the Filters button opens, a dialog while open)
    const wide = window.matchMedia('(min-width: 1200px)');
    const isOpen = () => !!drawer?.classList.contains('is-open');
    const openFilters = () => {
        if (!drawer || wide.matches)
            return;
        drawer.classList.add('is-open');
        drawer.setAttribute('role', 'dialog');
        drawer.setAttribute('aria-modal', 'true');
        backdrop.hidden = false;
        openButton.setAttribute('aria-expanded', 'true');
        document.body.style.overflow = 'hidden';
        // the panel's close button takes focus as soon as the panel is there
        $('.drawer__close', drawer)?.focus();
    };
    const closeFilters = (refocus = true) => {
        if (!isOpen())
            return;
        drawer.classList.remove('is-open');
        drawer.removeAttribute('role');
        drawer.removeAttribute('aria-modal');
        backdrop.hidden = true;
        openButton.setAttribute('aria-expanded', 'false');
        document.body.style.overflow = '';
        if (refocus)
            openButton.focus();
    };
    // the panel open on a small screen turns into the sidebar when the screen widens
    wide.addEventListener('change', () => {
        if (wide.matches)
            closeFilters(false);
    });
    // the two handles never cross: each stops a step short of the other (the two lists the same)
    const setLo = (value) => {
        state.lo = Math.min(value, state.hi - step);
        paint();
    };
    const setHi = (value) => {
        state.hi = Math.max(value, state.lo + step);
        paint();
    };
    let minDropdown;
    let maxDropdown;
    if (price) {
        lo.addEventListener('input', () => setLo(Number(lo.value)));
        hi.addEventListener('input', () => setHi(Number(hi.value)));
        minDropdown = dropdown($('[data-dd="min"]', host), (value) => setLo(Number(value)), dropdowns);
        maxDropdown = dropdown($('[data-dd="max"]', host), (value) => setHi(Number(value)), dropdowns);
    }
    // the tick boxes
    host.addEventListener('change', (event) => {
        const box = event.target.closest?.('input[data-opt]');
        if (!box)
            return;
        toggle(box.dataset['opt']);
        paint();
    });
    // ── the sort dropdown ──
    const sortDropdown = dropdown($('[data-dd="sort"]', host), (sort) => {
        state.sort = sort;
        paint();
    }, dropdowns);
    // a click anywhere else closes an open dropdown ; Escape closes it, else the filter panel
    document.addEventListener('click', (event) => {
        for (const dd of dropdowns)
            if (dd.isOpen() && !dd.box.contains(event.target))
                dd.close(false);
    });
    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape')
            return;
        const open = dropdowns.find((dd) => dd.isOpen());
        if (open)
            open.close(true);
        else
            closeFilters();
    });
    // ── grid or list ──
    // (remembered on this device ; the page shows the grid when the browser keeps nothing)
    const VIEW_KEY = 'ln-recliner-view';
    const setView = (view, remember) => {
        rail.classList.toggle('is-list', view === 'list');
        for (const button of $$('[data-view]', host)) {
            const on = button.dataset['view'] === view;
            button.classList.toggle('is-on', on);
            button.setAttribute('aria-pressed', String(on));
        }
        stagger(cards.filter((li) => !li.hidden));
        if (remember) {
            try {
                localStorage.setItem(VIEW_KEY, view);
            }
            catch {
                // (no storage : the view lasts as long as the page)
            }
        }
    };
    try {
        if (localStorage.getItem(VIEW_KEY) === 'list')
            setView('list', false);
    }
    catch {
        // (no storage : the grid)
    }
    // ── the buttons ──
    host.addEventListener('click', (event) => {
        const target = event.target;
        const view = target.closest('[data-view]');
        if (view)
            return setView(view.dataset['view'], true);
        if (target.closest('[data-filters-open]'))
            return openFilters();
        if (target.closest('[data-filters-close]'))
            return closeFilters();
        const fold = target.closest('[data-group-toggle]');
        if (fold) {
            // a part of the filters folded away, or opened again
            const open = fold.getAttribute('aria-expanded') !== 'true';
            fold.setAttribute('aria-expanded', String(open));
            $('#' + fold.getAttribute('aria-controls'), host).hidden = !open;
            return;
        }
        if (target.closest('[data-clear-all], [data-clear-all-chip]'))
            clearAll();
        else if (target.closest('[data-chip-price]'))
            resetPrice();
        else {
            const chip = target.closest('[data-chip]');
            if (!chip)
                return;
            toggle(chip.dataset['chip']);
        }
        paint();
    });
    paint();
}
