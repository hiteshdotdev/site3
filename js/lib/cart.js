import { bulkOffer, bulkUnit, tradeUnit } from './bulk.js';
import { $$, file, signal, storage } from './dom.js';
import { track } from './analytics.js';
import { shopApi } from './shop-api.js';
import { profile } from './account.js';

/**
 * The cart, as in the mobile app (lib/features/cart/cart_controller.dart), kept on this device until the order is
 * placed. A line is a chair in one colour, seating and mechanism (the page's variant) ; its price shown comes from the
 * page's catalogue (lib/shop.ts). The backend prices the order again when it is placed (Place Order), and checks a
 * coupon code against the cart (Cart Quote) : the cart keeps the code and the discount it answered.
 * The orders list keeps the orders placed from this device for the pages that show them (order placed, invoice) ;
 * My Orders also reads the customer's orders from the backend (mergeOrders).
 */

/**
 * localStorage: the cart ({ lines, coupon, couponOff, couponKind }). A line is a chair ({ key, id, name, colour, seating,
 * mechanism, seats, power, optionIds, qty, image, est }) or a home theatre row ({ key, kind: 'setup', name, setup, qty,
 * image, est }) : `id`, the chair's product in the backend ; `image`, the path of a picture ; `est`, what the page
 * worked out for one, shown until the server answers (CUSTOMISATION_REBUILD_PLAN.md).
 */
const CART_KEY = 'lnCart';
/** localStorage: the orders placed on this device, newest first */
const ORDERS_KEY = 'lnOrders';

/** Settings → Delivery and Pricing, as the layout writes them (lib/data/site.ts shopRules) ; a value missing : ours */
const RULES = (() => {
    try {
        return JSON.parse(document.querySelector('script[data-ln-shop]')?.textContent || '{}') || {};
    } catch {
        return {};
    }
})();
const count = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback);

export const MAX_QTY = Math.max(1, Math.floor(count(RULES.maxQtyPerLine, 10)));
export const FREE_DELIVERY = count(RULES.freeDeliveryFrom, 15000);
export const DELIVERY_FEE = count(RULES.deliveryFee, 499);
const spanOf = (v, fallback) => (Array.isArray(v) && v.length === 2 && v.every((n) => Number.isFinite(n) && n > 0) && v[0] <= v[1] ? v : fallback);
const rangeOf = ([a, b], unit) => (a === b ? `${a} ${unit}` : `${a}–${b} ${unit}`);
/** how long an order takes from its confirmation (Settings → Delivery ; lib/data/site.ts deliveryEstimate says the same on the server) */
export const DELIVERY_ESTIMATE = `${rangeOf(spanOf(RULES.inStockDays, [5, 10]), 'days')} from confirmation (made to order: ${rangeOf(spanOf(RULES.madeToOrderWeeks, [3, 6]), 'weeks')})`;

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayOf = (iso) => {
    const d = new Date(iso);
    return iso && !Number.isNaN(d.getTime()) ? `${d.getDate()} ${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}` : '';
};
/** the delivery the team set on an order (Orders → its dates) : `3 Dec 2026`, with its set-up when on another day ; none : '' */
export function deliveryLine(o) {
    const on = dayOf(o?.deliveryDate);
    if (!on) return '';
    const setUp = dayOf(o?.installationDate);
    return setUp && setUp !== on ? `${on} · set up ${setUp}` : on;
}

/** the words beside a price the server worked out : with GST in it, or GST added at checkout (Settings → Pricing) */
export const GST_WORDS = RULES.pricesIncludeGst === false ? 'plus GST' : 'inclusive of GST';

/** Codes listed under the coupon box to tap : none, the codes are the backend's (the popup's one-time codes, the admin's offers). */
export const COUPONS = [];

/** The ways to pay the checkout offers : all of them online, in Razorpay's window (there is no pay at delivery). */
export const PAYMENTS = [
    { id: 'upi', label: 'UPI', text: 'Any UPI app' },
    { id: 'card', label: 'Credit / Debit Card', text: 'Visa, Mastercard, RuPay' },
    { id: 'emi', label: 'EMI', text: 'Easy monthly instalments' },
    { id: 'netbanking', label: 'Net Banking', text: 'All major banks' },
];

