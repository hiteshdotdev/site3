import { profile } from '../lib/account.js';
import { $, $$, storage } from '../lib/dom.js';
import { closePopup, showPopup } from '../lib/popups.js';
import { shopApi } from '../lib/shop-api.js';
import { toast } from '../lib/toast.js';
import { slider } from '../lib/slider.js';
/**
 * sessionStorage : the reviews sent from this tab, waiting for the team's approval (the backend keeps them : Submit
 * Review, or Submit Guest Review for someone not signed in ; the page shows the approved ones). Shown at the top,
 * marked as waiting, until the visit ends.
 */
const KEY = 'lnReviewsSent';
/** the words it writes, when the page gives none (components/ProductPage.tsx : lib/content.ts PRODUCT_PAGE.reviews) */
const WORDS = {
    /** what each number of stars means, beside the form's stars (1 to 5) */
    stars: ['Poor', 'Fair', 'Good', 'Very good', 'Excellent'],
    noRatings: 'No ratings yet. Be the first to rate it.',
    basedOne: 'Based on 1 review',
    basedMany: 'Based on {n} reviews',
    waiting: 'Waiting for approval',
    submit: 'Submit review',
    update: 'Update review',
    thanks: 'Thank you. Your review shows once our team approves it.',
    thanksVerified: 'Thank you. Your verified review shows once our team approves it.',
    failed: 'Your review was not sent. Please try again.',
    nameNeeded: 'Enter your name.',
    textNeeded: 'Tell us a little more: at least 10 characters.',
};
/** a review as kept, or null for anything else found under the key */
function clean(r) {
    if (!r || typeof r.product !== 'string' || typeof r.by !== 'string' || typeof r.name !== 'string' || !r.name.trim())
        return null;
    if (!Number.isInteger(r.stars) || r.stars < 1 || r.stars > 5)
        return null;
    const str = (value) => (typeof value === 'string' ? value : '');
    return { product: r.product, by: r.by, name: r.name, stars: r.stars, title: str(r.title), text: str(r.text), date: str(r.date), at: Number(r.at) || 0 };
}
function readAll() {
    try {
        const all = JSON.parse(storage.get('session', KEY) ?? '[]');
        return Array.isArray(all) ? all.map(clean).filter((r) => r !== null) : [];
    }
    catch {
        return [];
    }
}
/** who wrote a review : one review per person and chair, written again it replaces the first */
const authorOf = (me) => me.email || me.phone || me.name;
/** someone not signed in : the email or the name they gave */
const guestOf = (name, email) => 'guest:' + (email || name).toLowerCase();
/** the first letters of a name, for the circle beside it (as components/Testimonials.tsx) */
function initials(name) {
    const words = name.trim().split(/\s+/);
    return (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase();
}
const today = () => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
/**
 * The reviews of a recliner's page (pages/living-room-recliners/[slug].tsx) : the score beside them (the average and
 * the bars of 5 to 1 stars), for everyone, and Write a review (beside the title, and Rate and Write a review of the
 * score) : the popup of the form, signed in or not. Someone not signed in gives a name (and an email if they like).
 * A review is kept on this device and shown at the top, marked as waiting for approval.
 */
export default function reviews(section) {
    const { id: productId, name, words: given } = JSON.parse(section.dataset['reviews']);
    // the admin's Product page words (through the page), else its own
    const words = { ...WORDS, ...(given ?? {}) };
    // (the form is in its popup, beside the page's other popups)
    const form = $('[data-review-form]');
    const list = $('[data-reviews-list]', section);
    const template = $('[data-review-template]', section);
    const write = $('[data-review-write]', section);
    const row = $('[data-review-slider]', section);
    if (!form || !list || !template)
        return;
    const submit = $('[data-review-submit]', form);
    const starLabels = $$('.rv-star', form);
    const word = $('[data-review-word]', form);
    const title = $('#rv-title', form);
    const text = $('#rv-text', form);
    const guestName = $('#rv-name', form);
    const guestEmail = $('#rv-email', form);
    /** the stars chosen in the form (0 : none yet) */
    let rating = 0;
    const mine = () => readAll()
        .filter((r) => r.product === name)
        .sort((a, b) => b.at - a.at);
    const myReview = () => {
        const me = profile.get();
        return me ? mine().find((r) => r.by === authorOf(me)) : undefined;
    };
    // the row of the reviews (its cards change when a review is written here)
    const rebuild = row ? slider(row, list) : () => undefined;
    // ── the reviews written here, at the top of the list ──
    const approvedNames = () => new Set($$('.review:not(.review--mine):not([data-rv-clone]) .review__name', list).map((el) => el.textContent?.trim()));
    function drawMine() {
        for (const li of $$('.review--mine', list))
            li.remove();
        const me = profile.get();
        const already = approvedNames();
        const cards = mine().filter((r) => !already.has(r.name)).map((r) => {
            const li = template.content.firstElementChild.cloneNode(true);
            $$('.stars svg', li).forEach((svg, i) => svg.classList.toggle('is-on', i < r.stars));
            $('[data-rv-rated]', li).textContent = `Rated ${r.stars} out of 5`;
            const head = $('[data-rv-title]', li);
            head.textContent = r.title;
            head.hidden = !r.title;
            // (a review of stars only keeps its place, so the name stays at the foot of the card)
            $('[data-rv-text]', li).textContent = r.text ? `“${r.text}”` : '';
            $('[data-rv-face]', li).textContent = initials(r.name);
            $('[data-rv-name]', li).textContent = r.name;
            const tag = $('[data-rv-tag]', li);
            // (written in this tab : by the person signed in, or by a visitor not signed in)
            tag.hidden = !(r.by.startsWith('guest:') || (me && r.by === authorOf(me)));
            tag.textContent = words.waiting;
            $('[data-rv-date]', li).textContent = r.date;
            return li;
        });
        list.prepend(...cards);
        const none = $('[data-reviews-none]', section);
        if (none)
            none.hidden = cards.length > 0 || $$('.review:not(.review--mine)', list).length > 0;
        rebuild();
    }
    // ── the form ──
    const paint = (n) => {
        starLabels.forEach((label, i) => label.classList.toggle('is-on', i < n));
        word.textContent = n ? (words.stars[n - 1] ?? '') : '';
    };
    function choose(n) {
        rating = n;
        $$('input[name="stars"]', form).forEach((input) => (input.checked = Number(input.value) === n));
        paint(n);
        submit.disabled = !n;
    }
    /** the popup of the form : signed in, a review already written here is there to change ; else an empty one */
    function openForm() {
        const own = myReview();
        form.reset();
        choose(own?.stars ?? 0);
        title.value = own?.title ?? '';
        text.value = own?.text ?? '';
        $('[data-review-submit-text]', form).textContent = own ? words.update : words.submit;
        showPopup('review');
        write?.setAttribute('aria-expanded', 'true');
        setTimeout(() => {
            const first = !profile.get() && guestName && !guestName.value ? guestName : ($('input[name="stars"]:checked', form) ?? $('input[name="stars"]', form));
            first?.focus({ preventScroll: true });
        }, 80);
    }
    function closeForm() {
        closePopup();
        write?.setAttribute('aria-expanded', 'false');
    }
    section.addEventListener('click', (event) => {
        if (event.target.closest('[data-review-open]'))
            openForm();
    });
    form.addEventListener('click', (event) => {
        if (event.target.closest('[data-review-cancel]'))
            closeForm();
    });
    // the stars light up to the one under the pointer, and back to the one chosen when it leaves
    $$('input[name="stars"]', form).forEach((input) => input.addEventListener('change', () => choose(Number(input.value))));
    const box = $('[data-review-stars]', form);
    box.addEventListener('mouseover', (event) => {
        const label = event.target.closest('.rv-star');
        if (label)
            paint(starLabels.indexOf(label) + 1);
    });
    box.addEventListener('mouseleave', () => paint(rating));
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!rating || submit.getAttribute('aria-busy') === 'true')
            return;
        const me = profile.get();
        const who = me ? '' : (guestName?.value ?? '').trim().slice(0, 60);
        const email = me ? '' : (guestEmail?.value ?? '').trim().slice(0, 120);
        if (!me && who.length < 2) {
            toast(words.nameNeeded);
            guestName?.focus();
            return;
        }
        const heading = title.value.trim().slice(0, 80);
        const said = text.value.trim().slice(0, 900);
        const body = heading ? `${heading} - ${said}` : said;
        if (body.length < 10) {
            toast(words.textNeeded);
            text.focus();
            return;
        }
        const by = me ? authorOf(me) : guestOf(who, email);
        submit.setAttribute('aria-busy', 'true');
        submit.disabled = true;
        try {
            // the backend keeps it until the team approves it (Reviews & testimonials) ; verified when the order came
            const out = me
                ? await shopApi('review', { productId, stars: rating, text: body })
                : await shopApi('review-guest', { productId, stars: rating, text: body, name: who, ...(email ? { email } : {}) });
            const others = readAll().filter((r) => !(r.product === name && r.by === by));
            // (only the fields chosen here are kept, the text as typed : it is shown with textContent)
            others.push({ product: name, by, name: me ? me.name?.trim() || 'Customer' : who, stars: rating, title: heading, text: said, date: today(), at: Date.now() });
            storage.set('session', KEY, JSON.stringify(others));
            closeForm();
            drawMine();
            toast(out?.verified ? words.thanksVerified : words.thanks);
            $('.review--mine', list)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
        catch (error) {
            toast(error?.message || words.failed);
        }
        finally {
            submit.removeAttribute('aria-busy');
            submit.disabled = !rating;
        }
    });
    // another person signed in (or out) : their own review is the one marked
    profile.watch(() => drawMine());
}
