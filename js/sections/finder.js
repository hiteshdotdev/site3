import { $, file, link, storage } from '../lib/dom.js';
import { track } from '../lib/analytics.js';
import { autoOpen, note, showPopup } from '../lib/popups.js';
import { html, on, patch } from '../lib/view.js';

/** a suggestion's page : a path of this website (its page or its listing, lib/data/home.ts finderData), with the site's base */
const here = (href) => (String(href).startsWith('/') ? link(href) : link('/'));

/** localStorage: the finder was completed here — it no longer opens by itself */
const DONE_KEY = 'lnRfCompleted';
/** sessionStorage: the step and the answers, so that reopening it carries on rather than starts again */
const STATE_KEY = 'lnRfState';
/** it opens by itself this long after the page loads, or once this much of the page has been scrolled */
const AUTO_DELAY_MS = 6000;
const AUTO_SCROLL = 0.35;

/** The sofa outline beside a "how many people" option, and the seams that split it into 2 or 3 seats. */
const SOFA = 'M4 12V8a3 3 0 0 1 3-3h22a3 3 0 0 1 3 3v4';
const SEAMS = { 1: '', 2: 'M18 12v7', 3: 'M13 12v7M23 12v7' };

/**
 * The Recliner Finder popup (components/Finder.tsx): an intro, five questions (one per step, each can be skipped) and
 * a short list of suggestions, drawn here from the questions and products the page holds.
 */
