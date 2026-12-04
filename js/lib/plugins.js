// The website plugins of Settings → Website plugins. components/Plugins.tsx writes their settings in #ln-plugins (each
// id checked by lib/data/plugins.ts) and the buttons and notice this file runs:
//  - the cookie notice and Google's Consent Mode: with "ask first" nothing loads until the visitor accepts, with
//    "notice" a visitor may choose "Only essential" (the browser's Global Privacy Control counts as that choice);
//  - Google Tag Manager, the Google tags (gtag.js) and the Meta Pixel, loaded once the page is idle;
//  - the website's actions (public/js/lib/marketing.js) as conversions: dataLayer events for Tag Manager, Google
//    events and Google Ads conversions, Meta standard events. Nothing personal is sent;
//  - the Popin video-call button and the assistant's panel, whose vendors load only when a visitor opens them.

const CHOICE_KEY = 'lnConsent';
/** a choice is asked again after six months */
const CHOICE_DAYS = 182;

const el = document.getElementById('ln-plugins');

// ── consent ──

function readChoice() {
    try {
        const v = JSON.parse(localStorage.getItem(CHOICE_KEY) || 'null');
        if (v && (v.choice === 'all' || v.choice === 'essential') && Date.now() - Number(v.at) < CHOICE_DAYS * 864e5) return v.choice;
    } catch {
        // no storage: the notice asks again
    }
    return null;
}

function saveChoice(choice) {
    try {
        localStorage.setItem(CHOICE_KEY, JSON.stringify({ choice, at: Date.now() }));
    } catch {
        // no storage: asked again on the next page
    }
}

/** Whether ad and analytics tags may run, for the notice's mode and the visitor's choice. */
function allowed(mode, choice) {
    if (mode === 'off') return true;
    if (mode === 'ask') return choice === 'all';
    // notice: on unless the visitor chose "only essential" (or their browser asks so, until they accept)
    if (choice) return choice === 'all';
    return navigator.globalPrivacyControl !== true;
}

const googleConsent = (granted) => {
    const v = granted ? 'granted' : 'denied';
    return { ad_storage: v, ad_user_data: v, ad_personalization: v, analytics_storage: v };
};

// ── loading ──

/** the nonce of the page (the CSP), for the scripts this file adds */
const nonce = () => el?.nonce || document.querySelector('script[nonce]')?.nonce || '';

function load(src) {
    const s = document.createElement('script');
    s.async = true;
    s.src = src;
    const n = nonce();
    if (n) s.nonce = n;
    document.head.appendChild(s);
    return s;
}

/** After the page has loaded and the browser is idle (as littlenap.in loads its tags: they never slow the page). */
function whenIdle(fn) {
    const idle = () => ('requestIdleCallback' in window ? window.requestIdleCallback(() => fn(), { timeout: 3000 }) : setTimeout(fn, 1200));
    if (document.readyState === 'complete') idle();
    else addEventListener('load', idle, { once: true });
}

