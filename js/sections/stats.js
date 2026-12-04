/** how long one number takes to count up */
const COUNT_MS = 2200;
/** the wait before a number starts, once its card begins to fade in (so the count is seen, not missed) */
const LEAD_MS = 300;
/** the delay between figures that come into view together */
const STAGGER_MS = 120;
/** "21,000+" → the number to count to and whatever follows it */
function parse(text) {
    const match = text.trim().match(/^([\d,]+)(.*)$/);
    if (!match)
        return null;
    return { target: Number(match[1].replace(/,/g, '')), suffix: match[2] };
}
/** fast at first, settling gently onto the final figure */
const ease = (t) => 1 - Math.pow(1 - t, 3);
/**
 * Little Nap in numbers (the About us page), and a recliner's big figures (its page) : `.stat__value` inside the
 * `[data-stats]` host (the Awards page's figures : `[data-count]`). The page is delivered with the real figures in it. Each figure counts up from zero once it
 * scrolls into view, in step with its card's reveal (a figure without a leading number, "Bucket", stays as it is) —
 * unless the visitor prefers less motion. A figure already on screen when the page opens is left as it is.
 */
export default function stats(host) {
    if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches)
        return;
    const show = (c, value) => {
        c.el.textContent = Math.round(value).toLocaleString('en-IN') + c.suffix;
    };
    const count = (c, delay) => {
        let start = 0;
        const tick = (now) => {
            start ||= now + delay;
            const t = Math.min(1, Math.max(0, (now - start) / COUNT_MS));
            show(c, c.target * ease(t));
            if (t < 1)
                requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    };
    // what is watched : the figure's card (the element that reveals it), else the figure itself
    const byBox = new Map();
    for (const el of host.querySelectorAll('.stat__value, [data-count]')) {
        const parsed = parse(el.textContent ?? '');
        if (!parsed)
            continue;
        const c = { el, ...parsed };
        // only blank a figure that is still below the fold — never one under the visitor's eyes
        if (el.getBoundingClientRect().top < window.innerHeight * 0.92)
            continue;
        const box = el.closest('[data-reveal]') ?? el;
        byBox.set(box, [...(byBox.get(box) ?? []), c]);
        show(c, 0);
    }
    if (!byBox.size)
        return;
    // the reveal's own trigger (lib/chrome.js), so a number starts as its card appears
    const io = new IntersectionObserver((entries) => {
        let n = 0;
        for (const entry of entries) {
            if (!entry.isIntersecting)
                continue;
            io.unobserve(entry.target);
            const wait = (Number(entry.target.dataset?.['reveal']) || 0) + LEAD_MS;
            for (const c of byBox.get(entry.target) ?? [])
                count(c, wait + n++ * STAGGER_MS);
        }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    for (const box of byBox.keys())
        io.observe(box);
}
