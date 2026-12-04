// The home page's hero slider (components/HeroSlider.tsx) : a new photo every few seconds, sliding in from the side and
// pushing the last one out. The line under the name of the slide on show fills meanwhile (--hs-time, home.css), and
// stops where it is while the slider waits : the pointer on it, the tab hidden. The arrows, the names, ← and →, a swipe.
// With reduced motion (or the admin's autoplay off) it stands still, the name on show underlined whole.
import { $, $$ } from '../lib/dom.js';
/** how long each slide stays, in milliseconds, while the admin's Hero carousel says nothing */
const EVERY = 6500;
/** the admin's settings, off the slider's own attributes (data-hs-every, -autoplay, -hover) */
function settingsOf(box) {
    const ms = parseInt(box.dataset.hsEvery || '', 10);
    return {
        every: Number.isFinite(ms) && ms >= 2000 && ms <= 30000 ? ms : EVERY,
        // (absent : as it always was, it moves on by itself and waits under the pointer)
        autoplay: box.dataset.hsAutoplay !== '0',
        hover: box.dataset.hsHover !== '0',
    };
}
/** how long the sweep takes (the transition of .hs__slide in home.css) */
const SWEEP = 900;
const two = (n) => String(n).padStart(2, '0');
/** how much of its box (.hs__visual) a recliner covers, by area, whatever its shape : a chair and a sofa look as big */
const COVER = 0.6;
/**
 * Where the drawn part of a cut-out is, without its clear margin : { l, t, r, b } as parts of its width and height
 * (null if the picture cannot be read : another site's, without CORS).
 */
function drawnPart(img) {
    const size = 96;
    const k = size / Math.max(img.naturalWidth, img.naturalHeight);
    const w = Math.max(1, Math.round(img.naturalWidth * k));
    const h = Math.max(1, Math.round(img.naturalHeight * k));
    try {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, w, h);
        const alpha = ctx.getImageData(0, 0, w, h).data;
        let l = w;
        let t = h;
        let r = -1;
        let b = -1;
        for (let y = 0; y < h; y++)
            for (let x = 0; x < w; x++)
                if (alpha[(y * w + x) * 4 + 3] > 24) {
                    l = Math.min(l, x);
                    r = Math.max(r, x);
                    t = Math.min(t, y);
                    b = Math.max(b, y);
                }
        if (r < 0)
            return null;
        return { l: l / w, t: t / h, r: (r + 1) / w, b: (b + 1) / h };
    }
    catch {
        return null;
    }
}
/** the shape (width ÷ height) of a recliner's box : its CSS aspect-ratio (13 / 10, home.css), else as it is drawn now */
function boxShape(visual) {
    const [a, b] = getComputedStyle(visual).aspectRatio.split('/').map((n) => parseFloat(n));
    if (a > 0 && b > 0)
        return a / b;
    const box = visual.getBoundingClientRect();
    return box.width && box.height ? box.width / box.height : 0;
}
/**
 * Sizes a slide's recliner (.hs__object) by its drawn part, in its own proportions (never stretched) : every one covers
 * the same share of its box (COVER), across its middle, its foot on the box's foot (all stand on one line), never past
 * its sides ; its shadow follows its foot (--hs-foot, --hs-cw). In parts of the box, so it holds at any width. Until
 * then (or with a picture it cannot read) the CSS shows it whole, standing on the foot of the box.
 */
