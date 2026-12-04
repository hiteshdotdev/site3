import { addresses, firstName, profile, saveAddress, signOut } from '../lib/account.js';
import { cart, dropHeldOrder, FREE_DELIVERY, holdOrder, inr, linesOf, PAYMENTS, placeOrder, priceCart } from '../lib/cart.js';
import { link } from '../lib/dom.js';
import { showPopup } from '../lib/popups.js';
import { ONLINE_PAY, payNow, shopApi } from '../lib/shop-api.js';
import { toast } from '../lib/toast.js';
import { TRUCK } from '../lib/truck.js';
import { digits, nameError, phoneError, pincodeError, requiredError } from '../lib/validators.js';
import { classes, clearError, html, icon, on, raw } from '../lib/view.js';
import { choices, ICONS, plural } from './cart.js';

const STATES = [
    'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
    'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir',
    'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya',
    'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
    'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];
const LABELS = ['Home', 'Work', 'Other'];
const PIN = 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21ZM12 12.3a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6Z';
const PAY = 'M3 7.5A1.5 1.5 0 0 1 4.5 6h15A1.5 1.5 0 0 1 21 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5ZM3 10h18M7 14.5h3';
const VAN = 'M3 7h11v9H3zM14 10h4l3 3v3h-7';
const USER = 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM5 20a7 7 0 0 1 14 0';

/** The ways to deliver the checkout offers (the fee is the cart's : free above FREE_DELIVERY). */
const DELIVERY = [{ id: 'standard', label: 'Standard Delivery', text: 'Delivered to your door within 15 days' }];

/** The checkout's steps, in order : one is open at a time, the ones before it are done. */
const STEPS = { login: 1, address: 2, delivery: 3, review: 4, payment: 5 };

const blank = () => ({ id: '', label: 'Home', name: '', phone: '', line1: '', line2: '', city: '', state: '', pincode: '', isDefault: false });
export const oneLine = (a) => `${a.line1}, ${a.line2}, ${a.city}, ${a.state} – ${a.pincode}`;

/** `+91 98XXXXXX10` : a phone number with its middle hidden, or '' when there is none */
function masked(phone) {
    const d = digits(phone ?? '').slice(-10);
    return d.length === 10 ? `+91 ${d.slice(0, 2)}XXXXXX${d.slice(-2)}` : '';
}

/** the ways to pay of the website (PAYMENTS of lib/cart.js) ↔ the backend's (Settings → Commerce of the admin) */
const SERVER_PAYMENT = { upi: 'upi', card: 'card', emi: 'emi', netbanking: 'net_banking' };
const SITE_PAYMENT = Object.fromEntries(Object.entries(SERVER_PAYMENT).map(([site, server]) => [server, site]));
/** a way to pay of the website paid online (Razorpay, public/js/lib/pay.js) : the order is placed once it is paid */
const paidOnline = (site) => ONLINE_PAY.includes(SERVER_PAYMENT[site]);
/** said when an online payment ends unpaid : the backend placed no order */
const NOT_PAID = 'Your order isn’t placed : it wasn’t paid. Try again, or choose another way to pay.';

/**
 * The checkout steps of the cart page (pages/cart.tsx, under the chairs), one step open at a time : 1 Login / Sign Up
 * (the sign-in popup), 2 the delivery address (a saved one, or a new one saved with the others), 3 the delivery option,
 * 4 the order review, 5 the way to pay (the ones the admin switched on ; nothing is asked for : it is paid when the
 * order is confirmed) and Place order. A step done folds to one line with Change, which opens it again. The order goes
 * to the backend (Place Order, through /api/shop/order), which prices it again ; then the order placed page opens.
 *
 * `catalog` : the chairs with their pictures' addresses, `paths` : the same with the paths of public/ (an order keeps
 * those), `redraw` : draws the cart page again. The page puts `view(sum)` where the steps go and calls `bind(el)` once.
 */
export function checkoutSteps({ catalog, paths, phone, phoneHref, redraw }) {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

    const s = {
        /** the step open : signed in, the checkout starts at the address */
        step: profile.get() ? STEPS.address : STEPS.login,
        chosen: addresses.get().find((a) => a.isDefault)?.id ?? addresses.get()[0]?.id ?? '',
        /** the new address being typed : null while the form is shut */
        draft: null,
        errors: {},
        delivery: DELIVERY[0].id,
        payment: 'upi',
        placing: false,
        addressError: '',
    };
    let signedIn = !!profile.get();
    /** the ways to pay the backend takes on the website (null until it answered: all of them shown) */
    let allowed = null;
    /** the backend answered with no way to pay : its payment gateway isn't set up (every way to pay is online) */
    const noWayToPay = () => !!allowed && ![...allowed].some(paidOnline);
    shopApi('quote', { lines: [] })
        .then((q) => {
            allowed = new Set((q?.payments ?? []).map((m) => SITE_PAYMENT[m]).filter(Boolean));
            if (allowed.size && !allowed.has(s.payment)) s.payment = PAYMENTS.find((m) => allowed.has(m.id))?.id ?? s.payment;
            draw();
        })
        .catch(() => undefined);

    const openForm = () => {
        const me = profile.get();
        s.draft = { ...blank(), name: me?.name ?? '', phone: me?.phone ?? '' };
        s.errors = {};
    };
    if (s.step === STEPS.address && !addresses.get().length) openForm();
    // back from Razorpay's page (redirect mode) without paying : no order was placed, the cart is as it was
    {
        const asked = new URLSearchParams(location.search);
        if (asked.get('pay') === 'failed') {
            dropHeldOrder();
            asked.delete('pay');
            const rest = asked.toString();
            history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
            setTimeout(() => toast(NOT_PAID), 0);
        }
    }

    /** Opens step `n` and brings it into view (its heading takes the focus, for a screen reader). */
    function go(n) {
        s.step = n;
        if (n === STEPS.address && !addresses.get().length && !s.draft) openForm();
        draw();
        requestAnimationFrame(() => {
            const heading = document.getElementById('co-step-' + n);
            const box = heading?.closest('.step');
            if (!heading || !box) return;
            heading.focus({ preventScroll: true });
            const top = box.getBoundingClientRect().top;
            if (top < 80 || top > innerHeight * 0.55) box.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
        });
    }

    const err = (f) => (s.errors[f] ? html`<span class="f-err" role="alert">${s.errors[f]}</span>` : '');
    const field = (f, label, attrs, wide = false) =>
        html`<div class="${classes('f', wide && 'f--wide', s.errors[f] && 'has-error')}">
            <label for="${'co-' + f}">${label} <b>*</b></label>
            <input id="${'co-' + f}" ${raw(attrs)} value="${s.draft[f]}" data-field="${f}" />
            ${err(f)}
        </div>`;

    function addressForm() {
        const d = s.draft;
        return html`<form class="addr-form" data-form="address" novalidate>
            <div class="chips" role="radiogroup" aria-label="Save address as">
                ${LABELS.map((label) => html`<button type="button" class="chip" role="radio" aria-checked="${String(d.label === label)}" data-label="${label}">${label}</button>`)}
            </div>
            <div class="f-grid">
                ${field('name', 'Full Name', 'type="text" autocomplete="name" placeholder="Who receives the delivery"')}
                ${field('phone', 'Mobile Number', 'type="tel" inputmode="tel" autocomplete="tel" placeholder="10-digit mobile number"')}
                ${field('line1', 'Flat, House No., Building', 'type="text" autocomplete="address-line1" placeholder="e.g. B-402, Shanti Residency"', true)}
                ${field('line2', 'Area, Street, Landmark', 'type="text" autocomplete="address-line2" placeholder="e.g. MG Road, near City Mall"', true)}
                ${field('pincode', 'Pincode', 'type="text" inputmode="numeric" autocomplete="postal-code" placeholder="6-digit pincode" maxlength="6"')}
                ${field('city', 'City', 'type="text" autocomplete="address-level2" placeholder="City"')}
                <div class="${classes('f f--wide', s.errors.state && 'has-error')}">
                    <label for="co-state">State <b>*</b></label>
                    <select id="co-state" autocomplete="address-level1" data-field="state">
                        <option value="" ${on('selected', !d.state)} disabled>Choose State</option>
                        ${STATES.map((state) => html`<option value="${state}" ${on('selected', d.state === state)}>${state}</option>`)}
                    </select>
                    ${err('state')}
                </div>
            </div>
            <div class="addr-form__actions">
                <button type="submit" class="btn btn--dark btn--sm">Save and Deliver Here</button>
                ${addresses.get().length ? html`<button type="button" class="btn btn--outline btn--sm" data-act="cancel">Cancel</button>` : ''}
            </div>
        </form>`;
    }

    /**
     * A step : open, it shows `body` ; done, a tick, Done, the one line of `summary` and Change ; still to come, its
     * name alone, greyed.
     */
    function step(n, title, summary, body) {
        const state = n < s.step ? 'done' : n === s.step ? 'open' : 'later';
        return html`<section class="${classes('shop-card step', 'is-' + state)}" aria-labelledby="${'co-step-' + n}">
            <header class="step__head">
                <span class="step__no" aria-hidden="true">${state === 'done' ? icon(ICONS.tick, '2.6') : n}</span>
                <div class="step__title">
                    <h2 id="${'co-step-' + n}" tabindex="-1">${title}${state === 'done' ? html` <span class="step__done">Done</span>` : ''}</h2>
                    ${state === 'done' ? html`<p class="step__sum">${summary()}</p>` : ''}
                </div>
                ${state === 'done' ? html`<button type="button" class="step__change" aria-label="${'Change ' + title}" data-go="${n}">Change</button>` : ''}
            </header>
            ${state === 'open' ? html`<div class="step__body">${body()}</div>` : ''}
        </section>`;
    }

    const next = (act, label, d = ICONS.arrow) =>
        html`<button type="button" class="btn btn--primary shop-go" data-act="${act}">${label} ${icon(d, '2')}</button>`;

    // ── 1 Login / Sign Up ──
    function loginSummary() {
        const me = profile.get();
        const number = masked(me?.phone);
        return html`Hey <b>${firstName(me)}</b>, ${number ? html`your number is <b>${number}</b>` : html`you are signed in as <b>${me?.email ?? ''}</b>`}`;
    }
    function loginBody() {
        const me = profile.get();
        if (!me)
            return html`<p class="step__sub">Log in or create an account to place your order and follow it to your door.</p>
                <button type="button" class="btn btn--primary shop-go" data-act="login">${icon(USER, '2')} Login / Sign Up</button>`;
        return html`<div class="who">
                <span class="who__face" aria-hidden="true">${firstName(me).slice(0, 1).toUpperCase()}</span>
                <span class="who__body"><strong>${me.name}</strong><small>${[masked(me.phone), me.email].filter(Boolean).join(' · ')}</small></span>
            </div>
            ${next('continue-login', 'Continue Checkout')}
            <button type="button" class="step__link" data-act="switch">Log Out &amp; Sign In to Another Account</button>`;
    }

    // ── 2 Delivery address ──
    function addressSummary() {
        const a = addresses.get().find((x) => x.id === s.chosen);
        return a ? html`<b>${a.name}</b> <span class="addr__tag">${a.label}</span><br />${oneLine(a)} · ${a.phone}` : '';
    }
    function addressBody() {
        const list = addresses.get();
        return html`${s.addressError ? html`<p class="f-err step__err" role="alert">${s.addressError}</p>` : ''}
            ${list.length
                ? html`<ul class="addrs" role="radiogroup" aria-label="Deliver to">
                      ${list.map(
                          (a) => html`<li>
                              <button type="button" class="${classes('addr', a.id === s.chosen && 'is-on')}" role="radio" aria-checked="${String(a.id === s.chosen)}" data-address="${a.id}">
                                  <span class="radio" aria-hidden="true"></span>
                                  <span class="addr__body">
                                      <span class="addr__top"><strong>${a.name}</strong><span class="addr__tag">${a.label}</span>${a.isDefault ? html`<span class="addr__tag addr__tag--def">Default</span>` : ''}</span>
                                      <span class="addr__line">${oneLine(a)}</span>
                                      <span class="addr__line">${a.phone}</span>
                                  </span>
                              </button>
                          </li>`,
                      )}
                  </ul>`
                : ''}
            ${s.draft ? addressForm() : html`<button type="button" class="step__new" data-act="add">${icon(ICONS.plus, '2.2')} Add New Address</button>`}
            ${list.length && !s.draft ? next('deliver', html`${icon(PIN, '2')} Deliver to This Address`) : ''}`;
    }

    // ── 3 Delivery options ──
    const fee = (sum) => (sum.delivery ? inr(sum.delivery) : 'Free');
    function deliverySummary(sum) {
        const d = DELIVERY.find((x) => x.id === s.delivery) ?? DELIVERY[0];
        return html`${d.label} — <b>${fee(sum)}</b> · within 15 days`;
    }
    function deliveryBody(sum) {
        return html`<ul class="pays" role="radiogroup" aria-label="Delivery option">
                ${DELIVERY.map(
                    (d) => html`<li>
                        <button type="button" class="${classes('pay', d.id === s.delivery && 'is-on')}" role="radio" aria-checked="${String(d.id === s.delivery)}" data-delivery="${d.id}">
                            <span class="radio" aria-hidden="true"></span>
                            <span class="pay__icon" aria-hidden="true">${icon(VAN)}</span>
                            <span class="pay__body"><strong>${d.label}</strong><small>${d.text}</small></span>
                            <span class="${classes('pay__price', !sum.delivery && 'is-free')}">${fee(sum)}</span>
                        </button>
                    </li>`,
                )}
            </ul>
            ${sum.delivery ? html`<p class="step__note">${icon(VAN, '1.8')} Free delivery on orders above ${inr(FREE_DELIVERY)}</p>` : ''}
            ${next('continue-delivery', 'Continue')}`;
    }

    // ── 4 Order review ──
    const reviewSummary = (sum) => html`${plural(sum.count, 'item')} · <b>${inr(sum.total)}</b>`;
    function reviewBody(sum) {
        return html`<ul class="mini review">
                ${sum.lines.map(
                    (l) => html`<li>
                        <img src="${l.img}" alt="" width="120" height="120" loading="lazy" decoding="async" />
                        <span class="mini__body"><strong>${l.name}</strong><small>${l.kind === 'setup' ? `Home theatre · ${l.setup.seats.length} seats` : choices(l) || l.item?.type || ''}</small><small>Qty ${l.qty} × ${inr(l.unit)}</small></span>
                        <b>${inr(l.total)}</b>
                    </li>`,
                )}
            </ul>
            <button type="button" class="step__edit" data-act="edit-cart">${icon(ICONS.cart)} Edit Cart</button>
            ${next('continue-review', 'Continue to Payment')}`;
    }

    // ── 5 Payment ──
    function paymentBody(sum) {
        // (every way to pay is online : Razorpay's window opens on Place Order, and the order is placed once paid ; until
        // the backend's payment gateway is set up it offers no way to pay, and nothing can be ordered here)
        const sub = noWayToPay()
            ? 'Online payment isn’t available right now, so an order can’t be placed here.'
            : 'You pay in Razorpay’s secure window, and your order is placed once the payment goes through - Little Nap never sees your card or bank details.';
        return html`<p class="step__sub">${sub}</p>
            <ul class="pays" role="radiogroup" aria-label="Payment method">
                ${PAYMENTS.filter((m) => !allowed?.size || allowed.has(m.id)).map(
                    (m) => html`<li>
                        <button type="button" class="${classes('pay', m.id === s.payment && 'is-on')}" role="radio" aria-checked="${String(m.id === s.payment)}" data-payment="${m.id}">
                            <span class="radio" aria-hidden="true"></span>
                            <span class="pay__icon" aria-hidden="true">${icon(PAY)}</span>
                            <span class="pay__body"><strong>${m.label}</strong><small>${m.text}</small></span>
                        </button>
                    </li>`,
                )}
            </ul>
            <button type="button" class="btn btn--primary shop-go truck-btn" aria-busy="${String(s.placing)}" ${on('disabled', s.placing || noWayToPay())} data-act="place">
                <span class="truck-btn__label">${TRUCK}<span class="truck-btn__text">${s.placing ? 'Placing Your Order…' : html`Place Order & Pay · ${inr(sum.total)}`}</span></span>
            </button>`;
    }

    const draw = () => redraw();

    /** The steps, for the cart's `sum` (priceCart) : the page puts them under its chairs. */
    function view(sum) {
        const list = addresses.get();
        if (!list.some((a) => a.id === s.chosen)) s.chosen = list.find((a) => a.isDefault)?.id ?? list[0]?.id ?? '';
        return html`<section class="checkout" aria-labelledby="co-title">
            <header class="shop-head">
                <h2 class="shop-head__title" id="co-title">${icon(ICONS.lock)} Checkout</h2>
            </header>
            <p class="shop-notice" role="note">
                ${icon('M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 16v-4M12 8h.01', '2')}
                <span>${noWayToPay()
                    ? 'Online payment isn’t available right now, so an order can’t be placed here.'
                    : 'Your order goes straight to Little Nap. Pay online in Razorpay’s secure window, and it is placed once paid.'}
                Questions? Call <a href="${phoneHref}">${phone}</a> with your order number.</span>
            </p>
            <div class="steps">
                ${step(STEPS.login, 'Login / Sign Up', loginSummary, loginBody)}
                ${step(STEPS.address, 'Delivery Address', addressSummary, addressBody)}
                ${step(STEPS.delivery, 'Delivery Options', () => deliverySummary(sum), () => deliveryBody(sum))}
                ${step(STEPS.review, 'Order Review', () => reviewSummary(sum), () => reviewBody(sum))}
                ${step(STEPS.payment, 'Payment', () => '', () => paymentBody(sum))}
            </div>
        </section>`;
    }

    function saveDraft() {
        const d = s.draft;
        const check = [
            ['name', nameError(d.name)],
            ['phone', phoneError(d.phone)],
            ['line1', requiredError(d.line1, 'Flat, house or building', 3)],
            ['line2', requiredError(d.line2, 'Area or street', 3)],
            ['pincode', pincodeError(d.pincode)],
            ['city', requiredError(d.city, 'City', 2)],
            ['state', d.state ? '' : 'Please choose a state'],
        ];
        s.errors = {};
        for (const [f, error] of check) if (error) s.errors[f] = error;
        const first = check.find(([f]) => s.errors[f]);
        if (first) {
            draw();
            document.getElementById(`co-${first[0]}`)?.focus();
            return false;
        }
        const trimmed = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));
        const id = `a${Date.now().toString(36)}`;
        s.draft = null;
        s.chosen = id;
        s.addressError = '';
        saveAddress({ ...trimmed, id });
        return true;
    }

    /** the address chosen, else back to the address step with why */
    function chosenAddress() {
        const address = addresses.get().find((a) => a.id === s.chosen);
        if (!address) {
            s.addressError = 'Add a delivery address to continue';
            go(STEPS.address);
        }
        return address;
    }

    function place() {
        if (!profile.get()) return go(STEPS.login);
        const address = chosenAddress();
        if (!address) return;
        const sum = priceCart(catalog);
        if (!sum.lines.length) return draw();
        // a line the server refused (no longer sold, a choice still to make) is fixed in the cart before ordering
        if (sum.problems?.length) {
            toast(sum.problems[0].problem);
            return;
        }
        s.placing = true;
        draw();
        const payment = PAYMENTS.find((m) => m.id === s.payment) ?? PAYMENTS[0];
        const { isDefault: _default, ...where } = address;
        shopApi('order', {
            // (each chair by its product id with its seating, mechanism and options, a home theatre row as the row :
            // the backend prices them all again, cart.js linesOf)
            lines: linesOf(cart.get()).map((l, i) => ({ ...l, page: sum.lines[i]?.item?.page ?? '' })),
            address: where,
            paymentMethod: SERVER_PAYMENT[payment.id] ?? payment.id,
            couponCode: sum.coupon?.code || undefined,
        })
            .then(async ({ order: o }) => {
                // the backend's order (its number, its prices) as this device's pages show orders
                const order = {
                    ref: o.id,
                    at: Date.parse(o.placedAt) || Date.now(),
                    status: 'Processing',
                    paymentMethod: o.payment?.method ?? SERVER_PAYMENT[payment.id] ?? payment.id,
                    paymentStatus: o.payment?.status ?? 'pending',
                    payable: o.payment?.payable,
                    // (the order's own lines, as the backend placed them : a home theatre row is one line per seat)
                    lines: (o.lines ?? []).map((ol) => {
                        const mine = sum.lines.find((l) => l.id === ol.productId || l.name === ol.name);
                        return {
                            name: ol.name,
                            colour: ol.colour ?? '',
                            seating: ol.seats > 1 ? `${ol.seats}-seater` : '',
                            mechanism: ol.power === 'manual' ? 'Manual' : ol.power === 'motorised' ? 'Motorised' : '',
                            options: (ol.options ?? []).map((x) => ({ groupName: x.groupName, name: x.name, included: !!x.included, amount: x.amount ?? 0 })),
                            setup: ol.setup ? { id: ol.setup.id, seat: ol.setup.seat, seats: ol.setup.seats } : null,
                            qty: ol.quantity,
                            unit: ol.unitPrice,
                            total: ol.unitPrice * ol.quantity,
                            // (the path of public/, as the catalogue gives it : the address is built when it is shown)
                            image: mine?.image || (paths.find((p) => p.name === ol.name)?.image ?? ''),
                            page: mine?.item?.page ?? '',
                        };
                    }),
                    address: { name: address.name, phone: address.phone, label: address.label, line: oneLine(address) },
                    payment: payment.label,
                    count: o.lines.reduce((n, l) => n + l.quantity, 0),
                    mrp: o.totals.mrp,
                    saved: o.totals.productSavings,
                    coupon: o.couponCode ?? '',
                    couponOff: o.totals.coupon,
                    delivery: o.totals.delivery,
                    total: o.totals.total,
                };
                // every way to pay is online : the backend places the order only once Razorpay takes the money (it waits
                // unseen till then), so Razorpay's window opens first (shop-api.js payNow) and the cart stays until it is paid
                // (redirect mode : Razorpay's page has the customer next ; the order placed page adopts this copy)
                holdOrder(order);
                const paid = await payNow(order.ref, { atCheckout: true }).catch(() => 'retry');
                if (paid !== 'paid' && paid !== 'check') {
                    // closed, or not paid : nothing was placed. Place Order again opens a new payment.
                    dropHeldOrder();
                    s.placing = false;
                    draw();
                    toast(NOT_PAID);
                    return;
                }
                dropHeldOrder();
                placeOrder(order);
                location.href = link('/order-placed?ref=' + encodeURIComponent(order.ref) + (paid === 'paid' ? '&paid=1' : '&pay=check'));
            })
            .catch((error) => {
                s.placing = false;
                draw();
                toast(error.message);
                if (error.status === 401) {
                    signOut();
                    go(STEPS.login);
                }
            });
    }

    /** The steps' clicks, typing and forms, on the page's box `el` ; the addresses and who is signed in redraw it. */
    function bind(el) {
        el.addEventListener('click', (event) => {
            const t = event.target;
            const act = t.closest('[data-act]')?.dataset['act'];
            const back = t.closest('[data-go]');
            const address = t.closest('[data-address]');
            const delivery = t.closest('[data-delivery]');
            const payment = t.closest('[data-payment]');
            const label = t.closest('[data-label]');
            if (s.placing) return;
            if (back) {
                go(Number(back.dataset['go']));
            } else if (address) {
                s.chosen = address.dataset['address'];
                s.addressError = '';
                draw();
            } else if (delivery) {
                s.delivery = delivery.dataset['delivery'];
                draw();
            } else if (payment) {
                s.payment = payment.dataset['payment'];
                draw();
            } else if (label && s.draft) {
                s.draft = { ...s.draft, label: label.dataset['label'] };
                draw();
            } else if (act === 'login') {
                showPopup('auth');
            } else if (act === 'switch') {
                signOut();
                showPopup('auth');
            } else if (act === 'continue-login') {
                go(STEPS.address);
            } else if (act === 'add') {
                openForm();
                draw();
                setTimeout(() => document.getElementById('co-name')?.focus(), 30);
            } else if (act === 'cancel') {
                s.draft = null;
                draw();
            } else if (act === 'deliver') {
                if (chosenAddress()) go(STEPS.delivery);
            } else if (act === 'continue-delivery') {
                go(STEPS.review);
            } else if (act === 'continue-review') {
                go(STEPS.payment);
            } else if (act === 'place') {
                place();
            }
        });
        const typed = (event) => {
            const f = event.target.dataset?.['field'];
            // (only the new address's fields : the cart's coupon box has one too)
            if (!f || !s.draft || !event.target.closest('[data-form="address"]')) return;
            if (f === 'pincode') event.target.value = digits(event.target.value).slice(0, 6);
            s.draft = { ...s.draft, [f]: event.target.value };
            if (s.errors[f]) {
                s.errors = { ...s.errors, [f]: '' };
                clearError(event.target, 'f', 'f-err');
            }
        };
        el.addEventListener('input', typed);
        el.addEventListener('change', (event) => event.target.tagName === 'SELECT' && typed(event));
        el.addEventListener('submit', (event) => {
            if (event.target.dataset?.['form'] !== 'address') return;
            event.preventDefault();
            if (saveDraft()) go(STEPS.delivery);
        });

        addresses.watch(() => !s.placing && draw());
        // signed in from the popup : on to the address ; signed out (here or in the header) : back to Login
        profile.watch((me) => {
            if (s.placing) return;
            const was = signedIn;
            signedIn = !!me;
            if (!me && s.step !== STEPS.login) return go(STEPS.login);
            if (me && !was && s.step === STEPS.login) return go(STEPS.address);
            draw();
        });
    }

    return {
        view,
        bind,
        /** the order is being placed : the page waits (the cart empties as it is placed) */
        get placing() {
            return s.placing;
        },
    };
}
