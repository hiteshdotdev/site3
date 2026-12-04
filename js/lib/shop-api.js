import { emit } from './marketing.js';
import { features } from './features.js';
import { toast } from './toast.js';

/**
 * The website's backend : `POST /api/shop/<action>` (pages/api/shop/[action].ts) with the visitor's CSRF token.
 * Answers what the backend answered, or throws an Error with its message, the HTTP status on `status`
 * (0 when the server could not be reached).
 */
export async function shopApi(action, body = {}) {
    const ssr = window.__AM_SSR__ ?? {};
    // (a form the captcha checks gets a fresh token : see the captcha section below)
    const captcha = await captchaHeader(action, body);
    let res;
    try {
        res = await fetch(`${ssr.base ?? ''}/api/shop/${action}`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json', accept: 'application/json', 'x-csrf-token': ssr.csrf ?? '', ...captcha },
            body: JSON.stringify(body),
        });
    } catch {
        throw Object.assign(new Error('We can’t reach Little Nap right now. Check your connection and try again.'), { status: 0 });
    }
    let data = null;
    try {
        data = await res.json();
    } catch {
        // an empty answer
    }
    if (!res.ok) throw Object.assign(new Error(data?.message || 'Something went wrong. Please try again.'), { status: res.status });
    noteAction(action, body, data);
    return data;
}

/**
 * The website's actions as the ad tags of Settings → Website plugins count them (public/js/lib/marketing.js): what
 * happened, a product id, an order's number and value; never who did it.
 */
function noteAction(action, body, data) {
    try {
        if (action === 'register') emit('shop:sign_up', { method: 'email' });
        else if (action === 'enquiry') emit('shop:lead', { kind: String(body?.source || 'enquiry').slice(0, 40) });
        else if (action === 'visit' || action === 'franchise') emit('shop:lead', { kind: action });
        // (the cart page's checkout steps ask the ways to pay with an empty cart when they open: the checkout begins)
        else if (action === 'quote' && Array.isArray(body?.lines) && !body.lines.length) emit('shop:checkout');
        else if (action === 'order' && data?.order?.id) {
            const o = data.order;
            emit('shop:purchase', {
                id: o.id,
                value: o.totals?.total,
                items: (o.lines ?? []).map((l) => ({ id: l.productId, qty: l.quantity, price: l.unitPrice })),
            });
        }
    } catch {
        // counting never breaks the page
    }
}

// ── captcha (littlenap/Captcha, once the backend has it on : Site Features `captcha`, lib/data/features.ts) ──

/** The website's actions whose form the captcha may check : action → form ('phone-code' only sends a code at its 'send' step). */
const CAPTCHA_FORM = { enquiry: 'enquiry', register: 'register', visit: 'visit', franchise: 'franchise', 'code-request': 'code', login: 'login', 'review-guest': 'review' };

/**
 * The header of a fresh captcha token (public/js/lib/captcha.js, loaded the first time) for an action whose form the
 * backend checks now ; nothing for the others, or when no token can be had (the backend decides then).
 */
async function captchaHeader(action, body) {
    try {
        const form = action === 'phone-code' ? (body?.step === 'send' ? 'code' : '') : CAPTCHA_FORM[action] || '';
        const forms = features()?.captcha?.forms;
        if (!form || !Array.isArray(forms) || !forms.includes(form)) return {};
        const { captchaToken } = await import('./captcha.js');
        const token = await captchaToken(form);
        return token ? { 'x-ln-captcha': token } : {};
    } catch {
        return {};
    }
}

// The captcha's script loads once a visitor starts on a form it checks (a focus in a popup, an enquiry form, the
// visit or franchise form), never with the page.
if (typeof document !== 'undefined' && features()?.captcha) {
    const warmUp = (event) => {
        if (!event.target?.closest?.('.popup, form.form, form[data-shop-form="visit"], form[data-shop-form="franchise"]')) return;
        document.removeEventListener('focusin', warmUp);
        import('./captcha.js').then((m) => m.warm()).catch(() => undefined);
    };
    document.addEventListener('focusin', warmUp);
}

// ── payments (online payment by Razorpay, once the backend has it on : Site Features `payments`) ──

/** The ways to pay online, as the backend names them : paid through Razorpay right after the order is placed. */
export const ONLINE_PAY = ['upi', 'card', 'emi', 'net_banking'];

/** The website takes online payment now (lib/data/features.ts). Off : nothing about it shows, pay.js never loads. */
export const payOnline = () => features()?.payments?.online === true;

/**
 * An order as this device keeps it (lib/cart.js mergeOrders) that can still be paid online : chosen online, not paid
 * (or its payment failed), neither cancelled nor returned, and online payment on.
 */
export function payable(order) {
    if (!order || !payOnline() || order.payable === false) return false;
    return ONLINE_PAY.includes(order.paymentMethod) && (order.paymentStatus === 'pending' || order.paymentStatus === 'failed') && !['Cancelled', 'Returned'].includes(order.status);
}

/**
 * Pays order `ref` online : public/js/lib/pay.js (loaded now, once) asks the backend for the payment, opens Razorpay's
 * secure window and has the backend check what it answered. Gives 'paid', 'check' (Razorpay took it : the backend
 * confirms it in a moment), 'closed' (the customer closed the window) or 'retry' (not paid : a toast said why).
 * `opts.atCheckout` : right after Place Order (the order is placed only once paid : pay.js payOrder).
 */
export async function payNow(ref, opts = {}) {
    let pay;
    try {
        pay = await import('./pay.js');
    } catch {
        toast('The payment window could not open. Check your connection and try again.');
        return 'retry';
    }
    return pay.payOrder(ref, opts);
}
