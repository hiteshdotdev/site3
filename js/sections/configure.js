import { saleReaches, tradeUnit } from '../lib/bulk.js';
import { profile } from '../lib/account.js';
import { inr } from '../lib/cart.js';
import { $, $$ } from '../lib/dom.js';
import { shopApi } from '../lib/shop-api.js';
import { classes, html, on, patch, raw } from '../lib/view.js';
import { addsWords, chairPlace, pickVariant, priceChair, variantsOf, viewsAt } from '../lib/customise.js';

/** the seating and Manual / Motorised pictures (the same as components/ProductPage.tsx seatIcon / variantIcon) */
const svg = (inner) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${inner}</svg>`;
const SEAT_ONE = svg('<path d="M19 9V6a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v3"/><path d="M3 16a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-9a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z"/><path d="M5 18v2M19 18v2"/>');
const SEAT_MANY = svg('<path d="M20 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v3"/><path d="M2 16a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z"/><path d="M4 18v2M20 18v2M12 4v9"/>');
const LEVER = svg('<circle cx="8" cy="17" r="3"/><path d="m10.2 14.8 6.3-8.3"/><circle cx="17.5" cy="5.5" r="1.8"/>');
const BOLT = svg('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>');

/** an option tile's picture when the option has no image of its own : by its name, else its group's, else sliders */
const OPTION_ICONS = [
    [/cup/, svg('<path d="m6 8 1.75 12.28a2 2 0 0 0 2 1.72h4.54a2 2 0 0 0 2-1.72L18 8"/><path d="M5 8h14"/><path d="M7 15a6.47 6.47 0 0 1 5 0 6.47 6.47 0 0 0 5 0"/><path d="m12 8 1-6h2"/>')],
    [/pocket|storage/, svg('<path d="M4 4h16v7a8 8 0 0 1-16 0z"/><path d="m8 10 4 4 4-4"/>')],
    [/light|lamp|\bled\b/, svg('<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>')],
    [/usb|charg/, svg('<path d="M12 22v-5"/><path d="M9 8V2M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8z"/>')],
    [/console|table/, svg('<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8M19 12v8"/>')],
    [/space.?saver|slim|narrow/, svg('<path d="M12 4v16"/><path d="M3 12h6M6 9l3 3-3 3"/><path d="M21 12h-6M18 9l-3 3 3 3"/>')],
    [/wide|broad/, svg('<path d="M12 4v16"/><path d="M9 12H3M6 9l-3 3 3 3"/><path d="M15 12h6M18 9l3 3-3 3"/>')],
    [/swivel|glid|rock/, svg('<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>')],
    [/motor|control|remote/, svg('<rect x="7" y="2" width="10" height="20" rx="3"/><circle cx="12" cy="7" r="1.5"/><path d="M10 12h4M10 16h4"/>')],
    [/leather|fabric|uphol|velvet/, svg('<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 12 10 5 10-5"/><path d="m2 17 10 5 10-5"/>')],
    [/size|shape/, svg('<path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z"/><path d="m14.5 12.5 2-2M11.5 9.5l2-2M8.5 6.5l2-2M17.5 15.5l2-2"/>')],
    [/arm|seat|recliner|lounger|corner|chair/, SEAT_ONE],
];
const SLIDERS = svg('<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M2 14h4M10 8h4M18 16h4"/>');
const iconFor = (text) => OPTION_ICONS.find(([re]) => re.test(text))?.[1];
const optionIcon = (o, g) => iconFor(`${o.name} ${o.id}`.toLowerCase()) ?? iconFor(`${g.name} ${g.id}`.toLowerCase()) ?? SLIDERS;

/**
 * The configurator of a chair's page (components/ProductPage.tsx `[data-config]`, CUSTOMISATION_REBUILD_PLAN.md) :
 * the seating and Manual / Motorised with their prices, then each customisation as a section of tiles, the ₹0
 * standard already picked. The price box and a breakdown follow every pick ; a pick that breaks a rule takes away
 * what depended on it and says so, with Undo.
 *
 * Every figure here is worked out by public/js/lib/customise.js, the twin of the server's rules, for speed. After
 * each change the server prices the same choice (Cart Quote) and its figure replaces this one : what the page
 * shows last is what the cart and the order charge.
 *
 * Returns what the page's Buy now needs : the choice, whether it can be bought, and a way to listen for changes.
 */
export function configurator(article, { name, onChange = () => {} }) {
    const box = $('[data-config]', article);
    if (!box) return null;
    const cfg = JSON.parse(box.dataset['config']);
    const body = $('[data-cfg-body]', box);
    const sumBox = $('[data-price-cfg]', article);
    const priceBox = $('.price', article);
    const groups = cfg.groups ?? [];
    const product = cfg;
    const variants = variantsOf({ ...product, variants: cfg.variants });
    const own = pickVariant({ ...product, variants: cfg.variants }) ?? variants[0];

    const state = {
        seats: own?.seats ?? product.seats,
        power: own?.power ?? (product.mechanism === 'motorised' ? 'motorised' : 'manual'),
        picks: [],
        /** the groups open, by id : the first is open to start with */
        open: new Set(groups.slice(0, 1).map((g) => g.id)),
        /** what the last change took away, and the state before it, for Undo */
        undo: null,
        /** the server's word on the current choice : { key, unitPrice, unitMrp, problem } */
        server: null,
    };
    const full = { ...product, variants: cfg.variants };
    const variant = () => pickVariant(full, state.seats, state.power) ?? pickVariant(full, state.seats) ?? own;

    /** what one chair costs at a listed price : today's sale share, or a franchise partner's own rate (C12a) */
    const listedToPrice = (listed) => {
        const pct = profile.get()?.tradePct ?? null;
        const share = cfg.saleShare ? cfg.saleShare.sale / cfg.saleShare.own : 1;
        const sale = share < 1 ? Math.round(listed * share) : null;
        if (pct) {
            const base = tradeUnit(listed, pct);
            const reaches = sale && saleReaches(cfg.saleAudience, 'franchise_partner');
            return reaches ? Math.max(base - Math.round(base * (1 - share)), Math.round(listed * 0.1)) : base;
        }
        return sale ?? listed;
    };

    /** the chair as picked now : its lines, its total and its MRP */
    function priced() {
        const v = variant();
        if (!v) return null;
        const r = priceChair(full, groups, state.picks, v, listedToPrice);
        const mrpChair = v.mrp ? Math.round((v.mrp * r.listed) / v.price) : r.listed;
        return { v, r, total: r.chairPrice + r.total, mrp: Math.max(mrpChair, r.chairPrice) + r.total };
    }

    /** settles the picks (a dependent option without its parent goes, a required group starts on its default) */
    function settle(before) {
        const p = priced();
        if (!p) return [];
        const kept = p.r.kept;
        const gone = state.picks.filter((id) => !kept.includes(id));
        state.picks = kept;
        if (gone.length && before) {
            const names = gone.map((id) => groups.flatMap((g) => g.options).find((o) => o.id === id)?.name).filter(Boolean);
            if (names.length) state.undo = { names, before };
        }
        return gone;
    }

    const snap = () => ({ seats: state.seats, power: state.power, picks: [...state.picks] });

    function change(fn) {
        const before = snap();
        state.undo = null;
        fn();
        settle(before);
        draw();
    }

    // ── drawing ──

    const seatings = () => [...new Set(variants.map((v) => v.seats))];
    const powersFor = (seats) => variants.filter((v) => v.seats === seats).map((v) => v.power);

    function draw() {
        const p = priced();
        const v = p?.v;
        const views = v ? viewsAt(full, groups, state.picks, chairPlace(full, v.price, v)) : [];
        const picked = new Set([...state.picks]);
        const head = [];
        const seatList = seatings();
        if (seatList.length > 1) {
            head.push(html`<div class="cfg__choice">
                <p class="cfg__label" id="cfg-seats">Seating <span class="cfg__now">${state.seats === 1 ? 'Single seater' : `${state.seats}-seater`}</span></p>
                <div class="cfg__chips cfg__chips--${Math.min(seatList.length, 3)}" role="radiogroup" aria-labelledby="cfg-seats">
                    ${seatList.map((n) => {
                        const cell = pickVariant(full, n, state.power) ?? pickVariant(full, n);
                        return html`<button type="button" role="radio" class="cfg__chip" aria-checked="${String(state.seats === n)}" data-cfg-seats="${n}">
                            <span class="cfg__ic">${raw(n === 1 ? SEAT_ONE : SEAT_MANY)}</span>
                            <span class="cfg__ct"><b>${n === 1 ? 'Single seater' : `${n}-seater`}</b><small>${cell ? inr(listedToPrice(cell.price)) : 'Price on request'}</small></span>
                        </button>`;
                    })}
                </div>
            </div>`);
        }
        const powers = powersFor(state.seats);
        if (powers.length > 1) {
            const lo = Math.min(...powers.map((pw) => pickVariant(full, state.seats, pw)?.price ?? Infinity));
            head.push(html`<div class="cfg__choice">
                <p class="cfg__label" id="cfg-power">Manual or motorised <span class="cfg__now">${state.power === 'manual' ? 'Manual' : 'Motorised'}</span></p>
                <div class="cfg__chips cfg__chips--2" role="radiogroup" aria-labelledby="cfg-power">
                    ${powers.map((pw) => {
                        const cell = pickVariant(full, state.seats, pw);
                        const extra = cell && Number.isFinite(lo) && cell.price > lo ? listedToPrice(cell.price) - listedToPrice(lo) : 0;
                        return html`<button type="button" role="radio" class="cfg__chip" aria-checked="${String(state.power === pw)}" data-cfg-power="${pw}">
                            <span class="cfg__ic">${raw(pw === 'manual' ? LEVER : BOLT)}</span>
                            <span class="cfg__ct"><b>${pw === 'manual' ? 'Manual' : 'Motorised'}</b><small>${pw === 'manual' ? 'Pull a lever to recline' : 'Recline at the press of a button'}</small></span>
                            <em class="cfg__tag">${cell ? (extra ? `+ ${inr(extra)}` : inr(listedToPrice(cell.price))) : ''}</em>
                        </button>`;
                    })}
                </div>
            </div>`);
        }
        const headBox = head.length ? html`<div class="cfg__base">${head}</div>` : '';
        const sections = views.map((gv) => {
            const g = gv.group;
            const chosen = gv.options.filter((x) => x.included || picked.has(x.option.id));
            const anyOk = gv.options.some((x) => x.ok);
            const added = chosen.reduce((s, x) => s + (x.included ? 0 : x.amount), 0);
            const open = state.open.has(g.id);
            const sum = chosen.length ? chosen.map((x) => x.option.name).join(', ') : anyOk ? 'None' : 'Not available yet';
            const none = g.choice !== 'many' && !g.required && !gv.defaultOptionId;
            return html`<section class="${classes('cfg__group', open && 'is-open')}" data-cfg-group="${g.id}">
                <button type="button" class="cfg__head" aria-expanded="${String(open)}" data-cfg-toggle="${g.id}">
                    <span class="cfg__name">${g.name}${g.required ? html`<span class="cfg__req" aria-hidden="true"> *</span>` : ''}</span>
                    <span class="cfg__picked"><b>${sum}</b>${added > 0 ? html`<em>+ ${inr(added)}</em>` : chosen.some((x) => x.included) ? html`<em class="is-incl">Included</em>` : ''}</span>
                    <span class="cfg__caret" aria-hidden="true"></span>
                </button>
                ${open
                    ? html`<div class="cfg__panel">
                          ${g.description ? html`<p class="cfg__hint">${g.description}</p>` : ''}
                          ${!anyOk ? html`<p class="cfg__locked">${gv.options[0]?.why}.</p>` : ''}
                          <div class="${classes('cfg__opts', g.id === 'upholstery' && 'cfg__opts--swatches')}" role="${g.choice === 'many' ? 'group' : 'radiogroup'}" aria-label="${g.name}">
                              ${none
                                  ? html`<button type="button" class="cfg__opt" role="radio" aria-checked="${String(!chosen.length)}" data-cfg-none="${g.id}">
                                        <span class="cfg__sw cfg__sw--none" aria-hidden="true"></span><span class="cfg__on">None</span><span class="cfg__pr">₹0</span>
                                    </button>`
                                  : ''}
                              ${gv.options.map((x) => {
                                  const isOn = x.included || picked.has(x.option.id);
                                  return html`<button type="button" class="${classes('cfg__opt', x.included && 'is-incl', !x.ok && 'is-locked')}" role="${g.choice === 'many' ? 'checkbox' : 'radio'}" aria-checked="${String(isOn)}" ${on('aria-disabled="true"', !x.ok || x.included)} data-cfg-pick="${x.option.id}" title="${x.option.description || x.option.name}">
                                      ${x.option.image ? html`<img class="cfg__sw" src="${x.option.image}" alt="" width="40" height="40" loading="lazy" />` : html`<span class="cfg__sw cfg__sw--ic" aria-hidden="true">${raw(optionIcon(x.option, g))}</span>`}
                                      <span class="cfg__on">${x.option.name}</span>
                                      <span class="cfg__pr">${addsWords(x)}</span>
                                      ${!x.ok ? html`<span class="cfg__why">${x.why}</span>` : ''}
                                  </button>`;
                              })}
                          </div>
                      </div>`
                    : ''}
            </section>`;
        });
        const undo = state.undo
            ? html`<p class="cfg__undo" role="status"><span>Removed ${state.undo.names.join(' and ')}: ${state.undo.names.length > 1 ? 'they need' : 'it needs'} what you just changed.</span><button type="button" data-cfg-undo>Undo</button></p>`
            : '';
        patch(body, html`${headBox}${undo}<div class="cfg__groups">${sections}</div>`);
        drawPrice(p);
        onChange();
        check();
    }

    /** the price box and the breakdown under the picker */
    function drawPrice(p) {
        if (!p) return;
        const s = state.server;
        const total = s && s.key === keyNow() && s.unitPrice != null ? s.unitPrice : p.total;
        const mrp = s && s.key === keyNow() && s.unitMrp != null ? s.unitMrp : p.mrp;
        if (priceBox) {
            const now = $('.price__now', priceBox);
            const was = $('.price__was', priceBox);
            const off = $('.price__off', priceBox);
            if (now) now.textContent = inr(total);
            if (was) {
                was.textContent = mrp > total ? inr(mrp) : '';
                was.hidden = !(mrp > total);
            }
            if (off) {
                const pct = mrp > total ? Math.round(((mrp - total) / mrp) * 100) : 0;
                off.textContent = pct ? `${pct}% off` : '';
                off.hidden = !pct;
            }
            const note = $('[data-price-trade-note]', priceBox);
            const pct = profile.get()?.tradePct ?? null;
            if (note) {
                note.hidden = !pct;
                note.textContent = pct ? `Your franchise price · ${pct}% off the chair; options at their price` : '';
            }
        }
        if (!sumBox) return;
        // under the price : only what the picks add to the chair (the total is the price above), and the server's refusal
        const v = p.v;
        const seat = p.r.options.find((o) => o.effect === 'seat_price');
        const adds = p.r.options.filter((o) => !o.effect && !o.included && o.amount > 0);
        const rows = [];
        if (adds.length || seat) {
            const chairLabel = `${v.seats > 1 ? `${v.seats}-seater` : 'Chair'} · ${v.power === 'manual' ? 'Manual' : 'Motorised'}`;
            rows.push(html`<li><span>${chairLabel}${seat ? html`<small>${seat.name}: ${p.r.seatPrice?.pct}% of the ${p.r.seatPrice?.base} price</small>` : ''}</span><b>${inr(p.r.chairPrice)}</b></li>`);
            for (const o of adds) {
                const per = o.unit === 'seat' ? 'seats' : o.unit === 'arm' ? 'arms' : o.unit === 'between_seats' ? 'gaps' : '';
                rows.push(html`<li><span>${o.groupName}: ${o.name}${o.count > 1 && per ? html`<small>${inr(o.amount / o.count)} × ${o.count} ${per}</small>` : ''}</span><b>+ ${inr(o.amount)}</b></li>`);
            }
        }
        const checking = !s || s.key !== keyNow();
        const problem = s?.problem ? html`<p class="price__cfg-bad" role="alert">${s.problem}</p>` : '';
        patch(sumBox, html`${rows.length ? html`<ul class="price__adds">${rows}</ul>` : ''}${problem}`);
        sumBox.hidden = !rows.length && !s?.problem;
        // the server has priced this very choice and found nothing wrong (the page's tests wait on it)
        sumBox.dataset['checked'] = String(!checking && !s?.problem);
    }

    // ── the server's word : the same choice priced by Cart Quote ──
    const keyNow = () => JSON.stringify([state.seats, state.power, [...state.picks].sort(), profile.get()?.tradePct ?? null]);
    let timer = 0;
    let ticket = 0;
    function check() {
        clearTimeout(timer);
        const key = keyNow();
        if (state.server?.key === key) return;
        timer = setTimeout(() => {
            const mine = ++ticket;
            shopApi('quote', { lines: [{ id: cfg.id, name, seats: state.seats, power: state.power, optionIds: state.picks, qty: 1 }] })
                .then((q) => {
                    if (mine !== ticket) return;
                    const line = q?.lines?.[0];
                    const problem = q?.unavailable?.[0]?.reason || q?.needsChoice?.[0]?.reason || '';
                    state.server = { key, unitPrice: line?.unitPrice ?? null, unitMrp: line?.unitMrp ?? null, problem };
                    drawPrice(priced());
                    onChange();
                })
                .catch(() => {
                    // the page's own figure stays ; the cart asks the server again before anything is paid
                    if (mine === ticket) state.server = { key, unitPrice: null, unitMrp: null, problem: '' };
                    drawPrice(priced());
                });
        }, 350);
    }

    // ── the clicks ──
    box.addEventListener('click', (event) => {
        const t = event.target instanceof Element ? event.target : null;
        if (!t) return;
        const seats = t.closest('[data-cfg-seats]');
        const power = t.closest('[data-cfg-power]');
        const toggle = t.closest('[data-cfg-toggle]');
        const pick = t.closest('[data-cfg-pick]');
        const none = t.closest('[data-cfg-none]');
        if (t.closest('[data-cfg-undo]') && state.undo) {
            const b = state.undo.before;
            state.undo = null;
            Object.assign(state, { seats: b.seats, power: b.power, picks: b.picks });
            draw();
        } else if (seats) {
            change(() => {
                state.seats = Number(seats.dataset['cfgSeats']);
                if (!pickVariant(full, state.seats, state.power)) state.power = pickVariant(full, state.seats)?.power ?? state.power;
            });
        } else if (power) {
            change(() => (state.power = power.dataset['cfgPower']));
        } else if (toggle) {
            const id = toggle.dataset['cfgToggle'];
            state.open.has(id) ? state.open.delete(id) : state.open.add(id);
            draw();
        } else if (pick && pick.getAttribute('aria-disabled') !== 'true') {
            const id = pick.dataset['cfgPick'];
            const g = groups.find((x) => x.options.some((o) => o.id === id));
            change(() => {
                if (g?.choice === 'many') state.picks = state.picks.includes(id) ? state.picks.filter((x) => x !== id) : [...state.picks, id];
                else state.picks = [...state.picks.filter((x) => !g?.options.some((o) => o.id === x)), id];
            });
        } else if (none) {
            const g = groups.find((x) => x.id === none.dataset['cfgNone']);
            change(() => (state.picks = state.picks.filter((x) => !g?.options.some((o) => o.id === x))));
        }
    });
    // a franchise partner signing in sees their own price ; signing out, the page's
    profile.watch(() => draw());

    // start on every group's default (the ₹0 standard), as the server would
    for (const g of groups) {
        if (g.choice === 'many') continue;
        const c = (cfg.customisations ?? []).find((x) => x.groupId === g.id);
        const def = c?.defaultOptionId || g.defaultOptionId;
        if (def && !(c?.includedOptionIds ?? []).length) state.picks.push(def);
    }
    settle(null);
    draw();

    return {
        /** what goes in the cart : the seating, the mechanism and the option ids (the server prices them again) */
        choice: () => {
            const v = variant();
            return {
                seats: v?.seats ?? state.seats,
                power: v?.power ?? state.power,
                optionIds: [...state.picks],
                seating: v && v.seats > 1 ? `${v.seats}-seater` : v ? 'Single seater' : '',
                mechanism: v ? (v.power === 'manual' ? 'Manual' : 'Motorised') : '',
                est: priced()?.total ?? 0,
            };
        },
        /** why it can't go in the cart yet ('' : it can) */
        blocked: () => {
            const p = priced();
            if (!p) return 'This chair is not sold in that seating.';
            if (p.r.missing.length) return `Choose ${p.r.missing.join(' and ')} first`;
            if (state.server?.key === keyNow() && state.server.problem) return state.server.problem;
            return '';
        },
        unitPrice: () => {
            const p = priced();
            const s = state.server;
            return s && s.key === keyNow() && s.unitPrice != null ? s.unitPrice : (p?.total ?? 0);
        },
    };
}

/** the configurator's groups as the noscript line reads them (kept for the page's tests) */
export const configGroups = (article) => $$('[data-cfg-group]', article).map((g) => g.dataset['cfgGroup']);
