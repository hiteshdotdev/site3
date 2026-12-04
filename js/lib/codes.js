// The mobile number of My Profile, checked with a code by SMS (REMAINING_WORK_PLAN.md stage 5): "Verify" a number not
// checked yet, "Add" one, "Change" a checked one. The calls go through shopApi('phone-code', …) (pages/api/shop/
// [action].ts → Customer Phone Code), which also carries the captcha token. The dialog lives on document.body, so the
// redraws of My Profile (idiomorph) never wipe it. Off unless Site Features says codes can go to phones: the page is
// then as before (lib/account.js saves a typed number unchecked).
import { profile, setCustomer } from './account.js';
import { features } from './features.js';
import { shopApi } from './shop-api.js';
import { toast } from './toast.js';
import { phoneError } from './validators.js';
import { html, on, patch } from './view.js';

/** codes can go to phones (Settings, the SMS keys and the "Sign-in code" template) */
export const phoneCodesOn = () => features().codes?.phone === true;

/** a mobile number as its last 10 digits: +91 98765 43210 and 9876543210 are the same */
const tenDigits = (v) => String(v ?? '').replace(/\D/g, '').slice(-10);

/** The action beside the Mobile row of My Profile, or '' while phone codes are off. */
export function phoneAction(p) {
    if (!phoneCodesOn() || !p) return '';
    styles();
    if (!p.phone) return html`<button type="button" class="ln-phone-act" data-ln-phone="add">Add</button>`;
    if (!p.phoneVerified) return html`<button type="button" class="ln-phone-act" data-ln-phone="verify">Verify</button>`;
    return html`<span class="ln-phone-ok">✓ Verified</span><button type="button" class="ln-phone-act" data-ln-phone="change">Change</button>`;
}

/**
 * A number typed in My Profile's form while phone codes are on (lib/account.js): it is saved only once its code is
 * checked, so the dialog opens on it. The same number as the account's: nothing to do.
 */
export function checkPhone(phone) {
    const me = profile.get();
    if (!me || !phoneCodesOn() || tenDigits(phone) === tenDigits(me.phone)) return;
    open(me.phone ? 'change' : 'add', String(phone ?? '').trim());
}

// ── the dialog ──

const TITLES = { verify: 'Verify your mobile number', add: 'Add a mobile number', change: 'Change your mobile number' };
/** what the dialog shows: the number step, then the code step */
const s = { mode: 'verify', step: 'phone', phone: '', challengeId: '', code: '', length: 6, resendIn: 0, busy: false, error: '' };
let dialog = null;
let timer = 0;

function open(mode, phone) {
    const me = profile.get();
    if (!me) return;
    styles();
    if (!dialog) {
        dialog = document.createElement('dialog');
        dialog.className = 'ln-phone';
        dialog.setAttribute('aria-labelledby', 'ln-phone-title');
        dialog.addEventListener('close', reset);
        // a click on the backdrop closes it (the box fills the dialog)
        dialog.addEventListener('click', (event) => {
            if (event.target === dialog) dialog.close();
            const act = event.target.closest?.('[data-ln-phone-act]')?.dataset['lnPhoneAct'];
            if (act === 'close') dialog.close();
            else if (act === 'resend') void send();
            else if (act === 'back') {
                Object.assign(s, { step: 'phone', code: '', error: '' });
                draw();
                focus('ln-phone-input');
            }
        });
        dialog.addEventListener('input', (event) => {
            const field = event.target.dataset?.['lnPhoneField'];
            if (!field) return;
            s[field] = field === 'code' ? event.target.value.replace(/\D/g, '').slice(0, s.length) : event.target.value;
            if (field === 'code' && event.target.value !== s.code) event.target.value = s.code;
            // (the code step's button follows the code's length; the field being typed in keeps its text)
            if (s.error || field === 'code') {
                s.error = '';
                draw();
            }
            // the whole code typed (or pasted): check it at once
            if (field === 'code' && s.code.length === s.length && !s.busy) void check();
        });
        dialog.addEventListener('submit', (event) => {
            event.preventDefault();
            if (s.step === 'phone') void send();
            else void check();
        });
        document.body.appendChild(dialog);
    }
    Object.assign(s, { mode, step: 'phone', phone: phone ?? (mode === 'verify' ? (me.phone ?? '') : ''), challengeId: '', code: '', length: 6, resendIn: 0, busy: false, error: '' });
    draw();
    if (!dialog.open) dialog.showModal();
    focus('ln-phone-input');
}

