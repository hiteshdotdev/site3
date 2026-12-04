import { clamp01, smooth } from './blob.js';
/**
 * The shaping steps a blob can go through. Each one returns an Op — a function
 * that moves one vertex. Positions are in metres in the blob's own frame;
 * `v.q` gives the same point as −1…1 across the blob.
 */
// ── repeatable noise (so every build of a chair is identical) ────────────
function hash(x, y, z, seed) {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ Math.imul(seed, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967295;
}
const fade = (t) => t * t * (3 - 2 * t);
/** Smooth noise in 0…1 along a line. */
function noise1(x, seed) {
    const i = Math.floor(x);
    const f = fade(x - i);
    return hash(i, 0, 0, seed) * (1 - f) + hash(i + 1, 0, 0, seed) * f;
}
/** Smooth noise in 0…1 through space. */
function noise3(x, y, z, seed) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const fx = fade(x - ix);
    const fy = fade(y - iy);
    const fz = fade(z - iz);
    const mix = (a, b, t) => a + (b - a) * t;
    return mix(mix(mix(hash(ix, iy, iz, seed), hash(ix + 1, iy, iz, seed), fx), mix(hash(ix, iy + 1, iz, seed), hash(ix + 1, iy + 1, iz, seed), fx), fy), mix(mix(hash(ix, iy, iz + 1, seed), hash(ix + 1, iy, iz + 1, seed), fx), mix(hash(ix, iy + 1, iz + 1, seed), hash(ix + 1, iy + 1, iz + 1, seed), fx), fy), fz);
}
// ── overall shape ────────────────────────────────────────────────────────
/** Narrow or widen along an axis: scale ×k0 at its − end, ×k1 at its + end. `on` limits it to one axis. */
export function taper(along, k0, k1, on) {
    return (v) => {
        const k = k0 + ((k1 - k0) * (v.q[along] + 1)) / 2;
        for (let m = 0; m < 3; m++) {
            if (m !== along && (on === undefined || m === on))
                v.p[m] *= k;
        }
    };
}
/** Move `dir` by up to `amount`, easing in where q[along] goes from `from` to `to` — e.g. a drooping nose. */
export function shift(along, from, to, dir, amount) {
    return (v) => {
        v.p[dir] += amount * smooth(from, to, v.q[along]);
    };
}
/** Arch the blob: move `dir` by amount × |q[along]|^power, so both ends bend the same way. */
export function bow(along, dir, amount, power = 2) {
    return (v) => {
        v.p[dir] += amount * Math.pow(Math.abs(v.q[along]), power);
    };
}
/** Lean: move `dir` in proportion to position along another axis. */
export function lean(along, dir, amount) {
    return (v) => {
        v.p[dir] += amount * v.q[along];
    };
}
/**
 * Squash one side flat, the way a cushion's underside sits on what is below
 * it. Everything further out than `from` (0…1 of the half-size) is pulled in
 * to `keep` of its distance past that line.
 */
export function flat(axis, side, from, keep) {
    return (v) => {
        const edge = side * from * v.half[axis];
        const past = (v.p[axis] - edge) * side;
        if (past > 0)
            v.p[axis] = edge + past * keep * side;
    };
}
/** How tall a blob of height `h0` ends up after `flat(axis, ±1, from, keep)` — and the reverse. */
export const flattened = (h0, from, keep) => (h0 / 2) * (1 + from + (1 - from) * keep);
export const unflattened = (h, from, keep) => (2 * h) / (1 + from + (1 - from) * keep);
/** Uneven stuffing: a soft random swell of up to ±amp, with lumps about `scale` metres across. */
export function lumps(amp, scale, seed = 1) {
    return (v) => {
        const d = (noise3(v.o[0] / scale + 31.7, v.o[1] / scale + 11.3, v.o[2] / scale + 5.1, seed) - 0.5) * 2 * amp;
        v.p[0] += v.n[0] * d;
        v.p[1] += v.n[1] * d;
        v.p[2] += v.n[2] * d;
    };
}
/**
 * Brushed nap: patches about `scale` metres across where the pile lies the
 * other way and looks up to `amount` darker — the mottled look of suede.
 */
export function mottle(amount, scale, seed = 1) {
    return (v) => {
        const x = v.o[0] / scale + 17.3;
        const y = v.o[1] / scale + 3.9;
        const z = v.o[2] / scale + 41.7;
        // broad patches with smaller ones inside them
        const n = 0.62 * noise3(x, y, z, seed) + 0.38 * noise3(x * 2.7, y * 2.7, z * 2.7, seed + 1);
        v.shade *= 1 - amount * n;
    };
}
/**
 * Push part of the surface in (or, with a negative depth, out) along its
 * normal. `where` says how much, 0…1, for each point — a wide dent, a
 * waistline, the valley of a gathered band.
 */
