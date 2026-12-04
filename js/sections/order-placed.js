import { adoptHeldOrder, DELIVERY_ESTIMATE, deliveryLine, inr, mergeOrders, orders, paymentText, syncOrders } from '../lib/cart.js';
import { file, link } from '../lib/dom.js';
import { ONLINE_PAY, payable, payNow } from '../lib/shop-api.js';
import { toast } from '../lib/toast.js';
import { html, icon, patch } from '../lib/view.js';
import { choices, ICONS, plural } from './cart.js';

/** the icons of Track order (TRACK_ORDER.icon of lib/shop.ts) and View my orders (My Orders of lib/account.ts) */
const VAN = 'M2.5 6h11v10h-11ZM13.5 9h4l3 3.4V16h-7M6.2 19.6a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6ZM16.8 19.6a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6Z';
const BOX = 'M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5zM3.5 7.5 12 12l8.5-4.5M12 12v9M7.8 5.3l8.4 4.5';
/** Pay Now's card (the payment fact's icon of My Orders) */
const CARD = 'M4.5 6h15A1.5 1.5 0 0 1 21 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5v-9A1.5 1.5 0 0 1 4.5 6ZM3 10h18M7 14.5h3';
/** the invoice's icon (INVOICE.icon of lib/shop.ts) */
export const INVOICE = 'M6 3h8l4 4v14H6ZM14 3v4h4M9 12h6M9 16h6M9 8h2';

