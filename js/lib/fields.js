/**
 * The account pages' fields in the website's look (the Angular site's dropdown : My Orders' status, an address's State).
 * A select opens its options in a list of that look, a date field a calendar of it (the days ; its title opens the
 * years, then the months, as the Angular site's date picker), both drawn in one <app-field-pop> on the page ; a
 * checkbox is only CSS (account.css). The select and the date input stay the fields : a pick sets their value and sends
 * input and change, so the forms (sections/forms.js) and the pages' own code (sections/account.js) work as they were,
 * also when a page redraws its form (the listeners are on the host, not on the fields). Touch screens keep the phone's
 * own pickers ; `data-native` keeps a field the browser's.
 */

const FINE = matchMedia('(hover: hover) and (pointer: fine)');
const SELECT = '.acct__main select:not([multiple]):not([size]):not([data-native])';
const DATE = '.acct__main input[type="date"]:not([data-native])';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEK = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
/** years on a page of the years view : six rows of four */
const YEARS = 24;

const icon = (d, width = '2') =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}" /></svg>`;
const TICK = icon('m5 12.5 4.5 4.5L19 7.5', '2.2');
const PREV = icon('m15 18-6-6 6-6');
const NEXT = icon('m9 18 6-6-6-6');
const CARET = icon('m6 9 6 6 6-6');

const pad = (n) => String(n).padStart(2, '0');
/** a day as the date input's value : yyyy-mm-dd */
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** a date input's value (or its min, its max) as a day, null for none */
const parse = (text) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text || '');
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
};
const sameDay = (a, b) => !!a && !!b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
/** a field changed as by the person : its page's code and its form hear it */
const fire = (field) => {
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
};

