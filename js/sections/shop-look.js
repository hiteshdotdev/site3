import { $$ } from '../lib/dom.js';
/**
 * Shop the Look (components/ShopLook.tsx): a tap on a dot opens its card (hover and focus open the others on their
 * own) ; a click anywhere else, or Esc, shuts it.
 */
export default function shopLook(host) {
    const spots = $$('[data-spot]', host);
    let open = null;
    const paint = () => {
        for (const spot of spots) {
            const on = spot.dataset['spot'] === open;
            spot.classList.toggle('is-open', on);
            spot.querySelector('.spot__dot')?.setAttribute('aria-expanded', String(on));
        }
    };
    host.addEventListener('click', (event) => {
        const target = event.target;
        const dot = target.closest('.spot__dot');
        if (dot) {
            event.stopPropagation();
            const id = dot.closest('[data-spot]').dataset['spot'];
            open = open === id ? null : id;
            paint();
        }
        else if (target.closest('.card')) {
            event.stopPropagation();
        }
    });
    const shut = () => {
        if (open === null)
            return;
        open = null;
        paint();
    };
    document.addEventListener('click', shut);
    document.addEventListener('keydown', (event) => event.key === 'Escape' && shut());
}
