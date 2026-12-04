import { DELIVERY_ESTIMATE, deliveryLine, inr, orders, STATUS_OF, syncOrders } from '../lib/cart.js';
import { $, file, link } from '../lib/dom.js';
import { shopApi } from '../lib/shop-api.js';
import { toast } from '../lib/toast.js';
import { digits, phoneError } from '../lib/validators.js';
import { classes, html, icon, patch } from '../lib/view.js';
import { choices, ICONS, plural } from './cart.js';
import { INVOICE, when } from './order-placed.js';

const PAGE = '/track-order';
/** what a reference looks like : the backend's order number (LN-10001), or an order kept on this device before (LN and eight letters or digits) */
const REF = /^LN-?(\d{4,7}|[A-Z0-9]{8})$/;

const PHONE_ICON = 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2';
const COPY_ICON = 'M9 9h10v11H9ZM5 15V4h10';
const CROSS_ICON = 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM15 9l-6 6M9 9l6 6';
const INFO_ICON = 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 16v-4M12 8h.01';
const CLOCK_ICON = 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 7v5l3 2';
const CALENDAR_ICON = 'M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z';
const BOX_ICON = 'M21 8 12 3 3 8v8l9 5 9-5ZM3 8l9 5 9-5M12 13v8';
const RUPEE_ICON = 'M7 4h10M7 8.5h10M7 4h3.5a4.5 4.5 0 0 1 0 9H7l7.5 7';
const PIN_ICON = 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21ZM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z';
const CARD_ICON = 'M3 6.5A1.5 1.5 0 0 1 4.5 5h15A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5ZM3 10h18M7 15h4';
const RECEIPT_ICON = 'M6 3h12v18l-3-2-3 2-3-2-3 2ZM9 8h6M9 12h6M9 16h3';
const CHAT_ICON = 'M4 20l1.3-4A8 8 0 1 1 8 18.7ZM9 10h.01M12 10h.01M15 10h.01';
const RETURN_ICON = 'M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3';
const DONE_ICON = 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM8 12.5l2.7 2.7L16 9.8';

/**
 * The way of an order, from the checkout to the living room : `done` once it is past, `text` while it is to come.
 * (the van is TRACK_ORDER.icon of lib/shop.ts)
 */
const STEPS = [
    { title: 'Order Placed', icon: ICONS.bag, text: '', done: (o) => `Placed on ${when(o.at)}` },
    {
        title: 'Confirmed',
        icon: 'M9 4h6v3H9ZM7 5.5H5.5v15h13v-15H17M9 13.5l2 2 4-4',
        text: 'Our team calls you to confirm the finish and the delivery date',
        done: () => 'Confirmed with our team',
    },
    {
        title: 'Made & Checked',
        icon: 'M6 11V8.5A2.5 2.5 0 0 1 8.5 6h7A2.5 2.5 0 0 1 18 8.5V11M4 18v-5a2 2 0 0 1 4 0v2h8v-2a2 2 0 0 1 4 0v5ZM6.5 18v2M17.5 18v2',
        text: 'Made to order and quality checked at our factory',
        done: () => 'Made and quality checked',
    },
    {
        title: 'Shipped',
        icon: 'M2.5 6h11v10h-11ZM13.5 9h4l3 3.4V16h-7M6.2 19.6a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6ZM16.8 19.6a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6Z',
        text: 'Sent out from our factory',
        done: () => 'On its way to you',
    },
    {
        title: 'Delivered & Set Up',
        icon: 'M4 11 12 4l8 7M6 9.5V20h12V9.5M10 20v-5h4v5',
        text: DELIVERY_ESTIMATE.charAt(0).toUpperCase() + DELIVERY_ESTIMATE.slice(1),
        done: () => 'Delivered and set up in your home',
    },
];

/** the last step each status has reached (the statuses of My Orders) ; Cancelled stops the way */
const REACHED = { Processing: 0, Confirmed: 1, 'In Production': 2, Shipped: 3, 'Out for Delivery': 3, Delivered: 4, Returned: 4 };

/** the icon of each status, on its pill */
const STATUS_ICON = {
    Processing: CLOCK_ICON,
    Confirmed: STEPS[1].icon,
    'In Production': STEPS[2].icon,
    Shipped: STEPS[3].icon,
    'Out for Delivery': STEPS[3].icon,
    Delivered: DONE_ICON,
    Returned: RETURN_ICON,
    Cancelled: CROSS_ICON,
};
/** the colour of a status : done in green, cancelled in grey, the ones on their way in red */
const toneOf = (status) => (status === 'Cancelled' ? 'is-off' : status === 'Delivered' || status === 'Returned' ? 'is-ok' : '');

