import { Idiomorph } from '../vendor/idiomorph.esm.js';

/**
 * Views drawn in the browser (the popups, My Account) : `html` templates whose values are escaped, and `patch`, which
 * brings an element in line with a template without rebuilding it — the field being typed in keeps its text, its
 * caret and the focus (idiomorph, public/js/vendor/).
 *
 *   patch(box, html`<p class="${cls}">${name}</p>${list.map((x) => html`<li>${x}</li>`)}`);
 */

class Markup {
    constructor(text) {
        this.text = text;
    }
    toString() {
        return this.text;
    }
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (value) => String(value).replace(/[&<>"']/g, (c) => ESC[c]);

/** A value as markup : escaped text, markup as it is, lists joined ; nothing for null, undefined, false and true. */
function piece(value) {
    if (value === null || value === undefined || value === false || value === true) return '';
    if (value instanceof Markup) return value.text;
    if (Array.isArray(value)) return value.map(piece).join('');
    return escape(value);
}

export function html(strings, ...values) {
    let out = strings[0];
    values.forEach((value, i) => (out += piece(value) + strings[i + 1]));
    return new Markup(out);
}

/** Markup written as it is : only for markup of the website's own (an icon), never for what a visitor typed. */
export const raw = (text) => new Markup(String(text));

/** A boolean attribute : `<button ${on('disabled', busy)}>`. */
export const on = (name, value) => (value ? raw(` ${name}`) : '');

/** `class="${classes('tab', active && 'is-active')}"` */
export const classes = (...names) => names.filter(Boolean).join(' ');

/**
 * Brings the children of `el` in line with `view`. The field being typed in keeps its text ; any other control that has
 * focus is brought in line too (idiomorph's `ignoreActiveValue` would also leave the words of a focused button as they
 * were : a list box's choice, "Logging in…").
 */
export function patch(el, view) {
    const active = document.activeElement;
    const typing = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement || !!active?.isContentEditable;
    Idiomorph.morph(el, piece(view), { morphStyle: 'innerHTML', ignoreActiveValue: typing });
}

/**
 * A field typed in has lost its error : only that field changes (a redraw while typing could swap the input under the
 * fingers). `field` is the class of the field's box, `message` the one of its error.
 */
export function clearError(input, field, message, remove = true) {
    const box = input.closest('.' + field);
    if (!box) return;
    box.classList.remove('has-error');
    const el = box.querySelector('.' + message);
    if (el && remove) el.remove();
    else if (el) el.textContent = '';
}

/** An icon of the website : a 24×24 stroke icon of one path. */
export const icon = (d, width = '1.8', size = '') =>
    raw(
        `<svg${size ? ` width="${size}" height="${size}"` : ''} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${escape(d)}" /></svg>`,
    );
