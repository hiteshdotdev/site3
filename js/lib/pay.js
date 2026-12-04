// Online payment of an order by Razorpay Checkout, once the backend has the payment gateway on (Site Features
// `payments`, lib/data/features.ts). Loaded only when a customer pays (shop-api.js payNow : the checkout, the order
// placed page, My Orders). The amount is the backend's (Create Payment works it out from the order), never the page's,
// and the order counts as paid only once the backend has checked the payment with Razorpay : Verify Payment here,
// else the backend's webhook or its check every 5 minutes. Razorpay's window opens over the page ; when the backend
// says `redirect`, Razorpay sends the answer to pages/pay/return.ts instead (the server's opener policy can cut the
// window's bank pages).
import { mergeOrders } from './cart.js';
import { link } from './dom.js';
import { features } from './features.js';
import { shopApi } from './shop-api.js';
import { toast } from './toast.js';

const CHECKOUT_JS = 'https://checkout.razorpay.com/v1/checkout.js';
/** the website's red */
const THEME = '#627A2C';

function stylesheet() {
    if (document.querySelector('link[data-ln-pay]')) return;
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = 'css/pay.css';
    l.dataset.lnPay = '';
    document.head.appendChild(l);
}

/** A screen over the page while the payment opens or is checked : what is happening (pay.css). */
function cover(text) {
    stylesheet();
    let box = document.querySelector('[data-pay-cover]');
    if (!box) {
        box = document.createElement('div');
        box.className = 'pay-cover';
        box.dataset.payCover = '';
        box.setAttribute('role', 'status');
        box.setAttribute('aria-live', 'polite');
        const spin = document.createElement('span');
        spin.className = 'pay-cover__spin';
        spin.setAttribute('aria-hidden', 'true');
        const words = document.createElement('p');
        words.className = 'pay-cover__text';
        box.append(spin, words);
        document.body.append(box);
    }
    box.querySelector('.pay-cover__text').textContent = text;
    box.hidden = false;
    requestAnimationFrame(() => box.classList.add('is-on'));
}

function uncover() {
    const box = document.querySelector('[data-pay-cover]');
    if (!box) return;
    box.classList.remove('is-on');
    box.hidden = true;
}

let loading = null;
/** Razorpay's script, once (the CSP of site.config.ts allows checkout.razorpay.com). */
function checkoutScript() {
    if (window.Razorpay) return Promise.resolve(window.Razorpay);
    loading ??= new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = CHECKOUT_JS;
        s.async = true;
        s.dataset.lnPay = '';
        s.onload = () => (window.Razorpay ? resolve(window.Razorpay) : reject(new Error('Razorpay Checkout did not start')));
        s.onerror = () => reject(new Error('Razorpay Checkout could not load'));
        document.head.append(s);
    }).catch((error) => {
        // (another try loads it again)
        loading = null;
        document.querySelector('script[data-ln-pay]')?.remove();
        throw error;
    });
    return loading;
}

/** An address of this website as Razorpay needs it : whole, with its host. */
const absolute = (path) => new URL(link(path), location.origin).href;

/**
 * The backend checks what Razorpay's window answered (Verify Payment : the signature, then the payment itself with
 * Razorpay). After Razorpay took the money nothing here asks to pay again : a check that fails is 'check', and the
 * backend settles the payment from Razorpay's side (webhook, reconcile).
 */
async function verify(answer) {
    cover('Confirming your payment…');
    try {
        const out = await shopApi('pay-verify', {
            razorpay_order_id: answer?.razorpay_order_id,
            razorpay_payment_id: answer?.razorpay_payment_id,
            razorpay_signature: answer?.razorpay_signature,
        });
        if (out?.order && typeof out.order.id === 'string') mergeOrders([out.order]);
        return out?.paid === true || out?.order?.payment?.status === 'paid' ? 'paid' : 'check';
    } catch {
        return 'check';
    } finally {
        uncover();
    }
}

/**
 * Pays order `ref` online : Create Payment (the backend's Razorpay order for what is due), Razorpay's window, then
 * Verify Payment. Gives 'paid', 'check' (Razorpay took it, the backend confirms it in a moment), 'closed' (the
 * customer closed the window) or 'retry' (not paid : a toast said why).
 * `atCheckout` : right after Place Order. The backend places such an order only once Razorpay takes the money, so in
 * the redirect mode a payment that fails sends the customer back to the checkout (pages/pay/return.ts `from`).
 */
export async function payOrder(ref, { atCheckout = false } = {}) {
    cover('Opening Razorpay’s secure payment…');
    let pay;
    try {
        // (the script loads while the backend answers)
        [pay] = await Promise.all([shopApi('pay', { orderId: ref }), checkoutScript()]);
    } catch (error) {
        uncover();
        // (the backend's words for a refusal; the script that could not load, plainly)
        toast(error && typeof error === 'object' && 'status' in error ? error.message : 'The payment window could not open. Check your connection and try again.');
        return 'retry';
    }
    if (!pay?.keyId || !pay?.gatewayOrderId) {
        uncover();
        toast('Online payment isn’t available right now. Please try again in a while, or call us.');
        return 'retry';
    }
    const redirect = pay.checkout === 'redirect' || features()?.payments?.redirect === true;
    const prefill = pay.prefill && typeof pay.prefill === 'object' ? { ...pay.prefill } : {};
    // (the way chosen at checkout opens first, in Razorpay's words : upi, card, emi, netbanking)
    if (['upi', 'card', 'emi', 'netbanking'].includes(pay.method)) prefill.method = pay.method;
    const options = {
        key: pay.keyId,
        order_id: pay.gatewayOrderId,
        // (paise, as the backend answered : Razorpay takes the amount of its order whatever a page says)
        amount: pay.amount,
        currency: pay.currency || 'INR',
        name: pay.name || 'Little Nap',
        description: pay.description || `Order ${ref}`,
        prefill,
        notes: pay.notes && typeof pay.notes === 'object' ? pay.notes : { orderId: ref },
        theme: { color: THEME },
        retry: { enabled: true },
    };
    if (redirect) {
        // Razorpay's page sends its answer to pages/pay/return.ts (a form post), which has the backend check it
        options.redirect = true;
        options.callback_url = absolute('/pay/return?ref=' + encodeURIComponent(ref) + (atCheckout ? '&from=checkout' : ''));
    }
    return new Promise((resolve) => {
        let settled = false;
        let checking = false;
        const done = (result) => {
            if (settled) return;
            settled = true;
            resolve(result);
        };
        let rzp;
        try {
            rzp = new window.Razorpay({
                ...options,
                handler: (answer) => {
                    checking = true;
                    verify(answer).then(done);
                },
                modal: {
                    confirm_close: true,
                    ondismiss: () => {
                        if (!checking) done('closed');
                    },
                },
            });
            rzp.on('payment.failed', (event) => {
                // Razorpay says it in its window too, and lets the customer try again or choose another way
                toast(String(event?.error?.description || 'The payment didn’t go through. Try again, or choose another way to pay.').slice(0, 200));
            });
            uncover();
            rzp.open();
        } catch {
            uncover();
            toast('The payment window could not open. Please try again.');
            done('retry');
        }
    });
}
