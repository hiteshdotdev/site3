import { offerShort } from '../lib/bulk.js';
import { adoptIds, applyCoupon, cart, checkCart, clearCart, COUPONS, FREE_DELIVERY, inr, MAX_QTY, priceCart, removeLine, restoreLine, serverQuote, setCoupon, setQty } from '../lib/cart.js';
import { file, link } from '../lib/dom.js';
import { isLiked, toggleLike } from '../lib/liked.js';
import { toast } from '../lib/toast.js';
import { classes, html, icon, on, patch, raw } from '../lib/view.js';
import { checkoutSteps } from './checkout.js';

export const ICONS = {
    cart: 'M3 4h2.2l2.3 11h10.2L20 7.5H6.3M9.5 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2ZM16.5 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z',
    minus: 'M5 12h14',
    plus: 'M12 5v14M5 12h14',
    bin: 'M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3',
    heart: 'M12 20.3s-7.8-4.6-7.8-10.4A4.4 4.4 0 0 1 12 7.3a4.4 4.4 0 0 1 7.8 2.6c0 5.8-7.8 10.4-7.8 10.4Z',
    store: 'M4 9.5 5.5 4h13L20 9.5M4 9.5h16M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M5.5 12.5V20h13v-7.5M10 20v-4.5h4V20',
    ticket: 'M4 8a2 2 0 0 0 2-2h12a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H6a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4ZM10 6v12',
    shield: 'M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6zM9 12l2 2 4-4',
    arrow: 'M5 12h14m-6-6 6 6-6 6',
    tick: 'm5 12.5 4.5 4.5L19 7.5',
    bag: 'M5 8h14l-1.2 12H6.2ZM9 8V6.5a3 3 0 0 1 6 0V8',
    lock: 'M6.5 10.5h11a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19v-7a1.5 1.5 0 0 1 1.5-1.5ZM8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5M12 14.5v2',
};

/** the two rings of Mastercard */
const MASTERCARD = raw(
    '<svg viewBox="0 0 30 18" aria-hidden="true" focusable="false"><circle cx="10" cy="9" r="7.5" fill="#eb001b"/><circle cx="20" cy="9" r="7.5" fill="#f79e1b"/><path d="M15 3.4a7.5 7.5 0 0 1 0 11.2 7.5 7.5 0 0 1 0-11.2Z" fill="#ff5f00"/></svg>',
);

/** The "100% Safe & Secure Checkout" box under the price details of the cart, with the ways to pay. */
export const secureCheckout = () =>
    html`<div class="secure">
        <p class="secure__title">${icon(ICONS.lock, '2')} 100% Safe &amp; Secure Checkout</p>
        <ul class="secure__pay" aria-label="Ways to pay">
            <li class="secure__mark secure__mark--visa" title="Visa">VISA</li>
            <li class="secure__mark" title="Mastercard">${MASTERCARD}<span class="sr-only">Mastercard</span></li>
            <li class="secure__mark secure__mark--rupay" title="RuPay">Ru<b>Pay</b></li>
            <li class="secure__mark secure__mark--upi" title="UPI">UPI</li>
            <li class="secure__mark secure__mark--word" title="Net banking">NetBanking</li>
        </ul>
    </div>`;

export const plural = (n, word) => `${n} ${n === 1 ? word : word + 's'}`;
/**
 * a line's choices : `Grey · 3-seater · Motorised · Jorden · Side pocket` — the options the server priced it with
 * (CUSTOMISATION_REBUILD_PLAN.md), the ones the chair includes marked so ; a seat of a home theatre row says which
 */
export const choices = (line) => {
    const opts = (line.options ?? []).filter((o) => o.included || o.amount > 0 || o.effect).map((o) => (o.included ? `${o.name} (included)` : o.name));
    const seat = line.setup ? `Home theatre seat ${line.setup.seat + 1} of ${line.setup.seats}` : '';
    return [seat, line.colour, line.seating, line.mechanism, ...opts].filter(Boolean).join(' · ');
};