function start(cfg) {
    const mode = cfg.consent?.mode ?? 'off';
    let granted = allowed(mode, readChoice());
    /** the tags' first commands are in their queues (consent given); their scripts load later, once idle */
    let queued = false;
    let loaded = false;
    const conv = cfg.conversions ?? { lead: [], signUp: [], purchase: [], meta: false };
    // the Google Ads accounts the conversions report to need their own config
    const googleIds = [...new Set([...(cfg.tags ?? []), ...[...conv.lead, ...conv.signUp, ...conv.purchase].map((c) => c.split('/')[0])])];

    window.dataLayer = window.dataLayer || [];
    // (gtag.js reads the `arguments` object, never an array)
    window.gtag =
        window.gtag ||
        function gtag() {
            window.dataLayer.push(arguments);
        };
    const gtag = window.gtag;
    if (cfg.gtm || googleIds.length) gtag('consent', 'default', { ...googleConsent(granted), wait_for_update: 500 });

    /** The first commands of each tag, in its queue: they run, in this order, once its script has loaded. */
    function queueTags() {
        if (queued || !granted) return;
        queued = true;
        if (cfg.gtm) window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
        if (googleIds.length) {
            gtag('js', new Date());
            for (const id of googleIds) gtag('config', id);
        }
        if (cfg.pixel) {
            // Meta's own loader, as a function: calls wait in its queue until fbevents.js runs them
            if (!window.fbq) {
                const q = function fbq() {
                    q.callMethod ? q.callMethod.apply(q, arguments) : q.queue.push(arguments);
                };
                q.push = q;
                q.loaded = true;
                q.version = '2.0';
                q.queue = [];
                window.fbq = q;
                window._fbq = window._fbq || q;
            }
            window.fbq('init', cfg.pixel);
            window.fbq('track', 'PageView');
        }
    }

    /** The tags' scripts, once the page is idle. */
    function loadScripts() {
        if (loaded || !queued) return;
        loaded = true;
        if (cfg.gtm) load(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(cfg.gtm)}`);
        if (googleIds.length) load(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(googleIds[0])}`);
        if (cfg.pixel) load('https://connect.facebook.net/en_US/fbevents.js');
    }

    function setChoice(choice) {
        saveChoice(choice);
        granted = allowed(mode, choice);
        if (cfg.gtm || googleIds.length) gtag('consent', 'update', googleConsent(granted));
        if (window.fbq) window.fbq('consent', granted ? 'grant' : 'revoke');
        if (granted) {
            queueTags();
            whenIdle(loadScripts);
        }
        hideNotice();
    }

    // ── the notice ──
    const notice = document.querySelector('[data-lnp-consent]');
    const setOffset = () => {
        if (!notice || notice.hidden) document.documentElement.style.removeProperty('--lnp-consent-h');
        else document.documentElement.style.setProperty('--lnp-consent-h', `${notice.offsetHeight + 12}px`);
    };
    function showNotice() {
        if (!notice) return;
        notice.hidden = false;
        document.documentElement.classList.add('lnp-consent-open');
        setOffset();
    }
    function hideNotice() {
        if (!notice) return;
        notice.hidden = true;
        document.documentElement.classList.remove('lnp-consent-open');
        setOffset();
    }
    if (notice) {
        notice.addEventListener('click', (e) => {
            const b = e.target.closest('[data-lnp-choice]');
            if (b) setChoice(b.dataset.lnpChoice === 'all' ? 'all' : 'essential');
        });
        addEventListener('resize', setOffset);
        if (mode !== 'off' && !readChoice()) showNotice();
        // any link to #cookie-settings (the Privacy policy, for one) opens the notice again
        const reopen = () => {
            if (location.hash === '#cookie-settings') showNotice();
        };
        document.addEventListener('click', (e) => {
            const a = e.target.closest('a[href$="#cookie-settings"]');
            if (a && mode !== 'off') {
                e.preventDefault();
                showNotice();
                notice.querySelector('button')?.focus();
            }
        });
        addEventListener('hashchange', reopen);
        reopen();
    }

    queueTags();
    whenIdle(loadScripts);

    // ── conversions ──
    const sentOrders = new Set();
    try {
        for (const id of JSON.parse(sessionStorage.getItem('lnPurchases') || '[]')) sentOrders.add(String(id));
    } catch {
        // no storage: an order counts once per page
    }
    let checkoutSent = false;

    // (nothing is noted while the visitor hasn't agreed: no event waits to be sent once they do)
    const on = () => granted && queued;
    const dl = (event, params = {}) => on() && cfg.gtm && window.dataLayer.push({ event, ...params });
    const ga = (event, params = {}) => on() && cfg.tags?.length && gtag('event', event, params);
    const ads = (targets, params = {}) => {
        if (!on()) return;
        for (const sendTo of targets ?? []) gtag('event', 'conversion', { send_to: sendTo, ...params });
    };
    const meta = (event, params = {}, extra) => {
        if (!on() || !conv.meta || !window.fbq) return;
        if (extra) window.fbq('track', event, params, extra);
        else window.fbq('track', event, params);
    };
    const product = (id) => (id ? { items: [{ item_id: String(id) }] } : {});
    const content = (id) => (id ? { content_ids: [String(id)], content_type: 'product' } : {});

    function handle(evt) {
        try {
            const { name, data = {} } = evt ?? {};
            const key = data.key ? String(data.key) : '';
            switch (name) {
                case 'product_view':
                    dl('ln_view_item', { product_id: key });
                    ga('view_item', product(key));
                    meta('ViewContent', content(key));
                    break;
                case 'add_to_cart':
                    dl('ln_add_to_cart', { product_id: key });
                    ga('add_to_cart', product(key));
                    meta('AddToCart', content(key));
                    break;
                case 'wishlist_add':
                    dl('ln_add_to_wishlist', { product_id: key });
                    ga('add_to_wishlist', product(key));
                    meta('AddToWishlist', content(key));
                    break;
                case 'finder_finish':
                    dl('ln_finder_finish');
                    break;
                case 'ar_open':
                    dl('ln_view_in_room', { product_id: key });
                    break;
                case 'shop:sign_up':
                    dl('ln_sign_up', { method: data.method ?? 'email' });
                    ga('sign_up', { method: data.method ?? 'email' });
                    ads(conv.signUp);
                    meta('CompleteRegistration', { status: 'registered' });
                    break;
                case 'shop:lead':
                    dl('ln_lead', { lead_type: data.kind ?? 'enquiry' });
                    ga('generate_lead', { lead_type: data.kind ?? 'enquiry' });
                    ads(conv.lead);
                    meta('Lead', { content_category: data.kind ?? 'enquiry' });
                    break;
                case 'shop:checkout':
                    if (checkoutSent) break;
                    checkoutSent = true;
                    dl('ln_begin_checkout');
                    ga('begin_checkout');
                    meta('InitiateCheckout');
                    break;
                case 'shop:purchase': {
                    const id = String(data.id ?? '');
                    if (!id || sentOrders.has(id)) break;
                    sentOrders.add(id);
                    try {
                        sessionStorage.setItem('lnPurchases', JSON.stringify([...sentOrders].slice(-20)));
                    } catch {
                        // counted once per page
                    }
                    const value = Number(data.value) || 0;
                    const items = (data.items ?? []).map((l) => ({ item_id: String(l.id), quantity: Number(l.qty) || 1, price: Number(l.price) || 0 }));
                    dl('ln_purchase', { transaction_id: id, value, currency: 'INR' });
                    ga('purchase', { transaction_id: id, value, currency: 'INR', items });
                    ads(conv.purchase, { transaction_id: id, value, currency: 'INR' });
                    meta('Purchase', { value, currency: 'INR', content_ids: items.map((i) => i.item_id), content_type: 'product' }, { eventID: id });
                    break;
                }
                default:
                    break;
            }
        } catch {
            // a conversion never breaks the page
        }
    }

    // the actions noted before this file ran, then each new one as it happens
    const early = Array.isArray(window.lnMarketing) ? window.lnMarketing : [];
    window.lnMarketing = { push: handle };
    early.forEach(handle);

    // ── the widgets ──
    bindDock();
    bindPopin(cfg.popin);
    bindAssistant(cfg.assistant);
}

