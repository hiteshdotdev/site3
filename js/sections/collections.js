import { $, $$, storage } from '../lib/dom.js';
import { RANGE_KEY } from '../lib/header.js';
/**
 * The range browsed by category (components/Collections.tsx): the picture tabs, and the chosen category's parts — the
 * first open again whenever the category changes, -1 when all are shut. The header's Collections menu picks the
 * category too : on this page by an `ln:range` event, from another page by sessionStorage.
 */
export default function collections(host) {
    const tabs = $$('[data-tab]', host);
    const panels = $$('[data-panel]', host);
    let active = 0;
    let open = 0;
    function paintParts() {
        const panel = panels[active];
        for (const el of $$('[data-part]', panel)) {
            const on = Number(el.dataset['part']) === open;
            el.classList.toggle(el.classList.contains('spot') ? 'is-on' : 'is-open', on);
            $('.parts__btn', el)?.setAttribute('aria-expanded', String(on));
        }
    }
    function select(index, scrollRow = true) {
        active = index;
        open = 0;
        tabs.forEach((tab, i) => {
            tab.classList.toggle('is-active', i === index);
            tab.setAttribute('aria-selected', String(i === index));
            tab.tabIndex = i === index ? 0 : -1;
        });
        panels.forEach((panel, i) => {
            panel.classList.toggle('is-active', i === index);
            panel.hidden = i !== index;
        });
        paintParts();
        // (a panel shown now has its reveals still to come : they are in view already)
        for (const el of $$('[data-reveal]', panels[index]))
            el.classList.add('is-in');
        // Should the tiles ever be one scrolling row: bring the chosen one to the middle of it. Only the row is
        // scrolled, never the page — the header's menu is scrolling the page here at the same time.
        const tab = tabs[index];
        const row = tab.parentElement;
        if (!scrollRow || row.scrollWidth <= row.clientWidth)
            return;
        const gap = tab.getBoundingClientRect().left - row.getBoundingClientRect().left;
        row.scrollTo({ left: row.scrollLeft + gap - (row.clientWidth - tab.offsetWidth) / 2, behavior: 'smooth' });
    }
    const selectId = (id) => {
        const index = tabs.findIndex((tab) => tab.dataset['tab'] === id);
        if (index >= 0)
            select(index);
    };
    tabs.forEach((tab, index) => {
        tab.addEventListener('click', () => select(index));
        // Arrow keys move between tabs, Home and End jump to the ends — the usual tab-list keys.
        tab.addEventListener('keydown', (event) => {
            const last = tabs.length - 1;
            const next = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last }[event.key];
            if (next === undefined)
                return;
            event.preventDefault();
            select(next);
            tabs[next].focus({ preventScroll: true });
        });
    });
    // Opens a part, or shuts it when it is the one already open — from the list or a dot on the picture.
    host.addEventListener('click', (event) => {
        const toggle = event.target.closest('[data-part-toggle]');
        if (!toggle)
            return;
        const index = Number(toggle.dataset['partToggle']);
        open = open === index ? -1 : index;
        paintParts();
    });
    document.addEventListener('ln:range', (event) => selectId(event.detail));
    // a category chosen in the header of another page
    const asked = storage.get('session', RANGE_KEY);
    if (asked) {
        storage.remove('session', RANGE_KEY);
        selectId(asked);
    }
}