export function themedFields(host) {
    const pop = document.createElement('app-field-pop');
    pop.hidden = true;
    document.body.append(pop);
    // (a click in the list or the calendar leaves the focus on the field)
    pop.addEventListener('mousedown', (event) => event.preventDefault());

    /** the field whose list or calendar is open */
    let anchor = null;
    /** what is open : its keys, and what a typed date does */
    let open = null;

    function close() {
        if (!anchor) return;
        anchor.removeAttribute('aria-expanded');
        anchor.removeAttribute('aria-activedescendant');
        anchor = null;
        open = null;
        pop.hidden = true;
        pop.replaceChildren();
        document.removeEventListener('pointerdown', outside, true);
        removeEventListener('resize', close);
        removeEventListener('scroll', place, true);
    }
    function show(field, what, content) {
        anchor = field;
        open = what;
        pop.replaceChildren(content);
        pop.hidden = false;
        field.setAttribute('aria-expanded', 'true');
        place();
        document.addEventListener('pointerdown', outside, true);
        addEventListener('resize', close);
        addEventListener('scroll', place, true);
    }
    function outside(event) {
        if (!pop.contains(event.target) && event.target !== anchor) close();
    }
    /** under the field, or over it when the screen has no room below */
    function place() {
        if (!anchor) return;
        if (!anchor.isConnected) return close();
        const r = anchor.getBoundingClientRect();
        pop.style.minWidth = pop.dataset['kind'] === 'list' ? `${r.width}px` : '';
        const { offsetWidth: w, offsetHeight: h } = pop;
        const up = innerHeight - r.bottom < h + 16 && r.top > innerHeight - r.bottom;
        pop.classList.toggle('is-up', up);
        pop.style.top = `${(up ? r.top - h - 8 : r.bottom + 8) + scrollY}px`;
        pop.style.left = `${Math.max(8, Math.min(r.left, document.documentElement.clientWidth - w - 8)) + scrollX}px`;
    }

    // ── a select : its options in the dropdown's list ──
    function openSelect(select) {
        close();
        const items = [];
        const ul = document.createElement('ul');
        ul.className = 'fp-list';
        ul.id = 'fp-list';
        ul.setAttribute('role', 'listbox');
        const name = select.labels?.[0]?.textContent.replace('*', '').trim();
        if (name) ul.setAttribute('aria-label', name);
        const add = (option, off) => {
            if (option.hidden) return;
            const li = document.createElement('li');
            li.className = option.value === '' ? 'fp-opt is-empty' : 'fp-opt';
            li.id = 'fp-opt-' + items.length;
            li.setAttribute('role', 'option');
            li.setAttribute('aria-selected', String(option.selected));
            if (off || option.disabled) li.setAttribute('aria-disabled', 'true');
            const text = document.createElement('span');
            text.textContent = option.text;
            li.append(text);
            li.insertAdjacentHTML('beforeend', TICK);
            ul.append(li);
            items.push({ option, li, off: off || option.disabled });
        };
        for (const child of select.children) {
            if (child instanceof HTMLOptGroupElement) {
                const head = document.createElement('li');
                head.className = 'fp-group';
                head.setAttribute('role', 'presentation');
                head.textContent = child.label;
                ul.append(head);
                for (const option of child.children) if (option instanceof HTMLOptionElement) add(option, child.disabled);
            } else if (child instanceof HTMLOptionElement) add(child, false);
        }
        if (!items.length) return;

        let active = Math.max(0, items.findIndex((it) => it.option.selected));
        let typed = '';
        let typedAt = 0;
        /** the option the arrow keys (or the pointer) are on, kept in sight */
        const mark = () => {
            items.forEach((it, i) => it.li.classList.toggle('is-active', i === active));
            const li = items[active]?.li;
            if (!li) return;
            select.setAttribute('aria-activedescendant', li.id);
            if (li.offsetTop < ul.scrollTop) ul.scrollTop = li.offsetTop;
            else if (li.offsetTop + li.offsetHeight > ul.scrollTop + ul.clientHeight) ul.scrollTop = li.offsetTop + li.offsetHeight - ul.clientHeight;
        };
        /** the next option that can be picked, `by` one way */
        const step = (from, by) => {
            for (let i = from + by; i >= 0 && i < items.length; i += by) if (!items[i].off) return i;
            return from;
        };
        const pick = (i) => {
            const it = items[i];
            if (!it || it.off) return;
            close();
            if (!it.option.selected) {
                it.option.selected = true;
                fire(select);
            }
        };
        const indexOf = (target) => items.findIndex((it) => it.li === target?.closest('.fp-opt'));
        ul.addEventListener('click', (event) => pick(indexOf(event.target)));
        ul.addEventListener('mousemove', (event) => {
            const i = indexOf(event.target);
            if (i >= 0 && i !== active && !items[i].off) {
                active = i;
                mark();
            }
        });

        const keys = (event) => {
            const k = event.key;
            if (k === 'Escape' || k === 'F4' || (event.altKey && (k === 'ArrowDown' || k === 'ArrowUp'))) {
                event.preventDefault();
                event.stopPropagation();
                return close();
            }
            if (k === 'Tab') return close();
            if (k === 'Enter' || (k === ' ' && !typed)) {
                event.preventDefault();
                return pick(active);
            }
            if (k === 'ArrowDown') active = step(active, 1);
            else if (k === 'ArrowUp') active = step(active, -1);
            else if (k === 'Home') active = step(-1, 1);
            else if (k === 'End') active = step(items.length, -1);
            else if (k === 'PageDown') for (let n = 0; n < 6; n++) active = step(active, 1);
            else if (k === 'PageUp') for (let n = 0; n < 6; n++) active = step(active, -1);
            else if (k.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
                // typing goes to the first option starting with what was typed
                const now = Date.now();
                typed = (now - typedAt < 700 ? typed : '') + k.toLowerCase();
                typedAt = now;
                const from = typed.length > 1 ? active : active + 1;
                for (let n = 0; n < items.length; n++) {
                    const i = (from + n) % items.length;
                    if (!items[i].off && items[i].option.text.trim().toLowerCase().startsWith(typed)) {
                        active = i;
                        break;
                    }
                }
            } else return;
            event.preventDefault();
            mark();
        };

        pop.dataset['kind'] = 'list';
        show(select, { keys }, ul);
        mark();
    }

    // ── a date : the calendar ──
    function openDate(input) {
        close();
        const min = parse(input.min);
        const max = parse(input.max);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const clamp = (d) => (min && d < min ? new Date(min) : max && d > max ? new Date(max) : d);
        const dayOff = (d) => (!!min && d < min) || (!!max && d > max);
        const monthOff = (y, m) => (!!min && new Date(y, m + 1, 0) < min) || (!!max && new Date(y, m, 1) > max);
        const yearOff = (y) => (!!min && y < min.getFullYear()) || (!!max && y > max.getFullYear());
        /** the first year of the years page `y` is on */
        const firstYear = (y) => y - (((y % YEARS) + YEARS) % YEARS);

        let chosen = parse(input.value);
        let cursor = clamp(new Date(chosen ?? today));
        /** 'days', 'years' (the title of the days) or 'months' (a year picked) */
        let view = 'days';

        /** `cursor` moved by `n` months, on the same day when the month has it */
        const months = (n) => {
            const y = cursor.getFullYear();
            const m = cursor.getMonth() + n;
            const at = new Date(y, m, 1);
            return new Date(at.getFullYear(), at.getMonth(), Math.min(cursor.getDate(), daysIn(at.getFullYear(), at.getMonth())));
        };
        const days = (n) => new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + n);

        const box = document.createElement('div');
        box.className = 'fp-cal';
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-label', 'Choose a date');

        function draw() {
            const y = cursor.getFullYear();
            const m = cursor.getMonth();
            const cell = (cls, attrs, label, text, off) =>
                `<button type="button" class="${['fp-cell', ...cls].filter(Boolean).join(' ')}" ${attrs} aria-label="${label}" tabindex="-1"${off ? ' disabled' : ''}>${text}</button>`;
            let title;
            let body;
            let prevOff;
            let nextOff;
            let unit;
            if (view === 'days') {
                title = `${MONTHS[m]} ${y}`;
                unit = 'month';
                prevOff = monthOff(y, m - 1);
                nextOff = monthOff(y, m + 1);
                const lead = (new Date(y, m, 1).getDay() + 6) % 7;
                const cells = Array.from({ length: daysIn(y, m) }, (_, i) => {
                    const d = new Date(y, m, i + 1);
                    const on = sameDay(d, chosen);
                    return cell(
                        [sameDay(d, cursor) && 'is-active', sameDay(d, today) && 'is-today', on && 'is-on'],
                        `id="fp-day-${i + 1}" data-day="${i + 1}"${on ? ' aria-pressed="true"' : ''}`,
                        `${i + 1} ${MONTHS[m]} ${y}`,
                        String(i + 1),
                        dayOff(d),
                    );
                });
                body = `<div class="fp-cal__week" aria-hidden="true">${WEEK.map((w) => `<span>${w}</span>`).join('')}</div>
                    <div class="fp-cal__days">${'<span></span>'.repeat(lead)}${cells.join('')}</div>`;
            } else if (view === 'months') {
                title = String(y);
                unit = 'year';
                prevOff = yearOff(y - 1);
                nextOff = yearOff(y + 1);
                const cells = MONTHS.map((name, i) =>
                    cell(
                        [i === m && 'is-active', y === today.getFullYear() && i === today.getMonth() && 'is-today', chosen?.getFullYear() === y && chosen.getMonth() === i && 'is-on'],
                        `id="fp-month-${i}" data-month="${i}"`,
                        `${name} ${y}`,
                        name.slice(0, 3),
                        monthOff(y, i),
                    ),
                );
                body = `<div class="fp-cal__grid">${cells.join('')}</div>`;
            } else {
                const from = firstYear(y);
                title = `${from} – ${from + YEARS - 1}`;
                unit = `${YEARS} years`;
                prevOff = !!min && from - 1 < min.getFullYear();
                nextOff = !!max && from + YEARS > max.getFullYear();
                const cells = Array.from({ length: YEARS }, (_, i) => {
                    const year = from + i;
                    return cell([year === y && 'is-active', year === today.getFullYear() && 'is-today', chosen?.getFullYear() === year && 'is-on'], `id="fp-year-${year}" data-year="${year}"`, String(year), String(year), yearOff(year));
                });
                body = `<div class="fp-cal__grid">${cells.join('')}</div>`;
            }
            box.dataset['view'] = view;
            box.innerHTML = `<div class="fp-cal__head">
                    <button type="button" class="fp-cal__title" data-cal="view" tabindex="-1" aria-label="${view === 'days' ? 'Choose the year and month' : 'Back to the days'}">${title}${CARET}</button>
                    <span class="fp-cal__nav">
                        <button type="button" data-cal="prev" tabindex="-1" aria-label="Previous ${unit}"${prevOff ? ' disabled' : ''}>${PREV}</button>
                        <button type="button" data-cal="next" tabindex="-1" aria-label="Next ${unit}"${nextOff ? ' disabled' : ''}>${NEXT}</button>
                    </span>
                </div>
                ${body}
                ${
                    view === 'days'
                        ? `<div class="fp-cal__foot">
                    <button type="button" data-cal="clear" tabindex="-1">Clear</button>
                    <button type="button" data-cal="today" tabindex="-1"${dayOff(today) ? ' disabled' : ''}>Today</button>
                </div>`
                        : ''
                }`;
            const active = box.querySelector('.fp-cell.is-active');
            if (active) input.setAttribute('aria-activedescendant', active.id);
            if (anchor === input) place();
        }

        const pick = (d) => {
            if (!d || dayOff(d)) return;
            close();
            input.value = iso(d);
            fire(input);
        };
        const move = (d) => {
            cursor = clamp(d);
            draw();
        };
        /** the years view → the months of a year → its days */
        const into = () => {
            view = view === 'years' ? 'months' : 'days';
            draw();
        };

        box.addEventListener('click', (event) => {
            const b = event.target.closest('button');
            if (!b || b.disabled) return;
            const { day, month, year, cal } = b.dataset;
            if (day) pick(new Date(cursor.getFullYear(), cursor.getMonth(), Number(day)));
            else if (month) {
                cursor = clamp(new Date(cursor.getFullYear(), Number(month), Math.min(cursor.getDate(), daysIn(cursor.getFullYear(), Number(month)))));
                into();
            } else if (year) {
                cursor = clamp(new Date(Number(year), cursor.getMonth(), Math.min(cursor.getDate(), daysIn(Number(year), cursor.getMonth()))));
                into();
            } else if (cal === 'view') {
                view = view === 'days' ? 'years' : 'days';
                draw();
            } else if (cal === 'prev' || cal === 'next') {
                const n = cal === 'prev' ? -1 : 1;
                move(months(n * (view === 'days' ? 1 : view === 'months' ? 12 : 12 * YEARS)));
            } else if (cal === 'clear') {
                close();
                input.value = '';
                fire(input);
            } else if (cal === 'today') pick(today);
        });

        const keys = (event) => {
            const k = event.key;
            if (k === 'Escape' || k === 'F4' || (event.altKey && (k === 'ArrowDown' || k === 'ArrowUp'))) {
                event.preventDefault();
                event.stopPropagation();
                return close();
            }
            if (k === 'Tab') return close();
            if (k === 'Enter' || k === ' ') {
                event.preventDefault();
                return view === 'days' ? pick(cursor) : into();
            }
            const y = cursor.getFullYear();
            const m = cursor.getMonth();
            const page = view === 'days' ? (event.shiftKey ? 12 : 1) : view === 'months' ? 12 : 12 * YEARS;
            const moves =
                view === 'days'
                    ? { ArrowLeft: () => days(-1), ArrowRight: () => days(1), ArrowUp: () => days(-7), ArrowDown: () => days(7), Home: () => new Date(y, m, 1), End: () => new Date(y, m, daysIn(y, m)) }
                    : view === 'months'
                      ? { ArrowLeft: () => months(-1), ArrowRight: () => months(1), ArrowUp: () => months(-4), ArrowDown: () => months(4) }
                      : { ArrowLeft: () => months(-12), ArrowRight: () => months(12), ArrowUp: () => months(-48), ArrowDown: () => months(48) };
            moves.PageUp = () => months(-page);
            moves.PageDown = () => months(page);
            if (!moves[k]) return;
            event.preventDefault();
            move(moves[k]());
        };
        /** a date typed in the field : the calendar goes to it */
        const typed = () => {
            const d = parse(input.value);
            if (!d) return;
            chosen = d;
            cursor = clamp(new Date(d));
            view = 'days';
            draw();
        };

        draw();
        pop.dataset['kind'] = 'calendar';
        show(input, { keys, typed }, box);
    }

    // a select opens on a press (not the browser's own list) ; a second press shuts it
    host.addEventListener('mousedown', (event) => {
        if (event.button !== 0 || !FINE.matches) return;
        const select = event.target.closest?.(SELECT);
        if (!select || select.disabled) return;
        event.preventDefault();
        const was = anchor === select;
        select.focus();
        if (was) close();
        else openSelect(select);
    });
    // a date field opens on a click (not the browser's own calendar)
    host.addEventListener('click', (event) => {
        if (!FINE.matches) return;
        const input = event.target.closest?.(DATE);
        if (!input || input.disabled || input.readOnly) return;
        event.preventDefault();
        if (anchor === input) close();
        else openDate(input);
    });
    // the keys : the open list's or calendar's ; on a closed field, the browser's keys for its own list open ours
    host.addEventListener('keydown', (event) => {
        const field = event.target;
        if (field === anchor && open) return open.keys(event);
        if (!FINE.matches || !(field instanceof Element)) return;
        const k = event.key;
        const opens = k === 'F4' || (event.altKey && (k === 'ArrowDown' || k === 'ArrowUp'));
        if (field.matches(SELECT) && !field.disabled && (opens || k === ' ' || k === 'Enter' || k === 'ArrowDown' || k === 'ArrowUp')) {
            event.preventDefault();
            openSelect(field);
        } else if (field.matches(DATE) && !field.disabled && !field.readOnly && (opens || k === ' ')) {
            event.preventDefault();
            openDate(field);
        }
    });
    host.addEventListener('focusout', (event) => {
        if (event.target === anchor) close();
    });
    host.addEventListener('input', (event) => {
        if (event.target === anchor) open?.typed?.();
    });
}
