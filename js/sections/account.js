import { addresses, initial, profile, removeAddress, saveAddress, saveBusiness, setDefaultAddress, signOut, updateProfile } from '../lib/account.js';
import { features } from '../lib/features.js';
import { deliveryLine, inr, orders as placed, paymentText, syncOrders } from '../lib/cart.js';
import { phoneAction } from '../lib/codes.js';
import { $, file, link } from '../lib/dom.js';
import { dropdown } from '../lib/dropdown.js';
import { themedFields } from '../lib/fields.js';
import { payable, payNow, shopApi } from '../lib/shop-api.js';
import { liked, paintLikes } from '../lib/liked.js';
import { toast } from '../lib/toast.js';
import { ROLE_LABELS, digits, emailError, nameError, passwordError, phoneError, pincodeError, requiredError } from '../lib/validators.js';
import { classes, clearError, html, on, patch, raw } from '../lib/view.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const svg = (d, width = '1.9') =>
    raw(`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}" /></svg>`);

/**
 * My Account (pages/account/) : the signed-in visitor's pages, or the way to log in for someone signed out ; and the
 * pages drawn from what the browser keeps (the wishlist, the profile, the addresses). It is the front end only : a
 * real build loads and saves these through the shop's API.
 */
export default function account(host) {
    const main = $('.acct__main', host);
    // every page's selects and date fields : the website's dropdown list and calendar (lib/fields.js)
    themedFields(host);

    profile.watch((me) => {
        $('[data-account-wait]', host).hidden = true;
        $('[data-account-in]', host).hidden = !me;
        $('[data-account-out]', host).hidden = !!me;
    });

    $('[data-logout]', host).addEventListener('click', async () => {
        toast('Signed out');
        await signOut();
        location.href = link('/');
    });

    const page = (selector) => main.querySelector(selector);
    if (page('[data-orders]')) {
        orders(page('[data-orders]'));
        // the customer's orders of every device (and the ones the team placed for them), once signed in
        profile.watch((me) => {
            if (me) syncOrders();
        });
    }
    if (page('[data-wishlist]')) wishlist(page('[data-wishlist]'));
    if (page('[data-profile]')) profilePage(page('[data-profile]'));
    if (page('[data-addresses]')) addressesPage(page('[data-addresses]'));
}

// ── My Orders : the customer's orders (the backend's, and the ones placed on this device), newest first ; searched by reference and status ──

const ORDER_ICONS = {
    box: 'M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5zM3.5 7.5 12 12l8.5-4.5M12 12v9M7.8 5.3l8.4 4.5',
    calendar: 'M7 3v3M17 3v3M4 9.5h16M5.5 5h13A1.5 1.5 0 0 1 20 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-12A1.5 1.5 0 0 1 5.5 5Z',
    bag: 'M5 8h14l-1.2 12H6.2ZM9 8V6.5a3 3 0 0 1 6 0V8',
    card: 'M4.5 6h15A1.5 1.5 0 0 1 21 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5v-9A1.5 1.5 0 0 1 4.5 6ZM3 10h18M7 14.5h3',
    rupee: 'M6 4h12M6 8.5h12M9.5 4c3.8 0 5.5 1.8 5.5 4.5S13.3 13 9.5 13H6l8 7',
    pin: 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Zm0-9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
    truck: 'M3 6h11v10H3zM14 9h4l3 3.5V16h-7M5.5 18a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M15.5 18a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0',
    file: 'M14 3H7a1.5 1.5 0 0 0-1.5 1.5v15A1.5 1.5 0 0 0 7 21h10a1.5 1.5 0 0 0 1.5-1.5V7.5ZM14 3v4.5h4.5M9 12.5h6M9 16h4',
    arrow: 'M5 12h14m-6-6 6 6-6 6',
    back: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
};

