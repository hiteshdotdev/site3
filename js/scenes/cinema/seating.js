import * as THREE from '../../vendor/three.module.min.js';
import { clamp01, easeInOut } from '../film/math.js';
import { pillow } from '../film/pillow.js';
export const ROWS = 5;
/** distance between rows, and how much each row steps up */
export const ROW_PITCH = 1.9;
export const RISE = 0.38;
const SEAT_W = 0.6;
const ARM_W = 0.24;
const PITCH = SEAT_W + ARM_W;
/** blocks of seats across a row: [x of the block's left edge, number of seats] */
const BLOCKS = [
    [-2.64, 6],
    [3.79, 2],
    [-5.71, 2],
];
/** number of movable seats (the centre block of the front row) */
export const HERO_SEATS = 6;
/** back angle from vertical: upright, and how much further it goes when reclined */
const UPRIGHT = 0.2;
const RECLINE = 0.62;
export const rowZ = (row) => -row * ROW_PITCH;
export const rowY = (row) => row * RISE;
const armX = ([x0], k) => x0 + ARM_W / 2 + k * PITCH;
const seatX = ([x0], k) => x0 + ARM_W + SEAT_W / 2 + k * PITCH;
/** Diamond quilting: white with soft dark stitch lines. Used as both colour and bump. */
function quilting() {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, size, size);
    ctx.filter = 'blur(1.6px)';
    ctx.strokeStyle = '#a2a2a2';
    ctx.lineWidth = 3.5;
    for (let i = -size; i <= size * 2; i += size / 2) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + size, size);
        ctx.moveTo(i + size, 0);
        ctx.lineTo(i, size);
        ctx.stroke();
    }
    return c;
}
/** Soft-edged dark rectangle: the shadow a block of seats throws on the carpet. */
function blockShadow() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.filter = 'blur(9px)';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.fillRect(22, 14, 212, 36);
    return c;
}
/** Round soft glow for the little table lamps. */
function glow() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255, 255, 255, 1)');
    g.addColorStop(0.25, 'rgba(255, 255, 255, 0.45)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return c;
}
export class Seating {
    constructor(scene, keep) {
        /** Named points hotspot labels stick to. */
        this.anchors = {};
        /** 0 = upright, 1 = reclined — one value per movable seat, left to right */
        this.recline = new Array(HERO_SEATS).fill(0);
        /** 0 = table stowed over the arm, 1 = swung 90° across the lap */
        this.tray = new Array(HERO_SEATS).fill(0);
        this.hero = [];
        const leather = keep(new THREE.MeshStandardMaterial({ color: '#4a382f', roughness: 0.48 }));
        const quiltMap = keep(new THREE.CanvasTexture(quilting()));
        quiltMap.wrapS = quiltMap.wrapT = THREE.RepeatWrapping;
        quiltMap.colorSpace = THREE.SRGBColorSpace;
        quiltMap.anisotropy = 4;
        const quilt = keep(new THREE.MeshStandardMaterial({ color: '#59443a', roughness: 0.54, map: quiltMap, bumpMap: quiltMap, bumpScale: 1.3 }));
        const armTop = keep(new THREE.MeshStandardMaterial({ color: '#2e231e', roughness: 0.45 }));
        const accent = keep(new THREE.MeshStandardMaterial({ color: '#e0660f', roughness: 0.85 }));
        const wood = keep(new THREE.MeshStandardMaterial({ color: '#7d4c2c', roughness: 0.42 }));
        const metal = keep(new THREE.MeshStandardMaterial({ color: '#0d0d0e', roughness: 0.35, metalness: 0.7 }));
        const led = keep(new THREE.MeshBasicMaterial({ color: '#63d2ff' }));
        const lampGlass = keep(new THREE.MeshBasicMaterial({ color: '#ffe7ba' }));
        // ── part shapes (seat faces +Z, origin on the floor under its centre) ──
        const g = {
            base: keep(pillow({ w: 0.6, h: 0.34, d: 0.8, r: 0.03, res: 0.07 })),
            pad: keep(pillow({ w: 0.585, h: 0.17, d: 0.56, r: 0.06, puff: 0.02, puffAxis: 1, res: 0.04 })),
            back: keep(pillow({ w: 0.6, h: 0.68, d: 0.17, r: 0.07, puff: 0.035, puffAxis: 2, res: 0.04 })),
            head: keep(pillow({ w: 0.5, h: 0.2, d: 0.12, r: 0.055, puff: 0.02, puffAxis: 2, res: 0.04 })),
            foot: keep(pillow({ w: 0.585, h: 0.3, d: 0.08, r: 0.035, puff: 0.012, puffAxis: 2, res: 0.045 })),
            cushion: keep(pillow({ w: 0.33, h: 0.33, d: 0.1, r: 0.045, puff: 0.03, puffAxis: 2, res: 0.04 })),
            arm: keep(pillow({ w: ARM_W, h: 0.6, d: 0.92, r: 0.04, res: 0.07 })),
            armPad: keep(pillow({ w: 0.25, h: 0.06, d: 0.56, r: 0.028, puff: 0.008, puffAxis: 1, res: 0.05 })),
            cup: keep(new THREE.CylinderGeometry(0.056, 0.056, 0.014, 24)),
            ring: keep(new THREE.TorusGeometry(0.047, 0.005, 6, 28).rotateX(Math.PI / 2)),
            tray: keep(pillow({ w: 0.22, h: 0.018, d: 0.4, r: 0.008, res: 0.05 })),
            lamp: keep(new THREE.CylinderGeometry(0.03, 0.037, 0.15, 14)),
        };
        // where each part sits inside a seat / an arm when the seat is upright
        const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
        const backPivot = T(0, 0.42, -0.2).multiply(new THREE.Matrix4().makeRotationX(-UPRIGHT));
        const cushionTilt = new THREE.Matrix4().makeRotationZ(Math.PI / 4);
        const local = {
            base: T(0, 0.2, -0.02),
            pad: T(0, 0.44, 0.1),
            back: backPivot.clone().multiply(T(0, 0.36, -0.05)),
            head: backPivot.clone().multiply(T(0, 0.66, 0.07)),
            cushion: backPivot.clone().multiply(T(0, 0.19, 0.15)).multiply(cushionTilt),
            foot: T(0, 0.22, 0.385),
            arm: T(0, 0.32, 0),
            armPad: T(0, 0.645, -0.16),
            cup: T(0, 0.627, 0.3),
            ring: T(0, 0.636, 0.3),
            trayStowed: T(0, 0.7, -0.05),
        };
        // ── lay out the hall ────────────────────────────────────────────────
        const seats = [];
        const cushioned = [];
        const arms = [];
        const trays = [];
        const lamps = [];
        const shadows = [];
        const flat = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
        for (let row = 0; row < ROWS; row++) {
            const y = rowY(row);
            const z = rowZ(row);
            BLOCKS.forEach((block, b) => {
                const count = block[1];
                const movable = row === 0 && b === 0;
                for (let k = 0; k <= count; k++) {
                    arms.push(T(armX(block, k), y, z));
                    // a lamp on every other arm of the centre block, and on the aisle side of the wings
                    const aisleSide = b === 1 ? 0 : count;
                    if (b === 0 ? k % 2 === 0 : k === aisleSide)
                        lamps.push(new THREE.Vector3(armX(block, k), y + 0.75, z - 0.36));
                    // each seat's table lives on the arm to its right
                    if (k > 0 && !movable)
                        trays.push(T(armX(block, k), y, z));
                }
                if (!movable) {
                    for (let k = 0; k < count; k++) {
                        const m = T(seatX(block, k), y, z);
                        seats.push(m);
                        if (b === 0 && row <= 2)
                            cushioned.push(m);
                    }
                }
                const width = count * SEAT_W + (count + 1) * ARM_W;
                shadows.push(T(block[0] + width / 2, y + 0.012, z)
                    .multiply(flat)
                    .multiply(new THREE.Matrix4().makeScale(width + 0.7, 1.75, 1)));
            });
        }
        const instanced = (geo, mat, where, part) => {
            const mesh = new THREE.InstancedMesh(geo, mat, where.length);
            const m = new THREE.Matrix4();
            where.forEach((w, i) => mesh.setMatrixAt(i, m.multiplyMatrices(w, part)));
            scene.add(mesh);
        };
        instanced(g.base, leather, seats, local.base);
        instanced(g.pad, quilt, seats, local.pad);
        instanced(g.back, quilt, seats, local.back);
        instanced(g.head, leather, seats, local.head);
        instanced(g.foot, leather, seats, local.foot);
        instanced(g.cushion, accent, cushioned, local.cushion);
        instanced(g.arm, leather, arms, local.arm);
        instanced(g.armPad, armTop, arms, local.armPad);
        instanced(g.cup, metal, arms, local.cup);
        instanced(g.ring, led, arms, local.ring);
        instanced(g.tray, wood, trays, local.trayStowed);
        instanced(g.lamp, lampGlass, lamps.map((p) => T(p.x, p.y, p.z)), new THREE.Matrix4());
        const shadowTex = keep(new THREE.CanvasTexture(blockShadow()));
        instanced(keep(new THREE.PlaneGeometry(1, 1)), keep(new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })), shadows, new THREE.Matrix4());
        // halo around each lamp
        const haloGeo = keep(new THREE.BufferGeometry().setFromPoints(lamps));
        const haloTex = keep(new THREE.CanvasTexture(glow()));
        scene.add(new THREE.Points(haloGeo, keep(new THREE.PointsMaterial({
            map: haloTex,
            color: '#ffcf8f',
            size: 0.62,
            sizeAttenuation: true,
            transparent: true,
            opacity: 0.85,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        }))));
        // ── the six movable seats ───────────────────────────────────────────
        const centre = BLOCKS[0];
        const part = (geo, mat, parent, x, y, z) => {
            const mesh = new THREE.Mesh(geo, mat);
            mesh.position.set(x, y, z);
            parent.add(mesh);
            return mesh;
        };
        for (let k = 0; k < HERO_SEATS; k++) {
            const seat = new THREE.Group();
            seat.position.set(seatX(centre, k), 0, 0);
            scene.add(seat);
            part(g.base, leather, seat, 0, 0.2, -0.02);
            const pad = part(g.pad, quilt, seat, 0, 0.44, 0.1);
            const back = new THREE.Group();
            back.position.set(0, 0.42, -0.2);
            seat.add(back);
            part(g.back, quilt, back, 0, 0.36, -0.05);
            part(g.head, leather, back, 0, 0.66, 0.07);
            part(g.cushion, accent, back, 0, 0.19, 0.15).rotation.z = Math.PI / 4;
            const foot = new THREE.Group();
            seat.add(foot);
            part(g.foot, leather, foot, 0, -0.14, 0);
            // table: pivots on the arm to the seat's right, swings in over the lap
            const tray = new THREE.Group();
            tray.position.set(armX(centre, k + 1), 0.7, 0.12);
            scene.add(tray);
            part(g.tray, wood, tray, 0, 0, -0.17);
            this.hero.push({ back, foot, pad, tray });
        }
        // ── hotspot anchors ─────────────────────────────────────────────────
        const anchor = (name, parent, x, y, z) => {
            const o = new THREE.Object3D();
            o.position.set(x, y, z);
            parent.add(o);
            this.anchors[name] = o;
        };
        anchor('back', this.hero[3].back, 0.08, 0.42, 0.13);
        anchor('foot', this.hero[4].foot, 0.05, -0.16, 0.06);
        anchor('tray', this.hero[3].tray, 0, 0.02, -0.2);
        anchor('cup', scene, armX(centre, 4), 0.66, 0.3);
        anchor('legroom', scene, -0.9, rowY(1) + 0.05, rowZ(1) + 0.68);
        anchor('block', scene, 0, rowY(3) + 1.0, rowZ(3) - 0.2);
        this.update();
    }
    /** Pose the movable seats from `recline` and `tray`. */
    update() {
        this.hero.forEach((seat, k) => {
            const r = easeInOut(clamp01(this.recline[k]));
            seat.back.rotation.x = -(UPRIGHT + RECLINE * r);
            seat.pad.rotation.x = -0.07 * r;
            seat.foot.rotation.x = -1.42 * r;
            seat.foot.position.set(0, 0.36 + 0.04 * r, 0.385 + 0.2 * r);
            seat.tray.rotation.y = (easeInOut(clamp01(this.tray[k])) * Math.PI) / 2;
        });
    }
}