/** An order the backend found (Track Order : no address but its city) as this page draws orders. */
const fromServer = (t, phone) => ({
    ref: t.id,
    at: Date.parse(t.placedAt) || Date.now(),
    status: STATUS_OF[t.status] ?? t.customerStatus,
    lines: (t.lines ?? []).map((l) => ({ name: l.name, image: '', page: '', qty: l.quantity, total: (l.unitPrice ?? 0) * l.quantity })),
    count: (t.lines ?? []).reduce((n, l) => n + l.quantity, 0),
    address: { name: '', phone, line: [t.city, t.pincode].filter(Boolean).join(' – ') },
    payment: '',
    total: t.total,
    deliveryDate: t.deliveryDate ?? null,
    installationDate: t.installationDate ?? null,
});

/** `lnhthu dap6` → `LNHTHUDAP6`, `ln 10001` → `LN-10001` (the backend's numbers keep their dash) */
const cleanRef = (text) => {
    const v = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
    return /^LN\d{4,7}$/.test(v) ? `LN-${v.slice(2)}` : v;
};
/** the last ten digits of a number : `+91 98765 43210` and `9876543210` match */
const last10 = (text) => digits(String(text ?? '')).slice(-10);

/**
 * Track Your Order (pages/track-order.tsx) : the order's reference and its delivery number, then the order's way —
 * placed, confirmed, made, shipped, delivered — with its chairs, address, payment and total. The orders placed on this
 * device are offered as a tap ; `?ref=` (Order placed, My Orders) shows one at once.
 */