const MONTHS =['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const when = (ms) => {
    const d = new Date(ms);
    return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

/**
 * The order placed (pages/order-placed.tsx), as the mobile app's success screen : the tick, the order's reference
 * (copied with a tap), its chairs, where it goes, how it is paid, the total, what happens next, and the ways on.
 * `?ref=` names the order among the ones kept on this device.
 */
export default function orderPlaced(el) {
    const ref = new URLSearchParams(location.search).get('ref') ?? '';
    const phone = el.dataset['phone'] ?? '';
    const phoneHref = el.dataset['phoneHref'] ?? '';
    // the order as the backend has it (pages/order-placed.tsx, the customer's own) : its status, its prices
    serverOrder(el);
    // online payment (shop-api.js payNow) : ?paid=1 paid, ?pay=check Razorpay took it and the backend confirms it, ?pay=retry not paid
    const asked = new URLSearchParams(location.search);
    let pay = asked.get('paid') === '1' ? 'paid' : ['check', 'retry'].includes(asked.get('pay') ?? '') ? asked.get('pay') : '';
    // paid on Razorpay's own page right after Place Order (redirect mode) : the checkout's copy of the order joins this
    // device's orders now, and the cart empties (checkout.js holdOrder)
    if (pay === 'paid' || pay === 'check') adoptHeldOrder(ref);
    let confirming = false;

    /** What the notice says of the payment : paid, being confirmed, or still to pay online. */
    function payNote(o) {
        if (!ONLINE_PAY.includes(o.paymentMethod)) return '';
        if (o.paymentStatus === 'refunded') return 'Its payment has been refunded to the way you paid.';
        if (o.paymentStatus === 'partially_refunded') return 'Part of its payment has been refunded to the way you paid.';
        // (no refund happens by itself: the team gives it back from the admin, through Razorpay)
        if (o.status === 'Cancelled' || o.status === 'Returned') return o.paymentStatus === 'paid' ? 'Our team refunds its payment to the way you paid.' : '';
        if (o.paymentStatus === 'paid' || (pay === 'paid' && o.paymentStatus !== 'failed')) return 'Your payment is received, thank you.';
        if (confirming) return 'We’re confirming your payment with Razorpay: this page updates by itself.';
        if (pay === 'check') return 'We haven’t had Razorpay’s confirmation yet. If money left your account, don’t pay again: the order shows it within a few minutes.';
        if (payable(o)) return 'It isn’t paid yet: pay now to confirm it, or call us.';
        return 'Its online payment isn’t done yet: our team calls you about it.';
    }

    /** After a try to pay : the address says how it went (a reload keeps it), and the page shows it. */
    function settle(result) {
        pay = result === 'paid' ? 'paid' : result === 'check' ? 'check' : 'retry';
        const q = new URLSearchParams(location.search);
        q.delete('paid');
        q.delete('pay');
        q.set(pay === 'paid' ? 'paid' : 'pay', pay === 'paid' ? '1' : pay);
        history.replaceState(history.state, '', `${location.pathname}?${q}`);
        if (pay === 'check') void confirmPayment();
        else draw(orders.get());
    }

    /** Razorpay took the payment and the backend confirms it : the backend's orders again, 3 times, 5 seconds apart. */
    async function confirmPayment() {
        confirming = true;
        draw(orders.get());
        for (let i = 0; i < 3; i++) {
            await new Promise((done) => setTimeout(done, 5000));
            await syncOrders();
            if (orders.get().find((x) => x.ref === ref)?.paymentStatus === 'paid') break;
        }
        confirming = false;
        draw(orders.get());
    }

    function draw(list) {
        const o = list.find((x) => x.ref === ref);
        if (!o) {
            patch(
                el,
                html`<div class="shop-card shop-empty">
                    <span class="shop-empty__icon" aria-hidden="true">${icon('M5 8h14l-1.2 12H6.2ZM9 8V6.5a3 3 0 0 1 6 0V8', '1.6')}</span>
                    <h2>We Couldn’t Find That Order</h2>
                    <p>Sign in with the account that placed it to see it here, or find it in My Orders.</p>
                    <div class="shop-empty__actions">
                        <a class="btn btn--primary btn--sm" href="${link('/account/orders')}">My Orders</a>
                        <a class="btn btn--outline btn--sm" href="${link('/living-room-recliners')}">Continue Shopping</a>
                    </div>
                </div>`,
            );
            return;
        }
        const steps = [
            ['Order Received', `Placed on ${when(o.at)}`, true],
            ['Our Team Confirms It', html`We call you to confirm the finish and the delivery date. Questions? Call <a href="${phoneHref}">${phone}</a> and quote ${o.ref}`, o.status !== 'Processing'],
            ['Delivery & Set-Up', deliveryLine(o) ? `Planned for ${deliveryLine(o)}` : `Usually ${DELIVERY_ESTIMATE}`, false],
        ];
        patch(
            el,
            html`<div class="placed">
                <div class="shop-card placed__hero">
                    <span class="placed__tick" aria-hidden="true">${icon(ICONS.tick, '2.4')}</span>
                    <div class="placed__text">
                        <h3>Order Placed</h3>
                        <p>Thank you for choosing Little Nap.</p>
                    </div>
                    <div class="placed__actions">
                        ${payable(o) && !confirming && pay !== 'check' ? html`<button type="button" class="btn btn--primary btn--sm" data-pay>${icon(CARD)} Pay Now · ${inr(o.total)}</button>` : ''}
                        <a class="btn btn--primary btn--sm" href="${link('/living-room-recliners')}">${icon(ICONS.store)} Continue Shopping</a>
                        <a class="btn btn--outline btn--sm" href="${link('/track-order?ref=' + encodeURIComponent(o.ref))}">${icon(VAN)} Track Order</a>
                        <a class="btn btn--outline btn--sm" href="${link('/account/orders')}">${icon(BOX)} View My Orders</a>
                    </div>
                </div>

                <p class="shop-notice" role="note">
                    ${icon('M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 16v-4M12 8h.01', '2')}
                    <span>Your order ${o.ref} is with Little Nap (${o.status}). ${payNote(o)} Follow it any time in My Orders or Track Order.</span>
                </p>

                <div class="shop-grid">
                    <div class="shop-main">
                        <div class="shop-card shop-card--pad receipt">
                            <div class="receipt__ref">
                                <span>Order reference</span>
                                <button type="button" aria-label="${'Copy order reference ' + o.ref}" data-copy="${o.ref}">${o.ref} ${icon('M9 9h10v11H9ZM5 15V4h10', '1.9')}</button>
                            </div>
                            <ul class="mini">
                                ${o.lines.map(
                                    (l) => html`<li>
                                        <img src="${file(l.image)}" alt="" width="120" height="120" loading="lazy" decoding="async" />
                                        <span class="mini__body"><strong>${l.name}</strong><small>Qty ${l.qty}${choices(l) ? ' · ' + choices(l) : ''}</small></span>
                                        <b>${inr(l.total)}</b>
                                    </li>`,
                                )}
                            </ul>
                            <dl class="receipt__facts">
                                <div><dt>Deliver to</dt><dd><strong>${o.address.name}</strong>, ${o.address.line} · ${o.address.phone}</dd></div>
                                <div><dt>Payment</dt><dd>${paymentText(o)}</dd></div>
                                <div><dt>Items</dt><dd>${plural(o.count, 'item')}</dd></div>
                            </dl>
                            <div class="receipt__total"><span>Total</span><strong>${inr(o.total)}</strong></div>
                            <a class="btn btn--outline btn--sm receipt__invoice" href="${link('/invoice?ref=' + encodeURIComponent(o.ref))}">${icon(INVOICE)} View &amp; Download Invoice</a>
                        </div>
                    </div>
                    <aside class="shop-side">
                        <div class="shop-card shop-card--pad">
                            <h3 class="shop-card__title">What Happens Next</h3>
                            <ol class="next">
                                ${steps.map(
                                    ([title, text, done]) => html`<li class="${done ? 'is-done' : ''}">
                                        <span class="next__dot" aria-hidden="true">${done ? icon(ICONS.tick, '2.4') : ''}</span>
                                        <span><strong>${title}</strong><small>${text}</small></span>
                                    </li>`,
                                )}
                            </ol>
                        </div>
                    </aside>
                </div>
            </div>`,
        );
    }
    orders.watch(draw);
    const shown = orders.get().find((x) => x.ref === ref);
    if (pay === 'check' && shown?.paymentStatus !== 'paid') void confirmPayment();
    // (an order to pay online whose Pay Now the backend hasn't said yet : My Orders says it)
    else if (shown && ONLINE_PAY.includes(shown.paymentMethod) && shown.paymentStatus !== 'paid' && typeof shown.payable !== 'boolean') void syncOrders();

    el.addEventListener('click', async (event) => {
        // Pay Now : Razorpay's window (shop-api.js payNow), then the page says how it went
        const payButton = event.target.closest('[data-pay]');
        if (payButton) {
            if (payButton.getAttribute('aria-busy') === 'true') return;
            payButton.setAttribute('aria-busy', 'true');
            const result = await payNow(ref).catch(() => 'retry');
            payButton.removeAttribute('aria-busy');
            settle(result);
            return;
        }
        const button = event.target.closest('[data-copy]');
        if (!button) return;
        try {
            await navigator.clipboard.writeText(button.dataset['copy']);
            toast('Order reference copied');
        } catch {
            toast(button.dataset['copy']);
        }
    });
}

/** The order of the page's `data-order` (the backend's, read by the page's loader) joins the device's list. */
export function serverOrder(el) {
    try {
        const order = JSON.parse(el.dataset['order'] ?? 'null');
        if (order && typeof order.id === 'string') mergeOrders([order]);
    } catch {
        // the device's list as it is
    }
}