function reset() {
    clearInterval(timer);
    Object.assign(s, { challengeId: '', code: '', busy: false, error: '' });
}

function draw() {
    if (!dialog) return;
    const me = profile.get();
    // an account without an email signs in with its mobile number: a new one changes how they sign in
    const signsInByPhone = !!me && !me.email && s.mode === 'change';
    const wait = `${Math.floor(s.resendIn / 60)}:${String(s.resendIn % 60).padStart(2, '0')}`;
    const resend = s.resendIn > 0 ? html`<span>Resend code in ${wait}</span>` : html`<button type="button" class="ln-phone__link" data-ln-phone-act="resend" ${on('disabled', s.busy)}>Resend code</button>`;
    patch(
        dialog,
        html`<form class="ln-phone__box" novalidate>
            <button type="button" class="ln-phone__x" data-ln-phone-act="close" aria-label="Close">×</button>
            <h2 class="ln-phone__title" id="ln-phone-title">${TITLES[s.mode] ?? TITLES.verify}</h2>
            ${s.step === 'phone'
                ? html`<p class="ln-phone__lede">We’ll send a code by SMS to check the number. It works for 10 minutes.</p>
                      ${signsInByPhone ? html`<p class="ln-phone__note">You sign in with your mobile number: once the new one is checked, you’ll sign in with it.</p>` : ''}
                      <label class="ln-phone__label" for="ln-phone-input">Mobile number</label>
                      <input id="ln-phone-input" class="ln-phone__input" type="tel" inputmode="tel" autocomplete="tel" placeholder="98765 43210" value="${s.phone}" data-ln-phone-field="phone" aria-invalid="${String(!!s.error)}" />
                      ${s.error ? html`<p class="ln-phone__err" role="alert">${s.error}</p>` : ''}
                      <button type="submit" class="btn btn--primary btn--sm" ${on('disabled', s.busy)}>${s.busy ? 'Sending…' : 'Send code'}</button>`
                : html`<p class="ln-phone__lede">Enter the ${s.length}-digit code we sent to <b>${s.phone}</b>.</p>
                      <label class="ln-phone__label" for="ln-phone-code">Code</label>
                      <input id="ln-phone-code" class="ln-phone__input ln-phone__input--code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="${s.length}" value="${s.code}" data-ln-phone-field="code" aria-invalid="${String(!!s.error)}" />
                      ${s.error ? html`<p class="ln-phone__err" role="alert">${s.error}</p>` : ''}
                      <button type="submit" class="btn btn--primary btn--sm" ${on('disabled', s.busy || s.code.length !== s.length)}>${s.busy ? 'Checking…' : 'Check the code'}</button>
                      <p class="ln-phone__row">${resend}<button type="button" class="ln-phone__link" data-ln-phone-act="back">Another number</button></p>`}
        </form>`,
    );
}

/** Sends a code to the number (again, for "Resend code": the code before stops working). */
async function send() {
    if (s.busy) return;
    const me = profile.get();
    const problem = phoneError(s.phone);
    if (problem) return fail(problem);
    if (s.mode !== 'verify' && me?.phoneVerified && tenDigits(s.phone) === tenDigits(me.phone)) return fail('This is already your checked number.');
    Object.assign(s, { busy: true, error: '' });
    draw();
    try {
        const out = await shopApi('phone-code', { step: 'send', phone: s.phone.trim() });
        Object.assign(s, { step: 'code', challengeId: String(out?.challengeId ?? ''), length: Number(out?.length) === 4 ? 4 : 6, code: '', busy: false });
        countdown(Number(out?.resendIn) || Number(features().codes?.resendSec) || 30);
        draw();
        focus('ln-phone-code');
    } catch (error) {
        s.busy = false;
        refused(error);
    }
}

/** Checks the code: the account takes the number, checked. */
async function check() {
    if (s.busy) return;
    if (s.code.length !== s.length) return fail(`Enter the ${s.length}-digit code.`);
    Object.assign(s, { busy: true, error: '' });
    draw();
    try {
        const out = await shopApi('phone-code', { step: 'check', challengeId: s.challengeId, code: s.code });
        if (out?.customer) setCustomer(out.customer);
        dialog?.close();
        toast(s.mode === 'verify' ? 'Mobile number verified' : 'Mobile number saved and verified');
    } catch (error) {
        Object.assign(s, { busy: false, code: '' });
        refused(error);
    }
}

