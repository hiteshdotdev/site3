import { bulkOffer, bulkUnit, offerShort, saleReaches, tradeUnit } from '../lib/bulk.js';
import { profile } from '../lib/account.js';
import { addToCart, inr, MAX_QTY } from '../lib/cart.js';
import { configurator } from './configure.js';
import { $, $$, base, file, link } from '../lib/dom.js';
import { dropdown } from '../lib/dropdown.js';
import { loadModelViewer } from '../lib/model-viewer.js';
import { reclinerOf } from '../lib/recline-model.js';
import { closePopup, open, showPopup } from '../lib/popups.js';
import { track } from '../lib/analytics.js';
import { toast } from '../lib/toast.js';
import { driveOff } from '../lib/truck.js';
import { digits, pincodeError } from '../lib/validators.js';
/** the words it writes, when the page gives none (components/ProductPage.tsx : lib/content.ts PRODUCT_PAGE) */
const WORDS = {
    addMore: 'Add {n} more for {offer} each.',
    saved: '{unit} each : you save {saved} on {qty} chairs.',
    pinResult: '{delivery} to {pincode}',
    open: 'Open recliner',
    close: 'Close recliner',
    loading: 'Loading the 3D model…',
    modelFailed: 'Could not load the 3D model',
    viewFailed: 'Could not load the 3D view. Close it and try again.',
    linkCopied: 'Link copied',
    linkFailed: 'Could not copy the link',
    codeCopied: 'Code copied',
    codeFailed: 'Could not copy the code',
};
/** a text of those words with its {…} filled in */
const fill = (text, vars) => String(text).replace(/\{(\w+)\}/g, (all, key) => (key in vars ? String(vars[key]) : all));
/**
 * A recliner's page (pages/living-room-recliners/[slug].tsx) : the colour, the picture of that colour (the arrows,
 * the thumbnails, the arrow keys on the big one), the seating, the variant and the quantity ; Buy now (added, then the cart),
 * as in the mobile app ; the 3D View popup (and its Open recliner) ; the setup video ; the bulk-buy offers ; the pincode check ; Share (the share sheet, or the link copied) and Copy link ;
 * the tabs under the details (Care Instructions, Warranty & Replacements, Installation, Quality Promise, FAQs).
 */
