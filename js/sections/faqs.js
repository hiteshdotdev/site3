import { $, $$ } from '../lib/dom.js';
/**
 * The FAQs page (pages/faqs.tsx) : one category on show at a time, and in it one answer open at a time (-1 : all
 * shut, as they are at first and whenever the category changes). The categories are tabs : the arrow keys move
 * between them, Home and End jump to the ends.
 */
export default function faqs(host) {
    const tabs = $$('[data-tab]', host);
    const panels = $$('[data-panel]', host);
    let active = 0;
    let open = -1;
    function paintAnswers() {
        for (const el of $$('[data-faq]', panels[active])) {
            const on = Number(el.dataset['faq']) === open;
            el.classList.toggle('is-open', on);
            $('.faq__q', el)?.setAttribute('aria-expanded', String(on));
            $('.faq__a', el).inert = !on;
        }
    }
    function select(index) {
        if (index === active)
            return;
        active = index;
        open = -1;
        tabs.forEach((tab, i) => {
            tab.classList.toggle('is-active', i === index);
            tab.setAttribute('aria-selected', String(i === index));
            tab.tabIndex = i === index ? 0 : -1;
        });
        panels.forEach((panel, i) => (panel.hidden = i !== index));
        paintAnswers();
        // The chips (tablets, phones) are one scrolling row : bring the chosen one to the middle of it.
        const tab = tabs[index];
        const row = tab.parentElement;
        if (row.scrollWidth <= row.clientWidth)
            return;
        const gap = tab.getBoundingClientRect().left - row.getBoundingClientRect().left;
        row.scrollTo({ left: row.scrollLeft + gap - (row.clientWidth - tab.offsetWidth) / 2, behavior: 'smooth' });
    }
    tabs.forEach((tab, index) => {
        tab.addEventListener('click', () => select(index));
        tab.addEventListener('keydown', (event) => {
            const last = tabs.length - 1;
            const next = index === last ? 0 : index + 1;
            const prev = index === 0 ? last : index - 1;
            const to = { ArrowRight: next, ArrowDown: next, ArrowLeft: prev, ArrowUp: prev, Home: 0, End: last }[event.key];
            if (to === undefined)
                return;
            event.preventDefault();
            select(to);
            tabs[to].focus({ preventScroll: true });
        });
    });
    // Opens a question, or shuts it when it is the one already open.
    host.addEventListener('click', (event) => {
        const toggle = event.target.closest('[data-faq-toggle]');
        if (!toggle)
            return;
        const index = Number(toggle.dataset['faqToggle']);
        open = open === index ? -1 : index;
        paintAnswers();
        if (open !== index)
            return;
        // The answer that shuts above may pull this question up under the header : bring it back once it has.
        setTimeout(() => {
            const top = toggle.getBoundingClientRect().top;
            const header = parseFloat(getComputedStyle(host).getPropertyValue('--header-h')) || 72;
            if (top < header || top > window.innerHeight - 80)
                toggle.scrollIntoView({ block: 'start' });
        }, 420);
    });
}