export default function trackOrder(el) {
    const form = $('[data-track-form]', el);
    const refInput = form.elements['ref'];
    const phoneInput = form.elements['phone'];
    const recent = $('[data-track-recent]', el);
    const result = $('[data-track-result]', el);
    const phone = el.dataset['phone'] ?? '';
    const phoneHref = el.dataset['phoneHref'] ?? '';
    const whatsapp = el.dataset['whatsapp'] ?? '';

    /** the reference of the order shown */
    let shown = '';
    /** orders the backend found (placed on another device, or in a showroom), by their reference */
    const remote = new Map();

    const asked = cleanRef(new URLSearchParams(location.search).get('ref') ?? '');
    // the orders of this device take the backend's status (signed in : My Orders' list) ; the admin moves them on, and
    // this page showed the status they had when they were placed (website test sheet W-070)
    void syncOrders();
    if (asked) {
        refInput.value = asked;
        if (orders.get().some((o) => o.ref === asked)) shown = asked;
        else setError(refInput, notFound(asked));
    }

    orders.watch((list) => {
        drawRecent(list);
        drawResult(list);
    });

    function drawRecent(list) {
        recent.hidden = !list.length;
        patch(
            recent,
            html`<p class="track__recent-title">${icon(ICONS.bag, '1.9')} Orders Placed on This Device</p>
                <div class="track__chips">
                    ${list.slice(0, 6).map(
                        (o) => html`<button type="button" class="${classes('track__chip', toneOf(o.status), o.ref === shown && 'is-on')}" aria-pressed="${o.ref === shown ? 'true' : 'false'}" data-track="${o.ref}">
                            <span class="track__chip-icon">${icon(STATUS_ICON[o.status] ?? CLOCK_ICON, '1.8')}</span>
                            <span class="track__chip-body">
                                <b>${o.ref}</b>
                                <small><i class="track__dot" aria-hidden="true"></i>${o.status} · ${when(o.at)}</small>
                            </span>
                        </button>`,
                    )}
                </div>`,
        );
    }

    function drawResult(list = orders.get()) {
        const mine = shown ? list.find((x) => x.ref === shown) : null;
        const fresh = shown ? remote.get(shown) : null;
        // (an order of this device with what the backend says of it now : its status and dates)
        const o = mine && fresh ? { ...mine, status: fresh.status, deliveryDate: fresh.deliveryDate, installationDate: fresh.installationDate } : (mine ?? fresh);
        patch(result, o ? view(o) : '');
    }

    /** the order found : its way, then what it holds and who to call */
    function view(o) {
        const cancelled = o.status === 'Cancelled';
        const reached = REACHED[o.status] ?? 0;
        const delivered = reached >= STEPS.length - 1;
        // (the date the team set on the order, else Settings → Delivery's estimate)
        const planned = deliveryLine(o);
        const eta = cancelled ? 'Cancelled' : delivered ? 'Delivered' : planned ? `Planned for ${planned}` : reached >= 3 ? 'On its way' : DELIVERY_ESTIMATE.charAt(0).toUpperCase() + DELIVERY_ESTIMATE.slice(1);
        const tone = toneOf(o.status);
        const fact = (d, label, value) => html`<div><dt><span class="track__fact-icon">${icon(d, '1.8')}</span>${label}</dt><dd>${value}</dd></div>`;
        return html`<div class="track__found">
            <div class="shop-card shop-card--pad track__card">
                <div class="track__head">
                    <div class="track__ref">
                        <span class="track__ref-icon">${icon(RECEIPT_ICON, '1.8')}</span>
                        <span>
                            <small>Order reference</small>
                            <button type="button" aria-label="${'Copy order reference ' + o.ref}" data-copy="${o.ref}">${o.ref} ${icon(COPY_ICON, '1.9')}</button>
                        </span>
                    </div>
                    <span class="${classes('track__status', tone)}">${icon(STATUS_ICON[o.status] ?? CLOCK_ICON, '2')} ${o.status}</span>
                </div>
                <dl class="track__facts">
                    ${fact(CALENDAR_ICON, 'Placed on', when(o.at))}
                    ${fact(BOX_ICON, 'Items', plural(o.count, 'item'))}
                    ${fact(RUPEE_ICON, 'Total', inr(o.total))}
                    ${fact(STEPS[3].icon, 'Delivery', eta)}
                </dl>
                ${cancelled
                    ? html`<div class="track__stop">
                          ${icon(CROSS_ICON, '1.8')}
                          <p><strong>This Order Was Cancelled</strong><small>Nothing more will happen to it. Call <a href="${phoneHref}">${phone}</a> if that is not what you expected.</small></p>
                      </div>`
                    : trail(o, reached)}
                ${o.status === 'Returned'
                    ? html`<p class="track__note">${icon(INFO_ICON, '2')} This order was returned. See <a href="${link('/account/returns')}">Returns &amp; Refunds</a> for its refund.</p>`
                    : ''}
            </div>

            ${/^LN-\d+$/.test(o.ref)
                ? ''
                : html`<p class="shop-notice" role="note">
                      ${icon(INFO_ICON, '2')}
                      <span>This order was kept on this device before online ordering opened, and was never sent to Little Nap. Call <a href="${phoneHref}">${phone}</a> with its reference to buy it.</span>
                  </p>`}

            <div class="shop-grid">
                <div class="shop-main">
                    <div class="shop-card shop-card--pad receipt">
                        <h3 class="shop-card__title">${icon(ICONS.bag)} In This Order</h3>
                        <ul class="mini">
                            ${o.lines.map(
                                (l) => html`<li>
                                    <img src="${file(l.image)}" alt="" width="120" height="120" loading="lazy" decoding="async" />
                                    <span class="mini__body">
                                        ${l.page ? html`<a href="${link(l.page)}"><strong>${l.name}</strong></a>` : html`<strong>${l.name}</strong>`}
                                        <small>Qty ${l.qty}${choices(l) ? ' · ' + choices(l) : ''}</small>
                                    </span>
                                    <b>${inr(l.total)}</b>
                                </li>`,
                            )}
                        </ul>
                        <dl class="receipt__facts track__where">
                            <div><dt>${icon(PIN_ICON, '1.8')} Deliver to</dt><dd>${o.address.name ? html`<strong>${o.address.name}</strong>, ` : ''}${[o.address.line, o.address.phone].filter(Boolean).join(' · ')}</dd></div>
                            ${o.payment ? html`<div><dt>${icon(CARD_ICON, '1.8')} Payment</dt><dd>${o.payment}</dd></div>` : ''}
                        </dl>
                        <div class="receipt__total"><span>Total</span><strong>${inr(o.total)}</strong></div>
                    </div>
                </div>
                <aside class="shop-side">
                    <div class="shop-card shop-card--pad track__help">
                        <h3 class="shop-card__title">${icon(PHONE_ICON)} Need Help with This Order?</h3>
                        <p>Call our team and quote <b>${o.ref}</b> to confirm, change or cancel it.</p>
                        <div class="track__help-actions">
                            <a class="btn btn--primary btn--sm" href="${phoneHref}">${icon(PHONE_ICON)} Call ${phone}</a>
                            ${whatsapp
                                ? html`<a class="btn btn--outline btn--sm" href="${whatsapp + '?text=' + encodeURIComponent('Hi Little Nap! About my order ' + o.ref)}" target="_blank" rel="noopener">${icon(CHAT_ICON)} WhatsApp Us</a>`
                                : ''}
                            <a class="btn btn--outline btn--sm" href="${link('/invoice?ref=' + encodeURIComponent(o.ref))}">${icon(INVOICE)} Invoice</a>
                            <a class="btn btn--outline btn--sm" href="${link('/order-placed?ref=' + encodeURIComponent(o.ref))}">${icon(RECEIPT_ICON)} Order Details</a>
                            <a class="btn btn--outline btn--sm" href="${link('/account/orders')}">${icon(ICONS.bag)} My Orders</a>
                        </div>
                    </div>
                </aside>
            </div>
        </div>`;
    }

    /** the steps of the way : the ones past ticked off, the next one ringed */
    function trail(o, reached) {
        return html`<ol class="trail" aria-label="Order progress">
            ${STEPS.map((step, i) => {
                const done = i <= reached;
                const now = i === reached + 1;
                const text = done ? step.done(o) : now && i === 1 ? html`${step.text}. Questions? Call <a href="${phoneHref}">${phone}</a> and quote ${o.ref}` : step.text;
                return html`<li class="${classes('trail__step', done && 'is-done', now && 'is-now', done && i === reached && i < STEPS.length - 1 && 'to-now')}" aria-current="${now ? 'step' : 'false'}">
                    <span class="trail__dot" aria-hidden="true">${icon(done ? ICONS.tick : step.icon, done ? '2.4' : '1.8')}</span>
                    <span class="trail__body">
                        <strong><span class="sr-only">${done ? 'Done: ' : now ? 'Next: ' : 'To come: '}</span>${step.title}${now ? html` <em class="trail__tag">Next</em>` : ''}</strong>
                        <small>${text}</small>
                    </span>
                </li>`;
            })}
        </ol>`;
    }

    /** Shows an order and keeps its reference in the address, so the page can be reloaded or shared on this device. */
    function show(ref, scroll = true) {
        shown = ref;
        history.replaceState(history.state, '', link(PAGE + '?ref=' + encodeURIComponent(ref)));
        drawRecent(orders.get());
        drawResult();
        if (scroll) {
            const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
            requestAnimationFrame(() => result.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' }));
        }
    }

    function hide() {
        if (!shown) return;
        shown = '';
        drawRecent(orders.get());
        drawResult();
    }

    form.addEventListener('submit', (event) => {
        event.preventDefault();
        const ref = cleanRef(refInput.value);
        refInput.value = ref;
        const refError = !ref ? 'Please enter your order reference' : REF.test(ref) ? '' : 'Enter a valid order number, like LN-10001';
        const numberError = phoneError(phoneInput.value);
        setError(refInput, refError);
        setError(phoneInput, numberError);
        if (refError || numberError) {
            hide();
            (refError ? refInput : phoneInput).focus();
            return;
        }
        const o = orders.get().find((x) => x.ref === ref);
        if (!o) {
            // not placed on this device: the backend knows it from its number and its phone
            hide();
            const phone = phoneInput.value;
            shopApi('track', { orderId: ref, phone })
                .then(({ order: t }) => {
                    remote.set(t.id, fromServer(t, phone));
                    show(t.id);
                })
                .catch((error) => {
                    setError(refInput, error.status === 404 ? notFound(ref) : error.message);
                    refInput.focus();
                });
            return;
        }
        if (last10(o.address.phone) !== last10(phoneInput.value)) {
            hide();
            setError(phoneInput, 'This isn’t the mobile number given for this order’s delivery');
            phoneInput.focus();
            return;
        }
        show(ref);
        // (and what the backend says of it now, signed in or not : the status the admin moved it to)
        if (/^LN-\d+$/.test(ref))
            shopApi('track', { orderId: ref, phone: phoneInput.value })
                .then(({ order: t }) => {
                    remote.set(t.id, fromServer(t, phoneInput.value));
                    if (shown === t.id) drawResult();
                })
                .catch(() => undefined);
    });

    // a field typed in loses its error
    for (const input of [refInput, phoneInput]) {
        input.addEventListener('input', () => {
            if (input.closest('.f')?.classList.contains('has-error')) setError(input, '');
        });
    }

    el.addEventListener('click', async (event) => {
        const chip = event.target.closest('[data-track]');
        if (chip) {
            // (an order of this device : no number to check)
            refInput.value = chip.dataset['track'];
            phoneInput.value = '';
            setError(refInput, '');
            setError(phoneInput, '');
            show(chip.dataset['track']);
            return;
        }
        const copy = event.target.closest('[data-copy]');
        if (!copy) return;
        try {
            await navigator.clipboard.writeText(copy.dataset['copy']);
            toast('Order reference copied');
        } catch {
            toast(copy.dataset['copy']);
        }
    });
}

const notFound = (ref) => `We couldn’t find ${ref} on this device. Orders are kept on the device they were placed on.`;

/** Shows (or, with '', takes away) the error of a field of the form. */
function setError(input, message) {
    const box = input.closest('.f');
    if (!box) return;
    box.classList.toggle('has-error', !!message);
    let note = box.querySelector('.f-err');
    if (!message) {
        note?.remove();
        input.removeAttribute('aria-invalid');
        input.removeAttribute('aria-describedby');
        return;
    }
    if (!note) {
        note = document.createElement('p');
        note.className = 'f-err';
        note.id = input.id + '-err';
        box.append(note);
    }
    note.textContent = message;
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', note.id);
}