/**
 * The buttons at the bottom left move up above a section's own controls there (the films' timelines, the AR
 * section's controls: `[data-clear-fabs]`), or step aside when that would put them in the middle of the picture, as
 * the floating buttons of the right corner do (public/js/lib/fabs.js).
 */
function bindDock() {
    const dock = document.querySelector('.lnp-dock');
    if (!dock) return;
    const GAP = 12;
    const MAX_LIFT = 100;
    let frame = 0;
    const lift = (rest) => {
        const controls = Array.from(document.querySelectorAll('[data-clear-fabs]'))
            .map((c) => c.getBoundingClientRect())
            .filter((box) => box.width && box.height && box.right > rest.left - GAP && box.left < rest.right);
        let up = 0;
        for (let pass = 0; pass < 4 && up <= MAX_LIFT; pass++) {
            const under = controls.filter((box) => box.bottom > rest.top - up - GAP && box.top < rest.bottom - up + GAP);
            if (!under.length) break;
            up = rest.bottom - Math.min(...under.map((box) => box.top)) + GAP;
        }
        return up;
    };
    const update = () => {
        frame = 0;
        const up = lift(dock.getBoundingClientRect());
        dock.style.setProperty('--lift', `${Math.min(up, MAX_LIFT)}px`);
        dock.classList.toggle('is-away', up > MAX_LIFT);
    };
    const schedule = () => {
        frame || (frame = requestAnimationFrame(update));
    };
    update();
    addEventListener('scroll', schedule, { passive: true });
    addEventListener('resize', schedule);
    addEventListener('load', schedule);
}

