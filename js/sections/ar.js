import { $, $$, file } from '../lib/dom.js';
import { track } from '../lib/analytics.js';
import { loadModelViewer } from '../lib/model-viewer.js';
import { clamp01, easeInOut } from '../scenes/film/math.js';

/** Of each step of the scroll, the share spent sliding from one chair to the next. For the rest of it the strip stands still, so every chair has a stop. */
const SLIDE = 0.56;
/** how tightly the strip follows the scroll (higher = tighter) */
const FOLLOW = 10;
/** the scroll has stopped once it has been still for this long (ms)… */
const SNAP_AFTER = 180;
/** …and the strip then carries on to the next chair if it is at least this far on its way there */
const SNAP_FROM = 0.1;
/** how faint the small boxes are: those still to come (right), and those already passed (left) */
const NEXT = 0.6;
const DIM = 0.4;
/** the model starts turning by itself this long after it appears */
const SPIN_AFTER = 1500;

/** iPhone browsers other than Safari: they cannot start AR from a model converted on the phone. */
const IOS_OTHER_BROWSER = /CriOS\/|EdgiOS\/|FxiOS\/|GSA\/|DuckDuckGo\//;
const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isPhone = () => /android/i.test(navigator.userAgent) || isIos();

/**
 * Which AR route this device takes: 'webxr' | 'scene-viewer' | 'quick-look' | 'none'. Mirrors the order model-viewer
 * tries them in (its `ar-modes`): the camera inside the page first, then the phone's own viewer app.
 */