function fitObject(img) {
    const visual = img.parentElement;
    const run = () => {
        const boxRatio = boxShape(visual);
        const part = img.naturalWidth && boxRatio ? drawnPart(img) : null;
        if (!part)
            return;
        // the drawn part's shape, and its size in parts of the box (width : of its width, height : of its height)
        const shape = ((part.r - part.l) * img.naturalWidth) / ((part.b - part.t) * img.naturalHeight);
        let ch = Math.sqrt((COVER * boxRatio) / shape);
        let cw = (ch * shape) / boxRatio;
        const fit = Math.min(1, 0.98 / cw, 0.98 / ch);
        cw *= fit;
        ch *= fit;
        // the whole picture, so that its drawn part has that size, across the middle of the box, standing on its foot
        const w = cw / (part.r - part.l);
        const h = ch / (part.b - part.t);
        Object.assign(img.style, {
            position: 'absolute',
            inset: 'auto',
            left: `${((1 - cw) / 2 - part.l * w) * 100}%`,
            top: `${(1 - ch - part.t * h) * 100}%`,
            width: `${w * 100}%`,
            height: `${h * 100}%`,
            maxWidth: 'none',
            objectFit: 'fill',
        });
        visual.style.setProperty('--hs-foot', '100%');
        visual.style.setProperty('--hs-cw', `${cw * 100}%`);
        visual.classList.add('is-fitted');
    };
    if (img.complete && img.naturalWidth)
        run();
    else
        img.addEventListener('load', run, { once: true });
}
export default function heroSlider(box) {
    // (each recliner sized by its drawn part, so none looks bigger or smaller than the others)
    $$('.hs__object', box).forEach(fitObject);
    const slides = $$('[data-hs-slide]', box);
    const bars = $$('[data-hs-go]', box);
    const strip = $('[data-hs-tabs]', box);
    const current = $('[data-hs-current]', box);
    const pauseBtn = $('[data-hs-pause]', box);
    if (slides.length < 2)
        return;
    const settings = settingsOf(box);
    const EVERY_MS = settings.every;
    let index = 0;
    let timer = 0;
    let cleanup = 0;
    /** what is left of this slide's time, and since when it runs */
    let left = EVERY_MS;
    let since = 0;
    // (the admin may have switched autoplay off : it then stands still until a visitor moves it)
    let paused = !settings.autoplay || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let hovered = false;
    const running = () => !paused && !hovered && !document.hidden;
    // ── time ──
    const tick = () => {
        window.clearTimeout(timer);
        const run = running();
        box.classList.toggle('is-held', !run);
        if (run) {
            since = performance.now();
            timer = window.setTimeout(() => go(index + 1), left);
        }
    };
    /** stop the clock where it is (the bar's fill stops too, by .is-held) */
    const hold = () => {
        if (!box.classList.contains('is-held') && since)
            left = Math.max(300, left - (performance.now() - since));
        window.clearTimeout(timer);
        box.classList.add('is-held');
    };
    const update = () => (running() ? tick() : hold());
    // ── a slide ──
    const go = (next, back = next < index) => {
        next = (next + slides.length) % slides.length;
        if (next === index)
            return;
        const from = slides[index];
        const to = slides[next];
        index = next;
        box.classList.toggle('is-back', back);
        window.clearTimeout(cleanup);
        for (const s of slides)
            s.classList.remove('is-leaving');
        from.classList.remove('is-on');
        from.classList.add('is-leaving');
        // (a reflow : the new slide starts from the side it comes from, then sweeps in)
        void to.offsetWidth;
        to.classList.add('is-on');
        cleanup = window.setTimeout(() => from.classList.remove('is-leaving'), SWEEP);
        for (const s of slides) {
            const on = s === to;
            if (on)
                s.removeAttribute('aria-hidden');
            else
                s.setAttribute('aria-hidden', 'true');
            for (const a of $$('a', s))
                on ? a.removeAttribute('tabindex') : a.setAttribute('tabindex', '-1');
        }
        bars.forEach((bar, i) => {
            bar.classList.remove('is-on');
            bar.classList.toggle('is-done', i < index);
            if (i === index)
                bar.setAttribute('aria-current', 'true');
            else
                bar.removeAttribute('aria-current');
        });
        // (a reflow, so the new bar fills from empty)
        void box.offsetWidth;
        bars[index]?.classList.add('is-on');
        // (the names wider than the screen, on a phone : the one on show slides into the middle of their row ; the row
        // only, never the page)
        if (strip && bars[index] && strip.scrollWidth > strip.clientWidth) {
            const bar = bars[index];
            strip.scrollTo({ left: bar.offsetLeft - (strip.clientWidth - bar.offsetWidth) / 2, behavior: 'smooth' });
        }
        if (current)
            current.textContent = two(index + 1);
        left = EVERY_MS;
        since = 0;
        tick();
    };
    // ── controls ──
    $('[data-hs-prev]', box)?.addEventListener('click', () => go(index - 1, true));
    $('[data-hs-next]', box)?.addEventListener('click', () => go(index + 1, false));
    bars.forEach((bar, i) => bar.addEventListener('click', () => go(i)));
    const setPaused = (on) => {
        paused = on;
        box.classList.toggle('is-paused', on);
        pauseBtn?.setAttribute('aria-pressed', String(on));
        pauseBtn?.setAttribute('aria-label', on ? 'Play the slides' : 'Pause the slides');
        update();
    };
    pauseBtn?.addEventListener('click', () => setPaused(!paused));
    if (settings.hover) {
        box.addEventListener('mouseenter', () => {
            hovered = true;
            update();
        });
        box.addEventListener('mouseleave', () => {
            hovered = false;
            update();
        });
    }
    document.addEventListener('visibilitychange', update);
    box.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowLeft')
            go(index - 1, true);
        else if (event.key === 'ArrowRight')
            go(index + 1, false);
    });
    // ── swipe ──
    let x0 = 0;
    let y0 = 0;
    box.addEventListener('touchstart', (event) => {
        x0 = event.touches[0].clientX;
        y0 = event.touches[0].clientY;
    }, { passive: true });
    box.addEventListener('touchend', (event) => {
        const dx = event.changedTouches[0].clientX - x0;
        const dy = event.changedTouches[0].clientY - y0;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5)
            dx < 0 ? go(index + 1, false) : go(index - 1, true);
    }, { passive: true });
    // ── the other photos load once the page is up, so a sweep never shows a blank ──
    const warm = () => window.setTimeout(() => slides.forEach((s) => {
        for (const img of $$('img', s))
            img.loading = 'eager';
    }), 800);
    if (document.readyState === 'complete')
        warm();
    else
        window.addEventListener('load', warm, { once: true });
    // ── start ──
    box.style.setProperty('--hs-time', EVERY_MS + 'ms');
    box.classList.add('is-ready');
    setPaused(paused);
}
