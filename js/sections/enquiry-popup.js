import { $, $$, storage } from '../lib/dom.js';
import { autoOpen, claimed, note, open } from '../lib/popups.js';
import { track } from '../lib/analytics.js';
import { shopApi } from '../lib/shop-api.js';

/** localStorage: when a coupon was claimed here — the popup then stops opening by itself for CLAIM_DAYS */
const CLAIMED_KEY = 'lnEnqClaimedAt';
const CLAIM_DAYS = 30;
/** it opens by itself this long after the page loads, or once this much of the page has been scrolled */
const AUTO_DELAY_MS = 8000;
const AUTO_SCROLL = 0.45;

const EMAIL = /^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,6}$/;
const MOBILE = /^[6-9]\d{9}$/;

/** the timing of Submit, in ms: the form sliding away, the code starting to roll */
const LEAVING_MS = 650;
const ROLL_AFTER_MS = 1300;
/** the code's letters: each settles this long after the one before it, rolling this fast until it does */
const SETTLE_MS = 70;
const ROLL_EVERY_MS = 45;

const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const randomChar = () => CHARS.charAt(Math.floor(Math.random() * CHARS.length));

/** the code turns up as a slot machine would: its letters roll, then settle one after the other */
function rollIn(el, code, done) {
    const started = performance.now();
    let last = 0;
    const frame = (now) => {
        const settled = Math.floor((now - started) / SETTLE_MS);
        if (settled >= code.length) {
            el.textContent = code;
            done();
            return;
        }
        if (now - last >= ROLL_EVERY_MS) {
            last = now;
            el.textContent = [...code].map((c, i) => (i < settled || c === '-' ? c : randomChar())).join('');
        }
        requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
}

/**
 * The Enquire Now popup (components/EnquiryPopup.tsx). The enquiry goes to the backend (Submit Enquiry, through
 * /api/shop/enquiry), which answers the one-time coupon code of the series chosen in the admin (Popups & lead
 * capture) : one per phone number or email. Without a series the popup thanks the visitor, without a code.
 */
export default function enquiryPopup(host) {
    const dialog = $('.enquiry', host);
    const form = $('form', host);
    const submit = $('button[type="submit"]', form);
    const message = $('textarea[name="umessage"]', host);
    const done = $('[data-enquiry-done]', host);
    const codeBox = $('.code', host);
    const couponEl = $('[data-coupon]', host);
    const copyButton = $('[data-copy]', host);
    const copyLabel = $('[data-copy-label]', host);
    const status = $('[data-status]', host);
    const problem = $('[data-problem]', form);
    /** the visitor asked for less motion: no waiting on the slides, no rolling */
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    /** the security question's two numbers */
    const sum = [Math.floor(Math.random() * 10), Math.floor(Math.random() * 10)];
    $('[data-sum]', host).textContent = `${sum[0]} + ${sum[1]}`;
    /** the code given (what Copy copies, even while it is still rolling in) */
    let coupon = '';
    let sending = false;

    // the finder's "Talk to an expert" brings its answers along — never over something the visitor typed
    open.watch((name) => {
        if (name === 'enquiry' && note.get() && !message.value) message.value = note.get();
    });

    /** marks the fields that failed (shaking them again, even the ones already marked) and clears the others */
    function showErrors(errors) {
        for (const field of $$('[data-field]', form)) {
            const bad = !!errors[field.dataset['field']];
            field.classList.toggle('has-error', bad);
            field.classList.remove('is-shaking');
            if (bad && !calm) {
                void field.offsetWidth;
                field.classList.add('is-shaking');
            }
            const error = $('[data-error]', field);
            if (error) error.hidden = !bad;
        }
        const count = Object.keys(errors).length;
        problem.textContent = !count ? '' : errors.captcha && count === 1 ? 'Please answer the security question correctly.' : 'Please check the highlighted fields.';
        if (count) $('.has-error :is(input, textarea)', form)?.focus();
    }

    // a field that failed loses its mark as soon as it is typed into
    form.addEventListener('input', (event) => {
        const field = event.target.closest('[data-field]');
        if (!field?.classList.contains('has-error')) return;
        field.classList.remove('has-error');
        const error = $('[data-error]', field);
        if (error) error.hidden = true;
        if (!$('.has-error', form)) problem.textContent = '';
    });
    form.addEventListener('animationend', (event) => {
        if (event.animationName.endsWith('shake')) event.target.closest('.is-shaking')?.classList.remove('is-shaking');
    });

    form.addEventListener('submit', (event) => {
        event.preventDefault();
        if (sending) return;
        const data = new FormData(form);
        const value = (name) => String(data.get(name) ?? '').trim();

        const errors = {};
        if (!value('uname')) errors.uname = true;
        if (value('umobile') && !MOBILE.test(value('umobile'))) errors.umobile = true;
        if (value('uemail') && !EMAIL.test(value('uemail'))) errors.uemail = true;
        if (value('captcha') === '' || parseInt(value('captcha'), 10) !== sum[0] + sum[1]) errors.captcha = true;
        showErrors(errors);
        if (Object.keys(errors).length) return;

        sending = true;
        submit.setAttribute('aria-busy', 'true');
        shopApi('enquiry', {
            source: 'website_popup',
            name: value('uname'),
            phone: value('umobile'),
            email: value('uemail'),
            city: value('location'),
            message: value('umessage'),
        })
            .then((out) => {
                track('popup_submitted', 'enquiry');
                coupon = out?.couponCode ?? '';
                // the form slides away, then the coupon comes up
                dialog.classList.add('is-sending');
                setTimeout(showCoupon, calm ? 0 : LEAVING_MS);
            })
            .catch((error) => {
                sending = false;
                submit.removeAttribute('aria-busy');
                problem.textContent = error.message;
            });
    });

    function showCoupon() {
        for (const el of $$('[data-enquiry-form]', host)) el.hidden = true;
        done.hidden = false;
        dialog.classList.remove('is-sending');
        dialog.classList.add('is-success');
        submit.removeAttribute('aria-busy');
        host.querySelector('.popup').setAttribute('aria-labelledby', 'enquiry-thanks');
        claimed.set(true);
        storage.set('local', CLAIMED_KEY, String(Date.now()));

        if (!coupon) {
            // no coupon series in the admin: the enquiry is in, without a code
            codeBox.hidden = true;
            copyButton.hidden = true;
            status.textContent = 'Thank you. Our comfort team will call you soon.';
            setTimeout(() => done.scrollTo(0, 0), 60);
            return;
        }
        const revealed = () => {
            codeBox.classList.add('is-revealed');
            codeBox.removeAttribute('aria-busy');
            status.textContent = `Your coupon code is ${coupon}.`;
        };
        if (calm) {
            couponEl.textContent = coupon;
            revealed();
        } else {
            // (letters already, so the box keeps its size while the ticket comes up)
            couponEl.textContent = [...coupon].map((c) => (c === '-' ? c : randomChar())).join('');
            codeBox.setAttribute('aria-busy', 'true');
            setTimeout(() => rollIn(couponEl, coupon, revealed), ROLL_AFTER_MS);
        }
        // once the coupon is on screen: from its top, with focus on Copy
        setTimeout(() => {
            done.scrollTo(0, 0);
            dialog.scrollTo(0, 0);
            copyButton.focus();
        }, 60);
    }

    copyButton.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(coupon);
        } catch {
            // no clipboard access (an http address, an old browser): the long way round
            const box = document.createElement('textarea');
            box.value = coupon;
            document.body.appendChild(box);
            box.select();
            try {
                document.execCommand('copy');
            } catch {
                // the code stays on screen to copy by hand
            }
            box.remove();
            copyButton.focus();
        }
        copyLabel.textContent = 'Copied';
        copyButton.classList.add('is-copied');
        setTimeout(() => {
            copyLabel.textContent = 'Copy';
            copyButton.classList.remove('is-copied');
        }, 2000);
    });

    // when it opens by itself : the admin's Popups & lead capture (components/EnquiryPopup.tsx writes them)
    const auto = host.closest('app-enquiry-popup') ?? host;
    if (auto.dataset['auto'] === 'off') return;
    const quietDays = Number(auto.dataset['quietDays']) || CLAIM_DAYS;
    const claimedAt = Number(storage.get('local', CLAIMED_KEY));
    if (claimedAt && Date.now() - claimedAt < quietDays * 864e5) return;
    autoOpen('enquiry', Number(auto.dataset['autoDelay']) || AUTO_DELAY_MS, Number(auto.dataset['autoScroll']) || AUTO_SCROLL);
}