async function detectArMode(hasIosModel) {
    const ua = navigator.userAgent;
    const xr = navigator.xr;
    const hitTest = self.XRSession?.prototype.requestHitTestSource;
    if (isSecureContext && xr && hitTest) {
        try {
            if (await xr.isSessionSupported('immersive-ar')) return 'webxr';
        } catch {
            // treated as not supported
        }
    }
    if (/android/i.test(ua) && !/firefox/i.test(ua) && !/OculusBrowser/.test(ua)) return 'scene-viewer';
    if (isIos()) {
        if (hasIosModel && !/GSA\//.test(ua)) return 'quick-look';
        if (!IOS_OTHER_BROWSER.test(ua) && document.createElement('a').relList?.supports?.('ar')) return 'quick-look';
    }
    return 'none';
}

/**
 * "Try it in your own room" (components/Ar.tsx): the strip of chairs follows the scroll (or a drag) ; the chair in
 * the middle fills the big box as a live 3D model once it has loaded — drag it round, tap it for its price, or stand
 * it in the room (AR).
 */
export default function ar(host) {
    // (the page gives paths of public/ : their addresses, with the base path of the website)
    const objects = JSON.parse(host.dataset['ar']).map((o) => ({ ...o, model: file(o.model), iosModel: o.iosModel ? file(o.iosModel) : undefined }));
    const pin = $('.ar__pin', host);
    const strip = $('.ar__strip', host);
    const frame = $('.ar__frame', host);
    const win = $('.ar__window', host);
    const viewer = $('model-viewer', host);
    const price = $('.ar__price', host);
    const thumbs = $$('.thumb', host);
    const slides = $$('.slide', host);
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

    const state = {
        active: 0,
        settled: true,
        loaded: false,
        spinning: !reducedMotion,
        dragging: false,
        priceOpen: false,
        arMode: null,
    };
    /** px from the middle of the screen to the middle of the first box beside the frame, and from one box to the next */
    let first = 0;
    let pitch = 0;
    /** where the strip is, in chairs: 1.5 = halfway between the second and the third */
    let t = 0;
    let raf = 0;
    let last = 0;
    /** the viewer, once its library has loaded */
    let ready = false;
    /** index of the chair whose model the viewer holds (−1 = none yet) */
    let shown = -1;
    let resets = 0;
    let spinTimer = 0;
    let warmed = false;
    let drag = null;
    let draggedAt = 0;
    /** which way the page last scrolled: 1 = down */
    let heading = 1;
    /** a finger is on the screen */
    let touching = false;
    let snapTimer = 0;

    const live = () => state.settled && state.loaded;

    // ── what the page shows ──

    let wasLive = false;
    function paint() {
        win.classList.toggle('is-live', live());
        win.classList.toggle('has-ar', state.arMode !== null && state.arMode !== 'none');
        pin.classList.toggle('is-dragging', state.dragging);
        thumbs.forEach((el, i) => {
            if (i === state.active) {
                el.setAttribute('aria-current', 'true');
                el.tabIndex = -1;
            } else {
                el.removeAttribute('aria-current');
                el.removeAttribute('tabindex');
            }
        });
        slides.forEach((el, i) => el.classList.toggle('is-active', i === state.active));
        price.classList.toggle('is-open', state.priceOpen);
        if (state.priceOpen) price.removeAttribute('aria-hidden');
        else price.setAttribute('aria-hidden', 'true');
        for (const el of $$('.ar__price-close, .ar__price-cta', price)) el.tabIndex = state.priceOpen ? 0 : -1;
        // the model comes into view: put it back at the angle of its picture, and let it start turning in a moment
        if (live() !== wasLive) {
            wasLive = live();
            onLive(wasLive);
        }
    }

    function showPrice(index) {
        const o = objects[index];
        $('.ar__price-name', price).textContent = o.label;
        $('.ar__price-now', price).textContent = o.price;
        $('.ar__price-sub s', price).textContent = o.mrp;
        $('.ar__price-sub span', price).textContent = `${o.off}% off`;
        $('[data-ar-status]', host).textContent = `${o.label}, ${index + 1} of ${objects.length}`;
    }

    // ── the strip follows the scroll ──

    /** Box sizes come from the stylesheet, which changes them with the screen. */
    function measure() {
        const gap = parseFloat(getComputedStyle(host).getPropertyValue('--gap')) || 16;
        const width = thumbs[0]?.offsetWidth ?? 0;
        first = frame.offsetWidth / 2 + gap + width / 2;
        pitch = width + gap;
    }

    /** How far the scroll has carried the section past the screen, in px, and how far it can. */
    function travel() {
        const box = host.getBoundingClientRect();
        return { done: -box.top, total: box.height - pin.offsetHeight };
    }

    /** Where the scroll says the strip should be. */
    function goal() {
        const steps = objects.length - 1;
        const { done, total } = travel();
        if (steps < 1 || total <= 0) return 0;
        const raw = clamp01(done / total) * steps;
        const index = Math.min(steps - 1, Math.floor(raw));
        // hold on a chair, slide to the next, hold again
        return index + easeInOut(clamp01((raw - index - (1 - SLIDE) / 2) / SLIDE));
    }

    function wake() {
        if (raf) return;
        last = performance.now();
        raf = requestAnimationFrame(tick);
    }

    function tick(now) {
        raf = 0;
        const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        if (!update(false, dt)) raf = requestAnimationFrame(tick);
    }

    /** Moves the strip towards where the scroll says it should be. True once it is there. */
    function update(snap, dt = 0) {
        const g = goal();
        // (a drag is followed exactly: easing would make the strip lag behind the finger)
        const jump = snap || reducedMotion || state.dragging;
        t = jump ? g : t + (g - t) * (1 - Math.exp(-dt * FOLLOW));
        if (Math.abs(g - t) < 0.0005) t = g;
        place();
        return t === g;
    }

    /** Runs every frame of a move, so it writes straight to the DOM. */
    function place() {
        thumbs.forEach((el, i) => {
            const d = i - t;
            const far = Math.abs(d);
            // the chair in the big box has its own box tucked behind the frame; the rest queue up either side
            const x = far < 1 ? d * first : Math.sign(d) * (first + (far - 1) * pitch);
            el.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
            el.style.opacity = (d >= 0 ? NEXT : d <= -1 ? DIM : NEXT + d * (NEXT - DIM)).toFixed(3);
        });
        slides.forEach((el, i) => {
            const d = i - t;
            el.style.transform = `translate3d(${(d * 100).toFixed(2)}%, 0, 0)`;
            el.style.visibility = Math.abs(d) < 1 ? 'visible' : 'hidden';
        });

        const index = Math.round(t);
        let changed = false;
        if (index !== state.active) {
            state.active = index;
            state.priceOpen = false;
            showPrice(index);
            show(index);
            changed = true;
        }
        const settled = Math.abs(t - index) < 0.002;
        if (settled !== state.settled || changed) {
            state.settled = settled;
            paint();
        }
    }

    /** Bring a chair to the big box by scrolling the page to its stop. */
    function scrollToStop(index, behavior = 'smooth') {
        const steps = objects.length - 1;
        const { done, total } = travel();
        const stop = steps > 0 ? (total * Math.min(steps, Math.max(0, index))) / steps : 0;
        window.scrollTo({ top: window.scrollY + (stop - done), behavior: reducedMotion ? 'instant' : behavior });
    }

    /** The page has just scrolled: once it stops, see whether the strip was left between two chairs. */
    function planSnap() {
        clearTimeout(snapTimer);
        if (!reducedMotion) snapTimer = window.setTimeout(snap, SNAP_AFTER);
    }

    /**
     * The scroll stopped part-way between two chairs: finish the move, so that there is always a chair in the big box
     * to turn. It carries on the way the page was going, unless that had barely begun.
     */
    function snap() {
        if (touching || state.dragging) return;
        const steps = objects.length - 1;
        const { done, total } = travel();
        // (only while the section is stuck to the screen: on its way in or out the page scrolls freely)
        if (steps < 1 || done <= 0 || done >= total) return;
        const raw = (done / total) * steps;
        if (Math.abs(raw - Math.round(raw)) < 0.004) return;
        const index = Math.floor(raw);
        const part = raw - index;
        scrollToStop(index + (heading > 0 ? (part > SNAP_FROM ? 1 : 0) : part > 1 - SNAP_FROM ? 1 : 0));
    }

    // ── the 3D view ──

    /** Hand the viewer a chair's model. The big box keeps its picture until the model has arrived. */
    function show(index) {
        if (!ready || index === shown) return;
        const object = objects[index];
        shown = index;
        state.loaded = false;
        paint();
        viewer.alt = `3D model: ${object.alt}`;
        if (object.iosModel) viewer.setAttribute('ios-src', object.iosModel);
        else viewer.removeAttribute('ios-src');
        aim();
        viewer.src = object.model;
    }

    function onModel() {
        const object = objects[shown];
        // (a model that arrives after the strip has moved on is not the one to show)
        if (!object || viewer.src !== object.model) return;
        state.loaded = true;
        paint();
        if (state.arMode === null) void describeAr();
        warm();
    }

    /** Point the camera at the angle the chair's picture was taken from. */
    function aim() {
        const object = objects[shown];
        if (!object) return;
        // model-viewer ignores an orbit equal to the last one it was given, even after the visitor has dragged away
        // from it — so alternate by a hair
        const nudge = (++resets % 2) * 0.001;
        const [theta, phi, radius] = object.orbit.split(' ');
        viewer.resetTurntableRotation(0);
        viewer.cameraOrbit = `${parseFloat(theta) + nudge}deg ${phi} ${radius}`;
        viewer.jumpCameraToGoal();
    }

    function onLive(isLive) {
        if (!ready) return;
        clearTimeout(spinTimer);
        viewer.autoRotate = false;
        if (!isLive) return;
        aim();
        spinTimer = window.setTimeout(() => (viewer.autoRotate = state.spinning), SPIN_AFTER);
    }

    /**
     * On a computer, fetch the other models quietly so that the next chair is there the moment the strip stops. Phones
     * skip this: it would spend mobile data on chairs nobody has looked at.
     */
    function warm() {
        if (warmed || isPhone() || navigator.connection?.saveData) return;
        warmed = true;
        const run = () => objects.forEach((object, i) => i !== shown && void fetch(object.model).then((r) => r.blob()).catch(() => undefined));
        if ('requestIdleCallback' in window) requestIdleCallback(run);
        else setTimeout(run, 1500);
    }

    async function describeAr() {
        state.arMode = await detectArMode(!!objects[shown]?.iosModel);
        paint();
    }

    async function boot() {
        try {
            await loadModelViewer();
        } catch {
            console.warn('The 3D viewer could not be loaded.');
            return;
        }
        viewer.addEventListener('load', onModel);
        // "View in your room" started on the phone (model-viewer's AR session)
        viewer.addEventListener('ar-status', (e) => {
            if (e.detail?.status === 'session-started') track('ar_open', objects[shown]?.id ?? 'model');
        });
        viewer.addEventListener('error', () => console.warn('The 3D model could not be loaded.'));
        viewer.addEventListener('camera-change', (e) => {
            if (e.detail.source === 'user-interaction') win.classList.add('is-touched');
        });
        // a tap on the chair (not a drag that turned it) shows its price; a tap beside it puts the box away
        let down = null;
        viewer.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY, at: performance.now() }));
        viewer.addEventListener('pointerup', (e) => {
            const start = down;
            down = null;
            if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6 || performance.now() - start.at > 600) return;
            // (the AR button sits on top of the viewer: pressing it is not a tap on the chair)
            if (e.target.closest('.ar__launch')) return;
            const onChair = !!viewer.positionAndNormalFromPoint(e.clientX, e.clientY);
            state.priceOpen = onChair && !state.priceOpen;
            paint();
        });
        ready = true;
        show(state.active);
    }

    // ── set-up ──

    new ResizeObserver(() => {
        measure();
        update(true);
    }).observe(pin);

    let lastY = window.scrollY;
    window.addEventListener(
        'scroll',
        () => {
            if (window.scrollY !== lastY) heading = Math.sign(window.scrollY - lastY);
            lastY = window.scrollY;
            wake();
            planSnap();
        },
        { passive: true },
    );

    // a finger resting on the screen is still scrolling: the strip waits for it to lift before it settles
    const onTouch = (e) => {
        touching = e.touches.length > 0;
        if (!touching) planSnap();
    };
    for (const type of ['touchstart', 'touchend', 'touchcancel']) window.addEventListener(type, onTouch, { passive: true });

    // a sideways swipe on a trackpad moves the strip too
    pin.addEventListener(
        'wheel',
        (e) => {
            if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
            e.preventDefault();
            window.scrollBy({ top: e.deltaX, behavior: 'instant' });
        },
        { passive: false },
    );

    // ── dragging the strip ──

    strip.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        drag = { id: e.pointerId, x: e.clientX, moved: 0 };
    });
    strip.addEventListener('pointermove', (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        const dx = e.clientX - drag.x;
        drag.x = e.clientX;
        drag.moved += Math.abs(dx);
        // a few pixels of wobble is still a click on a box
        if (!state.dragging && drag.moved > 6) {
            state.dragging = true;
            paint();
            strip.setPointerCapture(e.pointerId);
        }
        if (!state.dragging) return;
        // pulling the strip one box to the left is one step down the page
        const steps = objects.length - 1;
        const { total } = travel();
        if (steps > 0 && first > 0) window.scrollBy({ top: (-dx * total) / steps / first, behavior: 'instant' });
    });
    const onDragEnd = (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        drag = null;
        if (!state.dragging) return;
        state.dragging = false;
        paint();
        if (strip.hasPointerCapture(e.pointerId)) strip.releasePointerCapture(e.pointerId);
        // let go between two chairs: settle on the nearer one
        const steps = objects.length - 1;
        const { done, total } = travel();
        scrollToStop(Math.round(clamp01(done / total) * steps));
        draggedAt = performance.now();
    };
    strip.addEventListener('pointerup', onDragEnd);
    strip.addEventListener('pointercancel', onDragEnd);

    // a box was clicked (the click that ends a drag is not a choice)
    for (const thumb of thumbs) {
        thumb.addEventListener('click', () => {
            if (performance.now() - draggedAt > 250) scrollToStop(Number(thumb.dataset['goto']));
        });
    }
    $('.ar__price-close', price).addEventListener('click', () => {
        state.priceOpen = false;
        paint();
    });

    // the arrow keys step through the chairs (inside the 3D view they turn the model)
    host.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        if (event.target === viewer) return;
        event.preventDefault();
        scrollToStop(state.active + (event.key === 'ArrowLeft' ? -1 : 1));
    });

    // fetch the viewer and the first model only when the section is about to scroll into view
    const near = new IntersectionObserver(
        (entries) => {
            if (!entries.some((e) => e.isIntersecting)) return;
            near.disconnect();
            void boot();
        },
        { rootMargin: '900px 0px' },
    );
    near.observe(host);

    measure();
    update(true);

    // a link made for one chair opens on that chair
    const wanted = objects.findIndex((o) => o.id === new URLSearchParams(location.search).get('ar'));
    if (wanted >= 0) requestAnimationFrame(() => scrollToStop(wanted, 'instant'));
}
