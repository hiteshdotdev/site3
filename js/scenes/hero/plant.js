import * as THREE from '../../vendor/three.module.min.js';
import { seededRandom } from '../film/math.js';
/** [height up the trunk 0…1, direction round it in radians, length] of each branch */
const BRANCHES = [
    [0.38, 0.6, 0.54],
    [0.46, 3.3, 0.52],
    [0.54, 5.0, 0.5],
    [0.62, 1.9, 0.46],
    [0.7, 4.1, 0.42],
    [0.78, 0.2, 0.36],
    [0.85, 2.6, 0.32],
    [0.91, 5.5, 0.26],
];
/** how far apart leaves grow along a branch, and the angle each one turns round it from the last */
const LEAF_SPACING = 0.038;
const GOLDEN_ANGLE = 2.4;
/**
 * One leaf, a unit long: it lies along +z from its stalk to its tip, upper
 * face towards +y. Pointed at both ends, folded a little along the midrib and
 * arching over towards the tip.
 */
function leafGeometry() {
    const across = 4;
    const along = 10;
    const position = [];
    const colour = [];
    const index = [];
    for (let i = 0; i <= along; i++) {
        const t = i / along;
        const half = 0.5 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.9);
        for (let j = 0; j <= across; j++) {
            const s = (j / across) * 2 - 1;
            position.push(s * half, Math.abs(s) * half * 0.3 - 0.2 * t * t, t);
            // a touch darker in the fold of the midrib
            const shade = 0.8 + 0.2 * Math.abs(s);
            colour.push(shade, shade, shade);
        }
    }
    for (let i = 0; i < along; i++) {
        for (let j = 0; j < across; j++) {
            const a = i * (across + 1) + j;
            const c = a + across + 1;
            index.push(a, c, a + 1, a + 1, c, c + 1);
        }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
    geo.setIndex(index);
    geo.computeVertexNormals();
    return geo;
}
/** A trunk or branch: a tube along a curve through `points`, thinning from r0 to r1. */
function limb(points, r0, r1) {
    const curve = new THREE.CatmullRomCurve3(points);
    const segments = 20;
    const sides = 7;
    // (built one unit thick, then each ring is drawn in to the thickness wanted there)
    const geo = new THREE.TubeGeometry(curve, segments, 1, sides);
    const pos = geo.attributes['position'];
    const centre = new THREE.Vector3();
    const v = new THREE.Vector3();
    for (let i = 0; i <= segments; i++) {
        curve.getPointAt(i / segments, centre);
        const r = r0 + (r1 - r0) * (i / segments);
        for (let j = 0; j <= sides; j++) {
            const k = i * (sides + 1) + j;
            v.fromBufferAttribute(pos, k).sub(centre).multiplyScalar(r).add(centre);
            pos.setXYZ(k, v.x, v.y, v.z);
        }
    }
    return { curve, geo };
}
export function buildPlant(parent, keep) {
    const rnd = seededRandom(29);
    const UP = new THREE.Vector3(0, 1, 0);
    // ── planter: thick-walled, with a rolled rim; the soil sits below the rim ──
    const profile = [
        [0.001, 0], [0.155, 0], [0.166, 0.012], [0.207, 0.405], [0.216, 0.424], [0.213, 0.44], [0.201, 0.445], [0.193, 0.436], [0.189, 0.37],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const pot = new THREE.Mesh(keep(new THREE.LatheGeometry(profile, 44)), keep(new THREE.MeshStandardMaterial({ color: '#b08d62', roughness: 0.85, side: THREE.DoubleSide })));
    pot.castShadow = true;
    const soil = new THREE.Mesh(keep(new THREE.CircleGeometry(0.191, 44)), keep(new THREE.MeshStandardMaterial({ color: '#2b2119', roughness: 1 })));
    soil.rotation.x = -Math.PI / 2;
    soil.position.y = 0.4;
    parent.add(pot, soil);
    // ── trunk and branches ──────────────────────────────────────────────
    const bark = keep(new THREE.MeshStandardMaterial({ color: '#5a4634', roughness: 0.9 }));
    const limbs = [];
    const grow = (points, r0, r1, leavesFrom) => {
        const { curve, geo } = limb(points, r0, r1);
        const m = new THREE.Mesh(keep(geo), bark);
        m.castShadow = true;
        parent.add(m);
        limbs.push({ curve, from: leavesFrom, radius: r1 });
    };
    const trunk = [[0, 0.39, 0], [0.025, 0.75, 0.012], [-0.02, 1.12, -0.012], [0.012, 1.5, 0.016], [0, 1.84, 0]].map(([x, y, z]) => new THREE.Vector3(x, y, z));
    // (the trunk is bare below its first branch)
    grow(trunk, 0.021, 0.006, 0.62);
    const spine = limbs[0].curve;
    for (const [at, turn, length] of BRANCHES) {
        const start = spine.getPointAt(at);
        const out = new THREE.Vector3(Math.cos(turn), 0, Math.sin(turn));
        // out and up, steepening towards the tip
        grow([
            start,
            start.clone().addScaledVector(out, length * 0.45).addScaledVector(UP, length * 0.22),
            start.clone().addScaledVector(out, length * 0.8).addScaledVector(UP, length * 0.55),
            start.clone().addScaledVector(out, length).addScaledVector(UP, length * 0.95),
        ], 0.011, 0.004, 0.18);
    }
    // ── leaves: spiralling round each branch, reaching out and a little up ──
    const places = [];
    const tangent = new THREE.Vector3();
    const u = new THREE.Vector3();
    const w = new THREE.Vector3();
    let turn = 0;
    for (const { curve, from, radius } of limbs) {
        const length = curve.getLength();
        for (let d = from * length; d <= length; d += LEAF_SPACING) {
            const t = Math.min(1, d / length);
            curve.getTangentAt(t, tangent);
            // two directions square to the branch, to turn round it in
            u.crossVectors(tangent, UP);
            if (u.lengthSq() < 1e-4)
                u.set(1, 0, 0);
            u.normalize();
            w.crossVectors(tangent, u);
            turn += GOLDEN_ANGLE + (rnd() - 0.5) * 0.5;
            const dir = new THREE.Vector3()
                .addScaledVector(u, Math.cos(turn))
                .addScaledVector(w, Math.sin(turn))
                .addScaledVector(tangent, 0.45)
                .addScaledVector(UP, 0.1 + rnd() * 0.35)
                .normalize();
            places.push({
                at: curve.getPointAt(t).addScaledVector(dir, radius),
                dir,
                // smaller towards the growing tip
                size: (0.19 + rnd() * 0.08) * (1 - 0.3 * t),
            });
        }
        // one more at the very tip, carrying on the way the branch is going
        places.push({ at: curve.getPointAt(1), dir: curve.getTangentAt(1).normalize(), size: 0.13 + rnd() * 0.03 });
    }
    const leaves = new THREE.InstancedMesh(keep(leafGeometry()), keep(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.46, vertexColors: true, side: THREE.DoubleSide })), places.length);
    const matrix = new THREE.Matrix4();
    const x = new THREE.Vector3();
    const y = new THREE.Vector3();
    const tint = new THREE.Color();
    places.forEach(({ at, dir, size }, i) => {
        // upper face as near to straight up as the leaf's direction allows, then rolled a little either way
        y.copy(UP).addScaledVector(dir, -UP.dot(dir));
        if (y.lengthSq() < 1e-4)
            y.set(1, 0, 0);
        y.normalize().applyAxisAngle(dir, (rnd() - 0.5) * 0.9);
        x.crossVectors(y, dir);
        matrix.makeBasis(x, y, dir).scale(new THREE.Vector3(size * 0.52, size, size)).setPosition(at);
        leaves.setMatrixAt(i, matrix);
        leaves.setColorAt(i, tint.setHSL(0.28 + rnd() * 0.05, 0.42 + rnd() * 0.14, 0.13 + rnd() * 0.09));
    });
    leaves.castShadow = true;
    parent.add(leaves);
}
