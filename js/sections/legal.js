import { $$ } from '../lib/dom.js';
/**
 * A legal page (components/LegalPage.tsx) : the list of its parts marks the one being read, the last whose top has
 * passed under the header (the last of all once the page is at its end ; none above the first). When the list scrolls
 * on its own (a short screen, or the row of chips on tablets and phones), it keeps that one in view.
 */
export default function legal(host) {
    const links = $$('[data-toc]', host);
    const parts = links.map((a) => document.getElementById(a.getAttribute('href').slice(1)));
    if (!links.length || parts.some((part) => !part))
        return;
    const list = links[0].closest('ol');
    let current = -2;
    let frame = 0;
    function paint() {
        frame = 0;
        const header = parseFloat(getComputedStyle(host).getPropertyValue('--header-h')) || 72;
        const line = header + 120;
        const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
        let index = -1;
        parts.forEach((part, i) => {
            if (part.getBoundingClientRect().top <= line)
                index = i;
        });
        if (atEnd)
            index = parts.length - 1;
        if (index === current)
            return;
        current = index;
        links.forEach((a, i) => {
            a.classList.toggle('is-active', i === index);
            if (i === index)
                a.setAttribute('aria-current', 'location');
            else
                a.removeAttribute('aria-current');
        });
        const on = links[index];
        if (!on || !list)
            return;
        const box = list.getBoundingClientRect();
        const it = on.getBoundingClientRect();
        if (list.scrollHeight > list.clientHeight + 1) {
            if (it.top < box.top)
                list.scrollTop -= box.top - it.top + 8;
            else if (it.bottom > box.bottom)
                list.scrollTop += it.bottom - box.bottom + 8;
        }
        if (list.scrollWidth > list.clientWidth + 1)
            list.scrollLeft += it.left + it.width / 2 - (box.left + box.width / 2);
    }
    const schedule = () => {
        if (!frame)
            frame = requestAnimationFrame(paint);
    };
    paint();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
}