function orders(el) {
    const form = $('form.tools', el);
    const list = $('[data-orders-list]', el);
    const empty = $('[data-orders-empty]', el);
    let query = '';
    let status = 'All Orders';

    function draw() {
        const all = placed.get();
        $('[data-orders-count]', el).textContent = `${all.length} ${all.length === 1 ? 'order' : 'orders'}`;
        const shown = all.filter((o) => (!query || o.ref.toLowerCase().includes(query.toLowerCase())) && (status === 'All Orders' || o.status === status));
        list.hidden = !shown.length;
        empty.hidden = !!shown.length;
        const [title, text] = query
            ? [`No orders match “${query}”`, 'Check the order reference - it is on the page shown when the order was placed.']
            : status !== 'All Orders'
              ? [`No ${status.toLowerCase()} orders`, 'Orders with this status will show up here.']
              : ['No orders found', 'Looks like you haven’t placed any orders yet. Start exploring our collection!'];
        $('[data-orders-title]', el).textContent = title;
        $('[data-orders-text]', el).textContent = text;
        patch(
            list,
            html`${shown.map((o) => {
                const at = new Date(o.at);
                const date = `${at.getDate()} ${MONTHS[at.getMonth()]} ${at.getFullYear()}`;
                const count = o.count ?? o.lines.reduce((n, l) => n + l.qty, 0);
                const ref = encodeURIComponent(o.ref);
                const fact = (icon, label, value, cls = '') =>
                    html`<span class="${classes('order__fact', cls)}">${svg(icon)}<span><small>${label}</small><strong>${value}</strong></span></span>`;
                return html`<li class="ac-card order">
                    <div class="order__head">
                        <span class="order__icon">${svg(ORDER_ICONS.box, '1.8')}</span>
                        <span class="order__id"><small>Order ID</small><strong>${o.ref}</strong></span>
                        <span class="${classes('order__status', 'order__status--' + String(o.status).toLowerCase())}"><i></i>${o.status}</span>
                    </div>
                    <div class="order__meta">
                        ${fact(ORDER_ICONS.calendar, 'Placed on', date)}
                        ${fact(ORDER_ICONS.bag, 'Items', `${count} ${count === 1 ? 'item' : 'items'}`)}
                        ${fact(ORDER_ICONS.card, 'Payment', paymentText(o))}
                        ${deliveryLine(o) && !['Delivered', 'Cancelled', 'Returned'].includes(o.status) ? fact(ORDER_ICONS.calendar, 'Delivery', deliveryLine(o)) : ''}
                        ${fact(ORDER_ICONS.rupee, 'Order total', inr(o.total), 'order__fact--total')}
                    </div>
                    <ul class="order__lines">
                        ${o.lines.map((l) => {
                            // (a seat of a home theatre row says which ; every option the chair was priced with follows)
                            const specs = [
                                l.setup ? `Home theatre seat ${l.setup.seat + 1} of ${l.setup.seats}` : '',
                                l.colour,
                                l.seating,
                                l.mechanism,
                                ...(l.options ?? []).filter((o) => o.included || o.amount > 0).map((o) => (o.included ? `${o.name} (included)` : o.name)),
                            ].filter(Boolean);
                            return html`<li>
                                <img src="${file(l.image)}" alt="" width="120" height="120" loading="lazy" decoding="async" />
                                <span class="order__item">
                                    ${l.page ? html`<a href="${link(l.page)}"><strong>${l.name}</strong></a>` : html`<strong>${l.name}</strong>`}
                                    ${specs.length ? html`<span class="order__specs">${specs.map((s) => html`<em>${s}</em>`)}</span>` : ''}
                                </span>
                                <span class="order__price"><b>${inr(l.total)}</b><small>Qty ${l.qty}</small></span>
                            </li>`;
                        })}
                    </ul>
                    <div class="order__foot">
                        <div class="order__ship">
                            <span class="order__ship-icon">${svg(ORDER_ICONS.pin)}</span>
                            <span class="order__ship-text">
                                <small>Deliver to</small>
                                <strong>${o.address.name}${o.address.label ? html` <em>${o.address.label}</em>` : ''}</strong>
                                <span>${o.address.line}${o.address.phone ? ` · ${o.address.phone}` : ''}</span>
                            </span>
                        </div>
                        <div class="order__actions">
                            ${payable(o) ? html`<button type="button" class="order__btn order__btn--main" data-order-pay="${o.ref}">${svg(ORDER_ICONS.card)}Pay Now</button>` : ''}
                            <a class="order__btn" href="${link('/track-order?ref=' + ref)}">${svg(ORDER_ICONS.truck)}Track Order</a>
                            <a class="order__btn" href="${link('/invoice?ref=' + ref)}">${svg(ORDER_ICONS.file)}Invoice</a>
                            ${['Processing', 'Confirmed', 'In Production'].includes(o.status) ? html`<button type="button" class="order__btn" data-order-cancel="${o.ref}">${svg(ORDER_ICONS.back ?? ORDER_ICONS.arrow)}Cancel order</button>` : ''}
                            ${o.status === 'Delivered' ? html`<a class="order__btn" href="${link('/account/returns?order=' + ref)}">${svg(ORDER_ICONS.back ?? ORDER_ICONS.arrow)}Request a return</a>` : ''}
                            <a class="order__btn order__btn--main" href="${link('/order-placed?ref=' + ref)}">View Details${svg(ORDER_ICONS.arrow, '2.2')}</a>
                        </div>
                    </div>
                </li>`;
            })}`,
        );
    }

    // the status dropdown : a pick filters at once (Search still applies the order ID typed)
    const statusField = form.elements['status'];
    const statusBox = $('[data-dd="status"]', el);
    const statusDropdown = dropdown(
        statusBox,
        (value) => {
            statusField.value = value;
            statusDropdown.set(value);
            status = value;
            draw();
        },
        [],
    );
    document.addEventListener('click', (event) => {
        if (statusDropdown.isOpen() && !statusBox.contains(event.target)) statusDropdown.close(false);
    });
    statusBox.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && statusDropdown.isOpen()) statusDropdown.close(true);
    });

    form.addEventListener('submit', (event) => {
        event.preventDefault();
        query = form.elements['query'].value.trim();
        status = statusField.value;
        draw();
    });
    placed.watch(() => draw());

    // Pay Now (an order chosen to be paid online and not paid yet : shop-api.js payNow, Razorpay's window)
    list.addEventListener('click', async (event) => {
        const button = event.target?.closest('[data-order-pay]');
        if (!button || button.getAttribute('aria-busy') === 'true') return;
        const ref = button.dataset['orderPay'];
        button.setAttribute('aria-busy', 'true');
        const result = await payNow(ref).catch(() => 'retry');
        button.removeAttribute('aria-busy');
        if (result === 'paid' || result === 'check') location.href = link('/order-placed?ref=' + encodeURIComponent(ref) + (result === 'paid' ? '&paid=1' : '&pay=check'));
        else if (result === 'closed') toast(`Order ${ref} isn’t paid yet. You can pay it here any time.`);
    });

    // Cancel order (Cancel Order : until it ships ; the backend decides, and says why when it can't)
    list.addEventListener('click', async (event) => {
        const button = event.target?.closest('[data-order-cancel]');
        if (!button || button.getAttribute('aria-busy') === 'true') return;
        const ref = button.dataset['orderCancel'];
        // (paid online : the team refunds it through Razorpay, to the way it was paid)
        const paid = placed.get().find((o) => o.ref === ref)?.paymentStatus === 'paid';
        if (!confirm(`Cancel order ${ref}? Our team stops making it, and a coupon it used can be used again.${paid ? ' Our team then refunds your payment to the way you paid.' : ''}`)) return;
        button.setAttribute('aria-busy', 'true');
        try {
            await shopApi('cancel', { orderId: ref, reason: 'Cancelled by the customer on the website' });
            toast(`Order ${ref} is cancelled`);
            await syncOrders();
        } catch (error) {
            toast(error.message);
        } finally {
            button.removeAttribute('aria-busy');
        }
    });
}

// ── Wishlist : the liked recliners, in the order they were liked, a page of WISH_STEP at a time ──

/** cards on a page of the wishlist : full rows of three (desktop), two (tablet) and one (phone) */
const WISH_STEP = 6;

/** the page numbers to show, `0` for a gap : all of them up to 7 pages, else the first, the last and the ones round `page` (as the Awards page's pager) */
function pageNumbers(count, page) {
    if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1);
    const from = Math.max(2, Math.min(page - 1, count - 4));
    const to = Math.min(count - 1, Math.max(page + 1, 5));
    const middle = Array.from({ length: to - from + 1 }, (_, i) => from + i);
    return [1, ...(from > 2 ? [0] : []), ...middle, ...(to < count - 1 ? [0] : []), count];
}

const STAR = 'm12 2.6 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9z';
/** a card's stars, as RatingStars of components/ProductCard.tsx : five filled to the rating, the number and the count ; no rating yet : five empty stars and "0 Reviews" */
function ratingStars(rating) {
    if (!rating) return '';
    const star = (lit) => raw(`<svg viewBox="0 0 24 24"${lit ? ' class="is-on"' : ''}><path d="${STAR}" /></svg>`);
    if (!(rating.stars > 0))
        return html`<span class="rating-stars rating-stars--none product__rating" role="img" aria-label="No reviews yet"
            ><span class="rating-stars__row" aria-hidden="true">${[1, 2, 3, 4, 5].map(() => star(false))}</span
            ><span class="rating-stars__count" aria-hidden="true">0 Reviews</span></span
        >`;
    const stars = Math.min(5, Math.max(0, rating.stars));
    const label = `Rated ${stars.toFixed(1)} out of 5` + (rating.reviews ? ` from ${rating.reviews} review${rating.reviews === 1 ? '' : 's'}` : '');
    return html`<span class="rating-stars product__rating" role="img" aria-label="${label}"
        ><span class="rating-stars__row" aria-hidden="true">${[1, 2, 3, 4, 5].map((n) => star(n <= Math.round(stars)))}</span
        ><span class="rating-stars__num" aria-hidden="true">${stars.toFixed(1)}</span
        >${rating.reviews > 0 ? html`<span class="rating-stars__count" aria-hidden="true">(${rating.reviews})</span>` : ''}</span
    >`;
}

