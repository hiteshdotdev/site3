import { inr, orders } from '../lib/cart.js';
import { link } from '../lib/dom.js';
import { toast } from '../lib/toast.js';
import { html, icon, patch } from '../lib/view.js';
import { choices, ICONS } from './cart.js';
import { serverOrder, when } from './order-placed.js';

const PRINT_ICON = 'M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7Z';
const DOWNLOAD_ICON = 'M12 4v11m-5-5 5 5 5-5M5 20h14';
const BACK_ICON = 'm15 18-6-6 6-6';
const INFO_ICON = 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 16v-4M12 8h.01';

// ── an amount in words, the Indian way : lakh and crore ──

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const upTo99 = (n) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : ''));
const upTo999 = (n) => [Math.floor(n / 100) ? ONES[Math.floor(n / 100)] + ' Hundred' : '', n % 100 ? upTo99(n % 100) : ''].filter(Boolean).join(' ');

function words(n) {
    const crore = Math.floor(n / 1e7);
    const parts = [
        crore ? words(crore) + ' Crore' : '',
        Math.floor(n / 1e5) % 100 ? upTo99(Math.floor(n / 1e5) % 100) + ' Lakh' : '',
        Math.floor(n / 1000) % 100 ? upTo99(Math.floor(n / 1000) % 100) + ' Thousand' : '',
        n % 1000 ? upTo999(n % 1000) : '',
    ];
    return parts.filter(Boolean).join(' ');
}

/** 74997 → `Rupees Seventy-Four Thousand Nine Hundred Ninety-Seven Only` */
export const inWords = (amount) => {
    const n = Math.round(amount);
    return `Rupees ${n ? words(n) : 'Zero'} Only`;
};

/** where the order's payment stands, under the way it was paid (the backend's payment.status : website test sheet W-063) */
const PAY_LINE = {
    paid: 'Paid online, thank you',
    refunded: 'Refunded',
    partially_refunded: 'Paid online, part refunded',
    failed: 'Payment failed : pay again from My Orders',
    pending: 'To be paid when the order is confirmed',
};

/** the GST in the total : CGST and SGST in the seller's state, IGST outside it */
const gstRows = (t) =>
    html`<div class="paper__gst"><dt>Taxable value</dt><dd>${inr(t.taxable)}</dd></div>
        ${t.igst ? html`<div class="paper__gst"><dt>IGST (included)</dt><dd>${inr(t.igst)}</dd></div>` : ''}
        ${t.cgst ? html`<div class="paper__gst"><dt>CGST (included)</dt><dd>${inr(t.cgst)}</dd></div>` : ''}
        ${t.sgst ? html`<div class="paper__gst"><dt>SGST (included)</dt><dd>${inr(t.sgst)}</dd></div>` : ''}`;

/**
 * An order's invoice (pages/invoice.tsx) : the toolbar (back, Download PDF, Print), then the paper — who sells, who
 * buys, the chairs, the totals, the amount in words and what the invoice is. `?ref=` names the order among the ones
 * kept on this device. Printing shows the paper alone (shop.css, `@media print`).
 */
