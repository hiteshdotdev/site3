/**
 * How a chair, a seat of a home theatre row, an arm and a room are configured and priced
 * (../../../../../CUSTOMISATION_REBUILD_PLAN.md). The browser's twin of littlenap/Customisation and littlenap/Pricing
 * (the admin's is data/rules/customise.ts) : the product page and the builder use it to show a price the moment
 * something is picked. It never decides money : the cart, Place Order and the builder's Setup Quote price the ids
 * again on the server, and the page shows the server's figure as soon as it answers.
 *
 * Shapes, as lib/data/map-product.ts gives them : a product `{ seats, mechanism, price, mrp, arms, variants,
 * customisations }`, a group `{ id, name, choice, required, defaultOptionId, roomLevel, options }`, an option
 * `{ id, name, pricing, price, percentBase, unit, requiresOptionIds }`.
 */

export const POWER_TOKEN = { manual: 'power_manual', motorised: 'power_motorised' };
export const MAX_PERCENT = 100;
const MAX_VARIANT_SEATS = 12;

export const powerOf = (p) => (p?.mechanism === 'motorised' ? 'motorised' : 'manual');

/** the variants a product is sold in : its price grid, else the one its own fields describe */
export function variantsOf(p) {
    const out = [];
    for (const v of Array.isArray(p?.variants) ? p.variants : []) {
        const seats = Math.round(Number(v?.seats));
        const price = Number(v?.price);
        const power = v?.power === 'motorised' ? 'motorised' : v?.power === 'manual' ? 'manual' : null;
        if (!power || !(seats >= 1 && seats <= MAX_VARIANT_SEATS) || !(price > 0)) continue;
        if (out.some((x) => x.seats === seats && x.power === power)) continue;
        const mrp = Number(v?.mrp);
        out.push({ ...v, seats, power, price: Math.round(price), mrp: mrp > 0 ? Math.round(mrp) : null });
    }
    if (out.length) return out.sort((a, b) => a.seats - b.seats || (a.power === b.power ? 0 : a.power === 'manual' ? -1 : 1));
    const price = Number(p?.price);
    if (!(price > 0)) return [];
    const mrp = Number(p?.mrp);
    return [{ seats: Math.max(1, Math.round(Number(p?.seats) || 1)), power: powerOf(p), price, mrp: mrp > 0 ? mrp : null }];
}

export function pickVariant(p, seats = null, power = null) {
    const all = variantsOf(p);
    if (!all.length) return null;
    const s = seats == null ? null : Math.round(Number(seats));
    const pw = power === 'manual' || power === 'motorised' ? power : null;
    const cheapest = (list) => list.reduce((best, v) => (!best || v.price < best.price ? v : best), null);
    if (s != null && pw) return all.find((v) => v.seats === s && v.power === pw) ?? null;
    if (s != null) return cheapest(all.filter((v) => v.seats === s));
    if (pw) return cheapest(all.filter((v) => v.power === pw));
    const own = Math.max(1, Math.round(Number(p?.seats) || 1));
    return all.find((v) => v.seats === own && v.power === powerOf(p)) ?? cheapest(all);
}

export const variantPrice = (p, seats, power) => variantsOf(p).find((v) => v.seats === seats && v.power === power)?.price ?? null;

export function seatPriceOf(pct, base) {
    const n = Number(pct);
    const b = Number(base);
    if (!(n > 0) || !(b > 0)) return null;
    return Math.round((b * Math.min(n, MAX_PERCENT)) / 100);
}

// ── an option's arithmetic (littlenap/Pricing) ──

export function optionCounts(t) {
    const seat = Math.max(1, Math.round(Number(t.seats) || 1));
    const arm = Math.max(0, Math.round(Number(t.arms ?? seat + 1)));
    return { seat, arm, between_seats: Math.max(0, seat - 1), setup: 1 };
}

