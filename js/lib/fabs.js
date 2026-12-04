import { $ } from './dom.js';
/** what the buttons must not sit on: the films' timelines and buttons, the AR section's controls */
const KEEP_CLEAR = '[data-clear-fabs]';
/** the space kept between the buttons and such a control */
const GAP = 12;
/** moving up further than this would put the buttons in the middle of the picture: they step aside instead */
const MAX_LIFT = 100;
/** how long the chair of the back-to-top button takes to rise out of it */
const LIFT_OFF_MS = 1100;
/** How far the buttons have to move up from `rest`, their resting box, to sit on none of the page's controls. */
function lift(rest) {
    const controls = Array.from(document.querySelectorAll(KEEP_CLEAR))
        .map((el) => el.getBoundingClientRect())
        // (shown, and in the buttons' column)
        .filter((box) => box.width && box.height && box.right > rest.left - GAP && box.left < rest.right);
    let up = 0;
    // moving clear of one control can land on the next one up, so look again — a few times at most
    for (let pass = 0; pass < 4 && up <= MAX_LIFT; pass++) {
        const under = controls.filter((box) => box.bottom > rest.top - up - GAP && box.top < rest.bottom - up + GAP);
        if (!under.length)
            break;
        up = rest.bottom - Math.min(...under.map((box) => box.top)) + GAP;
    }
    return up;
}
/**
 * The floating buttons in the bottom right corner (components/Fabs.tsx). Where a full-screen section has controls of
 * its own in that corner, the buttons move up above them — or, on a phone, where there is no room, fade out until the
 * section has scrolled on. The way back to the top shows once the first screen is behind, its ring drawn as far round
 * as the page is down and its recliner opened as far (half way down the page, half open).
 */
export function bindFabs() {
    const corner = $('app-fabs .fabs');
    const top = $('app-fabs .top');
    if (!corner || !top)
        return;
    let frame = 0;
    const update = () => {
        frame = 0;
        const up = lift(corner.getBoundingClientRect());
        corner.style.setProperty('--lift', `${Math.min(up, MAX_LIFT)}px`);
        corner.classList.toggle('is-away', up > MAX_LIFT);
        const depth = document.documentElement.scrollHeight - window.innerHeight;
        top.classList.toggle('is-shown', window.scrollY > window.innerHeight * 0.9);
        const down = depth > 0 ? Math.min(1, Math.max(0, window.scrollY / depth)) : 0;
        // (the ring fills, and the recliner opens, as far as the page is down ; well open, it dozes)
        top.style.setProperty('--depth', down.toFixed(3));
        top.classList.toggle('is-dozing', down > 0.6);
    };
    const schedule = () => {
        frame || (frame = requestAnimationFrame(update));
    };
    update();
    // (from here on a change of place is animated)
    requestAnimationFrame(() => corner.classList.add('is-settled'));
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    window.addEventListener('load', schedule);
    // Back to the top of the page (smoothly: see the global styles), the chair rising out of its button on the way.
    top.addEventListener('click', () => {
        top.classList.add('is-leaving');
        setTimeout(() => top.classList.remove('is-leaving'), LIFT_OFF_MS);
        window.scrollTo({ top: 0 });
        // (the button is about to go: nothing should be left holding the focus)
        top.blur();
    });
}
