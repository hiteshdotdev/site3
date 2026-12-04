/**
 * A "blob" is one stuffed piece of upholstery — an arm pad, a back pillow, a
 * seat cushion. It starts as a superellipsoid (a box whose faces all bulge,
 * the way a stuffed cushion does) and is then shaped by a list of ops: taper
 * it, flatten its underside, stitch a seam across it, gather it into pleats.
 *
 * Nothing here touches three.js or the DOM, so it can run in a web worker.
 */
/** half the width of a row of thread, and how far it stands off the upholstery so the two never flicker */
const THREAD = 0.0011;
const THREAD_LIFT = 0.0007;
/** texture repeats per metre — the same on every part, so grain never changes size */
const UV_PER_METRE = 5;
const FACES = [
    [0, 1, '+x'], [0, -1, '-x'], [1, 1, '+y'], [1, -1, '-y'], [2, 1, '+z'], [2, -1, '-z'],
];
export const clamp01 = (v) => Math.min(1, Math.max(0, v));
export const smooth = (e0, e1, x) => {
    const t = clamp01((x - e0) / (e1 - e0));
    return t * t * (3 - 2 * t);
};
/** Row-major rotation matrix for Euler angles applied x, then y, then z (three.js 'XYZ'). */
export function rotationMatrix(rot = [0, 0, 0]) {
    const [cx, cy, cz] = rot.map(Math.cos);
    const [sx, sy, sz] = rot.map(Math.sin);
    return Float64Array.of(cy * cz, -cy * sz, sy, sx * sy * cz + cx * sz, -sx * sy * sz + cx * cz, -sx * cy, -cx * sy * cz + sx * sz, cx * sy * sz + sx * cz, cx * cy);
}
/**
 * The superellipsoid's "size" at a point given in half-size units: under 1
 * inside the blob, exactly 1 on its surface, over 1 outside.
 */