function optionUnitAmount(o, t) {
    if (o.pricing === 'included' || o.pricing === 'seat_price') return 0;
    const value = Number(o.price);
    if (!Number.isFinite(value) || value <= 0) return 0;
    if (o.pricing === 'fixed') return Math.round(value);
    const base = o.percentBase === 'manual' ? Number(t.manualPrice ?? t.price) : o.percentBase === 'motorised' ? Number(t.motorisedPrice ?? t.price) : Number(t.price);
    if (!Number.isFinite(base) || base <= 0) return 0;
    return Math.round((base * Math.min(value, MAX_PERCENT)) / 100);
}

export const optionAmount = (o, t) => optionUnitAmount(o, t) * (optionCounts(t)[o.unit] ?? 1);

/** an option the server never offers (littlenap/Customisation optionProblem) */
export function optionProblem(o) {
    const value = Number(o.price);
    if (o.pricing === 'seat_price' && (o.unit !== 'seat' || !(value > 0 && value <= MAX_PERCENT) || o.percentBase === 'chosen')) return true;
    if ((o.unit === 'arm' || o.unit === 'between_seats') && (o.pricing === 'percent' || o.pricing === 'seat_price')) return true;
    if (o.pricing === 'percent' && !(value > 0 && value <= MAX_PERCENT)) return true;
    return false;
}

// ── settling and pricing a place ──

export function groupsOf(product, groups) {
    const byId = new Map(groups.map((g) => [g.id, g]));
    const out = [];
    for (const c of product?.customisations ?? []) {
        if (c?.on === false) continue;
        const group = byId.get(String(c?.groupId));
        if (!group || group.status === 'draft' || out.some((x) => x.group === group)) continue;
        out.push({ group, on: c });
    }
    return out;
}

function optionsOf(group, on) {
    const excluded = new Set((on.excludedOptionIds ?? []).map(String));
    return (group.options ?? []).filter((o) => o && o.active !== false && !excluded.has(o.id)).sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0));
}

const fixedOnly = (o) => o.pricing === 'fixed' || o.pricing === 'included';

function offeredAt(product, groups, place) {
    const counts = optionCounts(place.target);
    const out = [];
    for (const { group, on } of groupsOf(product, groups)) {
        if (place.groups === 'room' && !group.roomLevel) continue;
        if (place.groups === 'seat' && group.roomLevel) continue;
        const options = optionsOf(group, on).filter((o) => place.units.includes(o.unit) && (counts[o.unit] ?? 0) > 0 && (!place.fixedOnly || fixedOnly(o)) && !optionProblem(o));
        if (!options.length) continue;
        const ids = new Set(options.map((o) => o.id));
        out.push({ group, on, options, included: new Set((on.includedOptionIds ?? []).filter((id) => ids.has(id))) });
    }
    return out;
}

function validIn(o, have, place) {
    const needs = (o.requiresOptionIds ?? []).filter(Boolean);
    if (needs.length && !needs.some((n) => have.has(n))) return false;
    if (o.pricing === 'seat_price') return !!place.basePrice?.(o.percentBase === 'motorised' ? 'motorised' : 'manual');
    return true;
}

function settleIn(offered, chosenIds, place) {
    const byId = new Map();
    for (const at of offered) for (const o of at.options) byId.set(o.id, { o, at });
    const included = new Set(offered.flatMap((at) => [...at.included]));
    const keep = [];
    for (const id of chosenIds) if (byId.has(id) && !included.has(id) && !keep.includes(id)) keep.push(id);
    const haveOf = (ids) => new Set([...ids, ...included, POWER_TOKEN[place.power], ...(place.extra ?? [])]);
    for (let pass = 0; pass < 40; pass++) {
        let changed = false;
        for (const at of offered) {
            if (at.group.choice === 'many') continue;
            const inGroup = keep.filter((id) => byId.get(id).at === at);
            for (const extra of inGroup.slice(1)) {
                keep.splice(keep.indexOf(extra), 1);
                changed = true;
            }
        }
        const have = haveOf(keep);
        for (const id of [...keep]) {
            if (!validIn(byId.get(id).o, have, place)) {
                keep.splice(keep.indexOf(id), 1);
                changed = true;
            }
        }
        if (!changed) {
            for (const at of offered) {
                if (!at.group.required || at.group.choice === 'many') continue;
                if (at.included.size || keep.some((id) => byId.get(id).at === at)) continue;
                const def = at.on.defaultOptionId || at.group.defaultOptionId || '';
                if (def && byId.get(def)?.at === at && !included.has(def) && validIn(byId.get(def).o, haveOf(keep), place)) {
                    keep.push(def);
                    changed = true;
                }
            }
        }
        if (!changed) break;
    }
    return keep;
}