export default function finder(host) {
    const { questions, products: given } = JSON.parse(host.dataset['finder']);
    // (the page gives paths of public/ : their addresses, with the base path of the website)
    const products = given.map((p) => ({ ...p, image: file(p.image) }));
    const total = questions.length;
    const head = $('.finder__head', host);
    const body = $('.finder__body', host);
    const foot = $('.finder__foot', host);

    /** 0 is the intro, 1 to `total` the questions, anything above the results */
    let step = 0;
    let answers = {};

    /** The label of the answer given to a question, if it has one. */
    const chosen = (id) => questions.find((q) => q.id === id)?.options.find((o) => o.value === answers[id])?.label;

    /** Up to four products for these answers, best match first — and never fewer than three. */
    function match() {
        const scored = products.map((product) => {
            let score = 0;
            for (const question of questions) {
                const answer = answers[question.id];
                // skipped, or "not sure": rules nothing out
                if (!answer || answer === 'unsure') continue;
                if (answer === 'any' || product.suits[question.id].includes(answer)) score += question.weight;
            }
            return { product, score };
        });
        // (the sort is stable: equal scores keep the catalogue's order)
        scored.sort((a, b) => b.score - a.score);
        const top = scored.filter((entry) => entry.score > 0).slice(0, 4);
        for (const entry of scored) {
            if (top.length >= 3) break;
            if (!top.includes(entry)) top.push(entry);
        }
        return top.map((entry) => entry.product);
    }

    /** One line on why these products were picked, built from the answers. */
    function reason() {
        const label = (id) => chosen(id)?.toLowerCase();
        const parts = [
            label('seats'),
            answers.fabric !== 'any' && label('fabric'),
            label('feature'),
            answers.place && `for a ${label('place')}`,
            answers.budget && answers.budget !== 'unsure' && `around ${label('budget')}`,
        ].filter(Boolean);
        return parts.length ? `Picked for you: ${parts.join(', ')}.` : 'Our most popular recliners to start you off.';
    }

    function draw() {
        const question = step >= 1 && step <= total ? questions[step - 1] : undefined;
        const title = question
            ? { eyebrow: `Question ${step}`, title: question.title }
            : step === 0
              ? { eyebrow: 'Recliner Finder', title: 'Not sure which recliner is right?' }
              : { eyebrow: 'Your matches', title: 'Recliners that suit you' };
        const progress = Math.round((Math.min(step, total) / total) * 100);

        patch(
            head,
            html`<span class="finder__eyebrow">${title.eyebrow}</span>
                <h2 class="finder__title" id="finder-title">${title.title}</h2>
                <div class="progress">
                    <div class="progress__bar"><span style="width: ${progress}%"></span></div>
                    <span class="progress__count" aria-live="polite">${Math.min(Math.max(step, 1), total)} of ${total}</span>
                </div>`,
        );

        if (question) {
            patch(
                body,
                html`<p class="finder__hint">${question.hint}</p>
                    <fieldset class="options">
                        <legend class="sr-only">${question.title}</legend>
                        ${question.options.map(
                            (o) => html`<label class="option">
                                <input type="radio" name="${'finder-' + question.id}" value="${o.value}" ${on('checked', answers[question.id] === o.value)} data-answer="${question.id}" />
                                <span class="option__box">
                                    ${o.seats
                                        ? html`<span class="option__icon"
                                              ><svg viewBox="0 0 36 22" width="26" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
                                                  <path d="${SOFA + SEAMS[o.seats]}" />
                                                  <rect x="1.6" y="12" width="32.8" height="7" rx="2.4" /></svg
                                          ></span>`
                                        : ''}
                                    <span> ${o.label} ${o.note ? html`<br /><small>${o.note}</small>` : ''} </span>
                                </span>
                            </label>`,
                        )}
                    </fieldset>`,
            );
            patch(
                foot,
                html`<button type="button" class="finder__btn finder__btn--ghost" data-go="${step - 1}">Back</button>
                    <span class="finder__gap"></span>
                    <button type="button" class="finder__btn finder__btn--link" data-skip="${question.id}">Skip</button>
                    <button type="button" class="finder__btn finder__btn--primary" ${on('disabled', !answers[question.id])} data-go="${step + 1}">
                        ${step === total ? 'See results' : 'Next'}
                    </button>`,
            );
        } else if (step === 0) {
            patch(
                body,
                html`<div class="intro">
                    <div class="intro__chair" aria-hidden="true">🪑</div>
                    <h3>Five quick questions</h3>
                    <p>Tell us how you will use it and we will shortlist the recliners that fit. Takes under a minute, and you can skip any question.</p>
                </div>`,
            );
            patch(
                foot,
                html`<button type="button" class="finder__btn finder__btn--link" data-popup-close>Not now</button>
                    <span class="finder__gap"></span>
                    <button type="button" class="finder__btn finder__btn--primary" data-go="1">Start</button>`,
            );
        } else {
            patch(
                body,
                html`<p class="finder__why">${reason()}</p>
                    <div class="cards">
                        ${match().map(
                            (p) => html`<div class="card">
                                <a class="card__thumb" href="${here(p.href)}"><img src="${p.image}" alt="${p.name}" loading="lazy" decoding="async" /></a>
                                <div class="card__info">
                                    <span class="card__category">${p.category}</span>
                                    <span class="card__name">${p.name}</span>
                                    <span class="card__price">${p.price}</span>
                                    <a class="card__go" href="${here(p.href)}" aria-label="${'View range: ' + p.name}">View range</a>
                                </div>
                            </div>`,
                        )}
                    </div>
                    <p class="finder__note">Prices shown are indicative. Final price depends on size, upholstery and configuration.</p>`,
            );
            patch(
                foot,
                html`<button type="button" class="finder__btn finder__btn--ghost" data-restart>Start over</button>
                    <span class="finder__gap"></span>
                    <button type="button" class="finder__btn finder__btn--link" data-expert>Talk to an expert</button>
                    <button type="button" class="finder__btn finder__btn--primary" data-popup-close>Done</button>`,
            );
        }
    }

    const save = () => storage.set('session', STATE_KEY, JSON.stringify({ step, answers }));

    function go(next) {
        if (step === 0 && next === 1) track('finder_start');
        if (next > total && step <= total) track('finder_finish');
        step = next;
        // a new step : new controls (patched ones would keep the old step's checked radio)
        body.replaceChildren();
        foot.replaceChildren();
        save();
        if (step > total) storage.set('local', DONE_KEY, String(Date.now()));
        draw();
        // the old step's controls are gone: carry on from the new step's choices, or its main button
        body.scrollTop = 0;
        (body.querySelector('input:checked') ?? body.querySelector('input') ?? host.querySelector('.finder__btn--primary'))?.focus();
    }

    host.addEventListener('change', (event) => {
        const input = event.target.closest('[data-answer]');
        if (!input) return;
        answers = { ...answers, [input.dataset['answer']]: input.value };
        save();
        draw();
    });
    host.addEventListener('click', (event) => {
        const target = event.target;
        const goTo = target.closest('[data-go]');
        const skip = target.closest('[data-skip]');
        if (goTo) go(Number(goTo.dataset['go']));
        else if (skip) {
            // moves on without an answer: the question then rules nothing out
            const rest = { ...answers };
            delete rest[skip.dataset['skip']];
            answers = rest;
            go(step + 1);
        } else if (target.closest('[data-restart]')) {
            answers = {};
            go(0);
        } else if (target.closest('[data-expert]')) {
            // hands over to the enquiry popup, with the answers ready in its Message field
            const lines = questions.filter((q) => chosen(q.id)).map((q) => `${q.title} ${chosen(q.id)}`);
            note.set(lines.length ? `From the Recliner Finder:\n${lines.join('\n')}` : '');
            showPopup('enquiry');
        }
    });

    // reopening it carries on where it was
    try {
        const saved = JSON.parse(storage.get('session', STATE_KEY) ?? 'null');
        if (typeof saved?.step === 'number' && typeof saved.answers === 'object') {
            step = Math.min(Math.max(Math.trunc(saved.step), 0), total + 1);
            answers = saved.answers ?? {};
        }
    } catch {
        // nothing usable was saved: it starts from the intro
    }
    draw();
    // when it opens by itself : the admin's Popups & lead capture (components/Finder.tsx writes them)
    if (host.dataset['auto'] !== 'off' && !storage.get('local', DONE_KEY)) autoOpen('finder', Number(host.dataset['autoDelay']) || AUTO_DELAY_MS, Number(host.dataset['autoScroll']) || AUTO_SCROLL);
}