const clampQty = (n) => Math.min(MAX_QTY, Math.max(1, Math.round(Number(n)) || 1));
/**
 * What makes a line its own line. The customisation options are part of it: two of the same chair configured
 * differently are two lines, which is what a home theatre is (littlenap/Checkout.cleanItems keys them the same way).
 * Sorted, so the order the options were picked in does not split a line that is really the same.
 */
const keyOf = (name, colour, seating, mechanism, optionIds = [], seats = '', power = '') => [name, colour, seating, mechanism, [...optionIds].sort().join(','), seats ?? '', power ?? ''].join('|');
/** a home theatre row's key : the same row configured the same way is the same line (littlenap/Customisation setupKey) */
const setupKeyOf = (setup) =>
    'setup|' +
    JSON.stringify([
        setup.room?.seatWidthCm ?? null,
        setup.room?.armWidthCm ?? null,
        [...(setup.room?.optionIds ?? [])].sort(),
        setup.seats.map((x) => [x.productId, x.power ?? '', x.colour ?? '', [...(x.optionIds ?? [])].sort()]),
        setup.arms.map((a) => [...(a.optionIds ?? [])].sort()),
    ]);

/** a home theatre row as kept : known fields only, ids as text, n + 1 arms ; null when it has no seat */
function setupOf(v) {
    const seats = (Array.isArray(v?.seats) ? v.seats : [])
        .slice(0, 12)
        .map((x) => ({
            productId: typeof x?.productId === 'string' ? x.productId.slice(0, 80) : '',
            power: x?.power === 'manual' || x?.power === 'motorised' ? x.power : undefined,
            colour: typeof x?.colour === 'string' ? x.colour.slice(0, 60) : '',
            optionIds: optionsOf(x?.optionIds),
        }))
        .filter((x) => x.productId);
    if (!seats.length) return null;
    const arms = Array.from({ length: seats.length + 1 }, (_, i) => ({ optionIds: optionsOf(v?.arms?.[i]?.optionIds) }));
    const cm = (n) => (Number(n) > 0 ? Math.min(400, Math.round(Number(n))) : null);
    return { room: { seatWidthCm: cm(v?.room?.seatWidthCm), armWidthCm: cm(v?.room?.armWidthCm), optionIds: optionsOf(v?.room?.optionIds) }, seats, arms };
}

/** the option ids of a stored line: text, no duplicates, 40 at most */
const optionsOf = (v) => {
    if (!Array.isArray(v)) return [];
    const out = [];
    for (const o of v.slice(0, 80)) {
        const id = typeof o === 'string' ? o.trim().slice(0, 80) : '';
        if (id && !out.includes(id)) out.push(id);
        if (out.length >= 40) break;
    }
    return out;
};

