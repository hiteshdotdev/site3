import { $ } from '../lib/dom.js';
import { showPopup } from '../lib/popups.js';
import { shopApi } from '../lib/shop-api.js';

/** what the backend asks of a description (littlenap/Aftercare) */
const MIN_TEXT = 10;

/** `Tue, 3 Nov, 5:30 pm`, in India's time */
const when = (iso) => {
    const t = Date.parse(iso ?? '');
    return Number.isNaN(t)
        ? ''
        : new Date(t).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
};

const svgIcon = (d) => {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    svg.append(path);
    return svg;
};

const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
};

/**
 * Service Requests (pages/account/service.tsx) : the form is checked here (the backend's rule), sent to the backend's
 * Submit Service Request, and the request it took goes to the top of the list, with the time the team will call by.
 */
export default function service(host) {
    const { types } = JSON.parse(host.dataset['service']);
    const form = $('[data-svc-form]', host);
    const done = $('[data-svc-done]', host);
    const fail = $('[data-svc-fail]', host);
    const send = $('[data-svc-send]', host);
    const sendText = $('[data-svc-send-text]', host);
    const desc = form.elements.namedItem('description');
    const descError = $('[data-svc-error="description"]', host);
    const list = $('[data-svc-list]', host);
    const none = $('[data-svc-none]', host);
    const count = $('[data-svc-count]', host);

    const showError = (text) => {
        descError.textContent = text;
        descError.hidden = !text;
        desc.closest('.ac-field').classList.toggle('has-error', !!text);
        desc.setAttribute('aria-invalid', String(!!text));
    };
    desc.addEventListener('input', () => desc.value.trim().length >= MIN_TEXT && showError(''));

    /** the request the backend took, as the first card of the list (as the page draws one) */
    function addCard(req, type, body) {
        const kind = types.find((t) => t.id === type);
        const li = el('li', 'svc-req ac-card');
        const icon = el('span', 'svc-req__icon');
        icon.append(svgIcon(kind?.icon ?? types[0].icon));
        const main = el('div', 'svc-req__body');
        const top = el('div', 'svc-req__top');
        top.append(el('strong', '', kind?.label ?? 'Service'), el('span', 'svc-chip svc-chip--new', 'Received'));
        const meta = [req.id, 'Raised today', body.orderId && `Order ${body.orderId}`, body.invoiceNo && `Invoice ${body.invoiceNo}`, req.warranty === 'in' ? 'Under warranty' : req.warranty === 'out' ? 'Out of warranty' : '']
            .filter(Boolean)
            .join(' · ');
        main.append(top, el('p', 'svc-req__meta', meta), el('p', 'svc-req__text', body.description));
        li.append(icon, main);
        list.prepend(li);
        none.hidden = true;
        const n = list.children.length;
        count.textContent = `${n} ${n === 1 ? 'request' : 'requests'}`;
    }

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (send.getAttribute('aria-busy') === 'true') return;
        fail.hidden = true;
        const data = new FormData(form);
        const body = {
            type: String(data.get('type') || types[0].id),
            description: String(data.get('description') ?? '').trim(),
            orderId: String(data.get('orderId') ?? '').trim() || undefined,
            invoiceNo: String(data.get('invoiceNo') ?? '').trim() || undefined,
            // (the photos of public/js/lib/photos.js, once the file storage is on)
            photos: String(data.get('photos') ?? '') || undefined,
        };
        if (body.description.length < MIN_TEXT) {
            showError('Tell us what needs attention, in a few words.');
            desc.focus();
            return;
        }
        send.setAttribute('aria-busy', 'true');
        sendText.textContent = 'Sending…';
        try {
            const req = await shopApi('service', body);
            addCard(req, body.type, body);
            const by = when(req.slaDueAt);
            $('[data-svc-done-text]', host).textContent = `Your request ${req.id} is with our service team. ${by ? `They will call you by ${by}.` : 'They will call you soon.'}`;
            form.reset();
            form.hidden = true;
            done.hidden = false;
            done.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch (error) {
            if (error.status === 401) showPopup('auth');
            fail.textContent = error.status === 401 ? 'Please log in again to send your request.' : error.message;
            fail.hidden = false;
        } finally {
            send.setAttribute('aria-busy', 'false');
            sendText.textContent = 'Send request';
        }
    });

    $('[data-svc-again]', host).addEventListener('click', () => {
        done.hidden = true;
        form.hidden = false;
        desc.focus();
    });
}