export function press(where, depth, shade = 0.12) {
    return (v) => {
        const w = where(v);
        if (w <= 0)
            return;
        v.p[0] -= v.n[0] * depth * w;
        v.p[1] -= v.n[1] * depth * w;
        v.p[2] -= v.n[2] * depth * w;
        if (depth > 0)
            v.shade *= 1 - shade * w;
    };
}
/** A flat cut: the seam is where the blob crosses `axis` = `at`. */
export const plane = (axis, at) => (o) => o[axis] - at;
/** A cut that curves: `axis` = at + sag × (other / reach)². Positive sag on a y seam makes its ends turn up. */
export const curved = (axis, at, other, sag, reach) => (o) => o[axis] - (at + sag * (o[other] / reach) ** 2);
/** A diamond outline in the x–y plane, centred on (cx, cy). */
export const diamond = (cx, cy, halfW, halfH) => (o) => (Math.abs(o[0] - cx) / halfW + Math.abs(o[1] - cy) / halfH - 1) * Math.min(halfW, halfH) * 0.7;
/** A V in the x–y plane: it passes through y = `cy` at |x| = `halfW` and dips `drop` lower at x = 0. */
export const chevron = (cy, halfW, drop) => {
    const slope = drop / halfW;
    const unit = Math.hypot(1, slope);
    return (o) => (o[1] - (cy - drop + slope * Math.abs(o[0]))) / unit;
};
/** Two rows of thread, one each side of a seam. */
export const DOUBLE_NEEDLE = [-0.0038, 0.0038];
/** A stitched seam: a groove where the sheet cuts the surface, optionally gathered. */
export function seam(sheet, o) {
    const seed = o.seed ?? 7;
    /** how much of the seam there is at this point, 0…1 */
    const maskAt = (v) => {
        let mask = 1;
        if (o.face) {
            const d = v.n[0] * o.face[0] + v.n[1] * o.face[1] + v.n[2] * o.face[2];
            const min = o.facing ?? 0.2;
            mask = smooth(min, min + 0.3, d);
            if (mask <= 0)
                return 0;
        }
        if (o.where)
            mask *= o.where(v);
        return mask;
    };
    const op = (v) => {
        const mask = maskAt(v);
        if (mask <= 0)
            return;
        const s = sheet(v.o);
        const groove = Math.exp(-((s / o.width) ** 2)) * mask;
        let move = -o.depth * groove;
        if (o.pucker) {
            const t = v.o[o.pucker.along] / o.pucker.wavelength;
            const ripple = Math.sin(t * Math.PI * 2 + 6 * noise1(t * 0.7, seed)) * (0.55 + 0.45 * noise1(t * 0.45 + 9, seed));
            move += o.pucker.amp * ripple * Math.exp(-Math.abs(s) / o.pucker.reach) * (1 - groove) * mask;
        }
        v.p[0] += v.n[0] * move;
        v.p[1] += v.n[1] * move;
        v.p[2] += v.n[2] * move;
        v.shade *= 1 - (o.shade ?? 0.42) * groove;
    };
    if (o.stitch)
        op.stitches = [{ value: (v) => sheet(v.o), rows: o.stitch, mask: maskAt }];
    return op;
}
/** Diamond quilting: a lattice of stitched grooves with a soft puff in every diamond. */
export function quilt(o) {
    const op = (v) => {
        const mask = o.where ? o.where(v) : 1;
        if (mask <= 0)
            return;
        const u = o.u(v);
        const w = o.w(v);
        // 1 in the middle of a diamond, 0 on the stitching
        const puff = Math.pow(Math.abs(Math.sin((Math.PI * (u + w)) / o.pitch) * Math.sin((Math.PI * (u - w)) / o.pitch)), 0.7);
        const move = -o.depth * (1 - puff) * mask;
        v.p[0] += v.n[0] * move;
        v.p[1] += v.n[1] * move;
        v.p[2] += v.n[2] * move;
        v.shade *= 1 - (o.shade ?? 0.3) * (1 - puff) ** 2 * mask;
    };
    if (o.stitch) {
        // the two sets of parallel lines the diamonds are made of
        op.stitches = [
            { value: (v) => o.u(v) + o.w(v), every: o.pitch, rows: [0], mask: o.where },
            { value: (v) => o.u(v) - o.w(v), every: o.pitch, rows: [0], mask: o.where },
        ];
    }
    return op;
}
/**
 * Piping: a raised cord in a darker colour round the edge of a panel. `panel`
 * is 1 inside the panel and 0 outside it; the cord runs where it passes one half.
 */
export function piping(panel, height = 0.0035, dark = 0.8) {
    return (v) => {
        const cord = Math.exp(-(((panel(v) - 0.5) / 0.4) ** 2));
        if (cord < 0.01)
            return;
        v.p[0] += v.n[0] * height * cord;
        v.p[1] += v.n[1] * height * cord;
        v.p[2] += v.n[2] * height * cord;
        v.shade *= 1 - dark * cord;
    };
}
/** Gathered upholstery: a row of soft wrinkles, like the ruching round the edge of an arm pad. */
export function pleat(o) {
    const seed = o.seed ?? 3;
    return (v) => {
        const w = o.where(v);
        if (w <= 0)
            return;
        const t = o.along(v) / o.wavelength;
        // uneven spacing and depth, so it reads as hand-gathered rather than machined
        const ripple = Math.sin(t * Math.PI * 2 + 5 * noise1(t * 0.8, seed)) * (0.5 + 0.5 * noise1(t * 0.5 + 4, seed));
        const move = o.amp * w * ripple;
        v.p[0] += v.n[0] * move;
        v.p[1] += v.n[1] * move;
        v.p[2] += v.n[2] * move;
        // the valleys sit in shadow
        v.shade *= 1 - 0.2 * w * clamp01(-ripple);
    };
}
/** A band across an axis: 1 between `lo` and `hi` (in −1…1), fading out over `soft` either side. */
export const band = (q, lo, hi, soft) => smooth(lo - soft, lo, q) * (1 - smooth(hi, hi + soft, q));
