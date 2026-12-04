// The captcha of the website's forms (littlenap/Captcha on the backend, REMAINING_WORK_PLAN.md stage 7): an invisible
// check by Cloudflare Turnstile or Google reCAPTCHA v3, whichever Site Features names (lib/data/features.ts writes the
// provider, the site key and the forms in the page). shop-api.js asks for a fresh token before each form it sends (a
// token is good once) and sends it in the header x-ln-captcha. The provider's script loads only once a visitor starts
// on a form (`warm`) or sends one, with the page's nonce, as plugins.js loads its tags. Nothing here refuses anything:
// without a token ('' after 8 seconds or on any error, a blocker for instance) the backend decides (monitor mode
// counts it, enforce mode refuses the form with its own message).
import { features } from './features.js';

/** the longest a form waits for its token, the script's loading included */
const WAIT_MS = 8000;

const SCRIPT = {
    turnstile: () => 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
    recaptcha: (siteKey) => `https://www.google.com/recaptcha/api.js?render=${encodeURIComponent(siteKey)}`,
};

/** the captcha of this page: on only with a known provider and a site key of the right shape */
function settings() {
    const c = features().captcha;
    if (!c || !(c.provider in SCRIPT) || typeof c.siteKey !== 'string' || !/^[A-Za-z0-9_-]{10,100}$/.test(c.siteKey)) return null;
    return c;
}

/** the nonce of the page (the CSP), for the script this file adds */
const nonce = () => document.querySelector('script[nonce]')?.nonce || '';

let loading = null;

/** Loads the provider's script once; true when its global is there. A script a blocker stopped is tried again later. */
export function warm() {
    const c = settings();
    if (!c) return Promise.resolve(false);
    if (loading) return loading;
    loading = new Promise((resolve) => {
        const s = document.createElement('script');
        s.async = true;
        s.src = SCRIPT[c.provider](c.siteKey);
        const n = nonce();
        if (n) s.nonce = n;
        s.addEventListener('load', () => resolve(c.provider === 'turnstile' ? !!window.turnstile?.render : !!window.grecaptcha?.ready));
        s.addEventListener('error', () => {
            loading = null;
            s.remove();
            resolve(false);
        });
        document.head.appendChild(s);
    });
    return loading;
}

/** '' after `ms`: the form goes on without a token */
const later = (ms) => new Promise((resolve) => setTimeout(() => resolve(''), Math.max(0, ms)));

/**
 * Turnstile: a widget of its own for this form (the action is the form's name), in a small box inside the open popup
 * (so its focus trap keeps it reachable), else at the foot of the page. An "Invisible" widget never shows; a "Managed"
 * one shows only when Cloudflare asks the visitor something. The widget goes once it has answered.
 */
function turnstileToken(c, form, ms) {
    return new Promise((resolve) => {
        const ts = window.turnstile;
        if (!ts?.render) return resolve('');
        const box = document.createElement('div');
        box.className = 'ln-captcha';
        box.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:1000;';
        (document.querySelector('.popup.is-open') ?? document.body).appendChild(box);
        let id = null;
        let done = false;
        const finish = (token) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            try {
                if (id !== null && id !== undefined) ts.remove(id);
            } catch {
                // the widget has gone already
            }
            box.remove();
            resolve(typeof token === 'string' ? token : '');
        };
        const timer = setTimeout(() => finish(''), ms);
        try {
            id = ts.render(box, {
                sitekey: c.siteKey,
                action: form,
                appearance: 'interaction-only',
                'response-field': false,
                callback: (token) => finish(token),
                'error-callback': () => {
                    finish('');
                    // (handled: Turnstile logs nothing more)
                    return true;
                },
                'expired-callback': () => finish(''),
                'timeout-callback': () => finish(''),
                'unsupported-callback': () => finish(''),
            });
        } catch {
            finish('');
        }
    });
}

/** reCAPTCHA v3: a score for this form's action, nothing to click. */
function recaptchaToken(c, form, ms) {
    return new Promise((resolve) => {
        const gr = window.grecaptcha;
        if (!gr?.ready) return resolve('');
        const timer = setTimeout(() => resolve(''), ms);
        const finish = (token) => {
            clearTimeout(timer);
            resolve(typeof token === 'string' ? token : '');
        };
        try {
            gr.ready(() => {
                try {
                    Promise.resolve(gr.execute(c.siteKey, { action: form })).then(finish, () => finish(''));
                } catch {
                    finish('');
                }
            });
        } catch {
            finish('');
        }
    });
}

/**
 * A fresh token for a form ('enquiry', 'register', 'franchise', 'visit', 'code', 'login'), or '' when there is none:
 * the captcha is off, the provider's script can't load, or it took more than 8 seconds.
 */
export async function captchaToken(form) {
    const c = settings();
    if (!c || !/^[a-z]{2,20}$/.test(String(form))) return '';
    const until = Date.now() + WAIT_MS;
    try {
        const ready = await Promise.race([warm(), later(WAIT_MS).then(() => false)]);
        if (!ready) return '';
        const left = until - Date.now();
        if (left <= 0) return '';
        return await (c.provider === 'turnstile' ? turnstileToken(c, form, left) : recaptchaToken(c, form, left));
    } catch {
        return '';
    }
}
