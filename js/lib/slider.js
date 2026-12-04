import { $$ } from './dom.js';
/**
 * A row that slides on by itself, slowly (not while the pointer is on it, an item has the focus, it is off screen, or
 * the visitor asks for less motion), and follows the mouse dragged across it (the grab hand), a finger or a trackpad.
 * A copy of the items follows them, hidden from screen readers, so it never runs out. `box` is the scrolling frame,
 * `list` the row of `<li>` inside it ; `speed` in pixels a second. Returns `rebuild`, for when the items change. The
 * reviews (sections/reviews.js) and the clients' logos (sections/clients.js) of a recliner's page use it.
 */
export function slider(box, list, speed = 22) {
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    /** the width of one round of the items (0 : they fit, nothing slides) */
    let loop = 0;
    let pos = 0;
    let last = 0;
    let hovered = false;
    let focused = false;
    let touching = 0;
    let seen = true;
    let drag = null;
    let moved = 0;
    function rebuild() {
        for (const copy of $$('[data-rv-clone]', list))
            copy.parentNode.removeChild(copy);
        const items = $$(':scope > li', list);
        loop = 0;
        box.classList.add('is-static');
        if (!items.length || list.scrollWidth <= box.clientWidth + 4)
            return;
        for (const li of items) {
            const copy = li.cloneNode(true);
            copy.setAttribute('data-rv-clone', '');
            copy.setAttribute('aria-hidden', 'true');
            copy.inert = true;
            list.append(copy);
        }
        loop = list.children[items.length].offsetLeft - items[0].offsetLeft;
        box.classList.remove('is-static');
        pos = box.scrollLeft % loop;
    }
    /** a place in the row, inside one round (the copy takes over where the items end) */
    const wrap = (x) => (loop ? ((x % loop) + loop) % loop : x);
    function tick(now) {
        const dt = last ? Math.min(100, now - last) : 0;
        last = now;
        const moving = loop && seen && !hovered && !focused && !drag && Date.now() > touching && !still.matches;
        if (moving) {
            pos = wrap(pos + (speed * dt) / 1000);
            box.scrollLeft = pos;
        }
        else if (!drag) {
            // (scrolled by hand : go on from there)
            pos = wrap(box.scrollLeft);
            if (loop && Math.abs(pos - box.scrollLeft) > 1)
                box.scrollLeft = pos;
        }
        requestAnimationFrame(tick);
    }
    // the mouse : press, drag, let go (a finger and a trackpad scroll the row themselves)
    box.addEventListener('pointerdown', (event) => {
        if (event.pointerType !== 'mouse' || event.button !== 0)
            return;
        drag = { x: event.clientX, left: box.scrollLeft };
        moved = 0;
        box.classList.add('is-dragging');
        box.setPointerCapture(event.pointerId);
    });
    box.addEventListener('pointermove', (event) => {
        if (!drag)
            return;
        const dx = event.clientX - drag.x;
        moved = Math.max(moved, Math.abs(dx));
        let to = drag.left - dx;
        // (past either end of one round : the same place in the other)
        if (loop && (to < 0 || to >= loop)) {
            const shift = to < 0 ? loop : -loop;
            to += shift;
            drag.left += shift;
        }
        box.scrollLeft = to;
    });
    const letGo = () => {
        if (!drag)
            return;
        drag = null;
        box.classList.remove('is-dragging');
        pos = wrap(box.scrollLeft);
    };
    box.addEventListener('pointerup', letGo);
    box.addEventListener('pointercancel', letGo);
    // a drag is not a click on a link in an item
    box.addEventListener('click', (event) => {
        if (moved > 6) {
            event.preventDefault();
            event.stopPropagation();
        }
        moved = 0;
    }, true);
    box.addEventListener('dragstart', (event) => event.preventDefault());
    box.addEventListener('mouseenter', () => (hovered = true));
    box.addEventListener('mouseleave', () => (hovered = false));
    box.addEventListener('focusin', () => (focused = true));
    box.addEventListener('focusout', () => (focused = false));
    // a finger : it waits two seconds after the row is let go
    box.addEventListener('touchstart', () => (touching = Number.MAX_SAFE_INTEGER), { passive: true });
    box.addEventListener('touchend', () => (touching = Date.now() + 2000), { passive: true });
    new IntersectionObserver(([entry]) => (seen = entry.isIntersecting)).observe(box);
    let resized = 0;
    addEventListener('resize', () => {
        clearTimeout(resized);
        resized = setTimeout(rebuild, 200);
    });
    // (pictures still loading change the row's width : measured again once they are in)
    for (const img of $$('img', list))
        if (!img.complete)
            img.addEventListener('load', () => {
                clearTimeout(resized);
                resized = setTimeout(rebuild, 100);
            }, { once: true });
    rebuild();
    requestAnimationFrame(tick);
    return rebuild;
}