export default function product(article) {
    const gallery = JSON.parse(article.dataset['gallery']);
    // the words it writes : the admin's Product page words (through the page), else its own
    const words = { ...WORDS, ...(gallery.words ?? {}) };
    track('product_view', gallery.id);
    // (the page gives paths of public/ : their addresses, with the base path of the website)
    // (the paths are kept too : the cart shows the first picture of the colour bought)
    for (const colour of gallery.colours) {
        colour.paths = colour.images;
        colour.images = colour.images.map(file);
    }
    const stage = $('[data-stage]', article);
    const thumbs = $('.thumbs', article);
    const count = $('.stage__count', stage);
    let colour = 0;
    let shot = 0;
    /** the option the server ticked in a dropdown (`kind` : seating or variant), '' without that dropdown */
    const firstOf = (kind) => $(`[data-dd="${kind}"] .dd__opt.is-on`, article)?.dataset['value'] ?? '';
    let seating = firstOf('seating');
    let variant = firstOf('variant');
    let qty = 1;
    const images = () => gallery.colours[colour].images;
    /** the pictures of the colour chosen : the big ones and the thumbnails, written again */
    function drawColour() {
        for (const img of $$('.stage__img', stage))
            img.remove();
        const first = stage.firstChild;
        images().forEach((url, i) => {
            const img = document.createElement('img');
            img.className = 'stage__img';
            img.src = url;
            img.width = img.height = 1200;
            img.loading = i === 0 ? 'eager' : 'lazy';
            img.decoding = 'async';
            stage.insertBefore(img, first);
        });
        thumbs?.replaceChildren(...images().map((url, i) => {
            const li = document.createElement('li');
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'thumb';
            button.dataset['shot'] = String(i);
            button.setAttribute('aria-label', 'Picture ' + (i + 1));
            const img = document.createElement('img');
            img.src = url;
            img.alt = '';
            img.width = img.height = 160;
            img.loading = 'lazy';
            img.decoding = 'async';
            button.append(img);
            li.append(button);
            return li;
        }));
        $('[data-colour-label]', article).textContent = gallery.colours[colour].label;
        $$('[data-colour]', article).forEach((swatch, i) => {
            swatch.classList.toggle('is-on', i === colour);
            swatch.setAttribute('aria-checked', String(i === colour));
        });
    }
    function drawShot() {
        const label = gallery.colours[colour].label;
        $$('.stage__img', stage).forEach((img, i) => {
            img.classList.toggle('is-on', i === shot);
            img.alt = i === shot ? `${gallery.name} recliner${label ? ' in ' + label : ''}` : '';
        });
        $$('.thumb', thumbs ?? stage).forEach((thumb, i) => {
            thumb.classList.toggle('is-on', i === shot);
            if (i === shot)
                thumb.setAttribute('aria-current', 'true');
            else
                thumb.removeAttribute('aria-current');
        });
        keepInView();
        if (count)
            count.textContent = `${shot + 1} / ${images().length}`;
        stage.setAttribute('aria-label', `Pictures of the ${gallery.name}${label ? ' in ' + label : ''}, ${shot + 1} of ${images().length}`);
        drawZoom();
    }
    // ── the thumbnails : a column beside the big picture (a row under it on phones, inner.css) ; its arrows only
    // when it overflows, hidden at its ends ──
    const railArrows = thumbs ? $$('[data-thumbs-step]', thumbs.parentElement) : [];
    /** the thumbnails' axis : its scroll position, its size on screen, its whole size, and the scroll key */
    function axis() {
        const v = getComputedStyle(thumbs).flexDirection === 'column';
        return v
            ? { pos: thumbs.scrollTop, size: thumbs.clientHeight, full: thumbs.scrollHeight, key: 'top', v }
            : { pos: thumbs.scrollLeft, size: thumbs.clientWidth, full: thumbs.scrollWidth, key: 'left', v };
    }
    function drawRail() {
        if (!thumbs || !railArrows.length)
            return;
        const { pos, size, full } = axis();
        const over = full > size + 1;
        for (const arrow of railArrows) {
            arrow.hidden = !over;
            arrow.disabled = Number(arrow.dataset['thumbsStep']) < 0 ? pos <= 1 : pos + size >= full - 1;
        }
    }
    /** slides the thumbnails so the one of the picture shown is in sight */
    function keepInView() {
        const li = thumbs?.children[shot];
        if (!li)
            return;
        const { pos, size, key, v } = axis();
        const start = v ? li.offsetTop : li.offsetLeft;
        const end = start + (v ? li.offsetHeight : li.offsetWidth);
        if (start < pos)
            thumbs.scrollTo({ [key]: start });
        else if (end > pos + size)
            thumbs.scrollTo({ [key]: end - size });
    }
    if (thumbs) {
        thumbs.addEventListener('scroll', drawRail, { passive: true });
        if ('ResizeObserver' in window)
            new ResizeObserver(drawRail).observe(thumbs);
        else
            window.addEventListener('resize', drawRail);
        drawRail();
    }
    /** the previous or next picture, round and round */
    const step = (dir) => {
        const n = images().length;
        shot = (shot + dir + n) % n;
        drawShot();
    };
    // ── Zoom : the pictures of the colour chosen, full screen ; its picture is the page's (a step moves both) ──
    const zoom = $('[data-popup="photos"]', article);
    const zoomStage = zoom && $('[data-zoom-stage]', zoom);
    const zoomPhoto = zoom && $('[data-zoom-photo]', zoom);
    const zoomThumbs = zoom && $('[data-zoom-thumbs]', zoom);
    function openZoom() {
        if (!zoom)
            return;
        // (the thumbnails of the colour chosen : the colour cannot change while it is open)
        zoomThumbs.replaceChildren(...images().map((url, i) => {
            const li = document.createElement('li');
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset['zoomShot'] = String(i);
            button.setAttribute('aria-label', 'Picture ' + (i + 1));
            const img = document.createElement('img');
            img.src = url;
            img.alt = '';
            img.loading = 'lazy';
            img.decoding = 'async';
            button.append(img);
            li.append(button);
            return li;
        }));
        for (const nav of $$('[data-zoom-step]', zoom))
            nav.hidden = images().length < 2;
        zoomPhoto.removeAttribute('src');
        showPopup('photos');
        drawZoom();
    }
    function drawZoom() {
        if (!zoom || open.get() !== 'photos')
            return;
        const url = images()[shot];
        // the picture fades in once loaded (one already in the cache shows at once)
        if (zoomPhoto.getAttribute('src') !== url) {
            zoomPhoto.classList.add('is-loading');
            zoomPhoto.src = url;
            if (zoomPhoto.complete && zoomPhoto.naturalWidth)
                zoomPhoto.classList.remove('is-loading');
        }
        const label = gallery.colours[colour].label;
        zoomPhoto.alt = `${gallery.name} recliner${label ? ' in ' + label : ''}`;
        $('[data-zoom-count]', zoom).textContent = `Picture ${shot + 1} of ${images().length}`;
        const buttons = $$('button', zoomThumbs);
        buttons.forEach((button, i) => {
            button.classList.toggle('is-on', i === shot);
            if (i === shot)
                button.setAttribute('aria-current', 'true');
            else
                button.removeAttribute('aria-current');
        });
        buttons[shot]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    if (zoom) {
        const loaded = () => zoomPhoto.classList.remove('is-loading');
        zoomPhoto.addEventListener('load', loaded);
        zoomPhoto.addEventListener('error', loaded);
        // a click on the dark space round the picture closes it, as the backdrop does
        zoomStage.addEventListener('click', (event) => {
            if (event.target === zoomStage)
                closePopup();
        });
        document.addEventListener('keydown', (event) => {
            if (open.get() !== 'photos' || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight'))
                return;
            event.preventDefault();
            step(event.key === 'ArrowLeft' ? -1 : 1);
        });
        // a swipe on the picture steps it (touch and pen ; a mouse has the arrows)
        let start = null;
        zoomStage.addEventListener('pointerdown', (event) => {
            if (event.pointerType !== 'mouse')
                start = { x: event.clientX, y: event.clientY };
        });
        zoomStage.addEventListener('pointerup', (event) => {
            if (!start)
                return;
            const dx = event.clientX - start.x;
            const dy = event.clientY - start.y;
            start = null;
            if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy))
                step(dx < 0 ? 1 : -1);
        });
        zoomStage.addEventListener('pointercancel', () => (start = null));
    }
    article.addEventListener('click', (event) => {
        const target = event.target;
        const arrow = target.closest('[data-step]');
        const rail = target.closest('[data-thumbs-step]');
        const thumb = target.closest('[data-shot]');
        const swatch = target.closest('[data-colour]');
        const zoomStep = target.closest('[data-zoom-step]');
        const zoomShot = target.closest('[data-zoom-shot]');
        if (target.closest('[data-zoom]') || target.classList.contains('stage__img'))
            openZoom();
        else if (zoomStep)
            step(Number(zoomStep.dataset['zoomStep']));
        else if (zoomShot) {
            shot = Number(zoomShot.dataset['zoomShot']);
            drawShot();
        }
        else if (rail && thumbs) {
            const { size, key } = axis();
            thumbs.scrollBy({ [key]: Number(rail.dataset['thumbsStep']) * size });
        }
        else if (arrow)
            step(Number(arrow.dataset['step']));
        else if (thumb) {
            shot = Number(thumb.dataset['shot']);
            drawShot();
        }
        else if (swatch) {
            colour = Number(swatch.dataset['colour']);
            shot = 0;
            drawColour();
            drawShot();
            drawRail();
        }
    });
    // ── the seating and the variant : dropdowns, their button showing the picked option's picture, name and line ──
    const dropdowns = [];
    const select = (kind, onPick) => {
        const box = $(`[data-dd="${kind}"]`, article);
        if (!box)
            return;
        const dd = dropdown(box, (value) => {
            dd.set(value, value);
            const option = $$('[role="option"]', box).find((o) => o.dataset['value'] === value);
            const icon = $('[data-dd-icon]', box);
            if (icon && option)
                icon.innerHTML = $('.dd__icon', option).innerHTML;
            const hint = $('[data-dd-hint]', box);
            if (hint)
                hint.textContent = option?.dataset['hint'] ?? '';
            onPick(value);
        }, dropdowns);
    };
    select('seating', (value) => (seating = value));
    select('variant', (value) => (variant = value));
    // a click anywhere else closes an open dropdown ; so does Escape
    document.addEventListener('click', (event) => {
        for (const dd of dropdowns)
            if (dd.isOpen() && !dd.box.contains(event.target))
                dd.close(false);
    });
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape')
            dropdowns.find((dd) => dd.isOpen())?.close(true);
    });
    // ── a franchise partner's own price (PENDING_DECISIONS.md C12a) ──
    // The page is the same for everyone, so the price is rewritten here for a signed-in, approved franchise
    // partner : their rate off the LISTED price, and the sale on top of it only where the team opened that sale
    // to them. A dealer and a retail customer see the page as written. The checkout prices the order again.
    const priceBox = $('[data-price-trade]', article);
    const tradeData = priceBox ? JSON.parse(priceBox.dataset['priceTrade'] ?? 'null') : null;
    const drawTradePrice = (me) => {
        if (!priceBox || !tradeData?.listed) return;
        const note = $('[data-price-trade-note]', priceBox);
        const now = $('.price__now', priceBox);
        const pct = me?.tradePct ?? null;
        if (!pct) {
            // signed out again, or never a franchise partner : the page's own price returns
            if (now && now.dataset['listedText']) now.textContent = now.dataset['listedText'];
            if (note) {
                note.hidden = true;
                note.textContent = '';
            }
            return;
        }
        const sale = saleReaches(tradeData.saleAudience, 'franchise_partner') ? tradeData.sale : null;
        const base = tradeUnit(tradeData.listed, pct);
        // the sale's own share off their price in turn, as littlenap/Pricing tradeSaleUnitPrice
        const unit = sale && sale > 0 && sale < tradeData.listed ? Math.max(base - Math.round((base * (tradeData.listed - sale)) / tradeData.listed), Math.round(tradeData.listed * 0.1)) : base;
        if (now) {
            if (!now.dataset['listedText']) now.dataset['listedText'] = now.textContent ?? '';
            now.textContent = inr(unit);
        }
        if (note) {
            note.textContent = `Your franchise price · ${pct}% off${sale && sale < tradeData.listed ? ', with this sale' : ''}`;
            note.hidden = false;
        }
    };
    // (a configured chair draws its own price, a franchise partner's included : sections/configure.js)
    if (!$('[data-config]', article)) profile.watch(drawTradePrice);
    // coupons and bulk-buy offers never reach a franchise price (the cart refuses them), so they are not offered to one,
    // configured chair or not (website test sheet W-084 : "1 offer available · Flat ₹5,000 off" over a 50% franchise
    // price). (style, not `hidden` : their own CSS display wins over the attribute)
    profile.watch((me) => {
        for (const box of article.querySelectorAll('.offer-chip, [data-bulk]')) box.style.display = me?.tradePct ? 'none' : '';
    });

    // ── the configurator (CUSTOMISATION_REBUILD_PLAN.md) : seating, Manual / Motorised and the customisations, the
    // price box following every pick ; the server prices the same choice and its figure is the one shown last ──
    // (declared first: the configurator calls back while it draws itself, before it is returned)
    let config = null;
    /** the bulk-buy line follows the configured chair's price too (set once drawBulk exists, below) */
    let redrawBulk = () => {};
    config = configurator(article, { name: gallery.name, onChange: () => (drawBuy(), redrawBulk()) });
    /** Buy now waits while the choice can't be bought (a group still to choose from, or the server said no) */
    function drawBuy() {
        const why = config?.blocked() ?? '';
        $$('[data-buy-now]', article).forEach((button) => {
            button.disabled = !!why;
            button.setAttribute('aria-disabled', String(!!why));
            if (why) button.setAttribute('title', why);
            else button.removeAttribute('title');
        });
    }
    drawBuy();

    // ── the quantity, and the cart ──
    const qtyValue = $('[data-qty-value]', article);
    const bulkBox = $('[data-bulk]', article);
    const bulk = bulkBox ? JSON.parse(bulkBox.dataset['bulk']) : null;
    /** The bulk-buy offers : the one the quantity reaches is marked, and the line says what it saves or how many more to add. */
    const drawBulk = () => {
        if (!bulk) return;
        const reached = bulkOffer(bulk.offers, qty);
        $$('[data-bulk-min]', bulkBox).forEach((tier) => tier.classList.toggle('is-on', Number(tier.dataset['bulkMin']) === reached?.minQty));
        const next = bulk.offers.find((o) => o.minQty > qty);
        const more = next ? fill(words.addMore, { n: next.minQty - qty, offer: offerShort(next) }) : '';
        let text = more;
        if (reached) {
            // (the configured chair's price : its seating, Manual / Motorised and customisations ; else the page's)
            const price = config?.unitPrice() || bulk.price;
            const unit = bulkUnit(price, qty, bulk.offers);
            text = `${fill(words.saved, { unit: inr(unit), saved: inr((price - unit) * qty), qty })} ${more}`;
        }
        $('[data-bulk-note]', bulkBox).textContent = text.trim();
        bulkBox.classList.toggle('is-reached', !!reached);
    };
    const drawQty = () => {
        qtyValue.textContent = String(qty);
        $$('[data-qty-step]', article).forEach((button) => {
            const step = Number(button.dataset['qtyStep']);
            button.disabled = step < 0 ? qty <= 1 : qty >= MAX_QTY;
        });
        drawBulk();
    };
    drawBulk();
    redrawBulk = drawBulk;
    // (the variant is the cart line's `mechanism`)
    const choice = () => ({ id: gallery.id ?? '', name: gallery.name, colour: gallery.colours[colour].label, seating, mechanism: variant, image: gallery.colours[colour].paths[0], ...(config ? config.choice() : {}) });
    /** Buy now: into the cart, then to it once the button's truck has driven off with the chair */
    function buyNow(button) {
        if (button.getAttribute('aria-busy') === 'true') return;
        addToCart(choice(), qty);
        driveOff(button, link('/cart'));
    }
    article.addEventListener('click', (event) => {
        const target = event.target;
        const step = target.closest('[data-qty-step]');
        if (step) {
            qty = Math.min(MAX_QTY, Math.max(1, qty + Number(step.dataset['qtyStep'])));
            drawQty();
        }
        else if (target.closest('[data-buy-now]')) {
            buyNow(target.closest('[data-buy-now]'));
        }
        else if (target.closest('[data-share]')) {
            share();
        }
        else if (target.closest('[data-copy-link]')) {
            copyLink();
        }
        else if (target.closest('[data-back]')) {
            // the page before, when it is one of this website (a new tab, or a ctrl-click, keeps the link : the collection)
            const plain = event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
            if (plain && cameFromSite()) {
                event.preventDefault();
                history.back();
            }
        }
    });
    /** the page before is one of this website's (else Back opens the collection) */
    function cameFromSite() {
        if (history.length < 2 || !document.referrer)
            return false;
        try {
            const before = new URL(document.referrer);
            return before.origin === location.origin && (before.pathname + '/').startsWith(base() + '/');
        }
        catch {
            return false;
        }
    }
    /** the page's address, copied to the clipboard */
    async function copyLink() {
        try {
            await navigator.clipboard.writeText(location.href);
            toast(words.linkCopied);
        }
        catch {
            toast(words.linkFailed);
        }
    }
    /** an offer's code (the Offers box and its popup), copied to the clipboard : the cart takes it */
    document.addEventListener('click', async (event) => {
        const button = event.target instanceof Element ? event.target.closest('[data-copy-code]') : null;
        if (!button)
            return;
        const code = button.dataset['copyCode'] ?? '';
        try {
            await navigator.clipboard.writeText(code);
            toast(`${words.codeCopied} : ${code}`);
            button.classList.add('is-copied');
            setTimeout(() => button.classList.remove('is-copied'), 1600);
        }
        catch {
            toast(words.codeFailed);
        }
    });
    /** the page's address : the phone's share sheet when there is one, else copied */
    async function share() {
        if (navigator.share) {
            try {
                await navigator.share({ title: document.title, text: gallery.name, url: location.href });
                return;
            }
            catch (error) {
                // (closed by the person : nothing to do ; any other failure : copy instead)
                if (error?.name === 'AbortError')
                    return;
            }
        }
        copyLink();
    }
    // ── the pincode check : when it would arrive (worked out here) ──
    const pinForm = $('[data-pin-form]', article);
    const pinInput = pinForm && $('input', pinForm);
    const pinError = $('[data-pin-error]', article);
    const pinResult = $('[data-pin-result]', article);
    pinInput?.addEventListener('input', () => {
        pinInput.value = digits(pinInput.value).slice(0, 6);
        pinError.hidden = true;
        pinInput.removeAttribute('aria-invalid');
    });
    pinForm?.addEventListener('submit', (event) => {
        event.preventDefault();
        const error = pincodeError(pinInput.value);
        pinError.textContent = error;
        pinError.hidden = !error;
        if (error) {
            pinInput.setAttribute('aria-invalid', 'true');
            pinInput.focus();
            return;
        }
        $('[data-pin-text]', pinResult).textContent = fill(words.pinResult, { delivery: gallery.delivery, pincode: pinInput.value.trim() });
        pinForm.hidden = true;
        pinResult.hidden = false;
    });
    $('[data-pin-change]', article)?.addEventListener('click', () => {
        pinResult.hidden = true;
        pinForm.hidden = false;
        pinInput.value = '';
        pinInput.focus();
    });
    // ── the 3D View popup (Dimension is a picture : nothing to run) : the viewer and the model, fetched the first
    // time it opens ; the chair's picture and "Loading" until the model is on screen ──
    const view3d = $('[data-view3d]', article);
    let started = false;
    open.watch((name) => {
        if (name !== 'view-3d' || started || !view3d)
            return;
        started = true;
        const viewer = $('model-viewer', view3d);
        const say = (text, failed = true) => {
            $('[data-view3d-text]', view3d).textContent = text;
            view3d.classList.toggle('is-failed', failed);
        };
        say(words.loading, false);
        loadModelViewer()
            .then(() => {
                viewer.addEventListener(
                    'load',
                    async () => {
                        // (the camera is set for the open chair first : the model shows once it is in place, and
                        // always shows, whatever happens on the way)
                        try {
                            await bindRecline(viewer);
                        }
                        finally {
                            view3d.classList.add('is-ready');
                        }
                    },
                    { once: true },
                );
                viewer.addEventListener('error', () => say(words.modelFailed), { once: true });
                viewer.src = file(viewer.dataset['model']);
            })
            .catch(() => {
                // (opened again, it tries again)
                started = false;
                say(words.viewFailed);
            });
    });
    // ── the setup video : the player is made when its popup opens, and taken away when it closes (the sound stops) ──
    const setupBox = $('[data-setup-video]', article);
    if (setupBox) {
        open.watch((name) => {
            if (name !== 'setup-video') {
                setupBox.replaceChildren();
                return;
            }
            if (setupBox.firstChild) return;
            const player = document.createElement('iframe');
            // (an id of the page's own : lib/product-extras.ts)
            player.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(setupBox.dataset['setupVideo'])}?autoplay=1&rel=0&playsinline=1`;
            player.title = setupBox.dataset['setupTitle'] ?? 'Setup video';
            player.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
            player.allowFullscreen = true;
            player.referrerPolicy = 'strict-origin-when-cross-origin';
            setupBox.append(player);
        });
    }
    /**
     * Open recliner, in the 3D View : the chair opens (or closes) over a moment. The camera is framed once, as the model
     * arrives, for the chair fully open (the footrest out makes it longer) : opening and closing it never zooms.
     */
    async function bindRecline(viewer) {
        const button = $('[data-recline]', view3d);
        const recliner = button && reclinerOf(viewer);
        if (!recliner)
            return;
        recliner.set(1);
        // (at most a few seconds : a viewer that does not answer keeps the framing of the closed chair)
        const framed = Promise.resolve(viewer.updateFraming?.()).catch(() => undefined);
        await Promise.race([framed, new Promise((done) => setTimeout(done, 3000))]);
        recliner.set(0);
        recliner.settle();
        viewer.jumpCameraToGoal?.();
        // (the camera in its place for a frame or two before the model is shown)
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        button.hidden = false;
        const text = $('[data-recline-text]', button);
        const OPEN_MS = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1400;
        let now = 0;
        let frame = 0;
        button.addEventListener('click', () => {
            const to = button.getAttribute('aria-pressed') === 'true' ? 0 : 1;
            button.setAttribute('aria-pressed', String(to === 1));
            text.textContent = to ? words.close : words.open;
            cancelAnimationFrame(frame);
            const from = now;
            const start = performance.now();
            const run = (time) => {
                const t = OPEN_MS ? Math.min(1, (time - start) / OPEN_MS) : 1;
                now = from + (to - from) * t;
                recliner.set(now);
                if (t < 1) {
                    frame = requestAnimationFrame(run);
                    return;
                }
                recliner.settle();
            };
            frame = requestAnimationFrame(run);
        });
    }
    // ── the Product Details tabs : one panel shown at a time ; Next (in the card's cut corner) opens the one after ──
    const tabs = $$('[data-pd-tab]', article);
    const panels = $$('[data-pd-panel]', article);
    const nextName = $('[data-pd-next-name]', article);
    let tabOn = 0;
    const pickTab = (index) => {
        tabOn = index;
        tabs.forEach((tab, i) => {
            const on = i === index;
            tab.classList.toggle('is-on', on);
            tab.setAttribute('aria-selected', String(on));
            tab.tabIndex = on ? 0 : -1;
            panels[i].hidden = !on;
        });
        if (nextName)
            nextName.textContent = tabs[(index + 1) % tabs.length].textContent.trim();
        // on a phone the tabs are one scrolling row : bring the chosen one into view (the row only, never the page)
        const tab = tabs[index];
        const row = tab.parentElement;
        if (row.scrollWidth <= row.clientWidth)
            return;
        const gap = tab.getBoundingClientRect().left - row.getBoundingClientRect().left;
        row.scrollTo({ left: row.scrollLeft + gap - (row.clientWidth - tab.offsetWidth) / 2, behavior: 'smooth' });
    };
    tabs.forEach((tab, index) => {
        tab.addEventListener('click', () => pickTab(index));
        // the usual tab-list keys : the arrows move between tabs, Home and End jump to the ends
        tab.addEventListener('keydown', (event) => {
            const last = tabs.length - 1;
            const next = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last }[event.key];
            if (next === undefined)
                return;
            event.preventDefault();
            pickTab(next);
            tabs[next].focus({ preventScroll: true });
        });
    });
    $('[data-pd-next]', article)?.addEventListener('click', () => {
        pickTab((tabOn + 1) % tabs.length);
        // (the new panel starts at the tabs : back up to them when they are above the screen, or under the header)
        const card = $('.pd-info', article);
        if (card.getBoundingClientRect().top < parseFloat(getComputedStyle(card).scrollMarginTop))
            card.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    });
    // the arrow keys move through the pictures while the big one has focus
    stage.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            step(event.key === 'ArrowLeft' ? -1 : 1);
        }
    });
}
