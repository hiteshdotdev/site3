import { profile } from '../lib/account.js';
import { $, $$ } from '../lib/dom.js';
import { showPopup } from '../lib/popups.js';
import { track } from '../lib/analytics.js';
import { shopApi } from '../lib/shop-api.js';
import { toast } from '../lib/toast.js';

/**
 * The website's forms that the backend keeps (components/ShopForms.tsx) : `<form data-shop-form="<action>">` posts its
 * named fields to /api/shop/<action> (pages/api/shop/[action].ts : Book Showroom Visit, Apply For Franchise, Register
 * Warranty, Request Return…), says what went wrong under the form, and on success shows `[data-form-done]` in its place.
 * `data-needs-account` : a signed-out visitor gets the sign-in popup first. Numbers (`data-number`) are sent as numbers.
 */
export default function forms(form) {
    const error = $('[data-form-error]', form);
    const done = form.parentElement && $('[data-form-done]', form.parentElement);
    const button = $('button[type="submit"]', form);
    const action = form.dataset['shopForm'];

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (form.hasAttribute('data-needs-account') && !profile.get()) {
            showPopup('auth');
            return;
        }
        if (!form.reportValidity() || button?.getAttribute('aria-busy') === 'true') return;
        const body = {};
        for (const field of $$('input[name], select[name], textarea[name]', form)) {
            if (field.type === 'checkbox') body[field.name] = field.checked;
            else if (field.hasAttribute('data-number')) body[field.name] = field.value === '' ? undefined : Number(field.value);
            else body[field.name] = field.value.trim();
        }
        if (error) error.hidden = true;
        button?.setAttribute('aria-busy', 'true');
        if (button) button.disabled = true;
        try {
            await shopApi(action, body);
            if (action === 'visit' || action === 'franchise') track('popup_submitted', action);
            form.hidden = true;
            if (done) {
                done.hidden = false;
                done.focus?.();
            } else toast(form.dataset['doneText'] || 'Sent. Our team will be in touch.');
            form.dispatchEvent(new CustomEvent('shop-form-done', { bubbles: true, detail: { action, body } }));
            if (form.hasAttribute('data-reload')) setTimeout(() => location.reload(), 1400);
        } catch (e) {
            if (error) {
                error.textContent = e.message;
                error.hidden = false;
            } else toast(e.message);
            if (e.status === 401) showPopup('auth');
        } finally {
            button?.removeAttribute('aria-busy');
            if (button) button.disabled = false;
        }
    });

    // a form that opens again (a popup) starts afresh
    form.addEventListener('reset', () => {
        form.hidden = false;
        if (done) done.hidden = true;
        if (error) error.hidden = true;
    });
}
