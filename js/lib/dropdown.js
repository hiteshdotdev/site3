import { $, $$ } from './dom.js';
/**
 * A dropdown (ReclinerGrid.tsx's Sort by and prices ; a recliner page's Seating options and Recliner variant) : a
 * button that opens a listbox, worked with the pointer or the arrow keys, Enter or Space to pick. `onPick` gets the picked option's value ; `set` shows a value
 * on the button (its option ticked, when it has one : the slider stops every ₹1,000, the lists every ₹5,000).
 */
export function dropdown(box, onPick, all) {
    const button = $('[data-dd-button]', box);
    const list = $('[data-dd-list]', box);
    const options = $$('[role="option"]', list);
    let active = 0;
    const isOpen = () => !list.hidden;
    /** the option the arrow keys (or the pointer) are on, kept in sight in the list */
    const mark = (scroll) => {
        options.forEach((option, i) => option.classList.toggle('is-active', i === active));
        list.setAttribute('aria-activedescendant', options[active].id);
        const on = options[active];
        if (!scroll)
            return;
        if (on.offsetTop < list.scrollTop)
            list.scrollTop = on.offsetTop;
        else if (on.offsetTop + on.offsetHeight > list.scrollTop + list.clientHeight)
            list.scrollTop = on.offsetTop + on.offsetHeight - list.clientHeight;
    };
    const open = () => {
        for (const other of all)
            if (other !== api)
                other.close(false);
        active = Math.max(0, options.findIndex((o) => o.classList.contains('is-on')));
        list.hidden = false;
        button.classList.add('is-open');
        button.setAttribute('aria-expanded', 'true');
        mark(true);
        list.focus({ preventScroll: true });
    };
    const close = (refocus) => {
        if (!isOpen())
            return;
        list.hidden = true;
        button.classList.remove('is-open');
        button.setAttribute('aria-expanded', 'false');
        if (refocus)
            button.focus({ preventScroll: true });
    };
    const pick = (i) => {
        close(true);
        onPick(options[i].dataset['value']);
    };
    button.addEventListener('click', () => (isOpen() ? close(true) : open()));
    // the arrow keys on the closed button open the list
    button.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            open();
        }
    });
    list.addEventListener('keydown', (event) => {
        const last = options.length - 1;
        const moves = {
            ArrowDown: () => Math.min(active + 1, last),
            ArrowUp: () => Math.max(active - 1, 0),
            Home: () => 0,
            End: () => last,
        };
        if (moves[event.key]) {
            event.preventDefault();
            active = moves[event.key]();
            mark(true);
        }
        else if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            pick(active);
        }
        else if (event.key === 'Tab') {
            close(false);
        }
    });
    options.forEach((option, i) => {
        option.addEventListener('click', () => pick(i));
        option.addEventListener('mouseenter', () => {
            active = i;
            mark(false);
        });
    });
    const api = {
        box,
        isOpen,
        close,
        set(value, label) {
            let shown = label;
            for (const option of options) {
                const on = option.dataset['value'] === String(value);
                option.classList.toggle('is-on', on);
                option.setAttribute('aria-selected', String(on));
                $('[data-tick]', option)?.toggleAttribute('hidden', !on);
                if (on && shown === undefined)
                    shown = option.textContent.trim();
            }
            $('[data-dd-value]', box).textContent = shown ?? '';
        },
    };
    all.push(api);
    return api;
}
