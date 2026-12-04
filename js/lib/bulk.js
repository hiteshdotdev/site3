/**
 * Bulk-buy offers (lib/bulk.ts) : the backend's rule (littlenap/Pricing bulkOffer, bulkUnitPrice), so what the page and
 * the cart show is what the checkout charges. An offer : `{ minQty, kind: 'percent' | 'flat', value }`.
 */

/** a discount never takes a chair below this share of its price */
const FLOOR = 0.1;

/** The offer `qty` chairs reach : the one with the highest minimum the quantity reaches ; null without one. */
export function bulkOffer(offers, qty) {
    let best = null;
    for (const o of Array.isArray(offers) ? offers : []) {
        const minQty = Math.round(Number(o?.minQty));
        const value = Number(o?.value);
        if (!(minQty >= 2) || !(value > 0) || (o?.kind !== 'percent' && o?.kind !== 'flat') || qty < minQty) continue;
        if (!best || minQty > best.minQty) best = { minQty, kind: o.kind, value };
    }
    return best;
}

/** The price of one chair when `qty` are bought : the price less the offer it reaches, never below a tenth of it. */
export function bulkUnit(price, qty, offers) {
    const offer = bulkOffer(offers, qty);
    if (!offer || price <= 0) return price;
    const off = offer.kind === 'percent' ? Math.round((price * Math.min(offer.value, 100)) / 100) : Math.round(offer.value);
    return Math.max(price - off, Math.round(price * FLOOR));
}

/** `5% off` / `₹2,000 off` */
export const offerShort = (o) => (o.kind === 'percent' ? `${o.value}% off` : `₹${Math.round(o.value).toLocaleString('en-IN')} off`);

// ── Trade accounts (../../../../../PENDING_DECISIONS.md C12a) ──
// The server's copy is littlenap/Pricing (tradeUnitPrice, saleReaches) and the admin's is data/rules/pricing.ts:
// keep the three the same. The cart only previews ; the backend prices the order that is placed.

/** a franchise rate never takes a chair below this share of its listed price, as the bulk floor */
const TRADE_FLOOR = 0.1;

/**
 * what a franchise partner pays for one chair : their rate off the LISTED price, never below a tenth of it.
 * The listed price itself without a usable rate, which is what every other account pays.
 */
export function tradeUnit(listed, pct) {
    const n = Number(pct);
    if (listed <= 0 || !Number.isFinite(n) || n <= 0) return listed;
    const off = Math.round((listed * Math.min(n, 90)) / 100);
    return Math.max(listed - off, Math.round(listed * TRADE_FLOOR));
}

/** does a sale reach this account type ? retail always ; a trade type only where the team listed it */
export function saleReaches(audience, accountType) {
    if (accountType === 'customer' || !accountType) return true;
    return Array.isArray(audience) && audience.includes(accountType);
}
