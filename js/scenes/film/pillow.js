import * as THREE from '../../vendor/three.module.min.js';
import { clamp01 } from './math.js';
/** texture repeats per metre — the same on every part, so fabric grain never changes size */
export const UV_PER_METRE = 5;
/**
 * A rounded box whose main face swells like a stuffed cushion. Unlike three's
 * RoundedBoxGeometry the flat faces stay tessellated, so they can bulge and
 * take seams.
 */
export function pillow(o) {
    const half = [o.w / 2, o.h / 2, o.d / 2];
    const r = Math.min(o.r, half[0], half[1], half[2]);
    const inner = half.map((v) => v - r);
    const res = o.res ?? 0.026;
    const seg = (len) => Math.max(4, Math.min(44, Math.round(len / res)));
    const g = new THREE.BoxGeometry(o.w, o.h, o.d, seg(o.w), seg(o.h), seg(o.d));
    const pos = g.attributes['position'];
    const nor = g.attributes['normal'];
    const uv = g.attributes['uv'];
    const puff = o.puff ?? 0;
    const axis = o.puffAxis ?? 2;
    const sign = o.puffSign ?? 1;
    const a = (axis + 1) % 3;
    const b = (axis + 2) % 3;
    const channels = o.channels ?? 1;
    const chAxis = o.channelAxis ?? a;
    const groove = o.groove ?? 0;
    const fat = (u) => Math.pow(Math.max(0, 1 - u * u), 0.75);
    // per-vertex shade: seams between cushions sit in shadow
    const shade = new Float32Array(pos.count * 3).fill(1);
    const p = [0, 0, 0];
    for (let i = 0; i < pos.count; i++) {
        p[0] = pos.getX(i);
        p[1] = pos.getY(i);
        p[2] = pos.getZ(i);
        // world-scale UVs so the fabric grain is the same size on every part
        if (Math.abs(nor.getX(i)) > 0.5)
            uv.setXY(i, p[2] * UV_PER_METRE, p[1] * UV_PER_METRE);
        else if (Math.abs(nor.getY(i)) > 0.5)
            uv.setXY(i, p[0] * UV_PER_METRE, p[2] * UV_PER_METRE);
        else
            uv.setXY(i, p[0] * UV_PER_METRE, p[1] * UV_PER_METRE);
        // round the corners
        let len = 0;
        const q = [0, 0, 0];
        for (let k = 0; k < 3; k++) {
            q[k] = Math.min(inner[k], Math.max(-inner[k], p[k]));
            len += (p[k] - q[k]) ** 2;
        }
        len = Math.sqrt(len);
        if (len > 1e-6)
            for (let k = 0; k < 3; k++)
                p[k] = q[k] + ((p[k] - q[k]) / len) * r;
        if (puff) {
            const other = chAxis === a ? b : a;
            const uo = p[other] / half[other];
            let swell;
            let cut = 0;
            if (channels > 1) {
                const u = ((p[chAxis] / half[chAxis] + 1) / 2) * channels;
                const c = u - Math.floor(u);
                swell = Math.pow(Math.max(0, Math.sin(Math.PI * c)), 0.6) * fat(uo);
                if (u > 0.5 && u < channels - 0.5) {
                    const seam = Math.pow(Math.abs(Math.cos(Math.PI * c)), 7) * fat(uo);
                    cut = seam * groove;
                    const facing = clamp01(((sign * p[axis]) / half[axis] + 1) / 2);
                    shade[i * 3] = shade[i * 3 + 1] = shade[i * 3 + 2] = 1 - 0.36 * seam * facing;
                }
            }
            else {
                swell = fat(p[chAxis] / half[chAxis]) * fat(uo);
            }
            // full effect on the puffed face, none on the opposite one
            const weight = clamp01(((sign * p[axis]) / half[axis] + 1) / 2);
            p[axis] += sign * weight * weight * (puff * swell - cut);
        }
        pos.setXYZ(i, p[0], p[1], p[2]);
    }
    g.setAttribute('color', new THREE.BufferAttribute(shade, 3));
    smoothNormals(g);
    return g;
}
/** Vertex normals averaged by position, so the box's six faces blend seamlessly. */
function smoothNormals(g) {
    const pos = g.attributes['position'];
    const nor = g.attributes['normal'];
    const index = g.index;
    // Vertices that share a position (to a quarter of a millimetre) share a slot.
    // The key packs the three grid coordinates into one number — parts are well
    // under 2 m across, so each coordinate fits in 13 bits.
    const slotOf = new Map();
    const slot = new Uint32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
        const key = Math.round(pos.getX(i) * 4000) + 4096 +
            (Math.round(pos.getY(i) * 4000) + 4096) * 8192 +
            (Math.round(pos.getZ(i) * 4000) + 4096) * 67108864;
        let s = slotOf.get(key);
        if (s === undefined) {
            s = slotOf.size;
            slotOf.set(key, s);
        }
        slot[i] = s;
    }
    const sums = new Float32Array(slotOf.size * 3);
    const va = new THREE.Vector3();
    const vb = new THREE.Vector3();
    const vc = new THREE.Vector3();
    for (let i = 0; i < index.count; i += 3) {
        const ia = index.getX(i);
        const ib = index.getX(i + 1);
        const ic = index.getX(i + 2);
        va.fromBufferAttribute(pos, ia);
        vb.fromBufferAttribute(pos, ib);
        vc.fromBufferAttribute(pos, ic);
        vb.sub(va);
        vc.sub(va);
        vb.cross(vc); // length = 2 × area, so bigger faces weigh more
        for (const v of [ia, ib, ic]) {
            const s = slot[v] * 3;
            sums[s] += vb.x;
            sums[s + 1] += vb.y;
            sums[s + 2] += vb.z;
        }
    }
    for (let i = 0; i < pos.count; i++) {
        const s = slot[i] * 3;
        va.set(sums[s], sums[s + 1], sums[s + 2]).normalize();
        nor.setXYZ(i, va.x, va.y, va.z);
    }
    nor.needsUpdate = true;
}