export function norm(qx, qy, qz, axis, plan, profile) {
    const q = [Math.abs(qx), Math.abs(qy), Math.abs(qz)];
    const s = Math.pow(q[(axis + 1) % 3], plan) + Math.pow(q[(axis + 2) % 3], plan);
    return Math.pow(Math.pow(s, profile / plan) + Math.pow(q[axis], profile), 1 / profile);
}
/** Turns a blob into a triangle mesh. `coarse` > 1 makes a lighter mesh for slow devices. */
export function meshBlob(blob, coarse = 1) {
    const half = [blob.size[0] / 2, blob.size[1] / 2, blob.size[2] / 2];
    const res = (blob.res ?? 0.01) * coarse;
    const n = blob.size.map((s) => Math.max(4, Math.min(220, Math.round(s / res))));
    const a = blob.plan;
    const b = blob.profile;
    const k = blob.axis;
    const i = (k + 1) % 3;
    const j = (k + 2) % 3;
    const skip = new Set(blob.skip ?? []);
    const ops = blob.ops ?? [];
    const lines = ops.flatMap((op) => op.stitches ?? []);
    // Round shapes space the grid by angle so triangles stay even; boxy ones by distance.
    const roundness = clamp01((7 - Math.min(a, b)) / 5);
    const grid = (index, count) => {
        const u = -1 + (2 * index) / count;
        return u + (Math.tan((u * Math.PI) / 4) - u) * roundness;
    };
    const stride1 = n[0] + 1;
    const stride2 = stride1 * (n[1] + 1);
    const ids = new Map();
    const most = 2 * ((n[0] + 1) * (n[1] + 1) + (n[1] + 1) * (n[2] + 1) + (n[0] + 1) * (n[2] + 1));
    const local = new Float32Array(most * 3);
    const shade = new Float32Array(most);
    // for each line of stitching: its value at every point, and whether the point is stitched
    const lineValue = lines.map(() => new Float32Array(most));
    const lineMask = lines.map(() => new Float32Array(most));
    let count = 0;
    const v = {
        o: new Float64Array(3), q: new Float64Array(3), n: new Float64Array(3), p: new Float64Array(3), half, shade: 1,
    };
    const c = [0, 0, 0];
    /** The point at one corner of the grid, made (and shaped) the first time it is asked for. */
    const point = (ix, iy, iz) => {
        const key = ix + iy * stride1 + iz * stride2;
        let id = ids.get(key);
        if (id !== undefined)
            return id;
        id = count++;
        ids.set(key, id);
        c[0] = grid(ix, n[0]);
        c[1] = grid(iy, n[1]);
        c[2] = grid(iz, n[2]);
        // push the cube point out (or in) onto the superellipsoid
        const f = norm(c[0], c[1], c[2], k, a, b);
        for (let m = 0; m < 3; m++) {
            v.q[m] = c[m] / f;
            v.o[m] = v.p[m] = v.q[m] * half[m];
        }
        // its outward normal: the gradient of the same formula
        const s = Math.pow(Math.abs(v.q[i]), a) + Math.pow(Math.abs(v.q[j]), a);
        const outer = s > 1e-12 ? b * Math.pow(s, b / a - 1) : 0;
        v.n[i] = (outer * Math.pow(Math.abs(v.q[i]), a - 1) * Math.sign(v.q[i])) / half[i];
        v.n[j] = (outer * Math.pow(Math.abs(v.q[j]), a - 1) * Math.sign(v.q[j])) / half[j];
        v.n[k] = (b * Math.pow(Math.abs(v.q[k]), b - 1) * Math.sign(v.q[k])) / half[k];
        const len = Math.hypot(v.n[0], v.n[1], v.n[2]) || 1;
        v.n[0] /= len;
        v.n[1] /= len;
        v.n[2] /= len;
        v.shade = 1;
        for (const op of ops)
            op(v);
        local[id * 3] = v.p[0];
        local[id * 3 + 1] = v.p[1];
        local[id * 3 + 2] = v.p[2];
        shade[id] = v.shade;
        for (let l = 0; l < lines.length; l++) {
            lineValue[l][id] = lines[l].value(v);
            lineMask[l][id] = lines[l].mask ? lines[l].mask(v) : 1;
        }
        return id;
    };
    // ── faces ─────────────────────────────────────────────────────────
    const weld = [];
    const uv = [];
    const index = [];
    const at = [0, 0, 0];
    for (const [f, sign, name] of FACES) {
        if (skip.has(name))
            continue;
        const u = ((f + 1) % 3);
        const w = ((f + 2) % 3);
        const first = weld.length;
        const across = n[u] + 1;
        at[f] = sign > 0 ? n[f] : 0;
        for (let iw = 0; iw <= n[w]; iw++) {
            for (let iu = 0; iu <= n[u]; iu++) {
                at[u] = iu;
                at[w] = iw;
                const id = point(at[0], at[1], at[2]);
                weld.push(id);
                uv.push(local[id * 3 + u] * UV_PER_METRE, local[id * 3 + w] * UV_PER_METRE);
            }
        }
        for (let iw = 0; iw < n[w]; iw++) {
            for (let iu = 0; iu < n[u]; iu++) {
                const p0 = first + iu + iw * across;
                const p1 = p0 + 1;
                const p2 = p1 + across;
                const p3 = p0 + across;
                // u × w points along +f, so this order faces outward on the + side
                if (sign > 0)
                    index.push(p0, p1, p2, p0, p2, p3);
                else
                    index.push(p0, p2, p1, p0, p3, p2);
            }
        }
    }
    // ── smooth normals from the shaped surface ────────────────────────
    const normal = new Float32Array(count * 3);
    for (let t = 0; t < index.length; t += 3) {
        const ia = weld[index[t]] * 3;
        const ib = weld[index[t + 1]] * 3;
        const ic = weld[index[t + 2]] * 3;
        const ux = local[ib] - local[ia];
        const uy = local[ib + 1] - local[ia + 1];
        const uz = local[ib + 2] - local[ia + 2];
        const wx = local[ic] - local[ia];
        const wy = local[ic + 1] - local[ia + 1];
        const wz = local[ic + 2] - local[ia + 2];
        // cross product: its length is twice the triangle's area, so big faces weigh more
        const nx = uy * wz - uz * wy;
        const ny = uz * wx - ux * wz;
        const nz = ux * wy - uy * wx;
        for (const m of [ia, ib, ic]) {
            normal[m] += nx;
            normal[m + 1] += ny;
            normal[m + 2] += nz;
        }
    }
    // ── thread ────────────────────────────────────────────────────────
    // Each line of stitching is traced across the triangles it crosses, and
    // every crossing becomes a short ribbon of thread lying on the surface.
    const thread = [];
    const threadNormal = [];
    const threadIndex = [];
    const cut = [];
    for (let l = 0; l < lines.length; l++) {
        const { every, rows } = lines[l];
        const value = lineValue[l];
        const mask = lineMask[l];
        const reach = Math.max(...rows.map(Math.abs));
        for (let t = 0; t < index.length; t += 3) {
            const ids = [weld[index[t]], weld[index[t + 1]], weld[index[t + 2]]];
            if (mask[ids[0]] + mask[ids[1]] + mask[ids[2]] <= 0)
                continue;
            const lo = Math.min(value[ids[0]], value[ids[1]], value[ids[2]]);
            const hi = Math.max(value[ids[0]], value[ids[1]], value[ids[2]]);
            const from = every ? Math.ceil((lo - reach) / every) : 0;
            const to = every ? Math.floor((hi + reach) / every) : 0;
            for (let n = from; n <= to; n++) {
                for (const row of rows) {
                    const level = (every ? n * every : 0) + row;
                    if (level <= lo || level > hi)
                        continue;
                    // the two edges of the triangle this row of thread crosses: where, and with what normal
                    cut.length = 0;
                    let stitched = 0;
                    for (let e = 0; e < 3; e++) {
                        const a = ids[e];
                        const b = ids[(e + 1) % 3];
                        if (value[a] < level === value[b] < level)
                            continue;
                        const f = (level - value[a]) / (value[b] - value[a]);
                        for (let m = 0; m < 3; m++)
                            cut.push(local[a * 3 + m] + (local[b * 3 + m] - local[a * 3 + m]) * f);
                        for (let m = 0; m < 3; m++)
                            cut.push(normal[a * 3 + m] + (normal[b * 3 + m] - normal[a * 3 + m]) * f);
                        stitched += mask[a] + (mask[b] - mask[a]) * f;
                    }
                    if (cut.length !== 12 || stitched < 1)
                        continue;
                    const n0 = unit(cut[3], cut[4], cut[5]);
                    const n1 = unit(cut[9], cut[10], cut[11]);
                    const along = [cut[6] - cut[0], cut[7] - cut[1], cut[8] - cut[2]];
                    const up = [n0[0] + n1[0], n0[1] + n1[1], n0[2] + n1[2]];
                    // across the thread: square to its direction, flat on the surface
                    const across = unit(up[1] * along[2] - up[2] * along[1], up[2] * along[0] - up[0] * along[2], up[0] * along[1] - up[1] * along[0]);
                    const first = thread.length / 3;
                    for (const [o, nn] of [[0, n0], [6, n1]]) {
                        for (const side of [-1, 1]) {
                            for (let m = 0; m < 3; m++)
                                thread.push(cut[o + m] + across[m] * THREAD * side + nn[m] * THREAD_LIFT);
                            threadNormal.push(nn[0], nn[1], nn[2]);
                        }
                    }
                    threadIndex.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
                }
            }
        }
    }
    // ── place it in its piece of the chair ────────────────────────────
    const r = rotationMatrix(blob.rot);
    const pos = new Float32Array(count * 3);
    const nor = new Float32Array(count * 3);
    for (let id = 0; id < count; id++) {
        const m = id * 3;
        const x = local[m];
        const y = local[m + 1];
        const z = local[m + 2];
        pos[m] = r[0] * x + r[1] * y + r[2] * z + blob.at[0];
        pos[m + 1] = r[3] * x + r[4] * y + r[5] * z + blob.at[1];
        pos[m + 2] = r[6] * x + r[7] * y + r[8] * z + blob.at[2];
        const nx = normal[m];
        const ny = normal[m + 1];
        const nz = normal[m + 2];
        const len = Math.hypot(nx, ny, nz) || 1;
        nor[m] = (r[0] * nx + r[1] * ny + r[2] * nz) / len;
        nor[m + 1] = (r[3] * nx + r[4] * ny + r[5] * nz) / len;
        nor[m + 2] = (r[6] * nx + r[7] * ny + r[8] * nz) / len;
    }
    let stitch;
    if (threadIndex.length) {
        stitch = { position: new Float32Array(thread.length), normal: new Float32Array(thread.length), index: Uint32Array.from(threadIndex) };
        for (let m = 0; m < thread.length; m += 3) {
            const [x, y, z] = [thread[m], thread[m + 1], thread[m + 2]];
            stitch.position[m] = r[0] * x + r[1] * y + r[2] * z + blob.at[0];
            stitch.position[m + 1] = r[3] * x + r[4] * y + r[5] * z + blob.at[1];
            stitch.position[m + 2] = r[6] * x + r[7] * y + r[8] * z + blob.at[2];
            const [nx, ny, nz] = [threadNormal[m], threadNormal[m + 1], threadNormal[m + 2]];
            stitch.normal[m] = r[0] * nx + r[1] * ny + r[2] * nz;
            stitch.normal[m + 1] = r[3] * nx + r[4] * ny + r[5] * nz;
            stitch.normal[m + 2] = r[6] * nx + r[7] * ny + r[8] * nz;
        }
    }
    return {
        blob,
        pos,
        nor,
        shade: shade.subarray(0, count),
        weld: Uint32Array.from(weld),
        uv: Float32Array.from(uv),
        index: Uint32Array.from(index),
        rotation: r,
        stitch,
    };
}
function unit(x, y, z) {
    const length = Math.hypot(x, y, z) || 1;
    return [x / length, y / length, z / length];
}
/**
 * A point on a blob's surface, in the frame the blob is placed in. `dir` is
 * a direction from its centre in half-size units — [0, 0, 1] is the middle of
 * the front face, [0.5, 1, 0.3] somewhere on top. Ops are ignored.
 */
export function surfacePoint(blob, dir, lift = 0) {
    const f = norm(dir[0], dir[1], dir[2], blob.axis, blob.plan, blob.profile) || 1;
    const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    const p = dir.map((d, m) => (d / f) * (blob.size[m] / 2) + (d / len) * lift);
    const r = rotationMatrix(blob.rot);
    return [
        r[0] * p[0] + r[1] * p[1] + r[2] * p[2] + blob.at[0],
        r[3] * p[0] + r[4] * p[1] + r[5] * p[2] + blob.at[1],
        r[6] * p[0] + r[7] * p[1] + r[8] * p[2] + blob.at[2],
    ];
}