/** a home theatre row in the cart : each seat, then the arms and the room it was priced with */
const rowLines = (l) =>
    (l.seats ?? []).map((s, i) => {
        const opts = (s.options ?? []).filter((o) => o.included || o.amount > 0 || o.effect).map((o) => o.name);
        const arms = (s.setup?.arms ?? []).filter((a) => a.options?.length).map((a) => `arm ${a.index + 1}: ${a.options.map((o) => o.name).join(', ')}`);
        const room = s.setup?.room?.options?.filter((o) => o.amount > 0 || o.included).map((o) => o.name) ?? [];
        return html`<li><b>Seat ${i + 1} · ${s.name}</b>${[s.power === 'manual' ? 'Manual' : s.power === 'motorised' ? 'Motorised' : '', ...opts, ...arms, ...(room.length ? [`room: ${room.join(', ')}`] : [])].filter(Boolean).join(' · ')}<span>${inr(s.unitPrice)}</span></li>`;
    });

/** The price details of the cart and the checkout : MRP, discounts, the bulk-buy offers, coupon, delivery, the total and what is saved. */
export function priceDetails(s) {
    const saved = s.saved + s.couponOff;
    const row = (label, value, ok = false) => html`<div class="${classes('sum__row', ok && 'is-ok')}"><dt>${label}</dt><dd>${value}</dd></div>`;
    return html`<dl class="sum">
            ${row(`MRP (${plural(s.count, 'item')})`, inr(s.mrp))}
            ${s.saved - (s.bulkOff ?? 0) > 0 ? row('Discount on MRP', '−' + inr(s.saved - (s.bulkOff ?? 0)), true) : ''}
            ${s.bulkOff > 0 ? row(s.tradePct ? `Franchise pricing (${s.tradePct}%)` : 'Bulk-buy offer', '−' + inr(s.bulkOff), true) : ''}
            ${s.coupon ? row(`Coupon (${s.coupon.code})`, '−' + inr(s.couponOff), true) : ''}
            ${row('Delivery', s.delivery ? inr(s.delivery) : 'Free', !s.delivery)}
            ${s.delivery ? html`<p class="sum__note">Free delivery on orders above ${inr(FREE_DELIVERY)}</p>` : ''}
            <div class="sum__row sum__row--total"><dt>Total</dt><dd>${inr(s.total)}</dd></div>
        </dl>
        ${saved > 0 ? html`<p class="sum__saved">${icon(ICONS.tick, '2.2')} You save ${inr(saved)} on this order</p>` : ''}`;
}

/**
 * The cart page (pages/cart.tsx) : the lines with their quantity, Remove (with Undo) and Save for later, coupons and the
 * price details, and under the lines the checkout's steps (./checkout.js), so the order is placed on this page ; an
 * empty cart says so.
 */