function loadCart() {
    try {
        const saved = JSON.parse(storage.get('local', CART_KEY) ?? 'null');
        const lines = Array.isArray(saved?.lines)
            ? saved.lines
                  .filter((l) => l && typeof l.name === 'string')
                  .map((l) => {
                      const image = typeof l.image === 'string' && (/^assets\/[\w./-]+$/.test(l.image) || /^https:\/\/[^\s"'<>]+$/.test(l.image)) ? l.image : '';
                      const est = Math.max(0, Math.round(Number(l.est) || 0));
                      if (l.kind === 'setup') {
                          const setup = setupOf(l.setup);
                          return setup ? { key: setupKeyOf(setup), kind: 'setup', id: setup.seats[0].productId, name: l.name, setup, qty: Math.min(5, clampQty(l.qty)), image, est } : null;
                      }
                      const colour = typeof l.colour === 'string' ? l.colour : '';
                      const seating = typeof l.seating === 'string' ? l.seating : '';
                      const mechanism = typeof l.mechanism === 'string' ? l.mechanism : '';
                      const id = typeof l.id === 'string' ? l.id.slice(0, 80) : '';
                      const optionIds = optionsOf(l.optionIds);
                      const seats = Number(l.seats) >= 1 && Number(l.seats) <= 12 ? Math.round(Number(l.seats)) : null;
                      const power = l.power === 'manual' || l.power === 'motorised' ? l.power : null;
                      return { key: keyOf(l.name, colour, seating, mechanism, optionIds, seats, power), id, name: l.name, colour, seating, mechanism, seats, power, optionIds, qty: clampQty(l.qty), image, est };
                  })
                  .filter(Boolean)
            : [];
        const coupon = typeof saved?.coupon === 'string' ? saved.coupon : null;
        return {
            lines,
            coupon,
            couponOff: coupon ? Math.max(0, Number(saved?.couponOff) || 0) : 0,
            couponKind: coupon && typeof saved?.couponKind === 'string' ? saved.couponKind : '',
        };
    } catch {
        return { lines: [], coupon: null, couponOff: 0, couponKind: '' };
    }
}

function loadOrders() {
    try {
        const saved = JSON.parse(storage.get('local', ORDERS_KEY) ?? '[]');
        return Array.isArray(saved) ? saved.filter((o) => o && typeof o.ref === 'string') : [];
    } catch {
        return [];
    }
}

export const cart = signal(loadCart());
export const orders = signal(loadOrders());

function storeCart(next) {
    cart.set(next);
    storage.set('local', CART_KEY, JSON.stringify(next));
}

/**
 * The cart's lines as the backend reads them (pages/api/shop/[action].ts) : each chair by its id (a line of an older
 * cart, by its name) with its seating, mechanism and option ids ; a home theatre row as the row itself.
 */
export const linesOf = (c) =>
    c.lines.map((l) =>
        l.kind === 'setup'
            ? { setup: l.setup, name: l.name, qty: l.qty }
            : {
                  id: l.id || undefined,
                  name: l.name,
                  colour: l.colour,
                  seating: l.seating,
                  mechanism: l.mechanism,
                  seats: l.seats ?? undefined,
                  power: l.power ?? undefined,
                  optionIds: l.optionIds?.length ? l.optionIds : undefined,
                  qty: l.qty,
              },
    );

/**
 * The server's price of the cart as it is now (Cart Quote) : `hash` says which cart it priced, so a figure for an older
 * cart is never shown against a newer one. The cart page and the checkout show these figures once they are in ; until
 * then, the page's own (`est`, or the card's price), marked as being checked.
 */
export const serverQuote = signal(null);
const hashOf = (c) => JSON.stringify([linesOf(c), c.coupon ?? null, profile.get()?.tradePct ?? null]);

let requoting = 0;
let requoteTimer = 0;
/** After any change the backend prices the cart again (its options, its rows, its coupon) ; a code it refuses goes. */
function requote() {
    clearTimeout(requoteTimer);
    requoteTimer = setTimeout(() => {
        const c = cart.get();
        if (!c.lines.length) return serverQuote.set(null);
        const hash = hashOf(c);
        if (serverQuote.get()?.hash === hash) return;
        const ticket = ++requoting;
        shopApi('quote', { lines: linesOf(c), couponCode: c.coupon || undefined })
            .then((q) => {
                if (ticket !== requoting) return;
                const now = cart.get();
                if (c.coupon && now.coupon === c.coupon) {
                    if (q?.coupon?.ok) {
                        if (now.couponOff !== q.coupon.discount || now.couponKind !== (q.coupon.kind ?? '')) storeCart({ ...now, couponOff: q.coupon.discount, couponKind: q.coupon.kind ?? '' });
                    } else storeCart({ ...now, coupon: null, couponOff: 0, couponKind: '' });
                }
                // (a coupon that went changes the cart : that change asks again)
                if (hashOf(cart.get()) === hash) serverQuote.set({ hash, q });
            })
            .catch(() => {
                if (ticket === requoting) serverQuote.set({ hash, q: null, failed: true });
            });
    }, 250);
}
/** asks the server about the cart as it is now (the cart page and the checkout call it when they open) */
export const checkCart = () => requote();
profile.watch(() => requote());

/** The number of chairs in the cart (each line's quantity). */
export const cartCount = (c = cart.get()) => c.lines.reduce((n, l) => n + l.qty, 0);

/**
 * Adds `qty` of a chair in a colour, seating, mechanism and options (`image` : that colour's picture ; `est` : what the
 * page worked out for one, shown until the server answers) ; the same choice again adds to its line.
 */
export function addToCart({ id = '', name, colour = '', seating = '', mechanism = '', image = '', optionIds = [], seats = null, power = null, est = 0 }, qty = 1) {
    const options = optionsOf(optionIds);
    const key = keyOf(name, colour, seating, mechanism, options, seats, power);
    const c = cart.get();
    const at = c.lines.findIndex((l) => l.key === key);
    const lines =
        at < 0
            ? [...c.lines, { key, id, name, colour, seating, mechanism, seats, power, optionIds: options, qty: clampQty(qty), image, est: Math.round(Number(est) || 0) }]
            : c.lines.map((l, i) => (i === at ? { ...l, id: l.id || id, qty: clampQty(l.qty + qty) } : l));
    storeCart({ ...c, lines });
    requote();
    if (id) track('add_to_cart', id);
}

/**
 * Adds a home theatre row as ONE line (CUSTOMISATION_REBUILD_PLAN.md) : the server prices the row as a row (a shared
 * arm charged once) and places it as one order line per seat. The same row again is one more of it.
 */
export function addSetup({ setup, name, image = '', est = 0 }, qty = 1) {
    const clean = setupOf(setup);
    if (!clean) return;
    const key = setupKeyOf(clean);
    const c = cart.get();
    const at = c.lines.findIndex((l) => l.key === key);
    const lines =
        at < 0
            ? [...c.lines, { key, kind: 'setup', id: clean.seats[0].productId, name, setup: clean, qty: Math.min(5, clampQty(qty)), image, est: Math.round(Number(est) || 0) }]
            : c.lines.map((l, i) => (i === at ? { ...l, qty: Math.min(5, clampQty(l.qty + qty)) } : l));
    storeCart({ ...c, lines });
    requote();
    track('add_to_cart', clean.seats[0].productId);
}

export function setQty(key, qty) {
    const c = cart.get();
    storeCart({ ...c, lines: c.lines.map((l) => (l.key === key ? { ...l, qty: l.kind === 'setup' ? Math.min(5, clampQty(qty)) : clampQty(qty) } : l)) });
    requote();
}

/** Takes a line out ; gives it back with where it was, for Undo. */
export function removeLine(key) {
    const c = cart.get();
    const at = c.lines.findIndex((l) => l.key === key);
    if (at < 0) return null;
    storeCart({ ...c, lines: c.lines.filter((l) => l.key !== key) });
    requote();
    return { line: c.lines[at], at };
}

export function restoreLine({ line, at }) {
    const c = cart.get();
    if (c.lines.some((l) => l.key === line.key)) return;
    const lines = [...c.lines];
    lines.splice(Math.min(at, lines.length), 0, line);
    storeCart({ ...c, lines });
    requote();
}

export function clearCart() {
    storeCart({ lines: [], coupon: null, couponOff: 0, couponKind: '' });
}

/** A code the backend accepted, with the discount it worked out (no code : the cart's coupon goes). */
export const setCoupon = (code, off = 0, kind = '') => storeCart({ ...cart.get(), coupon: code || null, couponOff: code ? off : 0, couponKind: code ? kind : '' });

// ── prices ──

/** `₹24,999` → 24999 */
export const rupees = (text) => Number(String(text ?? '').replace(/[^\d]/g, '')) || 0;
/** 24999 → `₹24,999` */
export const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');

/**
 * The cart priced : its lines (with their chair), the MRP, the discount on it, the bulk-buy offers, the coupon, the
 * delivery and the total.
 *
 * Once the server answered for this very cart (serverQuote), every figure is the server's : each line's price with
 * its options, a home theatre row as its seats, and the totals Place Order charges ; a line the server refused says
 * why (`problem`) and blocks the checkout. Until then, the page's own figure for each line (`est`, else the card's
 * price) and `checked: false`.
 */
export function priceCart(catalog, c = cart.get()) {
    const sq = serverQuote.get();
    const q = sq && sq.q && sq.hash === hashOf(c) ? sq.q : null;
    return q ? fromServer(catalog, c, q) : estimate(catalog, c, !!(sq?.failed && sq.hash === hashOf(c)));
}

const itemOf = (catalog, l) => catalog.find((p) => (l.id && p.id === l.id) || p.name === l.name);
const imgOf = (catalog, l, item) => (l.image ? file(l.image) : (item?.image ?? ''));

/** the page's own figures, while the server is asked (or when it can't be reached) */
function estimate(catalog, c, failed) {
    // An approved franchise partner's rate replaces the bulk-buy offer (and, in the backend, the coupon): the
    // backend decides the rate, and this preview follows it (C12a). Null for everyone else.
    const tradePct = profile.get()?.tradePct ?? null;
    const countOf = new Map();
    for (const l of c.lines) if (l.kind !== 'setup') countOf.set(l.name, (countOf.get(l.name) ?? 0) + l.qty);
    const lines = c.lines
        .map((l) => {
            const item = itemOf(catalog, l);
            if (l.kind === 'setup') {
                const unit = l.est || 0;
                return { ...l, item, img: imgOf(catalog, l, item), base: unit, unit, bulk: null, unitMrp: unit, total: unit * l.qty, options: [], seats: [], checked: false };
            }
            if (!item) return null;
            const card = rupees(item.price);
            // (a configured chair : what its page worked out, options included)
            const base = l.est || card;
            const count = countOf.get(l.name) ?? l.qty;
            const unit = l.est ? base : tradePct ? tradeUnit(base, tradePct) : bulkUnit(base, count, item.bulk);
            const bulk = !l.est && !tradePct && unit < base ? bulkOffer(item.bulk, count) : null;
            const unitMrp = Math.max(rupees(item.mrp) + (l.est ? l.est - card : 0), base);
            return { ...l, item, img: imgOf(catalog, l, item), base, unit, bulk, unitMrp, total: unit * l.qty, options: [], checked: false };
        })
        .filter(Boolean);
    const count = lines.reduce((n, l) => n + l.qty, 0);
    const subtotal = lines.reduce((n, l) => n + l.total, 0);
    const mrp = lines.reduce((n, l) => n + l.unitMrp * l.qty, 0);
    const bulkOff = lines.reduce((n, l) => n + (l.base - l.unit) * l.qty, 0);
    const coupon = c.coupon && lines.length ? { code: c.coupon, kind: c.couponKind } : null;
    const off = coupon ? Math.min(c.couponOff ?? 0, subtotal) : 0;
    const delivery = !lines.length || subtotal >= FREE_DELIVERY || coupon?.kind === 'free_delivery' ? 0 : DELIVERY_FEE;
    return { lines, count, subtotal, mrp, saved: mrp - subtotal, bulkOff, tradePct, tradeOff: tradePct ? bulkOff : 0, coupon, couponOff: off, delivery, total: subtotal - off + delivery, checked: false, failed, problems: [] };
}

/** the server's figures for the cart, line by line (a row's seats gathered under its line) */
/**
 * What the bulk-buy offer took off a chair line the server priced : the chair's price before the offer is the one
 * that `bulkUnit` brings down to the server's `chairPrice` (the same rule), times the quantity. 0 without an offer.
 */
function bulkShare(line, item, qty) {
    const offer = bulkOffer(item?.bulk, qty);
    const charged = Number(line?.chairPrice) || 0;
    if (!offer || charged <= 0) return 0;
    const guess = offer.kind === 'percent' ? Math.round(charged / (1 - Math.min(offer.value, 99) / 100)) : charged + Math.round(offer.value);
    for (let pre = guess - 2; pre <= guess + 2; pre++) if (bulkUnit(pre, qty, item.bulk) === charged) return (pre - charged) * (Number(line.quantity) || 1);
    return 0;
}

function fromServer(catalog, c, q) {
    const unavailable = [...(q.unavailable ?? [])];
    const needs = [...(q.needsChoice ?? [])];
    const chairs = (q.lines ?? []).map((l, i) => ({ l, i })).filter((x) => !x.l.setup);
    const rows = new Map();
    for (const l of q.lines ?? []) if (l.setup) rows.set(l.setup.id, [...(rows.get(l.setup.id) ?? []), l]);
    const used = new Set();
    const take = (list, test) => {
        const at = list.findIndex(test);
        return at < 0 ? null : list.splice(at, 1)[0];
    };
    let setupNo = 0;
    const problems = [];
    const lines = c.lines.map((l) => {
        const item = itemOf(catalog, l);
        const img = imgOf(catalog, l, item);
        if (l.kind === 'setup') {
            setupNo++;
            const seats = (rows.get(`HT${setupNo}`) ?? []).sort((a, b) => a.setup.seat - b.setup.seat);
            if (!seats.length) {
                const why = take(unavailable, (u) => /^Home theatre/.test(u.name)) ?? take(needs, (u) => /^Home theatre/.test(u.name));
                const problem = why?.reason ?? 'This row could not be priced. Open it in the builder again.';
                problems.push({ key: l.key, problem });
                return { ...l, item, img, unit: l.est || 0, unitMrp: l.est || 0, total: (l.est || 0) * l.qty, options: [], seats: [], problem, checked: true };
            }
            const unit = seats.reduce((n, s) => n + s.unitPrice, 0);
            const unitMrp = seats.reduce((n, s) => n + s.unitMrp, 0);
            return { ...l, item, img, unit, unitMrp, total: unit * l.qty, options: [], seats, checked: true };
        }
        const why = take(unavailable, (u) => u.productId === l.id) ?? take(needs, (u) => u.productId === l.id);
        if (why) {
            problems.push({ key: l.key, problem: why.reason });
            return { ...l, item, img, unit: l.est || rupees(item?.price), unitMrp: 0, total: 0, options: [], problem: why.reason, checked: true };
        }
        const match = chairs.find((x) => !used.has(x.i) && x.l.productId === l.id);
        if (!match) return { ...l, item, img, unit: 0, unitMrp: 0, total: 0, options: [], checked: true, merged: true };
        used.add(match.i);
        const s = match.l;
        return { ...l, item, img, unit: s.unitPrice, unitMrp: s.unitMrp, total: s.unitPrice * s.quantity, qty: s.quantity, options: s.options ?? [], server: s, checked: true };
    });
    const t = q.totals ?? {};
    const coupon = q.coupon?.ok ? { code: q.coupon.code, kind: q.coupon.kind ?? '' } : null;
    const shown = lines.filter((l) => !l.merged);
    // the bulk-buy offers' share of the saving, as the page works it out by the same rule (lib/bulk.js, the server's
    // Pricing.bulkUnitPrice) : its own "Bulk-buy offer" row in Price details, not folded into the discount on the MRP
    // (website test sheet W-049). Never more than the server's saving, none for a franchise price.
    const qtyOf = new Map();
    for (const { l } of chairs) qtyOf.set(l.productId, (qtyOf.get(l.productId) ?? 0) + l.quantity);
    const bulkOff = q.tradePct ? 0 : Math.max(0, Math.min(chairs.reduce((n, { l }) => n + bulkShare(l, itemOf(catalog, { id: l.productId, name: l.name }), qtyOf.get(l.productId) ?? l.quantity), 0), t.productSavings ?? 0));
    return {
        lines: shown,
        count: shown.reduce((n, l) => n + l.qty, 0),
        subtotal: t.subtotal ?? 0,
        mrp: t.mrp ?? 0,
        saved: t.productSavings ?? 0,
        bulkOff,
        tradePct: q.tradePct ?? null,
        tradeOff: 0,
        coupon,
        couponOff: t.coupon ?? 0,
        delivery: t.delivery ?? 0,
        total: t.total ?? 0,
        checked: true,
        problems,
    };
}

/**
 * Gives the lines of an older cart (kept before the chairs had ids) the id of their chair, found once by its name in
 * the cart page's catalogue ; a line whose chair has another name now keeps its id.
 */
export function adoptIds(catalog) {
    const c = cart.get();
    let changed = false;
    const lines = c.lines.map((l) => {
        if (l.id) return l;
        const item = catalog.find((p) => p.name === l.name);
        if (!item?.id) return l;
        changed = true;
        return { ...l, id: item.id };
    });
    if (changed) storeCart({ ...c, lines });
}

/** Asks the backend about a code for this cart : '' when it is applied, else what is wrong. */
export async function applyCoupon(code) {
    const c = cart.get();
    if (!code) return 'Enter a code';
    try {
        const q = await shopApi('quote', { lines: linesOf(c), couponCode: code });
        if (!q?.coupon?.ok) return q?.coupon?.message || 'That code isn’t valid.';
        setCoupon(q.coupon.code, q.coupon.discount, q.coupon.kind ?? '');
        return '';
    } catch (error) {
        return error.message;
    }
}

// ── orders ──

/** Keeps an order the backend took (its number, its prices) for this device's pages, and empties the cart. */
export function placeOrder(order) {
    storeOrders([order, ...orders.get().filter((o) => o.ref !== order.ref)]);
    clearCart();
}

/**
 * An order paid online is placed only once Razorpay takes the money (the backend keeps it aside until then): the
 * checkout holds this device's copy here (this tab only) while Razorpay's page has the customer, and the cart stays.
 * The order placed page adopts it once the payment went through (adoptHeldOrder); an unpaid end leaves no order.
 */
const HELD_KEY = 'ln-held-order';
export function holdOrder(order) {
    storage.set('session', HELD_KEY, JSON.stringify(order));
}
export function dropHeldOrder() {
    storage.remove('session', HELD_KEY);
}
/** The held order `ref`, paid now (or being confirmed): it joins the device's orders and the cart empties. */
export function adoptHeldOrder(ref) {
    let held = null;
    try {
        held = JSON.parse(storage.get('session', HELD_KEY) ?? 'null');
    } catch {
        held = null;
    }
    if (!held || held.ref !== ref) return false;
    dropHeldOrder();
    placeOrder(held);
    return true;
}

function storeOrders(list) {
    orders.set(list);
    storage.set('local', ORDERS_KEY, JSON.stringify(list));
}

/** the backend's statuses → the words of My Orders and Track Your Order */
export const STATUS_OF = {
    placed: 'Processing',
    confirmed: 'Confirmed',
    in_production: 'In Production',
    ready_to_dispatch: 'In Production',
    shipped: 'Shipped',
    out_for_delivery: 'Out for Delivery',
    delivered: 'Delivered',
    installed: 'Delivered',
    cancelled: 'Cancelled',
    returned: 'Returned',
};

const PAYMENT_LABEL = { upi: 'UPI', card: 'Credit / Debit Card', emi: 'EMI', net_banking: 'Net Banking' };

/** where an order's payment stands (the backend's payment.status), in the words of My Orders */
export const PAY_STATUS = { pending: 'Not Paid Yet', paid: 'Paid', failed: 'Payment Failed', refunded: 'Refunded', partially_refunded: 'Part Refunded' };

/** "UPI · Paid" : the way to pay and where it stands */
export const paymentText = (o) => [o.payment, PAY_STATUS[o.paymentStatus] ?? ''].filter(Boolean).join(' · ');

/** the backend's payment of an order as this device keeps it : its way, where it stands, and whether it can be paid online now */
const paymentOf = (o, mine = {}) => ({
    paymentMethod: o.payment?.method || mine.paymentMethod || '',
    paymentStatus: o.payment?.status || mine.paymentStatus || '',
    // (My Orders says it ; the order placed page's copy of the order doesn't : the last word stays)
    payable: typeof o.payment?.payable === 'boolean' ? o.payment.payable : mine.payable,
});

/** the GST in an order's total, as the backend worked it out (the invoice shows it : website test sheet W-063) */
const taxOf = (o, mine = {}) => {
    const t = o.totals ?? {};
    return typeof t.taxable === 'number' ? { tax: { taxable: t.taxable, cgst: t.cgst ?? 0, sgst: t.sgst ?? 0, igst: t.igst ?? 0 } } : mine.tax ? { tax: mine.tax } : {};
};

/**
 * The customer's orders of the backend (My Orders : every device, and the ones the team placed for them) merged into
 * this device's list : an order kept here takes the backend's status, an order of another device is added.
 */
export function mergeOrders(serverOrders) {
    const here = new Map(orders.get().map((o) => [o.ref, o]));
    const merged = serverOrders.map((o) => {
        const mine = here.get(o.id);
        here.delete(o.id);
        const status = STATUS_OF[o.status] ?? 'Processing';
        // (the dates the team set : Orders → Delivery date, Installation date)
        const dates = { deliveryDate: o.deliveryDate ?? null, installationDate: o.installationDate ?? null };
        if (mine) return { ...mine, status, ...paymentOf(o, mine), ...taxOf(o, mine), ...dates };
        const a = o.address ?? {};
        return {
            ref: o.id,
            at: Date.parse(o.placedAt) || Date.now(),
            status,
            ...paymentOf(o),
            ...taxOf(o),
            ...dates,
            lines: (o.lines ?? []).map((l) => ({
                name: l.name,
                colour: l.colour ?? '',
                seating: l.seats > 1 ? `${l.seats}-seater` : '',
                mechanism: l.power === 'manual' ? 'Manual' : l.power === 'motorised' ? 'Motorised' : '',
                options: (l.options ?? []).map((x) => ({ groupName: x.groupName, name: x.name, included: !!x.included, amount: x.amount ?? 0 })),
                setup: l.setup ? { id: l.setup.id, seat: l.setup.seat, seats: l.setup.seats } : null,
                qty: l.quantity,
                unit: l.unitPrice,
                total: l.unitPrice * l.quantity,
                // (a picture of the website's own files, or of the file storage : an https address)
                image: /^assets\/[\w./-]+$/.test(l.image ?? '') || /^https:\/\/[^\s"'<>]+$/.test(l.image ?? '') ? l.image : '',
                page: '',
            })),
            address: { name: a.name ?? '', phone: a.phone ?? '', label: a.label ?? '', line: [a.line1, a.line2, a.city, a.state].filter(Boolean).join(', ') + (a.pincode ? ` – ${a.pincode}` : '') },
            // the business a trade order was bought for, as the backend froze it when the order was placed : the
            // invoice shows its GSTIN, which a franchise partner needs for the input credit (C12a)
            business: o.customer?.business?.name ? { name: o.customer.business.name, gstin: o.customer.business.gstin ?? '', ratePct: o.customer.business.ratePct ?? 0 } : null,
            payment: PAYMENT_LABEL[o.payment?.method] ?? '',
            count: (o.lines ?? []).reduce((n, l) => n + l.quantity, 0),
            mrp: o.totals?.mrp ?? 0,
            saved: o.totals?.productSavings ?? 0,
            coupon: o.couponCode ?? '',
            couponOff: o.totals?.coupon ?? 0,
            delivery: o.totals?.delivery ?? 0,
            total: o.totals?.total ?? 0,
        };
    });
    // orders of this device the backend does not list (kept before the backend, or of another account) stay last
    storeOrders([...merged, ...here.values()].sort((x, y) => y.at - x.at));
}

/** Reads the signed-in customer's orders from the backend into the list (quietly: the device's list stays on failure). */
export function syncOrders() {
    return shopApi('orders')
        .then((out) => mergeOrders(out?.orders ?? []))
        .catch(() => undefined);
}

/** The cart count of the header (`[data-cart-count]`) and the cart links' names (`[data-cart-link]`). */
export function bindCart(root = document) {
    cart.watch((c) => {
        const count = cartCount(c);
        for (const badge of $$('[data-cart-count]', root)) {
            badge.hidden = !count;
            badge.textContent = String(count);
        }
        for (const link of $$('[data-cart-link]', root)) link.setAttribute('aria-label', 'Cart' + (count ? `, ${count} ${count === 1 ? 'item' : 'items'}` : ''));
    });
}
