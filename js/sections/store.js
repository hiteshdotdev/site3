import { bindAtlas } from '../lib/atlas.js';
import { $, $$, file, glowBorder, isPlainClick } from '../lib/dom.js';
import { closePopup, note, open, showPopup } from '../lib/popups.js';
import { slotsOn } from '../lib/visit-slots.js';

/** how far (px) a swipe must travel to step the photos */
const SWIPE = 40;

/** a photo of a showroom (`small` : the 720 px one) */
/** each showroom's photos as the page gives them (the admin's order), by its id */
const PATHS = new Map();
const photo = (id, n, small = false) => {
    const p = PATHS.get(id)?.[n - 1];
    return p ? file(small ? p.small : p.large) : file(`assets/showrooms/${id}/${n}${small ? '-s' : ''}.webp`);
};

/**
 * The Store (pages/store.tsx) : the map's pins and the list beside it light up together and lead to the showroom's
 * card, a card's photo opens its gallery (arrows, swipe, thumbnails, ← → keys), and "Book a visit" opens the enquiry
 * popup with the showroom in the message.
 */
export default function store(host) {
    const showrooms = JSON.parse(host.dataset['showrooms'] ?? '[]');
    const byId = new Map(showrooms.map((s) => [s.id, s]));
    for (const s of showrooms) if (Array.isArray(s.paths) && s.paths.length) PATHS.set(s.id, s.paths);
    // ── the map and its list (lib/atlas.js) : a pin and its line light up together ; either one goes to the card ──
    bindAtlas(host, {
        nameOf: (id) => byId.get(id)?.name ?? '',
        // (the page's hash links scroll to the card) : the card shows which one it is
        onPick: (id) => {
            const card = document.getElementById(`room-${id}`);
            if (!card) return;
            // a card hidden by a tab : back to all of them, so the page can scroll to it
            if (card.hidden) filter('all');
            card.classList.remove('is-flash');
            void card.offsetWidth;
            card.classList.add('is-flash');
            setTimeout(() => card.classList.remove('is-flash'), 1800);
        },
    });

    // ── the tabs of the parts of India : only that part's cards show ──
    const tabs = $$('[data-region-tab]', host);
    const rooms = $$('[data-region]', host);
    function filter(region) {
        for (const tab of tabs) {
            const on = tab.dataset['regionTab'] === region;
            tab.classList.toggle('is-on', on);
            tab.setAttribute('aria-pressed', String(on));
        }
        let shown = 0;
        for (const room of rooms) {
            const show = region === 'all' || room.dataset['region'] === region;
            room.hidden = !show;
            room.classList.remove('is-shown');
            if (!show) continue;
            // the cards come in one after the other
            room.style.setProperty('--in-delay', `${Math.min(shown, 8) * 50}ms`);
            void room.offsetWidth;
            room.classList.add('is-shown');
            shown++;
        }
    }
    for (const tab of tabs) tab.addEventListener('click', () => filter(tab.dataset['regionTab']));
    // (the coming in done, the class goes, so a card reached from the map can still flash)
    host.addEventListener('animationend', (event) => {
        if (event.animationName === 'room-in') event.target.closest('.room')?.classList.remove('is-shown');
    });

    // ── a card's photo shimmers until it has loaded, then fades in (a photo that fails shows the plain box) ──
    for (const img of $$('.room__media img', host)) {
        if (img.complete && img.naturalWidth) continue;
        const media = img.parentElement;
        media.classList.add('is-loading');
        const done = () => media.classList.remove('is-loading');
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
    }

    // ── the figures beside the map count up once they come into view (unless the visitor prefers less motion) ──
    countFacts($('[data-facts]', host));

    // ── "What you will find in store" : the glowing border of the cards, as on Contact Us ──
    glowBorder($$('.perk', host));

    // ── "Book a visit" : the visit form (components/ShopForms.tsx, Book Showroom Visit) with the showroom chosen ;
    // a showroom the backend does not have yet : the enquiry popup, the showroom in its message ──
    const visitForm = $('[data-shop-form="visit"]', host);
    // the times of the chosen showroom on the chosen day (its opening hours : Showrooms → Opening hours), the first
    // still free kept when it is still offered ; a closed day : none, and a line saying so
    const parse = (text) => {
        try {
            return text ? JSON.parse(text) : null;
        } catch {
            return null;
        }
    };
    function fillSlots() {
        if (!visitForm) return;
        const select = visitForm.elements['slot'];
        const chosen = visitForm.elements['showroomId'].selectedOptions?.[0];
        const date = visitForm.elements['date'].value;
        const slots = slotsOn(parse(chosen?.dataset['hours']), parse(chosen?.dataset['holidays']), date);
        const was = select.value;
        select.replaceChildren(
            ...(date && !slots.length
                ? [new Option(`Closed on this day: choose another`, '', true, true)]
                : !date
                  ? [new Option('Choose a day first', '', true, true)]
                  : slots.map((s) => new Option(s, s, false, s === was))),
        );
        select.options[0].disabled = !slots.length;
    }
    visitForm?.addEventListener('change', (event) => {
        if (event.target?.name === 'showroomId' || event.target?.name === 'date') fillSlots();
    });
    fillSlots();
    host.addEventListener('click', (event) => {
        const visit = event.target?.closest('[data-visit]');
        if (!visit) return;
        const id = visit.dataset['visitId'];
        const room = visitForm && id ? $(`option[value="${CSS.escape(id)}"]`, visitForm) : null;
        if (room) {
            visitForm.reset();
            visitForm.elements['showroomId'].value = id;
            fillSlots();
            showPopup('visit');
            return;
        }
        note.set(`I would like to visit the ${visit.dataset['visit']} showroom.`);
        showPopup('enquiry');
    });

    // ── the gallery ──
    const popup = $('[data-popup="photos"]', host);
    const stage = $('[data-stage]', popup);
    const image = $('[data-photo]', popup);
    const title = $('[data-photos-title]', popup);
    const counter = $('[data-photos-count]', popup);
    const directions = $('[data-photos-directions]', popup);
    const thumbs = $('[data-thumbs]', popup);
    const [prev, next] = $$('[data-step]', popup);
    let current = null;
    let index = 0;

    const show = (n) => {
        if (!current) return;
        index = (n + current.photos) % current.photos;
        const src = photo(current.id, index + 1);
        // the photo fades in once loaded (one already in the cache shows at once)
        if (image.getAttribute('src') !== src) {
            image.classList.add('is-loading');
            image.src = src;
            if (image.complete && image.naturalWidth) image.classList.remove('is-loading');
        }
        image.alt = `Little Nap Recliners showroom in ${current.name}, photo ${index + 1} of ${current.photos}`;
        counter.textContent = `${current.place} · photo ${index + 1} of ${current.photos}`;
        $$('button', thumbs).forEach((b, i) => {
            const on = i === index;
            b.classList.toggle('is-on', on);
            if (on) b.setAttribute('aria-current', 'true');
            else b.removeAttribute('aria-current');
        });
        $$('button', thumbs)[index]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        // the next photo is ready by the time it is asked for
        new Image().src = photo(current.id, ((index + 1) % current.photos) + 1);
    };

    const openGallery = (id) => {
        current = byId.get(id);
        if (!current) return;
        title.textContent = `${current.name} showroom`;
        directions.href = current.directions;
        directions.setAttribute('aria-label', `Get directions to the ${current.name} showroom`);
        thumbs.replaceChildren(
            ...Array.from({ length: current.photos }, (_, i) => {
                const li = document.createElement('li');
                const button = document.createElement('button');
                button.type = 'button';
                button.setAttribute('aria-label', `Photo ${i + 1}`);
                const img = document.createElement('img');
                img.src = photo(current.id, i + 1, true);
                img.alt = '';
                img.loading = 'lazy';
                button.append(img);
                button.addEventListener('click', () => show(i));
                li.append(button);
                return li;
            }),
        );
        const single = current.photos < 2;
        prev.hidden = next.hidden = single;
        image.removeAttribute('src');
        show(0);
        showPopup('photos');
    };

    for (const link of $$('[data-photos]', host)) {
        link.addEventListener('click', (event) => {
            if (!isPlainClick(event)) return;
            event.preventDefault();
            openGallery(link.dataset['photos']);
        });
    }
    const loaded = () => image.classList.remove('is-loading');
    image.addEventListener('load', loaded);
    image.addEventListener('error', loaded);
    // a click on the dark space round the photo closes the gallery, as the backdrop does
    stage.addEventListener('click', (event) => {
        if (event.target === stage) closePopup();
    });
    prev.addEventListener('click', () => show(index - 1));
    next.addEventListener('click', () => show(index + 1));

    document.addEventListener('keydown', (event) => {
        if (open.get() !== 'photos') return;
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

    // the gallery forgets its showroom once closed, so it never flashes the last photo
    open.watch((name) => {
        if (name !== 'photos' && current) {
            current = null;
            image.removeAttribute('src');
        }
    });
}

/** how long a figure takes to count up, and the delay between one figure and the next */
const COUNT_MS = 1600;
const STAGGER_MS = 120;

/** the figures (`[data-count]`, from `data-from` or 0) count up when the list scrolls into view */
function countFacts(facts) {
    if (!facts || !('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const counters = $$('[data-count]', facts).map((el) => ({ el, to: Number(el.dataset['count']), from: Number(el.dataset['from'] ?? 0) }));
    const show = (c, t) => (c.el.textContent = String(Math.round(c.from + (c.to - c.from) * (1 - Math.pow(1 - t, 4)))));
    // (already in view : the observer answers at once and they count up straight away)
    for (const c of counters) show(c, 0);
    const io = new IntersectionObserver(
        (entries) => {
            if (!entries.some((e) => e.isIntersecting)) return;
            io.disconnect();
            const start = performance.now();
            const tick = (now) => {
                let running = false;
                counters.forEach((c, i) => {
                    const t = Math.min(1, Math.max(0, (now - start - i * STAGGER_MS) / COUNT_MS));
                    show(c, t);
                    if (t < 1) running = true;
                });
                if (running) requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
        },
        { threshold: 0.4 },
    );
    io.observe(facts);
}
