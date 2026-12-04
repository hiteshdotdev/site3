import { $, $$, isPlainClick } from '../lib/dom.js';
import { closePopup, open, showPopup } from '../lib/popups.js';

/** how far (px) a swipe must travel to step the photos */
const SWIPE = 40;

/**
 * The projects of a Segments page (components/SegmentPage.tsx) : a photo opens them all in a full-screen lightbox
 * (arrows, swipe, thumbnails, ← → keys), the one clicked first. The photos are the grid's own, so nothing is listed
 * twice ; the lightbox's styles are the Store's (inner.css).
 */
export default function projects(host) {
    const links = $$('[data-shot]', host);
    const shots = links.map((link) => {
        const img = $('img', link);
        return { src: link.getAttribute('href') ?? img.src, alt: img.alt };
    });
    if (!shots.length) return;

    // (its own lightbox : `photos`, or `photos-<id>` when a page has several galleries, components/ProjectGallery.tsx)
    const popup = $('[data-popup^="photos"]', host);
    const name = popup.getAttribute('data-popup');
    const stage = $('[data-stage]', popup);
    const image = $('[data-photo]', popup);
    const counter = $('[data-photos-count]', popup);
    const thumbs = $('[data-thumbs]', popup);
    const [prev, next] = $$('[data-step]', popup);
    const total = shots.length;
    let index = 0;

    // the thumbnails, once : the photos of the grid, already loaded
    thumbs.replaceChildren(
        ...shots.map((shot, i) => {
            const li = document.createElement('li');
            const button = document.createElement('button');
            button.type = 'button';
            button.setAttribute('aria-label', `Photo ${i + 1}`);
            const img = document.createElement('img');
            img.src = shot.src;
            img.alt = '';
            img.loading = 'lazy';
            button.append(img);
            button.addEventListener('click', () => show(i));
            li.append(button);
            return li;
        }),
    );
    prev.hidden = next.hidden = total < 2;

    function show(n) {
        index = (n + total) % total;
        const shot = shots[index];
        // the photo fades in once loaded (one already in the cache shows at once)
        if (image.getAttribute('src') !== shot.src) {
            image.classList.add('is-loading');
            image.src = shot.src;
            if (image.complete && image.naturalWidth) image.classList.remove('is-loading');
        }
        image.alt = shot.alt;
        counter.textContent = `Photo ${index + 1} of ${total}`;
        $$('button', thumbs).forEach((b, i) => {
            const on = i === index;
            b.classList.toggle('is-on', on);
            if (on) b.setAttribute('aria-current', 'true');
            else b.removeAttribute('aria-current');
        });
        $$('button', thumbs)[index]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }

    links.forEach((link, i) =>
        link.addEventListener('click', (event) => {
            if (!isPlainClick(event)) return;
            event.preventDefault();
            image.removeAttribute('src');
            show(i);
            showPopup(name);
        }),
    );

    const loaded = () => image.classList.remove('is-loading');
    image.addEventListener('load', loaded);
    image.addEventListener('error', loaded);
    // a click on the dark space round the photo closes the lightbox, as the backdrop does
    stage.addEventListener('click', (event) => {
        if (event.target === stage) closePopup();
    });
    prev.addEventListener('click', () => show(index - 1));
    next.addEventListener('click', () => show(index + 1));

    document.addEventListener('keydown', (event) => {
        if (open.get() !== name) return;
        if (event.key === 'ArrowLeft') show(index - 1);
        else if (event.key === 'ArrowRight') show(index + 1);
        else return;
        event.preventDefault();
    });

    // a swipe on the photo steps it (touch and pen ; a mouse has the arrows)
    let start = null;
    stage.addEventListener('pointerdown', (event) => {
        if (event.pointerType !== 'mouse') start = { x: event.clientX, y: event.clientY };
    });
    stage.addEventListener('pointerup', (event) => {
        if (!start) return;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        start = null;
        if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy)) show(index + (dx < 0 ? 1 : -1));
    });
    stage.addEventListener('pointercancel', () => (start = null));
}