function bindPopin(popin) {
    const button = document.querySelector('[data-lnp-open="popin"]');
    if (!popin || !button) return;
    let state = 'idle';
    const open = () => {
        if (typeof window.Popin === 'function') window.Popin('open');
    };
    button.addEventListener('click', () => {
        if (state === 'ready') return open();
        if (state === 'loading') return;
        state = 'loading';
        button.setAttribute('aria-busy', 'true');
        const s = load('https://widget01.popin.to/js/widget.js');
        s.onload = () => {
            try {
                window.popInWidgetInit?.({ token: popin.token, mode: 'hidden', position: 'left' });
                state = 'ready';
                // (Popin opens once its widget is ready; it waits for it itself)
                open();
            } catch {
                state = 'idle';
            }
            button.removeAttribute('aria-busy');
        };
        s.onerror = () => {
            state = 'idle';
            button.removeAttribute('aria-busy');
        };
    });
}

function bindAssistant(assistant) {
    const button = document.querySelector('[data-lnp-open="assistant"]');
    const panel = document.getElementById('lnp-assistant');
    const hello = document.querySelector('[data-lnp-hello]');
    if (!assistant || !button || !panel) return;
    const dock = document.querySelector('.lnp-dock');
    const frameBox = panel.querySelector('[data-lnp-frame]');
    const close = panel.querySelector('[data-lnp-close]');
    const name = panel.querySelector('strong')?.textContent || 'Assistant';

    const hideHello = () => hello && (hello.hidden = true);
    function openPanel() {
        hideHello();
        if (frameBox && !frameBox.firstChild) {
            const frame = document.createElement('iframe');
            frame.src = assistant.url;
            frame.title = `${name}, the Little Nap assistant`;
            frame.referrerPolicy = 'strict-origin-when-cross-origin';
            frameBox.appendChild(frame);
        }
        panel.hidden = false;
        button.setAttribute('aria-expanded', 'true');
        dock?.classList.add('is-covered');
        close?.focus();
    }
    function closePanel() {
        panel.hidden = true;
        button.setAttribute('aria-expanded', 'false');
        dock?.classList.remove('is-covered');
        button.focus();
    }
    button.addEventListener('click', () => (panel.hidden ? openPanel() : closePanel()));
    close?.addEventListener('click', closePanel);
    panel.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closePanel();
    });

    // the greeting, once a visit, a few seconds after the first page
    if (hello) {
        let seen = false;
        try {
            seen = !!sessionStorage.getItem('lnHello');
            sessionStorage.setItem('lnHello', '1');
        } catch {
            seen = true;
        }
        if (!seen) {
            setTimeout(() => {
                if (panel.hidden) hello.hidden = false;
                setTimeout(hideHello, 9000);
            }, 4000);
        }
        hello.addEventListener('click', openPanel);
    }
}

// ── start (last: every helper above is ready) ──

let cfg = null;
try {
    cfg = JSON.parse(el?.textContent || 'null');
} catch {
    cfg = null;
}
if (cfg && typeof cfg === 'object') {
    try {
        start(cfg);
    } catch {
        // the plugins never break the page
    }
}