/** The server's refusal, as it says it. A session that ended: the page shows the account signed out. */
function refused(error) {
    if (error?.status === 401) {
        dialog?.close();
        toast(error.message);
        setCustomer(null);
        return;
    }
    fail(error?.message || 'Something went wrong. Please try again.');
}

function fail(message) {
    s.error = message;
    draw();
    focus(s.step === 'phone' ? 'ln-phone-input' : 'ln-phone-code');
}

function countdown(seconds) {
    clearInterval(timer);
    s.resendIn = Math.min(120, Math.max(0, Math.round(seconds)));
    timer = window.setInterval(() => {
        s.resendIn = Math.max(0, s.resendIn - 1);
        if (!s.resendIn) clearInterval(timer);
        draw();
    }, 1000);
}

function focus(id) {
    setTimeout(() => document.getElementById(id)?.focus(), 30);
}

// The buttons beside the Mobile row: one listener for the whole page (My Profile redraws its rows).
document.addEventListener('click', (event) => {
    const mode = event.target.closest?.('[data-ln-phone]')?.dataset['lnPhone'];
    if (!mode || !TITLES[mode]) return;
    event.preventDefault();
    open(mode);
});

// ── looks (inline styles are allowed by the site's CSP; the site's colours, both themes) ──

function styles() {
    if (document.getElementById('ln-phone-css')) return;
    const el = document.createElement('style');
    el.id = 'ln-phone-css';
    el.textContent = `
.ln-phone { width: min(420px, calc(100vw - 32px)); padding: 0; border: 0; border-radius: 20px; background: var(--surface, #fff); color: var(--ink, #171312); box-shadow: 0 30px 80px -24px rgba(0, 0, 0, 0.5); }
.ln-phone::backdrop { background: rgba(15, 11, 10, 0.55); }
.ln-phone__box { position: relative; display: grid; gap: 12px; padding: 28px 24px 24px; font-family: var(--font-body, system-ui, sans-serif); }
.ln-phone__title { margin: 0 36px 0 0; font-family: var(--font-display, Roboto, sans-serif); font-size: 21px; font-weight: 500; line-height: 1.3; }
.ln-phone__lede, .ln-phone__note { margin: 0; font-size: 14px; line-height: 1.55; color: var(--muted, #6d6460); }
.ln-phone__note { padding: 10px 12px; border-radius: 12px; background: var(--tint, #f5f8ec); color: var(--tint-ink, #7a2226); }
.ln-phone__label { margin-top: 4px; font-size: 13px; font-weight: 600; }
.ln-phone__input { width: 100%; min-height: 48px; padding: 0 14px; border: 1px solid var(--edge-strong, #ddd5d1); border-radius: 12px; background: var(--surface-2, #f6f2ef); color: inherit; font: inherit; font-size: 16px; }
.ln-phone__input:focus { outline: 2px solid var(--red, #627a2c); outline-offset: 1px; }
.ln-phone__input[aria-invalid="true"] { border-color: var(--red, #627a2c); }
.ln-phone__input--code { font-size: 22px; letter-spacing: 0.45em; text-align: center; font-variant-numeric: tabular-nums; }
.ln-phone__err { margin: 0; font-size: 13px; color: var(--red, #627a2c); }
.ln-phone__row { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px 14px; margin: 0; font-size: 13px; color: var(--muted, #6d6460); }
.ln-phone__link { padding: 0; border: 0; background: none; color: var(--red, #627a2c); font: inherit; font-weight: 600; text-decoration: underline; cursor: pointer; }
.ln-phone__link:disabled { opacity: 0.5; cursor: default; }
.ln-phone__x { position: absolute; top: 12px; right: 12px; width: 36px; height: 36px; border: 0; border-radius: 50%; background: transparent; color: inherit; font-size: 24px; line-height: 1; cursor: pointer; }
.ln-phone__x:hover { background: var(--surface-2, #f6f2ef); }
.ln-phone .btn { width: 100%; margin-top: 4px; }
.ln-phone .btn:disabled { opacity: 0.55; cursor: default; }
.ln-phone-act { min-height: 28px; padding: 2px 12px; border: 1px solid var(--edge-strong, #ddd5d1); border-radius: 999px; background: transparent; color: var(--red, #627a2c); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
.ln-phone-act:hover { border-color: var(--red, #627a2c); background: var(--tint, #f5f8ec); }
.ln-phone-ok { font-size: 13px; font-weight: 600; color: var(--ok, #1f8a44); white-space: nowrap; }
dd:has([data-ln-phone]) .profile__lock { display: none; }
`;
    document.head.appendChild(el);
}
