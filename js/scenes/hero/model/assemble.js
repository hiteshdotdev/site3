import { meshBlob, norm, rotationMatrix } from './blob.js';
/** distances along the normal at which a point looks for something in the way, and how much each counts */
const PROBES = [
    [0.012, 0.45],
    [0.03, 0.33],
    [0.065, 0.22],
];
/** how dark full occlusion gets: 0 = no effect, 1 = black */
const STRENGTH = 0.6;
const REACH = PROBES[PROBES.length - 1][0];
const multiply = (a, b) => {
    const out = new Float64Array(9);
    for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) {
            out[row * 3 + col] = a[row * 3] * b[col] + a[row * 3 + 1] * b[3 + col] + a[row * 3 + 2] * b[6 + col];
        }
    }
    return out;
};
const apply = (r, v, o = 0) => [
    r[0] * v[o] + r[1] * v[o + 1] + r[2] * v[o + 2],
    r[3] * v[o] + r[4] * v[o + 1] + r[5] * v[o + 2],
    r[6] * v[o] + r[7] * v[o + 1] + r[8] * v[o + 2],
];
/** How far a point is outside a blob, roughly (negative inside). Measured along the line to its centre. */
function distance(p, x, y, z) {
    const dx = x - p.c[0];
    const dy = y - p.c[1];
    const dz = z - p.c[2];
    const far = p.radius + REACH;
    if (dx * dx + dy * dy + dz * dz > far * far)
        return Infinity;
    // into the blob's own frame: the rotation's transpose undoes it
    const lx = p.r[0] * dx + p.r[3] * dy + p.r[6] * dz;
    const ly = p.r[1] * dx + p.r[4] * dy + p.r[7] * dz;
    const lz = p.r[2] * dx + p.r[5] * dy + p.r[8] * dz;
    const f = norm(lx / p.half[0], ly / p.half[1], lz / p.half[2], p.blob.axis, p.blob.plan, p.blob.profile);
    if (f < 1e-6)
        return -p.radius;
    return Math.hypot(lx, ly, lz) * (1 - 1 / f);
}
export function assemble(parts, frame, coarse = 1) {
    const meshed = [];
    for (const part of parts) {
        const f = frame(part.group, part.module ?? 0);
        const fr = rotationMatrix(f.rot);
        const m = meshBlob(part, coarse);
        const centre = apply(fr, part.at);
        const half = [part.size[0] / 2, part.size[1] / 2, part.size[2] / 2];
        meshed.push({
            ...m,
            part,
            frame: f,
            fr,
            proxy: {
                r: multiply(fr, m.rotation),
                c: [centre[0] + f.at[0], centre[1] + f.at[1], centre[2] + f.at[2]],
                half,
                radius: Math.hypot(half[0], half[1], half[2]),
                blob: part,
            },
        });
    }
    // ── shading from neighbours ───────────────────────────────────────
    const occlusion = [];
    for (const a of meshed) {
        const count = a.shade.length;
        const ao = new Float32Array(count).fill(1);
        occlusion.push(ao);
        // the footrest's flap is folded away inside its board until it opens
        if (a.part.group === 'mid')
            continue;
        const near = meshed.filter((b) => {
            if (b === a || b.part.group === 'mid')
                return false;
            const d = Math.hypot(a.proxy.c[0] - b.proxy.c[0], a.proxy.c[1] - b.proxy.c[1], a.proxy.c[2] - b.proxy.c[2]);
            return d < a.proxy.radius + b.proxy.radius + REACH;
        });
        for (let i = 0; i < count; i++) {
            const p = apply(a.fr, a.pos, i * 3);
            const n = apply(a.fr, a.nor, i * 3);
            const px = p[0] + a.frame.at[0];
            const py = p[1] + a.frame.at[1];
            const pz = p[2] + a.frame.at[2];
            let dark = 0;
            for (const [h, weight] of PROBES) {
                const sx = px + n[0] * h;
                const sy = py + n[1] * h;
                const sz = pz + n[2] * h;
                // the floor shades the underside too, a little less than upholstery does
                let hit = Math.min(1, Math.max(0, 1 - sy / h)) * 0.7;
                for (const b of near) {
                    const d = distance(b.proxy, sx, sy, sz);
                    if (d < h)
                        hit = Math.max(hit, Math.min(1, 1 - d / h));
                    if (hit >= 1)
                        break;
                }
                dark += weight * hit;
            }
            ao[i] = 1 - STRENGTH * dark;
        }
    }
    // ── one mesh per group ────────────────────────────────────────────
    const buckets = new Map();
    meshed.forEach((m, i) => {
        const key = `${m.part.group}:${m.part.group === 'body' ? 0 : (m.part.module ?? 0)}`;
        const list = buckets.get(key);
        if (list)
            list.push(i);
        else
            buckets.set(key, [i]);
    });
    const geometry = new Map();
    let vertices = 0;
    for (const [key, list] of buckets) {
        let vertexCount = 0;
        let indexCount = 0;
        for (const i of list) {
            vertexCount += meshed[i].weld.length;
            indexCount += meshed[i].index.length;
        }
        const g = {
            position: new Float32Array(vertexCount * 3),
            normal: new Float32Array(vertexCount * 3),
            uv: new Float32Array(vertexCount * 2),
            color: new Uint8Array(vertexCount * 3),
            index: new Uint32Array(indexCount),
        };
        let v = 0;
        let t = 0;
        for (const i of list) {
            const m = meshed[i];
            const ao = occlusion[i];
            for (let k = 0; k < m.weld.length; k++) {
                const w = m.weld[k];
                g.position.set(m.pos.subarray(w * 3, w * 3 + 3), (v + k) * 3);
                g.normal.set(m.nor.subarray(w * 3, w * 3 + 3), (v + k) * 3);
                const grey = Math.round(255 * Math.min(1, Math.max(0.16, m.shade[w] * ao[w])));
                g.color[(v + k) * 3] = g.color[(v + k) * 3 + 1] = g.color[(v + k) * 3 + 2] = grey;
            }
            g.uv.set(m.uv, v * 2);
            for (let k = 0; k < m.index.length; k++)
                g.index[t + k] = m.index[k] + v;
            v += m.weld.length;
            t += m.index.length;
        }
        geometry.set(key, g);
        vertices += vertexCount;
    }
    // ── …and its thread ───────────────────────────────────────────────
    const stitching = new Map();
    for (const [key, list] of buckets) {
        const sewn = list.map((i) => meshed[i].stitch).filter((r) => !!r);
        if (!sewn.length)
            continue;
        const all = {
            position: new Float32Array(sewn.reduce((n, r) => n + r.position.length, 0)),
            normal: new Float32Array(sewn.reduce((n, r) => n + r.normal.length, 0)),
            index: new Uint32Array(sewn.reduce((n, r) => n + r.index.length, 0)),
        };
        let v = 0;
        let t = 0;
        for (const r of sewn) {
            all.position.set(r.position, v * 3);
            all.normal.set(r.normal, v * 3);
            for (let k = 0; k < r.index.length; k++)
                all.index[t + k] = r.index[k] + v;
            v += r.position.length / 3;
            t += r.index.length;
        }
        stitching.set(key, all);
    }
    // ── anchors ───────────────────────────────────────────────────────
    const anchors = {};
    for (const m of meshed) {
        for (const [name, dir] of Object.entries(m.part.anchors ?? {})) {
            const f = norm(dir[0], dir[1], dir[2], m.part.axis, m.part.plan, m.part.profile) || 1;
            const local = dir.map((d, k) => (d / f) * (m.part.size[k] / 2));
            const p = apply(m.rotation, local);
            anchors[name] = {
                group: m.part.group,
                module: m.part.module ?? 0,
                at: [p[0] + m.part.at[0], p[1] + m.part.at[1], p[2] + m.part.at[2]],
            };
        }
    }
    return { geometry, stitching, anchors, vertices };
}
/** Every buffer in an assembled chair, for handing over from a worker without copying. */
export function buffersOf(a) {
    const out = [];
    for (const g of a.geometry.values()) {
        out.push(g.position.buffer, g.normal.buffer, g.uv.buffer, g.color.buffer, g.index.buffer);
    }
    for (const r of a.stitching.values()) {
        out.push(r.position.buffer, r.normal.buffer, r.index.buffer);
    }
    return out;
}
