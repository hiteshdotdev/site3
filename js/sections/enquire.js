import { $, $$ } from '../lib/dom.js';
import { dropdown } from '../lib/dropdown.js';
import { shopApi } from '../lib/shop-api.js';
import { digits, emailError, nameError, phoneError } from '../lib/validators.js';
/** how long the "sending" takes : the truck's drive off (site.css, truck--away), as Login's */
const SEND_MS = 650;
/** The topics of the form as the admin's enquiry sources : franchise and the rest (a website enquiry). */
const SOURCE = { franchise: 'franchise' };

/**
 * The enquiry form of Contact Us (components/Enquire.tsx) : checked here, then sent to the backend (Submit Enquiry,
 * through /api/shop/enquiry), which checks it again ; the visitor is thanked once it is in.
 *
 * - The topic chips change the message's hint, and show "Which recliner?" for a new recliner only.
 * - A field is checked when it is left (once something was typed in it) and on Send ; its error goes as it is fixed.
 */
export default function enquire(host) {
    const form = $('form.form', host);
    const thanks = $('.thanks', host);
    const message = $('textarea[name="message"]', form);
    const interest = $('[data-interest-field]', form);
    /** what each field must hold : its check, '' when it is fine */
    const checks = {
        name: (v) => nameError(v),
        phone: (v) => phoneError(v),
        email: (v) => (v.trim() ? emailError(v) : ''),
    };
    const fieldOf = (input) => input.closest('.field');
    const showError = (input, error) => {
        const field = fieldOf(input);
        field.classList.toggle('is-invalid', !!error);
        input.setAttribute('aria-invalid', error ? 'true' : 'false');
        $('.field__error', field).textContent = error;
    };
    const check = (input) => {
        const error = checks[input.name](input.value);
        showError(input, error);
        return error;
    };
    for (const name of Object.keys(checks)) {
        const input = form.elements.namedItem(name);
        input.addEventListener('blur', () => {
            if (input.value.trim() || fieldOf(input).classList.contains('is-invalid'))
                check(input);
        });
        // a field in error is checked again as it is typed in, so the error goes as soon as it is right
        input.addEventListener('input', () => {
            if (fieldOf(input).classList.contains('is-invalid'))
                check(input);
        });
    }
    // the mobile number : digits and spaces only
    const phone = form.elements.namedItem('phone');
    phone.addEventListener('input', () => {
        const clean = phone.value.replace(/[^\d+ ]/g, '');
        if (clean !== phone.value)
            phone.value = clean;
    });
    // the topic : the message's hint, and the recliner list
    const onTopic = () => {
        const topic = $('input[name="topic"]:checked', form);
        if (!topic)
            return;
        message.placeholder = topic.dataset.hint ?? '';
        interest.hidden = !topic.hasAttribute('data-interest');
    };
    for (const radio of $$('input[name="topic"]', form))
        radio.addEventListener('change', onTopic);
    onTopic();
    // "Which recliner?" : the dropdown, its pick in the hidden field ; a click elsewhere or Escape closes it
    const reclinerField = form.elements.namedItem('interest');
    const reclinerBox = $('[data-dd="interest"]', form);
    const firstRecliner = reclinerField.value;
    const reclinerDropdown = dropdown(reclinerBox, (value) => {
        reclinerField.value = value;
        reclinerDropdown.set(value);
    }, []);
    document.addEventListener('click', (event) => {
        if (reclinerDropdown.isOpen() && !reclinerBox.contains(event.target))
            reclinerDropdown.close(false);
    });
    reclinerBox.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && reclinerDropdown.isOpen()) {
            event.stopPropagation();
            reclinerDropdown.close(true);
        }
    });
    const submit = $('.form__submit', form);
    /** what the backend refused, above Send */
    const problem = document.createElement('p');
    problem.className = 'field__error';
    problem.setAttribute('role', 'alert');
    submit.before(problem);
    form.addEventListener('submit', (event) => {
        event.preventDefault();
        if (submit.getAttribute('aria-busy') === 'true')
            return;
        const inputs = Object.keys(checks).map((name) => form.elements.namedItem(name));
        const wrong = inputs.filter((input) => check(input));
        if (wrong.length) {
            wrong[0].focus();
            return;
        }
        const data = new FormData(form);
        const first = String(data.get('name') ?? '').trim().split(/\s+/)[0];
        const number = digits(String(data.get('phone') ?? '')).slice(-10);
        // non-breaking spaces : the number never splits over two lines
        const nb = String.fromCharCode(160);
        $('.thanks__title', thanks).textContent = `Thank you${first ? ', ' + first : ''}!`;
        $('[data-thanks-text]', thanks).textContent = `We have your details. Our team will call you on +91${nb}${number.slice(0, 5)}${nb}${number.slice(5)} shortly.`;
        // as Login : the truck drives off with the chair (aria-busy, site.css .truck-btn), then the thank-you
        submit.setAttribute('aria-busy', 'true');
        submit.setAttribute('aria-label', 'Sending…');
        problem.textContent = '';
        const topic = $('input[name="topic"]:checked', form);
        const value = (name) => String(data.get(name) ?? '').trim();
        const sent = shopApi('enquiry', {
            // (its own source : sent as the popup's, it was counted as a popup enquiry and got a popup coupon : W-092)
            source: SOURCE[topic?.value] ?? 'website_contact',
            name: value('name'),
            phone: value('phone'),
            email: value('email'),
            city: value('location'),
            interest: topic?.hasAttribute('data-interest') ? value('interest') : (topic?.parentElement?.textContent ?? '').trim(),
            message: value('message'),
        });
        const delay = new Promise((resolve) => setTimeout(resolve, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : SEND_MS));
        Promise.all([sent, delay])
            .then(() => {
                form.hidden = true;
                thanks.hidden = false;
                thanks.focus();
            })
            .catch((error) => {
                problem.textContent = error.message;
            })
            .finally(() => {
                submit.removeAttribute('aria-busy');
                submit.removeAttribute('aria-label');
            });
    });
    $('[data-enquire-reset]', thanks).addEventListener('click', () => {
        form.reset();
        // (a hidden field keeps its value on reset : the dropdown goes back to the first recliner by hand)
        reclinerField.value = firstRecliner;
        reclinerDropdown.set(firstRecliner);
        for (const input of $$('.is-invalid input', form))
            showError(input, '');
        problem.textContent = '';
        onTopic();
        thanks.hidden = true;
        form.hidden = false;
        form.elements.namedItem('name').focus();
    });
}