/** settles the ids for a place and prices what is kept */
export function priceAt(product, groups, chosenIds, place) {
    const offered = offeredAt(product, groups, place);
    const kept = new Set(settleIn(offered, chosenIds, place));
    const counts = optionCounts(place.target);
    const options = [];
    const missing = [];
    let total = 0;
    let seatPrice = null;
    for (const at of offered) {
        const g = at.group;
        for (const o of at.options) {
            if (at.included.has(o.id)) options.push({ groupId: g.id, groupName: g.name, optionId: o.id, name: o.name, amount: 0, included: true, unit: o.unit, count: counts[o.unit] ?? 1 });
        }
        for (const o of at.options) {
            if (!kept.has(o.id)) continue;
            if (o.pricing === 'seat_price') {
                seatPrice = { optionId: o.id, name: o.name, pct: Number(o.price), base: o.percentBase === 'motorised' ? 'motorised' : 'manual' };
                options.push({ groupId: g.id, groupName: g.name, optionId: o.id, name: o.name, amount: 0, included: false, unit: o.unit, count: counts[o.unit] ?? 1, effect: 'seat_price' });
                continue;
            }
            const amount = optionAmount(o, place.target);
            total += amount;
            options.push({ groupId: g.id, groupName: g.name, optionId: o.id, name: o.name, amount, included: false, unit: o.unit, count: counts[o.unit] ?? 1 });
        }
        if (g.required && g.choice !== 'many' && !(at.included.size || at.options.some((o) => kept.has(o.id)))) missing.push(g.name);
    }
    const used = new Set(options.map((o) => o.optionId));
    return { options, total, missing, dropped: chosenIds.filter((id) => !used.has(id)), seatPrice, kept: [...kept] };
}

/** the name of an option id in a rule : "Motorised", "Head & dual motor" */
export function optionName(id, groups) {
    if (id === POWER_TOKEN.manual) return 'Manual';
    if (id === POWER_TOKEN.motorised) return 'Motorised';
    for (const g of groups) {
        const o = (g.options ?? []).find((x) => x.id === id);
        if (o) return o.name;
    }
    return 'another option';
}

/** every group and option a place offers, and whether each can be picked now : what a picker draws */
export function viewsAt(product, groups, pickedIds, place) {
    const offered = offeredAt(product, groups, place);
    const included = new Set(offered.flatMap((at) => [...at.included]));
    const have = new Set([...pickedIds, ...included, POWER_TOKEN[place.power], ...(place.extra ?? [])]);
    const counts = optionCounts(place.target);
    return offered.map((at) => ({
        group: at.group,
        defaultOptionId: at.on.defaultOptionId || at.group.defaultOptionId || '',
        options: at.options.map((o) => {
            const inc = at.included.has(o.id);
            const ok = inc || validIn(o, have, place);
            let why = '';
            if (!ok) {
                if (o.pricing === 'seat_price' && !place.basePrice?.(o.percentBase === 'motorised' ? 'motorised' : 'manual')) why = 'Not available on this chair';
                else why = 'Needs ' + (o.requiresOptionIds ?? []).map((id) => optionName(id, groups)).join(' or ');
            }
            return { option: o, group: at.group, included: inc, ok, why, amount: inc ? 0 : optionAmount(o, place.target), count: counts[o.unit] ?? 1 };
        }),
    }));
}

export function chairPlace(product, price, variant) {
    const v = variant ?? pickVariant(product);
    const seats = Math.max(1, v?.seats ?? Math.round(Number(product?.seats) || 1));
    const power = v?.power ?? powerOf(product);
    const own = Math.max(1, Math.round(Number(product?.seats) || 1));
    const arms = product?.arms != null && seats === own ? Number(product.arms) : undefined;
    const manualPrice = variantPrice(product, seats, 'manual');
    const motorisedPrice = variantPrice(product, seats, 'motorised');
    return {
        target: { price, manualPrice, motorisedPrice, seats, arms },
        power,
        units: ['setup', 'seat', 'arm', 'between_seats'],
        groups: 'all',
        basePrice: (p) => (p === 'manual' ? manualPrice : motorisedPrice),
    };
}

