import { $, $$ } from './dom.js';

/**
 * A map of India and the list beside it (the Store's showrooms, the Franchise page's cities) : a pin
 * (`[data-pin]`) and its line (`[data-spot]`) light up together, the route to the pin runs (`[data-route]`), and the
 * name of the pin pointed at shows over it (`[data-tip]`). `nameOf(id)` gives a pin's name ; `onPick(id)` runs when a
 * pin or a line is clicked.
 */
export function bindAtlas(host, { nameOf, onPick } = {}) {
    const pins = $$('[data-pin]', host);
    const spots = $$('[data-spot]', host);
    const list = $('.atlas__spots', host);
    const routes = $$('[data-route]', host);
    const tip = $('[data-tip]', host);
    const tipText = tip && $('text', tip);
    const tipBox = tip && $('rect', tip);
    /** the name over its pin, kept inside the map */
    const showTip = (pin) => {
        if (!tip) return;
        if (!pin) return tip.classList.remove('is-on');
        const name = nameOf?.(pin.dataset['pin']) ?? '';
        tipText.textContent = name;
        const width = Math.ceil(tipText.getComputedTextLength?.() || name.length * 9) + 28;
        const x = Number(pin.dataset['x']);
        const y = Number(pin.dataset['y']);
        const viewWidth = pin.ownerSVGElement?.viewBox.baseVal.width || 600;
        const left = Math.min(Math.max(x - width / 2, 0), viewWidth - width);
        const top = y - (pin.classList.contains('pin--hub') ? 84 : 74);
        tipBox.setAttribute('width', String(width));
        tipText.setAttribute('x', String(width / 2));
        tip.setAttribute('transform', `translate(${left} ${Math.max(top, 0)})`);
        tip.classList.add('is-on');
    };
    /** the list scrolls to a pin's line only once the pointer rests on the pin (passing over pins never shakes it) */
    let scrollTimer = 0;
    const scrollToSpot = (spot) => {
        if (!list) return;
        const top = spot.offsetTop - list.offsetTop;
        if (top < list.scrollTop || top + spot.offsetHeight > list.scrollTop + list.clientHeight)
            list.scrollTo({ top: top - list.clientHeight / 2 + spot.offsetHeight / 2, behavior: 'smooth' });
    };
    const light = (id, from) => {
        clearTimeout(scrollTimer);
        for (const pin of pins) pin.classList.toggle('is-on', pin.dataset['pin'] === id);
        for (const route of routes) route.classList.toggle('is-on', route.dataset['route'] === id);
        showTip(pins.find((pin) => pin.dataset['pin'] === id));
        for (const spot of spots) {
            const on = spot.dataset['spot'] === id;
            spot.classList.toggle('is-on', on);
            // a pin pointed at : its line comes into view in the list (the list scrolls, not the page)
            if (on && from === 'pin') scrollTimer = setTimeout(() => scrollToSpot(spot), 250);
        }
    };
    for (const [els, key] of [[pins, 'pin'], [spots, 'spot']]) {
        for (const el of els) {
            const id = el.dataset[key];
            el.addEventListener('pointerenter', () => light(id, key));
            el.addEventListener('focus', () => light(id, key));
            el.addEventListener('pointerleave', () => light(null, key));
            el.addEventListener('blur', () => light(null, key));
            if (onPick) el.addEventListener('click', () => onPick(id));
        }
    }
}
