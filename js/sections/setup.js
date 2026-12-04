import { saleReaches, tradeUnit } from '../lib/bulk.js';
import { profile } from '../lib/account.js';
import { addSetup, GST_WORDS, inr } from '../lib/cart.js';
import { $, link, storage } from '../lib/dom.js';
import { emailError, nameError, phoneError } from '../lib/validators.js';
import { shopApi } from '../lib/shop-api.js';
import { toast } from '../lib/toast.js';
import { classes, html, on, patch } from '../lib/view.js';
import { addsWords, armPlace, mergedProduct, POWER_TOKEN, priceAt, roomPlace, rowWidthCm, seatPlace, seatPriceOf, variantPrice, variantsOf, viewsAt } from '../lib/customise.js';

/**
 * Build your home theatre (pages/home-theater-recliners/build.tsx, CUSTOMISATION_REBUILD_PLAN.md).
 *
 * The row is drawn as it stands : arm, seat, arm, seat, arm. Arm `i` sits to the LEFT of seat `i`, so a row of n seats
 * has n + 1 arms and the arm between two seats is SHARED — built once, charged once. A click on a seat opens what that
 * seat can be (its chair, Manual or Motorised, its options) ; a click on an arm opens what that arm can have (and,
 * between two seats, a console or a table). The room takes what is chosen once for the row (the arm style).
 *
 * A price shows the moment anything changes (lib/customise.js, the twin of the server's rules) ; then the Setup Quote
 * API prices the same row from the database, and its figure replaces this one. Add to cart puts the whole row in as
 * ONE line, which the server prices as a row again. A row the website can't sell goes to the team as the row itself.
 *
 * The build is kept on this device as it changes, and Share makes a link that opens it again.
 */
const KEEP = 'lnBuild';
const MAX_SEATS = 8;