/**
 * One chair : its variant (or a seat price) at `listedToPrice(listed)` — the sale share and a franchise partner's rate
 * applied by the caller — then the options. `listedToPrice` absent : the listed price as it is.
 */
export function priceChair(product, groups, chosenIds, variant, listedToPrice = (n) => n) {
    const first = priceAt(product, groups, chosenIds, chairPlace(product, variant.price, variant));
    const listed = first.seatPrice ? (seatPriceOf(first.seatPrice.pct, variantPrice(product, variant.seats, first.seatPrice.base)) ?? variant.price) : variant.price;
    const chair = listedToPrice(listed);
    const priced = priceAt(product, groups, chosenIds, chairPlace(product, chair, variant));
    return { ...priced, chairPrice: chair, listed };
}

// ── home theatre rows ──

export function mergedProduct(products) {
    const byGroup = new Map();
    for (const p of products) {
        for (const c of p?.customisations ?? []) {
            if (c?.on === false || !c?.groupId) continue;
            byGroup.set(c.groupId, [...(byGroup.get(c.groupId) ?? []), c]);
        }
    }
    const customisations = [];
    for (const [groupId, list] of byGroup) {
        const excludedEverywhere = (list[0].excludedOptionIds ?? []).filter((id) => list.every((c) => (c.excludedOptionIds ?? []).includes(id)));
        customisations.push({ groupId, on: true, excludedOptionIds: excludedEverywhere, includedOptionIds: [...new Set(list.flatMap((c) => c.includedOptionIds ?? []))] });
    }
    return { customisations };
}

/** a seat of a row : the chair's one-seat variant in the mechanism asked for, per-seat options only */
export function seatPlace(product, power) {
    const variant = pickVariant(product, 1, power ?? null);
    if (!variant) return null;
    const manual = variantPrice(product, 1, 'manual');
    const motorised = variantPrice(product, 1, 'motorised');
    return {
        variant,
        place: { target: { price: variant.price, manualPrice: manual, motorisedPrice: motorised, seats: 1, arms: 0 }, power: variant.power, units: ['seat'], groups: 'seat', basePrice: (p) => (p === 'manual' ? manual : motorised) },
    };
}

export function armPlace(i, n, power, extra) {
    const shared = i > 0 && i < n;
    return { target: { price: 0, seats: shared ? 2 : 1, arms: 1 }, power, units: shared ? ['arm', 'between_seats'] : ['arm'], groups: 'seat', fixedOnly: true, extra };
}

export function roomPlace(n, power, extra) {
    return { target: { price: 0, seats: n, arms: n + 1 }, power, units: ['setup', 'seat', 'arm', 'between_seats'], groups: 'room', fixedOnly: true, extra };
}

export function rowWidthCm(seats, seatWidthCm, armWidthCm) {
    const s = Number(seatWidthCm);
    const a = Number(armWidthCm);
    if (!(s > 0) || !(a > 0)) return null;
    return seats * s + (seats + 1) * a;
}

const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');

/** what an option adds, in words : "+ ₹2,800 × 3 seats", "Included", "Seat price: 70% of manual" */
export function addsWords(v) {
    if (v.included) return 'Included';
    const o = v.option;
    if (o.pricing === 'seat_price') return `${o.price}% of the ${o.percentBase === 'motorised' ? 'motorised' : 'manual'} price`;
    if (v.amount <= 0) return 'No extra charge';
    const per = o.unit === 'seat' ? ['seat', 'seats'] : o.unit === 'arm' ? ['arm', 'arms'] : o.unit === 'between_seats' ? ['gap', 'gaps'] : null;
    if (!per) return `+ ${inr(v.amount)}`;
    const unit = Math.round(v.amount / Math.max(1, v.count));
    return v.count > 1 ? `+ ${inr(unit)} × ${v.count} ${per[1]}` : `+ ${inr(unit)} per ${per[0]}`;
}