function wishlist(el) {
    // (the page gives paths of public/ : their addresses, with the base path of the website)
    const store = JSON.parse(el.dataset['wishlist']).map((p) => ({ ...p, image: file(p.image) }));
    const heart =
        '<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.6 1-1.1a5.5 5.5 0 0 0 0-7.7z" /></svg>';
    let page = 1;

    // the red light on a card's border under the mouse, as the home page's cards (lib/dom.js glowBorder : here one
    // listener on the list, as its cards are redrawn)
    let lit = null;
    const unlight = () => {
        lit?.classList.remove('is-glowing');
        lit = null;
    };
    el.addEventListener('pointermove', (event) => {
        if (event.pointerType !== 'mouse') return;
        const card = event.target.closest('.product');
        if (card !== lit) unlight();
        if (!card) return;
        const box = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${event.clientX - box.left}px`);
        card.style.setProperty('--my', `${event.clientY - box.top}px`);
        card.classList.add('is-glowing');
        lit = card;
    });
    el.addEventListener('pointerleave', unlight);

    // ‹ 1 2 3 › : a page turned from below the grid brings its top back into view, and the keyboard stays on the page shown
    el.addEventListener('click', (event) => {
        const b = event.target.closest('[data-page], [data-page-step]');
        if (!b || b.disabled) return;
        page = b.dataset['page'] ? Number(b.dataset['page']) : page + Number(b.dataset['pageStep']);
        draw(liked.get());
        const top = el.getBoundingClientRect().top;
        if (top < 0 || top > innerHeight * 0.6) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (b.dataset['page']) $('.pager [aria-current="page"]', el)?.focus({ preventScroll: true });
    });

    liked.watch((names) => draw(names));

    function draw(names) {
        const all = names.map((name) => store.find((p) => p.name === name)).filter(Boolean);
        const count = Math.max(1, Math.ceil(all.length / WISH_STEP));
        // (a heart taken off the last card of the last page : back to the page before)
        page = Math.min(Math.max(page, 1), count);
        const first = (page - 1) * WISH_STEP;
        const items = all.slice(first, first + WISH_STEP);
        const word = all.length === 1 ? 'item' : 'items';
        const pager =
            count > 1
                ? html`<nav class="pager" aria-label="Pages of your wishlist">
                      <button type="button" class="pager__step" data-page-step="-1" aria-label="Previous page" ${on('disabled', page <= 1)}>${svg('m15 18-6-6 6-6', '2')}</button>
                      <span class="pager__nums">
                          ${pageNumbers(count, page).map((n) =>
                              n
                                  ? html`<button type="button" class="pager__num" data-page="${n}" aria-label="${'Page ' + n}" ${n === page ? raw(' aria-current="page"') : ''}>${n}</button>`
                                  : html`<span class="pager__gap" aria-hidden="true">…</span>`,
                          )}
                      </span>
                      <button type="button" class="pager__step" data-page-step="1" aria-label="Next page" ${on('disabled', page >= count)}>${svg('m9 18 6-6-6-6', '2')}</button>
                  </nav>`
                : '';
        patch(
            el,
            html`<header class="ac-head">
                    <div>
                        <h2 class="ac-head__title">
                            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 20.3s-7.8-4.6-7.8-10.4A4.4 4.4 0 0 1 12 7.3a4.4 4.4 0 0 1 7.8 2.6c0 5.8-7.8 10.4-7.8 10.4Z" /></svg>
                            <span>My <em>Wishlist</em></span>
                        </h2>
                        <p class="ac-head__sub">Recliners you love, saved for later</p>
                    </div>
                    <span class="ac-badge ac-badge--soft">${all.length} ${word}</span>
                </header>
                ${items.length
                    ? html`<ul class="grid">
                              ${items.map((p) => {
                                  // the home page's Best Sellers card (components/ProductCard.tsx) : a chair with a page here opens it, the rest
                                  // their listing here (never littlenap.in)
                                  const inside = html`<div class="product__front">
                                          <figure class="product__media">
                                              <img src="${p.image}" alt="${p.name + ' recliner'}" width="800" height="800" loading="lazy" decoding="async" />
                                              ${p.tag ? html`<span class="${'product__tag product__tag--' + p.tag.toLowerCase()}">${p.tag}</span>` : ''}
                                          </figure>
                                          <div class="product__foot">
                                              <h3 class="product__name">${p.name}</h3>
                                              ${ratingStars(p.rating)}
                                              <p class="product__blurb">${p.blurb}</p>
                                              ${p.price
                                                  ? html`<p class="product__price"><strong>${p.price}</strong><s>${p.mrp}</s><span class="product__save">${p.off}</span></p>`
                                                  : html`<p class="product__price product__price--ask"><span class="product__ask">Price on request</span></p>`}
                                          </div>
                                      </div>
                                      <span class="product__bay" aria-hidden="true">
                                          <span class="product__go">${svg('M7 17 17 7M9 7h8v8', '2')}</span>
                                      </span>`;
                                  return html`<li class="product">
                                      ${p.page || p.listing
                                          ? html`<a class="product__link" href="${link(p.page || p.listing)}">${inside}</a>`
                                          : html`<a class="product__link" href="${link('/')}">${inside}</a>`}
                                      <app-like><button type="button" class="like" data-like="${p.name}">${raw(heart)}</button></app-like>
                                  </li>`;
                              })}
                          </ul>
                          <div class="wish__foot">
                              ${pager}
                              <p class="count">
                                  Showing <b>${count === 1 ? items.length : items.length === 1 ? first + 1 : `${first + 1}–${first + items.length}`}</b> of <b>${all.length}</b> ${word}
                              </p>
                          </div>`
                    : html`<div class="ac-card">
                          <div class="ac-empty">
                              <span class="ac-empty__icon" aria-hidden="true">${raw(svg('M12 20.3s-7.8-4.6-7.8-10.4A4.4 4.4 0 0 1 12 7.3a4.4 4.4 0 0 1 7.8 2.6c0 5.8-7.8 10.4-7.8 10.4Z', '1.7').text.replace(' aria-hidden="true"', ''))}</span>
                              <span class="ac-empty__dots" aria-hidden="true"><i></i><i></i><i></i></span>
                              <h3>Your wishlist is empty</h3>
                              <p>Tap the heart on any recliner to save it here for later.</p>
                              <a class="btn btn--primary btn--sm" href="${link('/living-room-recliners')}">Browse Recliners</a>
                          </div>
                      </div>`}`,
        );
        paintLikes(el);
    }
}

// ── My Profile ──

function profilePage(el) {
    const today = new Date().toISOString().slice(0, 10);
    const s = { editing: false, errors: {}, shown: false, saving: false, name: '', dob: '', phone: '', email: '', current: '', next: '', confirm: '' };
    /** the business details of a trade account (M-009): the form's values, filled once from the profile */
    const biz = { filled: false, name: '', gstin: '', error: '', busy: false };

    const me = () => profile.get();
    /** an account made with Google or Apple has no password yet : its first one needs no current one */
    const firstPassword = () => me()?.passwordSet === false;
    /** which service that account signs in with, for the words of the hint */
    const signedUpWith = () => (me()?.appleLinked ? 'Apple' : me()?.googleLinked ? 'Google' : '');
    /** the account signs in with its email when it has one, otherwise with its mobile */
    const loginByEmail = () => !!me()?.email;
    const err = (f) => (s.errors[f] ? html`<span class="ac-err" role="alert">${s.errors[f]}</span>` : '');
    const eye = () =>
        html`<button type="button" aria-label="${s.shown ? 'Hide passwords' : 'Show passwords'}" aria-pressed="${String(s.shown)}" data-act="eye">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
                <path d="M1.5 10S4.6 4.5 10 4.5 18.5 10 18.5 10 15.4 15.5 10 15.5 1.5 10 1.5 10z" />
                <circle cx="10" cy="10" r="2.6" />
                ${s.shown ? raw('<path d="M3 17 17 3" />') : ''}
            </svg>
        </button>`;
    const pw = (f, label, auto, placeholder) =>
        html`<div class="${classes('ac-field', s.errors[f] && 'has-error')}">
            <label for="${'pf-' + f}">${label} <b>*</b></label>
            <div class="ac-pw">
                <input id="${'pf-' + f}" type="${s.shown ? 'text' : 'password'}" autocomplete="${auto}" placeholder="${placeholder}" value="${s[f]}" data-field="${f}" />
                ${eye()}
            </div>
            ${err(f)}
        </div>`;

    function draw() {
        const p = me();
        if (!p) return patch(el, '');
        const at = new Date(p.since ?? Date.now());
        const since = `${MONTHS[at.getMonth()]} ${at.getFullYear()}`;
        let dob = '';
        if (p.dob) {
            const [y, m, d] = p.dob.split('-').map(Number);
            dob = `${d} ${MONTHS[m - 1]} ${y}`;
        }
        const role = p.role ? ROLE_LABELS[p.role] : '';
        const byEmail = loginByEmail();
        const row = (iconD, label, value, unset, lock) =>
            html`<div>
                <dt>${iconD}${label}</dt>
                <dd class="${classes(unset && 'is-unset')}">${value} ${lock ? html`<span class="profile__lock">Read-only</span>` : ''}</dd>
            </div>`;

        patch(
            el,
            html`<header class="ac-head">
                    <div>
                        <h2 class="ac-head__title">${svg('M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM5 20a7 7 0 0 1 14 0', '1.8')} <span>My <em>Profile</em></span></h2>
                        <p class="ac-head__sub">Manage your personal information</p>
                    </div>
                    ${s.editing ? '' : html`<button type="button" class="btn btn--outline btn--sm" data-act="edit">${svg('M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4ZM13.5 6.5l4 4')} Edit Profile</button>`}
                </header>

                <div class="ac-card profile">
                    <div class="profile__side">
                        <span class="profile__avatar" aria-hidden="true">${initial()}</span>
                        <strong>${p.name}</strong>
                        <small>Member since ${since}</small>
                        ${role ? html`<span class="profile__role">${role}</span>` : ''}
                    </div>
                    ${!s.editing
                        ? html`<dl class="profile__rows">
                              ${row(svg('M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM5 20a7 7 0 0 1 14 0'), 'Full name', p.name, false, false)}
                              ${row(svg('M4 21v-7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7M4 16c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5M12 12V8M12 5.5v-.01'), 'Date of birth', dob || 'Not set', !dob, false)}
                              ${row(
                                  raw('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6.5" y="2.5" width="11" height="19" rx="2.4" /><path d="M10.5 18.5h3" /></svg>'),
                                  'Mobile',
                                  html`${p.phone || 'Not set'} ${phoneAction(p)}`,
                                  !p.phone,
                                  !byEmail,
                              )}
                              ${row(svg('M4.5 5h15A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-11A1.5 1.5 0 0 1 4.5 5ZM3.5 6.5 12 13l8.5-6.5'), 'Email', p.email || 'Not set', !p.email, byEmail)}
                          </dl>`
                        : html`<form class="profile__form" data-form="save" novalidate>
                              <div class="ac-grid">
                                  <div class="${classes('ac-field', s.errors.name && 'has-error')}">
                                      <label for="pf-name">Full name <b>*</b></label>
                                      <input id="pf-name" type="text" autocomplete="name" value="${s.name}" data-field="name" />
                                      ${err('name')}
                                  </div>
                                  <div class="${classes('ac-field', s.errors.dob && 'has-error')}">
                                      <label for="pf-dob">Date of birth</label>
                                      <input id="pf-dob" type="date" autocomplete="bday" max="${today}" value="${s.dob}" data-field="dob" />
                                      ${err('dob')}
                                  </div>
                                  <div class="${classes('ac-field', s.errors.phone && 'has-error')}">
                                      <label for="pf-phone">Mobile ${!byEmail ? html`<b>*</b>` : ''}</label>
                                      <input id="pf-phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="Enter your mobile number" value="${s.phone}" ${on('disabled', !byEmail)} data-field="phone" />
                                      ${err('phone')}
                                  </div>
                                  <div class="${classes('ac-field', s.errors.email && 'has-error')}">
                                      <label for="pf-email">Email</label>
                                      <input id="pf-email" type="email" autocomplete="email" placeholder="Enter your email" value="${s.email}" ${on('disabled', byEmail)} data-field="email" />
                                      ${err('email')}
                                  </div>
                              </div>
                              <p class="profile__note">You sign in with your ${byEmail ? 'email' : 'mobile number'}, so it can’t be changed here.</p>
                              <div class="ac-actions">
                                  <button type="submit" class="btn btn--primary btn--sm">Save Changes</button>
                                  <button type="button" class="btn btn--outline btn--sm" data-act="cancel">Cancel</button>
                              </div>
                          </form>`}
                </div>

                ${p.business ? businessCard(p.business) : ''}

                <a class="ac-card profile-service" href="${link('/account/service')}">
                    <span class="profile-service__icon">${svg('M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z', '1.8')}</span>
                    <span class="profile-service__text">
                        <strong>Need help with your recliner?</strong>
                        <small>Raise a service request : repairs, the motor or remote, upholstery, installation or a warranty claim.</small>
                    </span>
                    <span class="btn btn--primary btn--sm profile-service__btn">Raise a service request</span>
                </a>

                <form class="ac-card ac-card--pad password" data-form="password">
                    <h3 class="ac-card__title">${svg('M6.5 11h11a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-7A1.5 1.5 0 0 1 6.5 11ZM8 11V8a4 4 0 0 1 8 0v3')} ${firstPassword() ? 'Set a Password' : 'Change Password'}</h3>
                    <p class="password__info">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="currentColor" /><path d="M12 11v6M12 7.5v.5" stroke="#fff" stroke-width="2.4" stroke-linecap="round" /></svg>
                        Use at least <b>8 characters</b>, with a letter and a number.${firstPassword() ? ` You signed up with ${signedUpWith() || 'another account'}: a password lets you sign in with your email too.` : ''}
                    </p>
                    <div class="ac-grid ac-grid--3">
                        ${firstPassword() ? '' : pw('current', 'Current Password', 'current-password', 'Enter current password')} ${pw('next', 'New Password', 'new-password', 'Enter new password')}
                        ${pw('confirm', 'Confirm New Password', 'new-password', 'Repeat new password')}
                    </div>
                    <button type="submit" class="btn btn--dark password__btn" aria-busy="${String(s.saving)}">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="15" r="4" /><path d="m10.8 12.2 9.2-9.2M17 6l3 3M14.5 8.5l2 2" /></svg>
                        ${s.saving ? 'Changing…' : firstPassword() ? 'Set Password' : 'Change Password'}
                    </button>
                </form>`,
        );
    }

    /**
     * A dealer's or franchise partner's business: name, GSTIN and the GST certificate, so the team only has to check
     * them (team test sheet M-009). Editable until the team approves the account; a rejected one shows the reason
     * and goes back to the team once it changes. Documents save as soon as they are added.
     */
    function businessCard(b) {
        if (!biz.filled) Object.assign(biz, { filled: true, name: b.name, gstin: b.gstin });
        const editable = b.approval !== 'approved';
        const what = me()?.role === 'dealer' ? 'dealer' : 'franchise';
        const notice =
            b.approval === 'approved'
                ? 'Your account is approved. To change these details, call us and our team will update them.'
                : b.approval === 'rejected'
                  ? `Not approved${b.rejectReason ? `: ${b.rejectReason}` : '.'} Fix your details below and our team will check them again.`
                  : `Your ${what} account is waiting for our team. Add your GSTIN and GST certificate here: our team only has to check them to approve you.`;
        const docs = b.documents ?? [];
        return html`<form class="ac-card ac-card--pad business" data-form="business">
            <h3 class="ac-card__title">${svg('M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6', '1.8')} Business Details</h3>
            <p class="profile__note">${notice}</p>
            <div class="ac-grid">
                <div class="ac-field">
                    <label for="pf-bizName">Business name <b>*</b></label>
                    <input id="pf-bizName" type="text" autocomplete="organization" value="${biz.name}" ${on('disabled', !editable || biz.busy)} data-biz="name" />
                </div>
                <div class="ac-field">
                    <label for="pf-bizGstin">GSTIN</label>
                    <input id="pf-bizGstin" type="text" maxlength="15" placeholder="15 characters, e.g. 33ABCDE1234F1Z5" autocapitalize="characters" value="${biz.gstin}" ${on('disabled', !editable || biz.busy)} data-biz="gstin" />
                </div>
            </div>
            <h4 class="ac-card__title" style="font-size: 1rem; margin-top: 1rem">GST certificate</h4>
            ${docs.length
                ? html`<ul class="business__docs" style="list-style: none; padding: 0; margin: 0 0 0.75rem">
                      ${docs.map(
                          (d) =>
                              html`<li style="display: flex; gap: 0.75rem; align-items: center; padding: 0.35rem 0">
                                  <span style="flex: 1">${d.name}</span>
                                  ${editable ? html`<button type="button" class="btn btn--outline btn--sm" data-act="biz-remove" data-doc="${d.id}" ${on('disabled', biz.busy)}>Remove</button>` : ''}
                              </li>`,
                      )}
                  </ul>`
                : html`<p class="profile__note">${editable ? 'No documents yet. Add your GST certificate.' : 'No documents on file.'}</p>`}
            ${editable && features().photos
                ? html`<label class="btn btn--outline btn--sm" aria-busy="${String(biz.busy)}">
                      ${biz.busy ? 'Uploading…' : 'Add GST certificate'}
                      <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" hidden data-biz-file ${on('disabled', biz.busy)} />
                  </label>
                  <p class="profile__note">A PDF or a clear photo, 5 MB at most. Only our team sees it.</p>`
                : editable
                  ? html`<p class="profile__note">Uploading documents isn’t available yet. Add your GSTIN, and our team will ask you for the certificate.</p>`
                  : ''}
            ${biz.error ? html`<p class="ac-err" role="alert">${biz.error}</p>` : ''}
            ${editable ? html`<div class="ac-actions"><button type="submit" class="btn btn--primary btn--sm" aria-busy="${String(biz.busy)}">Save details</button></div>` : ''}
        </form>`;
    }

    async function businessDo(changes, done) {
        biz.busy = true;
        biz.error = '';
        draw();
        try {
            await saveBusiness(changes);
            toast(done);
        } catch (error) {
            biz.error = error.message;
        }
        biz.busy = false;
        draw();
    }

    function saveBusinessDetails() {
        const b = me()?.business;
        if (!b) return;
        const name = biz.name.trim();
        const gstin = biz.gstin.trim().toUpperCase().replace(/\s+/g, '');
        if (name.length < 2) return ((biz.error = 'Enter your business name'), draw());
        if (gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) return ((biz.error = 'Enter a valid 15-character GSTIN, e.g. 33ABCDE1234F1Z5'), draw());
        const changes = {};
        if (name !== b.name) changes.name = name;
        if (gstin !== b.gstin) changes.gstin = gstin;
        if (!Object.keys(changes).length) return toast('Nothing has changed');
        businessDo(changes, b.approval === 'rejected' ? 'Sent to our team to check again' : 'Business details saved');
    }

    const asBase64 = (file) =>
        new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(new Error('Couldn’t read this file. Please try another.'));
            reader.readAsDataURL(file);
        });

    async function addDocument(file) {
        if (file.size > 5 * 1024 * 1024) return ((biz.error = 'A document can be 5 MB at most.'), draw());
        biz.busy = true;
        biz.error = '';
        draw();
        try {
            const out = await shopApi('photo', { dataBase64: await asBase64(file), name: file.name, purpose: 'kyc' });
            await saveBusiness({ addDocuments: [out.ref] });
            toast('Document added');
        } catch (error) {
            biz.error = error.message;
        }
        biz.busy = false;
        draw();
    }

    function save() {
        const errors = {};
        const name = nameError(s.name);
        if (name) errors.name = name;
        const phone = s.phone.trim();
        if (phone || !loginByEmail()) {
            const error = phoneError(phone);
            if (error) errors.phone = error;
        }
        const email = s.email.trim();
        if (email && loginByEmail() === false) {
            const error = emailError(email);
            if (error) errors.email = error;
        }
        if (s.dob && s.dob > today) errors.dob = 'Date of birth cannot be in the future';
        s.errors = errors;
        draw();
        const first = ['name', 'dob', 'phone', 'email'].find((f) => errors[f]);
        if (first) return document.getElementById(`pf-${first}`)?.focus();
        // (a cleared date of birth is sent as '' : the backend clears it)
        const saving = updateProfile({ name: s.name.trim(), dob: s.dob || '', phone: phone || undefined, ...(loginByEmail() ? {} : { email: email || undefined }) });
        s.editing = false;
        draw();
        // "Profile updated" once the backend took it (a refusal shows its own words : lib/account.js save)
        Promise.resolve(saving).then((ok) => ok !== false && toast('Profile updated'));
    }

    /** Change password : checked here (the backend's rule), then by the backend with the current password. */
    function changePassword() {
        const errors = {};
        if (!s.current && !firstPassword()) errors.current = 'Please enter your current password';
        const next = passwordError(s.next);
        if (next) errors.next = next;
        else if (s.current && s.next === s.current) errors.next = 'Choose a password different from the current one';
        if (!errors.next && s.confirm !== s.next) errors.confirm = 'Passwords don’t match';
        s.errors = errors;
        draw();
        const first = ['current', 'next', 'confirm'].find((f) => errors[f]);
        if (first) return document.getElementById(`pf-${first}`)?.focus();
        s.saving = true;
        draw();
        shopApi('password', { currentPassword: s.current, newPassword: s.next })
            .then(() => {
                const was = firstPassword();
                Object.assign(s, { saving: false, current: '', next: '', confirm: '', shown: false });
                if (was) profile.set({ ...me(), passwordSet: true });
                draw();
                toast(was ? 'Password set' : 'Password changed');
            })
            .catch((error) => {
                // a wrong current password is the current field's; the rest (the rule) the new one's
                s.saving = false;
                s.errors = /current/i.test(error.message) ? { current: error.message } : { next: error.message };
                draw();
                document.getElementById(`pf-${s.errors.current ? 'current' : 'next'}`)?.focus();
            });
    }

    el.addEventListener('click', (event) => {
        const act = event.target.closest('[data-act]')?.dataset['act'];
        if (act === 'edit') {
            const p = me();
            Object.assign(s, { name: p.name, dob: p.dob ?? '', phone: p.phone ?? '', email: p.email ?? '', errors: {}, editing: true });
            draw();
            setTimeout(() => document.getElementById('pf-name')?.focus(), 30);
        } else if (act === 'cancel') {
            s.editing = false;
            draw();
        } else if (act === 'eye') {
            s.shown = !s.shown;
            draw();
        } else if (act === 'biz-remove') {
            const id = event.target.closest('[data-doc]')?.dataset['doc'];
            if (id && window.confirm('Remove this document from your account?')) businessDo({ removeDocuments: [id] }, 'Document removed');
        }
    });
    el.addEventListener('change', (event) => {
        if (!event.target.matches?.('[data-biz-file]')) return;
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) addDocument(file);
    });
    el.addEventListener('input', (event) => {
        const k = event.target.dataset?.['biz'];
        if (k) {
            // a GSTIN is capitals only: shown as it will be saved
            if (k === 'gstin' && event.target.value !== event.target.value.toUpperCase()) event.target.value = event.target.value.toUpperCase();
            biz[k] = event.target.value;
            return;
        }
        const f = event.target.dataset?.['field'];
        if (!f) return;
        s[f] = event.target.value;
        if (s.errors[f]) {
            s.errors = { ...s.errors, [f]: '' };
            clearError(event.target, 'ac-field', 'ac-err');
        }
    });
    el.addEventListener('submit', (event) => {
        event.preventDefault();
        if (event.target.dataset['form'] === 'save') save();
        else if (event.target.dataset['form'] === 'business') saveBusinessDetails();
        else changePassword();
    });
    profile.watch(() => draw());
}

// ── Saved Addresses ──

const LABELS = ['Home', 'Work', 'Other'];
const STATES = [
    'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
    'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir',
    'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya',
    'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
    'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];
/** the label's icon: path data for a 24×24 stroke icon */
const LABEL_ICONS = {
    Home: 'M3.5 11 12 4l8.5 7M5.5 9.5V20h13V9.5M10 20v-5h4v5',
    Work: 'M4 8h16v11H4ZM9 8V5.5h6V8M4 13h16',
    Other: 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21ZM12 12.3a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6Z',
};
const ADDR_ICONS = {
    pin: 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21ZM12 12.3a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6Z',
    plus: 'M12 5v14M5 12h14',
    check: 'm5 12.5 4.5 4.5L19 7.5',
    search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4',
    edit: 'M4 20h4L18.5 9.5a2.1 2.1 0 0 0-4-4L4 16v4ZM13.5 6.5l4 4',
    trash: 'M4 7h16M10 11v6M14 11v6M5.5 7l1 12a1.5 1.5 0 0 0 1.5 1.4h8a1.5 1.5 0 0 0 1.5-1.4l1-12M9 7V4.5h6V7',
    star: 'M12 3.5l2.6 5.3 5.9.9-4.25 4.1 1 5.8L12 16.9l-5.25 2.7 1-5.8L3.5 9.7l5.9-.9Z',
};
const CARET = raw('<svg class="dd__caret" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m4 6 4 4 4-4" /></svg>');
const blank = () => ({ id: '', label: 'Home', name: '', phone: '', line1: '', line2: '', city: '', state: '', pincode: '', isDefault: false });

function addressesPage(el) {
    /** the address being added or edited — null while the form is shut */
    let draft = null;
    let errors = {};
    /** the State list box : open or shut, what is typed in its search, the highlighted row */
    const sd = { open: false, query: '', active: 0 };
    const filtered = () => {
        const q = sd.query.trim().toLowerCase();
        if (!q) return STATES;
        const starts = STATES.filter((s) => s.toLowerCase().startsWith(q));
        return [...starts, ...STATES.filter((s) => !s.toLowerCase().startsWith(q) && s.toLowerCase().includes(q))];
    };

    function stateField(d) {
        const shown = filtered();
        return html`<div class="${classes('ac-field', errors.state && 'has-error')}">
            <span class="ac-field__label" id="ad-state-label">State <b>*</b></span>
            <div class="dd" data-state-box>
                <button type="button" id="ad-state" class="dd__btn" aria-haspopup="listbox" aria-controls="ad-states" aria-labelledby="ad-state-label ad-state" aria-expanded="${String(sd.open)}" data-act="state">
                    ${svg(ADDR_ICONS.pin, '1.8')}
                    <span class="${classes('dd__value', !d.state && 'is-empty')}">${d.state || 'Choose state'}</span>
                    ${CARET}
                </button>
                ${sd.open
                    ? html`<div class="dd__panel">
                          <div class="dd__search">
                              ${svg(ADDR_ICONS.search)}
                              <input id="ad-state-search" type="text" role="combobox" autocomplete="off" placeholder="Search state" aria-label="Search state" aria-autocomplete="list" aria-controls="ad-states" aria-expanded="true" ${shown.length ? raw(` aria-activedescendant="ad-state-opt-${sd.active}"`) : ''} value="${sd.query}" data-state-search />
                          </div>
                          <ul class="dd__list" id="ad-states" role="listbox" tabindex="-1" aria-labelledby="ad-state-label">
                              ${shown.length
                                  ? shown.map(
                                        (s, i) => html`<li class="${classes('dd__opt', sd.active === i && 'is-active')}" role="option" id="${'ad-state-opt-' + i}" aria-selected="${String(d.state === s)}" data-state="${s}" data-i="${String(i)}">
                                            <span>${s}</span>${d.state === s ? svg(ADDR_ICONS.check, '2.4') : ''}
                                        </li>`,
                                    )
                                  : html`<li class="dd__none" role="presentation">No state matches “${sd.query}”</li>`}
                          </ul>
                      </div>`
                    : ''}
            </div>
            ${err('state')}
        </div>`;
    }

    /** the highlighted row, without a redraw : its class, the search box's pointer to it, and in sight */
    const mark = (scroll) => {
        const opts = el.querySelectorAll('#ad-states [role="option"]');
        opts.forEach((o, i) => o.classList.toggle('is-active', i === sd.active));
        const on = opts[sd.active];
        if (!on) return;
        document.getElementById('ad-state-search')?.setAttribute('aria-activedescendant', on.id);
        if (scroll) on.scrollIntoView({ block: 'nearest' });
    };
    const openStates = (query = '') => {
        Object.assign(sd, { open: true, query, active: query ? 0 : Math.max(0, STATES.indexOf(draft?.state ?? '')) });
        draw();
        const search = document.getElementById('ad-state-search');
        search?.focus({ preventScroll: true });
        search?.setSelectionRange(query.length, query.length);
        mark(true);
    };
    const closeStates = (refocus = false) => {
        if (!sd.open) return;
        sd.open = false;
        draw();
        if (refocus) document.getElementById('ad-state')?.focus();
    };
    const pickState = (state) => {
        draft = { ...draft, state };
        if (errors.state) errors = { ...errors, state: '' };
        closeStates(true);
    };

    const err = (f) => (errors[f] ? html`<span class="ac-err" role="alert">${errors[f]}</span>` : '');
    const input = (f, label, attrs, wide = false) =>
        html`<div class="${classes('ac-field', wide && 'ac-wide', errors[f] && 'has-error')}">
            <label for="${'ad-' + f}">${label} <b>*</b></label>
            <input id="${'ad-' + f}" ${raw(attrs)} value="${draft[f]}" data-field="${f}" />
            ${err(f)}
        </div>`;

    function form() {
        const d = draft;
        return html`<form id="ad-form" class="ac-card ac-card--pad form">
            <h3 class="ac-card__title">${d.id ? 'Edit Address' : 'Add New Address'}</h3>
            <div class="ac-field form__labels">
                <span class="ac-field__label" id="ad-label">Save address as</span>
                <div class="chips" role="radiogroup" aria-labelledby="ad-label">
                    ${LABELS.map((label) => html`<button type="button" class="chip" role="radio" aria-checked="${String(d.label === label)}" data-label="${label}">${svg(LABEL_ICONS[label])} ${label}</button>`)}
                </div>
            </div>
            <div class="ac-grid">
                ${input('name', 'Full name', 'type="text" autocomplete="name" placeholder="Who receives the delivery"')}
                ${input('phone', 'Mobile number', 'type="tel" inputmode="tel" autocomplete="tel" placeholder="10-digit mobile number"')}
                ${input('line1', 'Flat, house no., building', 'type="text" autocomplete="address-line1" placeholder="e.g. B-402, Shanti Residency"', true)}
                ${input('line2', 'Area, street, landmark', 'type="text" autocomplete="address-line2" placeholder="e.g. MG Road, near City Mall"', true)}
            </div>
            <div class="ac-grid ac-grid--3 form__row">
                ${input('pincode', 'Pincode', 'type="text" inputmode="numeric" autocomplete="postal-code" placeholder="6-digit pincode" maxlength="6"')}
                ${input('city', 'City', 'type="text" autocomplete="address-level2" placeholder="City"')}
                ${stateField(d)}
            </div>
            <label class="check"><input type="checkbox" ${on('checked', d.isDefault)} data-act="default" /> Make this my default address</label>
            <div class="ac-actions">
                <button type="submit" class="btn btn--primary btn--sm">${svg(ADDR_ICONS.check, '2.2')} ${d.id ? 'Update Address' : 'Save Address'}</button>
                <button type="button" class="btn btn--outline btn--sm" data-act="cancel">Cancel</button>
            </div>
        </form>`;
    }

    function draw() {
        const list = addresses.get();
        const editingId = draft?.id ?? '';
        patch(
            el,
            html`<header class="ac-head">
                    <div>
                        <h2 class="ac-head__title">${svg('M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21ZM12 12.3a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6Z', '1.8')} <span>Saved <em>Addresses</em></span></h2>
                        <p class="ac-head__sub">Manage your delivery addresses</p>
                    </div>
                    ${!draft && list.length ? html`<button type="button" class="btn btn--primary btn--sm" data-act="add">${svg(ADDR_ICONS.plus, '2.2')} Add New Address</button>` : ''}
                </header>
                ${draft ? form() : ''}
                ${list.length
                    ? html`<ul class="list">
                          ${list.map(
                              (a) => html`<li class="${classes('ac-card addr', a.isDefault && 'is-default', editingId === a.id && 'is-editing')}">
                                  <div class="addr__top">
                                      <span class="addr__label">${svg(LABEL_ICONS[a.label])} ${a.label}</span>
                                      ${a.isDefault ? html`<span class="addr__default">Default</span>` : ''}
                                  </div>
                                  <strong class="addr__name">${a.name}</strong>
                                  <p class="addr__text">${a.line1}, ${a.line2}<br />${a.city}, ${a.state} – ${a.pincode}</p>
                                  <p class="addr__phone">Mobile: ${a.phone}</p>
                                  <div class="addr__actions">
                                      <button type="button" class="addr__btn" data-edit="${a.id}">${svg(ADDR_ICONS.edit, '1.9')} Edit</button>
                                      <button type="button" class="addr__btn is-danger" data-remove="${a.id}">${svg(ADDR_ICONS.trash, '1.9')} Remove</button>
                                      ${!a.isDefault ? html`<button type="button" class="addr__btn addr__make" data-default="${a.id}">${svg(ADDR_ICONS.star, '1.9')} Set as default</button>` : ''}
                                  </div>
                              </li>`,
                          )}
                      </ul>`
                    : !draft
                      ? html`<div class="ac-card">
                            <div class="ac-empty">
                                <span class="ac-empty__icon" aria-hidden="true">${raw('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6 9 4ZM9 4v14M15 6v14" /></svg>')}</span>
                                <span class="ac-empty__dots" aria-hidden="true"><i></i><i></i><i></i></span>
                                <h3>No addresses saved yet</h3>
                                <p>Add your home, work, or other delivery addresses to speed up checkout.</p>
                                <button type="button" class="btn btn--primary btn--sm" data-act="add">${svg('M12 5v14M5 12h14', '2.2')} Add Your First Address</button>
                            </div>
                        </div>`
                      : ''}`,
        );
    }

    const focusForm = () =>
        setTimeout(() => {
            document.getElementById('ad-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            document.getElementById('ad-name')?.focus({ preventScroll: true });
        }, 40);

    function save() {
        const d = draft;
        const check = [
            ['name', nameError(d.name)],
            ['phone', phoneError(d.phone)],
            ['pincode', pincodeError(d.pincode)],
            ['line1', requiredError(d.line1, 'Flat, house or building', 3)],
            ['line2', requiredError(d.line2, 'Area or street', 3)],
            ['city', requiredError(d.city, 'City', 2)],
            ['state', d.state ? '' : 'Please choose a state'],
        ];
        errors = {};
        for (const [f, error] of check) if (error) errors[f] = error;
        draw();
        const first = check.find(([f]) => errors[f]);
        if (first) return document.getElementById(`ad-${first[0]}`)?.focus();
        const isNew = !d.id;
        const trimmed = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));
        draft = null;
        saveAddress({ ...trimmed, id: d.id || `a${Date.now().toString(36)}` });
        toast(isNew ? 'Address saved' : 'Address updated');
    }

    el.addEventListener('click', (event) => {
        const t = event.target;
        const act = t.closest('[data-act]')?.dataset['act'];
        const byId = (key) => addresses.get().find((a) => a.id === t.closest(`[data-${key}]`)?.dataset[key]);
        const opt = t.closest('[data-state]');
        if (act === 'state') {
            if (sd.open) closeStates(true);
            else openStates();
        } else if (opt) {
            pickState(opt.dataset['state']);
        } else if (act === 'add') {
            const me = profile.get();
            errors = {};
            sd.open = false;
            draft = { ...blank(), name: me?.name ?? '', phone: me?.phone ?? '', isDefault: !addresses.get().length };
            draw();
            focusForm();
        } else if (act === 'cancel') {
            draft = null;
            sd.open = false;
            draw();
        } else if (act === 'default') {
            draft = { ...draft, isDefault: !draft.isDefault };
            draw();
        } else if (t.closest('[data-label]')) {
            draft = { ...draft, label: t.closest('[data-label]').dataset['label'] };
            draw();
        } else if (byId('edit')) {
            errors = {};
            sd.open = false;
            draft = { ...byId('edit') };
            draw();
            focusForm();
        } else if (byId('remove')) {
            const a = byId('remove');
            if (draft?.id === a.id) draft = null;
            removeAddress(a.id);
            toast('Address removed');
        } else if (byId('default')) {
            const a = byId('default');
            setDefaultAddress(a.id);
            toast(`${a.label} is now your default address`);
        }
    });
    const typed = (event) => {
        const f = event.target.dataset?.['field'];
        if (!f || !draft) return;
        if (f === 'pincode') event.target.value = digits(event.target.value).slice(0, 6);
        draft = { ...draft, [f]: event.target.value };
        if (errors[f]) {
            errors = { ...errors, [f]: '' };
            clearError(event.target, 'ac-field', 'ac-err');
        }
    };
    el.addEventListener('input', (event) => {
        if (!event.target.matches?.('[data-state-search]')) return typed(event);
        sd.query = event.target.value;
        sd.active = 0;
        draw();
        document.getElementById('ad-states')?.scrollTo({ top: 0 });
    });

    // ── the State list box : keys, pointer, and shutting when the focus leaves it ──
    el.addEventListener('keydown', (event) => {
        const t = event.target;
        if (t.id === 'ad-state') {
            // on the closed button : the arrows open it, a typed letter opens it already searching
            if (sd.open) return;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                openStates();
            } else if (event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
                event.preventDefault();
                openStates(event.key);
            }
            return;
        }
        if (!t.matches?.('[data-state-search]')) return;
        const shown = filtered();
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (!shown.length) return;
            sd.active = Math.min(shown.length - 1, Math.max(0, sd.active + (event.key === 'ArrowDown' ? 1 : -1)));
            mark(true);
        } else if (event.key === 'Enter') {
            // (never submits the form)
            event.preventDefault();
            if (shown[sd.active]) pickState(shown[sd.active]);
        } else if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            closeStates(true);
        }
    });
    // a press on the list (its scroll bar too) keeps the focus in the search box
    el.addEventListener('mousedown', (event) => event.target.closest?.('.dd__list') && event.preventDefault());
    el.addEventListener('mouseover', (event) => {
        const opt = event.target.closest?.('[data-state]');
        if (!opt || Number(opt.dataset['i']) === sd.active) return;
        sd.active = Number(opt.dataset['i']);
        mark(false);
    });
    el.addEventListener('focusout', (event) => {
        const box = event.target.closest?.('[data-state-box]');
        if (box && sd.open && !box.contains(event.relatedTarget)) closeStates();
    });
    el.addEventListener('submit', (event) => {
        event.preventDefault();
        save();
    });
    addresses.watch(() => draw());
}