export default function setup(section) {
    const data = JSON.parse(section.dataset['setup'] ?? 'null');
    const root = $('[data-builder]', section);
    if (!data?.chairs?.length || !root) return;
    const chairs = data.chairs;
    const groups = data.groups ?? [];
    const byId = new Map(chairs.map((c) => [c.id, c]));
    const product = (id) => byId.get(id)?.config ?? null;

    // ── the build ──
    const seatOf = (productId, power) => {
        const c = byId.get(productId) ?? chairs[0];
        const sp = seatPlace(c.config, power ?? null) ?? seatPlace(c.config, null);
        const s = { productId: c.id, power: sp?.variant.power ?? power ?? (c.config.mechanism === 'motorised' ? 'motorised' : 'manual'), colour: c.colours[0] ?? '', picks: [] };
        settleSeat(s);
        return s;
    };
    const blank = (n = 3) => {
        const s = { seatW: 60, armW: 15, room: [], seats: [], arms: [], sel: { kind: 'seat', i: 0 } };
        for (let i = 0; i < n; i++) s.seats.push(seatOf(chairs[0].id));
        s.arms = Array.from({ length: n + 1 }, () => ({ picks: [] }));
        return s;
    };
    let state = restore() ?? blank();

    /**
     * Send this row to our team (a row the website can't sell) : the customer's name and mobile here, in the builder,
     * and the row itself (every seat, arm and option, with the link that opens it) goes as the enquiry's message.
     */
    const team = { open: false, sending: false, done: '', error: '', errors: {}, name: '', phone: '', email: '', city: '', note: '' };

    /** a build from the share link (?build=) or kept on this device ; only chairs still offered */
    function restore() {
        const read = (text) => {
            try {
                const v = JSON.parse(text);
                const seats = (v?.seats ?? []).filter((x) => byId.has(x.productId)).slice(0, MAX_SEATS);
                if (!seats.length) return null;
                const s = {
                    seatW: Number(v.seatW) > 0 ? Number(v.seatW) : 60,
                    armW: Number(v.armW) > 0 ? Number(v.armW) : 15,
                    room: Array.isArray(v.room) ? v.room.map(String) : [],
                    seats: seats.map((x) => ({ productId: x.productId, power: x.power === 'motorised' ? 'motorised' : 'manual', colour: String(x.colour ?? ''), picks: Array.isArray(x.picks) ? x.picks.map(String) : [] })),
                    arms: Array.from({ length: seats.length + 1 }, (_, i) => ({ picks: Array.isArray(v.arms?.[i]?.picks) ? v.arms[i].picks.map(String) : [] })),
                    sel: { kind: 'seat', i: 0 },
                };
                s.seats.forEach(settleSeat);
                return s;
            } catch {
                return null;
            }
        };
        const shared = new URLSearchParams(location.search).get('build');
        return (shared && read(shared)) || read(storage.get('local', KEEP) ?? 'null');
    }
    const keep = () => storage.set('local', KEEP, JSON.stringify(shape()));
    /** the build as kept and shared : no selection, no prices */
    const shape = () => ({ seatW: state.seatW, armW: state.armW, room: state.room, seats: state.seats.map(({ productId, power, colour, picks }) => ({ productId, power, colour, picks })), arms: state.arms.map((a) => ({ picks: a.picks })) });

    // ── the rules, the page's copy (lib/customise.js) ──
    /** what one chair costs at a listed price : the sale share, or a franchise partner's own rate (C12a) */
    const listedToPrice = (cfg, listed) => {
        const pct = profile.get()?.tradePct ?? null;
        const share = cfg.saleShare ? cfg.saleShare.sale / cfg.saleShare.own : 1;
        const sale = share < 1 ? Math.round(listed * share) : null;
        if (pct) {
            const base = tradeUnit(listed, pct);
            return sale && saleReaches(cfg.saleAudience, 'franchise_partner') ? Math.max(base - Math.round(base * (1 - share)), Math.round(listed * 0.1)) : base;
        }
        return sale ?? listed;
    };
    /** a seat's place : its chair's one-seat variant, else (price on request) a place priced at nothing */
    function seatPlaceOf(s) {
        const cfg = product(s.productId);
        const sp = cfg ? seatPlace(cfg, s.power) : null;
        if (sp) return sp;
        return { variant: null, place: { target: { price: 0, seats: 1, arms: 0 }, power: s.power, units: ['seat'], groups: 'seat' } };
    }
    function settleSeat(s) {
        const cfg = product(s.productId);
        if (!cfg) return;
        const { place } = seatPlaceOf(s);
        // every pick-one group starts on its default (the ₹0 standard), as the server would
        if (!s.started) {
            for (const g of cfg.groups) {
                if (g.choice === 'many' || g.roomLevel) continue;
                const c = (cfg.customisations ?? []).find((x) => x.groupId === g.id);
                const def = c?.defaultOptionId || g.defaultOptionId;
                if (def && !s.picks.includes(def) && !(c?.includedOptionIds ?? []).length) s.picks.push(def);
            }
            s.started = true;
        }
        s.picks = priceAt(cfg, cfg.groups, s.picks, place).kept;
    }
    function seatPrice(s) {
        const cfg = product(s.productId);
        const { variant, place } = seatPlaceOf(s);
        const first = priceAt(cfg, cfg.groups, s.picks, place);
        if (!variant) return { chair: null, options: first, total: first.total };
        const listed = first.seatPrice ? (seatPriceOf(first.seatPrice.pct, variantPrice(cfg, 1, first.seatPrice.base)) ?? variant.price) : variant.price;
        const chair = listedToPrice(cfg, listed);
        const options = priceAt(cfg, cfg.groups, s.picks, { ...place, target: { ...place.target, price: chair } });
        return { chair, options, total: chair + options.total, seatPrice: first.seatPrice };
    }
    /** what is chosen beside arm i (a rule on an arm may need it) */
    const besideOf = (i) => [i - 1, i].filter((k) => k >= 0 && k < state.seats.length).map((k) => state.seats[k]);
    function armOf(i) {
        const beside = besideOf(i);
        const extra = new Set(beside.flatMap((s) => [...s.picks, POWER_TOKEN[s.power]]));
        for (const s of beside) for (const c of product(s.productId)?.customisations ?? []) for (const id of c.includedOptionIds ?? []) extra.add(id);
        return { merged: mergedProduct(beside.map((s) => product(s.productId))), place: armPlace(i, state.seats.length, beside[0]?.power ?? 'manual', extra), shared: beside.length === 2 };
    }
    const armPrice = (i) => {
        const a = armOf(i);
        return priceAt(a.merged, groups, state.arms[i].picks, a.place);
    };
    function roomOf() {
        const extra = new Set(state.seats.flatMap((s) => [...s.picks, POWER_TOKEN[s.power]]));
        return { merged: mergedProduct(state.seats.map((s) => product(s.productId))), place: roomPlace(state.seats.length, state.seats[0]?.power ?? 'manual', extra) };
    }
    const roomPrice = () => {
        const r = roomOf();
        return priceAt(r.merged, groups, state.room, r.place);
    };
    /** settles every arm and the room after a change (a console only between seats, a rule needing a seat's pick) */
    function settleAll() {
        state.seats.forEach(settleSeat);
        state.arms.forEach((a, i) => (a.picks = armPrice(i).kept));
        // the room starts on its defaults too
        const r = roomOf();
        for (const gv of viewsAt(r.merged, groups, state.room, r.place)) {
            if (gv.group.choice === 'many' || !gv.defaultOptionId) continue;
            if (!gv.options.some((x) => state.room.includes(x.option.id) || x.included)) state.room.push(gv.defaultOptionId);
        }
        state.room = roomPrice().kept;
    }

    /** the whole row by the page's rules, until the server answers */
    function estimate() {
        const seats = state.seats.map(seatPrice);
        const arms = state.arms.map((_, i) => armPrice(i));
        const room = roomPrice();
        const onRequest = seats.some((s) => s.chair == null);
        const total = seats.reduce((n, s) => n + s.total, 0) + arms.reduce((n, a) => n + a.total, 0) + room.total;
        const missing = [...seats.flatMap((s, i) => s.options.missing.map((g) => `Seat ${i + 1}: ${g}`)), ...room.missing.map((g) => `Room: ${g}`)];
        return { seats, arms, room, total, onRequest, missing };
    }

    // ── the server's word (Setup Quote) ──
    const body = () => ({
        room: { seatWidthCm: state.seatW, armWidthCm: state.armW, optionIds: state.room },
        seats: state.seats.map((s) => ({ productId: s.productId, power: s.power, colour: s.colour, optionIds: s.picks })),
        arms: state.arms.map((a) => ({ optionIds: a.picks })),
    });
    const keyNow = () => JSON.stringify([body(), profile.get()?.tradePct ?? null]);
    let server = null;
    let maxOnline = 3;
    let timer = 0;
    let ticket = 0;
    function ask() {
        clearTimeout(timer);
        const key = keyNow();
        if (server?.key === key) return;
        timer = setTimeout(() => {
            const mine = ++ticket;
            shopApi('setup-quote', body())
                .then((q) => {
                    if (mine !== ticket) return;
                    maxOnline = Number(q?.maxSeatsInCart ?? maxOnline);
                    server = { key, q };
                    drawSummary();
                })
                .catch((error) => {
                    if (mine !== ticket) return;
                    server = { key, q: null, error: error?.message || 'The price could not be checked. Try again in a moment.' };
                    drawSummary();
                });
        }, 350);
    }

    // ── drawing ──
    function draw() {
        settleAll();
        keep();
        drawBuilder();
        drawSummary();
        ask();
    }

    const powerWord = (p) => (p === 'manual' ? 'Manual' : 'Motorised');
    const cm2ft = (cm) => {
        const inches = Math.round(cm / 2.54);
        return `${Math.floor(inches / 12)} ft ${inches % 12} in`;
    };

    function drawBuilder() {
        const n = state.seats.length;
        const est = estimate();
        const width = rowWidthCm(n, state.seatW, state.armW);
        const r = roomOf();
        const roomViews = viewsAt(r.merged, groups, state.room, r.place);
        const sel = state.sel;
        patch(
            root,
            html`<div class="htb__grid">
                <div class="htb__main">
                    <section class="htb__card htb__room" aria-labelledby="htb-room">
                        <h2 class="htb__h2" id="htb-room">Your room</h2>
                        <div class="htb__fields">
                            <div class="htb__field">
                                <span class="htb__lab" id="htb-n">Seats in the row</span>
                                <div class="htb__stepper" role="group" aria-labelledby="htb-n">
                                    <button type="button" data-n="-1" aria-label="One seat fewer" ${on('disabled', n <= 1)}>−</button>
                                    <output aria-live="polite">${n}</output>
                                    <button type="button" data-n="1" aria-label="One seat more" ${on('disabled', n >= MAX_SEATS)}>+</button>
                                </div>
                            </div>
                            <label class="htb__field"><span class="htb__lab">Seat width <small>cm</small></span><input type="number" min="40" max="120" value="${state.seatW}" data-in="seatW" /></label>
                            <label class="htb__field"><span class="htb__lab">Arm width <small>cm</small></span><input type="number" min="6" max="40" value="${state.armW}" data-in="armW" /></label>
                        </div>
                        ${roomViews.map((gv) => groupView(gv, 'room', state.room))}
                        <p class="htb__width">${width ? html`Row width <b>${(width / 100).toFixed(2)} m</b> (${cm2ft(width)}) · ` : ''}${n} ${n === 1 ? 'seat' : 'seats'} · ${n + 1} arms${n > 1 ? `, ${n - 1} shared` : ''}. Leave room behind the row for the recline.</p>
                    </section>

                    <section class="htb__card" aria-labelledby="htb-row">
                        <h2 class="htb__h2" id="htb-row">Your row <small>Click a seat or an arm</small></h2>
                        <div class="htb__rowwrap">
                            <div class="htb__row">
                                ${state.arms.map((a, i) => {
                                    const ap = est.arms[i];
                                    const shared = i > 0 && i < n;
                                    const dots = ap.options.filter((o) => o.amount > 0 || o.included);
                                    return html`${html`<button type="button" class="${classes('htb__arm', shared && 'is-shared')}" aria-pressed="${String(sel.kind === 'arm' && sel.i === i)}" data-sel="arm" data-i="${i}" aria-label="${`Arm ${i + 1}${shared ? ', shared' : ''}${dots.length ? ', ' + dots.map((o) => o.name).join(', ') : ''}`}">
                                        <span class="htb__an">A${i + 1}</span>
                                        <span class="htb__dots">${dots.slice(0, 4).map(() => html`<i></i>`)}</span>
                                    </button>`}${i < n ? seatButton(i, est.seats[i]) : ''}`;
                                })}
                            </div>
                        </div>
                        <p class="htb__legend"><span><i class="htb__key htb__key--seat"></i>Seat</span><span><i class="htb__key"></i>End arm</span><span><i class="htb__key htb__key--shared"></i>Shared arm</span><span><i class="htb__key htb__key--dot"></i>An option on that arm</span></p>
                    </section>

                    ${sel.kind === 'seat' ? seatPanel(sel.i, est.seats[sel.i]) : armPanel(sel.i)}
                </div>
                <aside class="htb__sum" data-sum aria-live="polite"></aside>
            </div>`,
        );
    }

    function seatButton(i, p) {
        const s = state.seats[i];
        const c = byId.get(s.productId);
        const cfg = c.config;
        const uph = s.picks.map((id) => cfg.groups.flatMap((g) => g.options).find((o) => o.id === id)).find((o) => o && cfg.groups.find((g) => g.options.includes(o))?.name === 'Upholstery');
        const fixed = p.options.options.some((o) => o.effect === 'seat_price');
        return html`<button type="button" class="htb__seat" aria-pressed="${String(state.sel.kind === 'seat' && state.sel.i === i)}" data-sel="seat" data-i="${i}">
            <span class="htb__sn">Seat ${i + 1}</span>
            <strong>${c.name}</strong>
            <span class="htb__sd">${fixed ? 'Fixed seat' : powerWord(s.power)}${uph ? ` · ${uph.name}` : ''}</span>
            <span class="htb__sp">${p.chair == null ? 'Price on request' : inr(p.total)}</span>
        </button>`;
    }

    /** one group's options as tiles (`where` : seat, arm or room ; `picked` : that place's picks) */
    function groupView(gv, where, picked) {
        const g = gv.group;
        const none = g.choice !== 'many' && !g.required && !gv.defaultOptionId;
        const chosen = gv.options.filter((x) => x.included || picked.includes(x.option.id));
        return html`<fieldset class="htb__group">
            <legend>${g.name}${g.required ? html`<span class="htb__req" aria-hidden="true"> *</span>` : ''}</legend>
            <div class="htb__opts">
                ${none ? html`<button type="button" class="htb__opt" aria-pressed="${String(!chosen.length)}" data-none="${g.id}" data-where="${where}"><span class="htb__on">None</span><span class="htb__pr">₹0</span></button>` : ''}
                ${gv.options.map((x) => {
                    const isOn = x.included || picked.includes(x.option.id);
                    return html`<button type="button" class="${classes('htb__opt', x.included && 'is-incl', !x.ok && 'is-locked')}" aria-pressed="${String(isOn)}" ${on('aria-disabled="true"', !x.ok || x.included)} data-pick="${x.option.id}" data-where="${where}" title="${x.option.description || x.option.name}">
                        ${x.option.image ? html`<img src="${x.option.image}" alt="" width="32" height="32" loading="lazy" />` : ''}
                        <span class="htb__on">${x.option.name}</span>
                        <span class="htb__pr">${addsWords(x)}</span>
                        ${!x.ok ? html`<span class="htb__why">${x.why}</span>` : ''}
                    </button>`;
                })}
            </div>
        </fieldset>`;
    }

    function seatPanel(i, p) {
        const s = state.seats[i];
        const c = byId.get(s.productId);
        const cfg = c.config;
        const powers = [...new Set(variantsOf(cfg).filter((v) => v.seats === 1).map((v) => v.power))];
        const fixed = p.options.options.some((o) => o.effect === 'seat_price');
        const views = viewsAt(cfg, cfg.groups, s.picks, seatPlaceOf(s).place);
        return html`<section class="htb__card htb__panel" aria-labelledby="htb-panel">
            <div class="htb__panelhead">
                <h2 class="htb__h2" id="htb-panel">Seat ${i + 1}</h2>
                ${state.seats.length > 1 ? html`<button type="button" class="htb__link" data-act="copy-seat">Copy this seat to all seats</button>` : ''}
            </div>
            <div class="htb__fields">
                <label class="htb__field htb__field--wide"><span class="htb__lab">Chair</span>
                    <select data-in="chair">${chairs.map((x) => {
                        const from = variantsOf(x.config).filter((v) => v.seats === 1);
                        return html`<option value="${x.id}" ${on('selected', x.id === s.productId)}>${x.name} · ${from.length ? 'from ' + inr(Math.min(...from.map((v) => listedToPrice(x.config, v.price)))) : 'price on request'}</option>`;
                    })}</select>
                </label>
                ${c.colours.length > 1 ? html`<label class="htb__field"><span class="htb__lab">Colour</span><select data-in="colour">${c.colours.map((x) => html`<option ${on('selected', x === s.colour)}>${x}</option>`)}</select></label>` : ''}
            </div>
            ${powers.length > 1
                ? html`<div class="htb__chips" role="radiogroup" aria-label="Manual or motorised">${powers.map((pw) => {
                      const price = variantPrice(cfg, 1, pw);
                      return html`<button type="button" class="htb__chip" role="radio" aria-checked="${String(s.power === pw)}" data-power="${pw}" ${on('disabled', fixed)}><span>${powerWord(pw)}</span><small>${price ? inr(listedToPrice(cfg, price)) : ''}</small></button>`;
                  })}</div>`
                : ''}
            ${fixed ? html`<p class="htb__note">A fixed seat doesn't recline: it costs ${p.seatPrice?.pct}% of this chair's manual price.</p>` : ''}
            ${p.chair == null ? html`<p class="htb__note">${c.name}'s price is on request : our team prices it with your row.</p>` : ''}
            ${views.map((gv) => groupView(gv, 'seat', s.picks))}
        </section>`;
    }

    function armPanel(i) {
        const n = state.seats.length;
        const a = armOf(i);
        const views = viewsAt(a.merged, groups, state.arms[i].picks, a.place);
        const where = a.shared ? `shared by seats ${i} and ${i + 1}` : i === 0 ? 'left end of the row' : 'right end of the row';
        return html`<section class="htb__card htb__panel" aria-labelledby="htb-panel">
            <div class="htb__panelhead">
                <h2 class="htb__h2" id="htb-panel">Arm ${i + 1} <small>${where}</small></h2>
                ${n > 0 ? html`<button type="button" class="htb__link" data-act="copy-arm">Copy to every arm</button>` : ''}
            </div>
            <p class="htb__note">${a.shared ? 'One arm between two seats: built once, charged once. A console or a table only fits here.' : 'An end arm. A console or a table only fits between two seats.'}</p>
            ${views.length ? views.map((gv) => groupView(gv, 'arm', state.arms[i].picks)) : html`<p class="htb__note">Neither seat beside this arm offers arm options.</p>`}
        </section>`;
    }

    function drawSummary() {
        const box = $('[data-sum]', root);
        if (!box) return;
        const est = estimate();
        const n = state.seats.length;
        const fresh = server && server.key === keyNow();
        const q = fresh ? server.q : null;
        const lines = state.seats.map((s, i) => {
            const c = byId.get(s.productId);
            const sq = q?.seats?.[i];
            const p = est.seats[i];
            const total = sq ? sq.total : p.total;
            const onReq = sq ? sq.chairPrice === 0 && p.chair == null : p.chair == null;
            const opts = (sq?.options ?? p.options.options).filter((o) => o.amount > 0 || o.included || o.effect).map((o) => o.name + (o.included ? ' (incl.)' : ''));
            return html`<div class="htb__ln"><span>Seat ${i + 1} · ${c.name}<small>${opts.join(', ') || 'Standard'}</small></span><b>${onReq ? (total ? `${inr(total)} + chair` : 'On request') : inr(total)}</b></div>`;
        });
        const armsTotal = q ? q.arms.reduce((t, a) => t + a.total, 0) : est.arms.reduce((t, a) => t + a.total, 0);
        const armBits = (q?.arms ?? est.arms.map((a, i) => ({ index: i, options: a.options }))).map((a) => {
            const names = (a.options ?? []).filter((o) => o.amount > 0 || o.included).map((o) => o.name + (o.included ? ' (incl.)' : ''));
            return names.length ? `A${a.index + 1}: ${names.join(', ')}` : '';
        }).filter(Boolean);
        const roomTotal = q ? q.room.total : est.room.total;
        const roomNames = (q?.room?.options ?? est.room.options).filter((o) => o.amount > 0 || o.included || o.pricing !== 'included').map((o) => o.name);
        const total = q ? q.totals.total : est.total;
        const onRequest = est.onRequest;
        const missing = q ? q.missing : est.missing;
        // (a chair on request isn't a fault : the button below says the team prices it)
        const problems = (q?.problems ?? []).filter((p) => !/ is on request\.$/.test(p));
        const buyable = q ? q.buyable : !onRequest && !missing.length && n <= maxOnline;
        const why = q ? q.enquireReason : onRequest ? 'A chair in this row is priced on request: our team prices the row with you.' : missing.length ? `Choose ${missing.join(', ')}.` : n > maxOnline ? `A row of more than ${maxOnline} seats is quoted by our team.` : '';
        patch(
            box,
            html`<div class="htb__sumhead">
                    <p class="htb__sumlabel">Your home theatre</p>
                    <p class="htb__big">${onRequest ? html`${inr(total)}<small> + chairs on request</small>` : inr(total)}</p>
                    <p class="htb__sub">${n} ${n === 1 ? 'seat' : 'seats'} · ${n + 1} arms · ${GST_WORDS}</p>
                </div>
                <div class="htb__lines">
                    ${lines}
                    <div class="htb__ln"><span>Arms · ${n + 1}${n > 1 ? `, ${n - 1} shared` : ''}<small>${armBits.join(' · ') || 'Nothing added'}</small></span><b>${inr(armsTotal)}</b></div>
                    ${roomNames.length || roomTotal ? html`<div class="htb__ln"><span>Room<small>${roomNames.join(', ')}</small></span><b>${inr(roomTotal)}</b></div>` : ''}
                </div>
                <p class="${classes('htb__status', (server?.error || problems.length) && fresh && 'is-bad')}">${fresh ? (server.error ? server.error : problems.length ? problems.join(' ') : 'Price checked by Little Nap') : 'Checking the price…'}</p>
                ${buyable
                    ? html`<button type="button" class="btn btn--primary htb__cta" data-act="cart" ${on('disabled', !fresh || !!server?.error)}>Add to cart as one line</button>`
                    : team.done || team.open
                      ? teamView()
                      : html`<button type="button" class="btn btn--primary htb__cta" data-act="team">Send this row to our team</button>${why ? html`<p class="htb__why2">${why}</p>` : ''}`}
                <div class="htb__tools">
                    <button type="button" class="htb__link" data-act="share">Share this build</button>
                    <button type="button" class="htb__link" data-act="reset">Start again</button>
                </div>
                <p class="htb__fine">The cart and the order charge this same total: the row travels as one line, and a shared arm is charged once.</p>`,
        );
    }

    /** the builder's own form for the team : who to call ; the row goes with it */
    function teamView() {
        if (team.done)
            return html`<div class="htb__team is-done" role="status">
                <p class="htb__teamtitle">Thank you. Our team will call you soon.</p>
                <p class="htb__why2">They have your row as you built it${team.done !== 'sent' ? html` (enquiry <b>${team.done}</b>)` : ''} and will price it with you.</p>
                <button type="button" class="htb__link" data-act="team-again">Send another row</button>
            </div>`;
        const field = (key, label, input) =>
            html`<label class="${classes('htb__field htb__tf', team.errors[key] && 'has-error')}"><span class="htb__lab">${label}</span>${input}${team.errors[key] ? html`<small class="htb__err">${team.errors[key]}</small>` : ''}</label>`;
        return html`<form class="htb__team" data-team-form novalidate>
            <p class="htb__teamtitle">Send this row to our team</p>
            <p class="htb__why2">They price it and call you back. Every seat, arm and option you chose goes with it.</p>
            ${field('name', 'Your name *', html`<input type="text" data-team="name" value="${team.name}" autocomplete="name" maxlength="80" />`)}
            ${field('phone', 'Mobile number *', html`<input type="tel" data-team="phone" value="${team.phone}" autocomplete="tel-national" inputmode="numeric" maxlength="14" />`)}
            ${field('email', 'Email', html`<input type="email" data-team="email" value="${team.email}" autocomplete="email" maxlength="120" />`)}
            ${field('city', 'City', html`<input type="text" data-team="city" value="${team.city}" autocomplete="address-level2" maxlength="60" />`)}
            ${field('note', 'Anything else? (room size, timing)', html`<textarea data-team="note" rows="2" maxlength="500">${team.note}</textarea>`)}
            ${team.error ? html`<p class="htb__status is-bad" role="alert">${team.error}</p>` : ''}
            <button type="submit" class="btn btn--primary htb__cta" ${on('disabled', team.sending)} aria-busy="${String(team.sending)}">${team.sending ? 'Sending…' : 'Send to our team'}</button>
            <button type="button" class="htb__link" data-act="team-cancel" ${on('disabled', team.sending)}>Back</button>
        </form>`;
    }

    function sendTeam() {
        if (team.sending) return;
        const errors = {};
        const nameWrong = nameError(team.name);
        if (nameWrong) errors.name = nameWrong;
        const phoneWrong = phoneError(team.phone);
        if (phoneWrong) errors.phone = phoneWrong;
        if (team.email.trim() && emailError(team.email)) errors.email = emailError(team.email);
        team.errors = errors;
        team.error = '';
        if (Object.keys(errors).length) {
            drawSummary();
            $('.htb__team .has-error :is(input, textarea)', root)?.focus();
            return;
        }
        team.sending = true;
        drawSummary();
        const n = state.seats.length;
        shopApi('enquiry', {
            source: 'home_theatre',
            name: team.name.trim(),
            phone: team.phone.trim(),
            email: team.email.trim(),
            city: team.city.trim(),
            interest: `Home theatre row · ${n} ${n === 1 ? 'seat' : 'seats'}`,
            message: [team.note.trim() && `From the customer: ${team.note.trim()}`, summaryText()].filter(Boolean).join('\n\n'),
        })
            .then((out) => {
                Object.assign(team, { sending: false, open: false, done: out?.id || 'sent', note: '' });
                drawSummary();
            })
            .catch((error) => {
                Object.assign(team, { sending: false, error: error?.message || 'It could not be sent. Please try again in a moment.' });
                drawSummary();
            });
    }

    // ── what the customer does ──
    function shareLink() {
        const url = new URL(link('/home-theater-recliners/build'), location.origin);
        url.searchParams.set('build', JSON.stringify(shape()));
        return url.toString();
    }
    function summaryText() {
        const est = estimate();
        const q = server?.key === keyNow() ? server.q : null;
        const n = state.seats.length;
        return [
            `Home theatre: ${n} ${n === 1 ? 'seat' : 'seats'}, ${n + 1} arms. Seat width ${state.seatW} cm, arm width ${state.armW} cm.`,
            ...state.seats.map((s, i) => {
                const c = byId.get(s.productId);
                const opts = est.seats[i].options.options.filter((o) => o.amount > 0 || o.included || o.effect).map((o) => o.name);
                return `Seat ${i + 1}: ${c.name}, ${powerWord(s.power)}${s.colour ? `, ${s.colour}` : ''}${opts.length ? ` — ${opts.join(', ')}` : ''}`;
            }),
            ...est.arms.map((a, i) => {
                const names = a.options.filter((o) => o.amount > 0 || o.included).map((o) => o.name);
                return names.length ? `Arm ${i + 1}: ${names.join(', ')}` : '';
            }),
            est.room.options.length ? `For the whole row: ${est.room.options.map((o) => o.name).join(', ')}` : '',
            est.onRequest
                ? `Price: on request${(q?.totals?.total ?? est.total) > 0 ? ` (the priced seats and options come to ${inr(q?.totals?.total ?? est.total)})` : ''}`
                : `Indicative total: ${inr(q?.totals?.total ?? est.total)}`,
            `Open this row in the builder: ${shareLink()}`,
        ]
            .filter(Boolean)
            .join('\n');
    }

    function pick(where, id, none) {
        const list = where === 'seat' ? state.seats[state.sel.i].picks : where === 'arm' ? state.arms[state.sel.i].picks : state.room;
        const g = groups.find((x) => x.options.some((o) => o.id === id) || x.id === none);
        let next;
        if (none) next = list.filter((x) => !g?.options.some((o) => o.id === x));
        else if (g?.choice === 'many') next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
        else next = [...list.filter((x) => !g?.options.some((o) => o.id === x)), id];
        if (where === 'seat') state.seats[state.sel.i].picks = next;
        else if (where === 'arm') state.arms[state.sel.i].picks = next;
        else state.room = next;
        // a fixed seat doesn't recline : it is the manual one
        if (where === 'seat' && id) {
            const o = g?.options.find((x) => x.id === id);
            if (o?.pricing === 'seat_price') state.seats[state.sel.i].power = 'manual';
        }
    }

    function resize(n) {
        n = Math.max(1, Math.min(MAX_SEATS, n));
        while (state.seats.length < n) {
            const last = state.seats[state.seats.length - 1];
            state.seats.push({ ...last, picks: [...last.picks] });
        }
        state.seats.length = n;
        while (state.arms.length < n + 1) state.arms.push({ picks: [...(state.arms[state.arms.length - 1]?.picks ?? [])] });
        state.arms.length = n + 1;
        if (state.sel.kind === 'seat' && state.sel.i >= n) state.sel.i = n - 1;
        if (state.sel.kind === 'arm' && state.sel.i > n) state.sel.i = n;
    }

    root.addEventListener('click', (event) => {
        const t = event.target instanceof Element ? event.target : null;
        if (!t) return;
        const b = t.closest('button');
        if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true') return;
        const d = b.dataset;
        if (d['n']) resize(state.seats.length + Number(d['n']));
        else if (d['sel']) state.sel = { kind: d['sel'], i: Number(d['i']) };
        else if (d['power']) state.seats[state.sel.i].power = d['power'];
        else if (d['pick']) pick(d['where'], d['pick'], null);
        else if (d['none']) pick(d['where'], null, d['none']);
        else if (d['act'] === 'copy-seat') {
            const src = state.seats[state.sel.i];
            state.seats = state.seats.map(() => ({ ...src, picks: [...src.picks] }));
            toast(`Seat ${state.sel.i + 1} copied to all ${state.seats.length} seats`);
        } else if (d['act'] === 'copy-arm') {
            const src = state.arms[state.sel.i].picks;
            state.arms = state.arms.map(() => ({ picks: [...src] }));
            toast('Copied to every arm it fits (a console stays between seats)');
        } else if (d['act'] === 'reset') {
            state = blank();
        } else if (d['act'] === 'share') {
            const url = shareLink();
            navigator.clipboard?.writeText(url).then(
                () => toast('Link copied : it opens this build'),
                () => toast(url),
            );
            return;
        } else if (d['act'] === 'cart') {
            const q = server?.key === keyNow() ? server.q : null;
            if (!q?.buyable) return;
            const n = state.seats.length;
            const first = byId.get(state.seats[0].productId);
            addSetup({ setup: body(), name: `Home theatre · ${n} ${n === 1 ? 'seat' : 'seats'}`, image: first?.image ?? '', est: q.totals.total }, 1);
            location.assign(link('/cart'));
            return;
        } else if (d['act'] === 'team' || d['act'] === 'team-again') {
            // the form opens in place, filled from the account when signed in
            const me = profile.get();
            Object.assign(team, { open: true, done: '', error: '', errors: {} });
            if (!team.name) team.name = me?.name ?? '';
            if (!team.phone) team.phone = me?.phone ?? '';
            if (!team.email) team.email = me?.email ?? '';
            drawSummary();
            $('.htb__team input', root)?.focus();
            return;
        } else if (d['act'] === 'team-cancel') {
            Object.assign(team, { open: false, error: '', errors: {} });
            drawSummary();
            return;
        } else return;
        draw();
    });
    root.addEventListener('input', (event) => {
        const key = event.target?.dataset?.['team'];
        if (!key) return;
        team[key] = event.target.value;
        if (team.errors[key]) {
            delete team.errors[key];
            drawSummary();
        }
    });
    root.addEventListener('submit', (event) => {
        if (!(event.target instanceof Element) || !event.target.matches('[data-team-form]')) return;
        event.preventDefault();
        sendTeam();
    });
    root.addEventListener('change', (event) => {
        const t = event.target;
        const k = t?.dataset?.['in'];
        if (!k) return;
        if (k === 'seatW') state.seatW = Math.max(40, Math.min(120, Math.round(Number(t.value)) || 60));
        else if (k === 'armW') state.armW = Math.max(6, Math.min(40, Math.round(Number(t.value)) || 15));
        else if (k === 'chair') state.seats[state.sel.i] = seatOf(t.value, state.seats[state.sel.i].power);
        else if (k === 'colour') state.seats[state.sel.i].colour = t.value;
        draw();
    });
    profile.watch(() => draw());
    draw();
}