export default function cartPage(el) {
    // (the page gives paths of public/ : their addresses, with the base path of the website)
    const paths = JSON.parse(el.dataset['cart']);
    const catalog = paths.map((p) => ({ ...p, image: file(p.image) }));
    // a cart kept before the chairs had ids : each line takes its chair's id once
    adoptIds(catalog);
    // the server prices the cart as it is (options, rows, coupon) : its figures replace the page's when they come
    checkCart();
    const steps = checkoutSteps({
        catalog,
        paths,
        phone: el.dataset['phone'] ?? '',
        phoneHref: el.dataset['phoneHref'] ?? '',
        redraw: () => draw(cart.get()),
    });
    let code = '';
    let codeError = '';
    /** the line taken out last, for Undo */
    let removed = null;

    function draw(c) {
        // (placing the order empties the cart : the page waits for the order placed page)
        if (steps.placing && !c.lines.length) return;
        const s = priceCart(catalog, c);
        // a coupon the cart no longer reaches goes, as in the app
        if (c.coupon && !s.coupon) return setCoupon(null);
        if (!s.lines.length) {
            patch(
                el,
                html`${removed ? undo() : ''}
                    <div class="shop-card shop-empty">
                        <span class="shop-empty__icon" aria-hidden="true">${icon(ICONS.cart, '1.6')}</span>
                        <h2>Your Cart Is Empty</h2>
                        <p>Find a recliner you love and it will wait for you here.</p>
                        <div class="shop-empty__actions">
                            <a class="btn btn--primary btn--sm" href="${link('/living-room-recliners')}">${icon(ICONS.bag)} Shop Now</a>
                            <a class="btn btn--outline btn--sm" href="${link('/account/wishlist')}">${icon(ICONS.heart)} Wishlist</a>
                        </div>
                    </div>`,
            );
            return;
        }
        patch(
            el,
            html`<div class="shop-grid">
                <div class="shop-main">
                    <header class="shop-head" id="cart-items">
                        <h2 class="shop-head__title">${icon(ICONS.cart)} Cart <span>(${plural(s.count, 'item')})</span></h2>
                        <button type="button" class="shop-head__clear" data-act="clear">${icon(ICONS.bin)} Clear Cart</button>
                    </header>
                    ${removed ? undo() : ''}
                    <ul class="lines">
                        ${s.lines.map(
                            (l) => html`<li class="shop-card line">
                                <a class="line__img" href="${pageOf(l)}">
                                    <img src="${l.img}" alt="${l.name} recliner" width="240" height="240" loading="lazy" decoding="async" />
                                </a>
                                <div class="line__body">
                                    <div class="line__top">
                                        <h3 class="line__name"><a href="${pageOf(l)}">${l.name}</a></h3>
                                        <button type="button" class="line__remove" aria-label="${'Remove ' + l.name}" data-remove="${l.key}">${icon(ICONS.bin)}</button>
                                    </div>
                                    ${l.kind === 'setup'
                                        ? html`<p class="line__meta">${l.setup.seats.length} ${l.setup.seats.length === 1 ? 'seat' : 'seats'} · ${l.setup.seats.length + 1} arms${l.setup.seats.length > 1 ? `, ${l.setup.seats.length - 1} shared` : ''} · <a href="${link('/home-theater-recliners/build')}">Change it in the builder</a></p>
                                              ${l.seats?.length ? html`<ul class="line__row">${rowLines(l)}</ul>` : ''}`
                                        : html`<p class="line__meta">${choices(l) || l.item?.type || ''}</p>`}
                                    ${l.problem ? html`<p class="line__problem" role="alert">${l.problem}</p>` : ''}
                                    <p class="line__price"><strong>${inr(l.unit)}</strong>${l.unitMrp > l.unit ? html` <s>${inr(l.unitMrp)}</s>` : ''}${!l.checked ? html` <small class="line__checking">Checking the price…</small>` : ''}</p>
                                    ${l.bulk ? html`<p class="line__bulk">${icon(ICONS.tick, '2.2')} Bulk-buy offer : ${offerShort(l.bulk)} each on ${l.bulk.minQty}+</p>` : ''}
                                    <div class="line__foot">
                                        <div class="qty" role="group" aria-label="${'Quantity of ' + l.name}">
                                            <button type="button" class="qty__btn" aria-label="One less" ${on('disabled', l.qty <= 1)} data-qty="${l.key}" data-step="-1">${icon(ICONS.minus, '2')}</button>
                                            <output class="qty__value" aria-live="polite">${l.qty}</output>
                                            <button type="button" class="qty__btn" aria-label="One more" ${on('disabled', l.qty >= (l.kind === 'setup' ? 5 : MAX_QTY))} data-qty="${l.key}" data-step="1">${icon(ICONS.plus, '2')}</button>
                                        </div>
                                        <button type="button" class="line__save" data-save="${l.key}">${icon(ICONS.heart)} Save for Later</button>
                                        <span class="line__total">Line Total <b>${inr(l.total)}</b></span>
                                    </div>
                                </div>
                            </li>`,
                        )}
                    </ul>
                    ${steps.view(s)}
                </div>

                <aside class="shop-side">
                    <div class="shop-card shop-card--pad coupon">
                        <h3 class="shop-card__title">${icon(ICONS.ticket)} Offers &amp; Coupons</h3>
                        ${s.coupon
                            ? html`<div class="coupon__on">
                                  <span>${icon(ICONS.tick, '2.2')}</span>
                                  <p><strong>${s.coupon.code}</strong> applied<small>You save ${inr(s.couponOff)}</small></p>
                                  <button type="button" data-act="uncoupon">Remove</button>
                              </div>`
                            : html`<form class="coupon__form" data-form="coupon" novalidate>
                                      <label class="sr-only" for="coupon-code">Coupon code</label>
                                      <input id="coupon-code" type="text" autocomplete="off" placeholder="Enter coupon code" value="${code}" data-field="code" />
                                      <button type="submit" class="btn btn--primary btn--sm">Apply ${icon(ICONS.arrow, '2')}</button>
                                  </form>
                                  ${codeError ? html`<p class="coupon__err" role="alert">${codeError}</p>` : ''}
                                  <ul class="coupon__list">
                                      ${COUPONS.map(
                                          (k) => html`<li>
                                              <button type="button" data-code="${k.code}">
                                                  <span class="coupon__tag" aria-hidden="true">${icon(ICONS.ticket)}</span>
                                                  <b>${k.code}</b><span class="coupon__text">${k.text}</span>
                                                  <em>Apply ${icon(ICONS.arrow, '2')}</em>
                                              </button>
                                          </li>`,
                                      )}
                                  </ul>`}
                    </div>

                    <div class="shop-card shop-card--pad">
                        <h3 class="shop-card__title">Price Details</h3>
                        ${priceDetails(s)}
                        ${secureCheckout()}
                    </div>
                </aside>
            </div>`,
        );
    }

    /** a line's page : the chair's, or the builder for a home theatre row */
    const pageOf = (l) => (l.kind === 'setup' ? link('/home-theater-recliners/build') : l.item?.page ? link(l.item.page) : link('/living-room-recliners'));

    const undo = () =>
        html`<p class="shop-undo" role="status">
            <span>${removed.line.name} was removed from your cart.</span>
            <button type="button" data-act="undo">Undo</button>
        </p>`;

    const lineOf = (key) => cart.get().lines.find((l) => l.key === key);

    el.addEventListener('click', (event) => {
        const t = event.target;
        const act = t.closest('[data-act]')?.dataset['act'];
        const qty = t.closest('[data-qty]');
        const remove = t.closest('[data-remove]');
        const save = t.closest('[data-save]');
        const pick = t.closest('[data-code]');
        // (the order being placed : the cart stays as it is)
        if (steps.placing) return;
        if (act === 'edit-cart') {
            // Order Review's Edit Cart : up to the chairs
            const head = document.getElementById('cart-items');
            head?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        } else if (qty) {
            const line = lineOf(qty.dataset['qty']);
            if (line) setQty(line.key, line.qty + Number(qty.dataset['step']));
        } else if (remove) {
            removed = removeLine(remove.dataset['remove']);
            draw(cart.get());
        } else if (save) {
            const line = lineOf(save.dataset['save']);
            if (!line) return;
            if (!isLiked(line.name)) toggleLike(line.name);
            removed = null;
            removeLine(line.key);
            toast(`${line.name} saved to your wishlist`);
        } else if (act === 'undo' && removed) {
            const back = removed;
            removed = null;
            restoreLine(back);
            draw(cart.get());
        } else if (act === 'clear') {
            if (!confirm('Remove all items from your cart?')) return;
            removed = null;
            clearCart();
            toast('Your cart is empty');
        } else if (act === 'uncoupon') {
            setCoupon(null);
        } else if (pick) {
            code = pick.dataset['code'];
            tryCoupon();
        }
    });
    el.addEventListener('input', (event) => {
        if (event.target.dataset?.['field'] !== 'code') return;
        code = event.target.value;
        if (codeError) {
            codeError = '';
            event.target.closest('.coupon')?.querySelector('.coupon__err')?.remove();
        }
    });
    el.addEventListener('submit', (event) => {
        // (the coupon's form : the new address's is the checkout steps')
        if (event.target.dataset?.['form'] !== 'coupon') return;
        event.preventDefault();
        if (!code.trim()) {
            codeError = 'Enter a code';
            return draw(cart.get());
        }
        tryCoupon();
    });

    /** The backend checks the code against the cart (Cart Quote) : applied with its discount, or why not. */
    async function tryCoupon() {
        const tried = code.trim().toUpperCase();
        codeError = await applyCoupon(tried);
        if (!codeError) {
            toast(`${tried} applied`);
            code = '';
        }
        draw(cart.get());
    }

    // (last : a watch draws at once, and draw needs steps, the coupon's code, Undo and pageOf above)
    cart.watch((c) => draw(c));
    serverQuote.watch(() => draw(cart.get()));
    steps.bind(el);
}