export default function invoice(el) {
    const ref = new URLSearchParams(location.search).get('ref') ?? '';
    const phone = el.dataset['phone'] ?? '';
    const phoneHref = el.dataset['phoneHref'] ?? '';
    const logo = el.dataset['logo'] ?? '';
    serverOrder(el);
    let seller = { name: 'Little Nap Recliners', lines: [], phone, site: '' };
    try {
        seller = { ...seller, ...JSON.parse(el.dataset['invoice'] ?? '{}') };
    } catch {
        // (the page's own data : it is always JSON)
    }

    orders.watch((list) => {
        const o = list.find((x) => x.ref === ref);
        if (!o) {
            patch(
                el,
                html`<div class="shop-card shop-empty">
                    <span class="shop-empty__icon" aria-hidden="true">${icon('M6 3h8l4 4v14H6ZM14 3v4h4M9 12h6M9 16h6M9 8h2', '1.6')}</span>
                    <h2>We Couldn’t Find That Invoice</h2>
                    <p>Invoices are kept with their orders, on the device the order was placed on. See the orders placed here in My Orders.</p>
                    <div class="shop-empty__actions">
                        <a class="btn btn--primary btn--sm" href="${link('/account/orders')}">My Orders</a>
                        <a class="btn btn--outline btn--sm" href="${link('/track-order')}">Track an Order</a>
                    </div>
                </div>`,
            );
            return;
        }
        patch(el, view(o));
    });

    function view(o) {
        const lines = Array.isArray(o.lines) ? o.lines : [];
        const subtotal = lines.reduce((n, l) => n + (Number(l.total) || 0), 0);
        const couponOff = Number(o.couponOff) || 0;
        const delivery = Number(o.delivery) || 0;
        const saved = (Number(o.saved) || 0) + couponOff;
        return html`<div class="invoice">
            <div class="invoice__bar">
                <a class="invoice__back" href="${link('/account/orders')}">${icon(BACK_ICON, '2')} My Orders</a>
                <div class="invoice__tools">
                    <button type="button" class="btn btn--outline btn--sm" data-print>${icon(PRINT_ICON)} Print</button>
                    <button type="button" class="btn btn--primary btn--sm" data-print="pdf">${icon(DOWNLOAD_ICON, '2')} Download PDF</button>
                </div>
            </div>

            <article class="paper" aria-label="${'Invoice for order ' + o.ref}">
                <header class="paper__head">
                    <div class="paper__seller">
                        ${logo ? html`<img src="${logo}" alt="Little Nap Recliners" width="790" height="481" />` : ''}
                        <strong>${seller.name}</strong>
                        ${seller.lines.map((line) => html`<span>${line}</span>`)}
                        ${seller.gstin ? html`<span>GSTIN ${seller.gstin}</span>` : ''}
                        <span>${seller.phone}${seller.site ? ' · ' + seller.site : ''}</span>
                    </div>
                    <div class="paper__title">
                        <h2>Proforma Invoice</h2>
                        <dl class="paper__meta">
                            <div><dt>Invoice no.</dt><dd>PI-${o.ref}</dd></div>
                            <div><dt>Date</dt><dd>${when(o.at)}</dd></div>
                            <div><dt>Order</dt><dd>${o.ref}</dd></div>
                            <div><dt>Status</dt><dd>${o.status}</dd></div>
                        </dl>
                    </div>
                </header>

                <div class="paper__parties">
                    <section>
                        <h3>Bill &amp; Ship To</h3>
                        <strong>${o.business?.name || o.address?.name}</strong>
                        ${o.business?.name ? html`<span>${o.address?.name}</span>` : ''}
                        <span>${o.address?.line}</span>
                        <span>${o.address?.phone}</span>
                        ${o.business?.gstin ? html`<span>GSTIN ${o.business.gstin}</span>` : ''}
                        ${o.business?.ratePct ? html`<span>Franchise pricing ${o.business.ratePct}%</span>` : ''}
                    </section>
                    <section>
                        <h3>Payment</h3>
                        <strong>${o.payment}</strong>
                        <span>${PAY_LINE[o.paymentStatus] ?? PAY_LINE.pending}</span>
                    </section>
                </div>

                <div class="paper__scroll">
                    <table class="paper__table">
                        <thead>
                            <tr>
                                <th scope="col">#</th>
                                <th scope="col">Item</th>
                                <th scope="col" class="num">Qty</th>
                                <th scope="col" class="num">Unit price</th>
                                <th scope="col" class="num">Amount</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${lines.map(
                                (l, i) => html`<tr>
                                    <td>${i + 1}</td>
                                    <td><strong>${l.name}</strong>${choices(l) ? html`<small>${choices(l)}</small>` : ''}</td>
                                    <td class="num">${l.qty}</td>
                                    <td class="num">${inr(Number(l.unit) || (Number(l.total) || 0) / (Number(l.qty) || 1))}</td>
                                    <td class="num">${inr(l.total)}</td>
                                </tr>`,
                            )}
                        </tbody>
                    </table>
                </div>

                <div class="paper__sums">
                    <dl>
                        <div><dt>Subtotal</dt><dd>${inr(subtotal)}</dd></div>
                        ${couponOff ? html`<div><dt>Coupon${o.coupon ? ` (${o.coupon})` : ''}</dt><dd>−${inr(couponOff)}</dd></div>` : ''}
                        <div><dt>Delivery</dt><dd>${delivery ? inr(delivery) : 'Free'}</dd></div>
                        <div class="paper__total"><dt>Total</dt><dd>${inr(o.total)}</dd></div>
                        ${o.tax ? gstRows(o.tax) : ''}
                    </dl>
                    <p class="paper__words">${inWords(o.total)}</p>
                    ${saved > 0 ? html`<p class="paper__saved">${icon(ICONS.tick, '2.2')} You saved ${inr(saved)} on this order</p>` : ''}
                </div>

                <p class="paper__note">
                    ${icon(INFO_ICON, '2')}
                    <span>
                        <strong>Prices include GST.</strong> This is a proforma invoice of order ${o.ref}. The GST tax invoice comes with
                        your recliner, once the order is confirmed and paid. Questions? Call <a href="${phoneHref}">${phone}</a> and quote ${o.ref}.
                    </span>
                </p>

                <footer class="paper__foot">Thank you for choosing Little Nap. This is a computer-generated document and needs no signature.</footer>
            </article>
        </div>`;
    }

    el.addEventListener('click', (event) => {
        const button = event.target.closest('[data-print]');
        if (!button) return;
        if (button.dataset['print'] === 'pdf') toast('Choose “Save as PDF” as the printer to download it');
        // (the PDF is named after the page's title)
        const title = document.title;
        document.title = `Little-Nap-Invoice-${ref}`;
        addEventListener('afterprint', () => (document.title = title), { once: true });
        // (a moment for the toast to show before the print window opens)
        setTimeout(() => print(), button.dataset['print'] === 'pdf' ? 350 : 0);
    });
}
