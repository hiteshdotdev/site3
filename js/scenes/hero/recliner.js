import * as THREE from '../../vendor/three.module.min.js';
import { clamp01, easeInOut as ease, lerp, seededRandom } from '../film/math.js';
import { FOOT_ANGLE, LEAN, rigOf } from './model/recliners.js';
/** Upright, closed, nothing switched on. */
export const AT_REST = { recline: [0], swivel: 0, rock: 0, xray: 0, headrest: 0, table: 0 };
function bumpTexture(repeat, paint) {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    paint(c.getContext('2d'), size, seededRandom(1337));
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    t.anisotropy = 4;
    return t;
}
export function makeUpholstery() {
    const suede = bumpTexture(3, (ctx, size, rnd) => {
        const img = ctx.createImageData(size, size);
        for (let i = 0; i < size * size; i++) {
            const v = 110 + rnd() * 90;
            img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
            img.data[i * 4 + 3] = 255;
        }
        ctx.putImageData(img, 0, 0);
        ctx.globalAlpha = 0.5;
        ctx.filter = 'blur(0.6px)';
        ctx.drawImage(ctx.canvas, 0, 0);
        ctx.filter = 'none';
        ctx.globalAlpha = 0.16;
        ctx.lineWidth = 1;
        // short fibres
        for (let i = 0; i < 1400; i++) {
            const x = rnd() * size;
            const y = rnd() * size;
            const l = 3 + rnd() * 7;
            const ang = rnd() * Math.PI;
            ctx.strokeStyle = rnd() > 0.5 ? '#fff' : '#000';
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + Math.cos(ang) * l, y + Math.sin(ang) * l);
            ctx.stroke();
        }
    });
    // a field of small soft bumps, wrapped at the edges so it tiles
    const leather = bumpTexture(7, (ctx, size, rnd) => {
        ctx.fillStyle = '#707070';
        ctx.fillRect(0, 0, size, size);
        for (let i = 0; i < 2600; i++) {
            const x = rnd() * size;
            const y = rnd() * size;
            const r = 2.5 + rnd() * 3.5;
            const light = rnd() > 0.5;
            for (const ox of [0, size, -size]) {
                for (const oy of [0, size, -size]) {
                    if (x + ox < -r || x + ox > size + r || y + oy < -r || y + oy > size + r)
                        continue;
                    const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
                    g.addColorStop(0, light ? 'rgba(255, 255, 255, 0.5)' : 'rgba(0, 0, 0, 0.5)');
                    g.addColorStop(1, light ? 'rgba(255, 255, 255, 0)' : 'rgba(0, 0, 0, 0)');
                    ctx.fillStyle = g;
                    ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
                }
            }
        }
    });
    return {
        suede,
        leather,
        dispose() {
            suede.dispose();
            leather.dispose();
        },
    };
}
function toBufferGeometry(g) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(g.position, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(g.normal, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(g.uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(g.color, 3, true));
    geo.setIndex(new THREE.BufferAttribute(g.index, 1));
    return geo;
}
function toRibbonGeometry(r) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(r.position, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(r.normal, 3));
    geo.setIndex(new THREE.BufferAttribute(r.index, 1));
    return geo;
}
/** how much further the back goes when fully reclined, on top of its upright lean */
const RECLINE = THREE.MathUtils.degToRad(38);
const HEADREST_TILT = 0.42;
/** how far the seat, back and footrest glide forward as the chair opens */
const SLIDE = 0.06;
/**
 * A massage chair's zero-gravity position: the seat, back and leg rest tip
 * back together about a point under the seat (radians, and its [y, z]), then
 * the back lies down this much further and the leg rest lifts.
 */
const ZERO_G_TILT = 0.3;
const ZERO_G_PIVOT = [0.33, -0.05];
const ZERO_G_BACK = 0.42;
const ZERO_G_LEGS = 0.95;
/** a tray table's top (length away from its post, width), and how far its middle is from the post */
const TRAY = [0.38, 0.26];
const TRAY_REACH = 0.15;
/** how see-through the upholstery gets in the x-ray view */
const GLASS = 0.84;
const WHITE = new THREE.Color('#ffffff');
const FORWARD = new THREE.Vector3(0, 0, 1);
const smoothstep = (e0, e1, x) => ease(clamp01((x - e0) / (e1 - e0)));
export class Recliner {
    constructor(spec, built, textures) {
        this.spec = spec;
        this.root = new THREE.Group();
        /** Named points on the chair that hotspot labels stick to. */
        this.anchors = {};
        this.swivel = new THREE.Group();
        this.rocker = new THREE.Group();
        this.body = new THREE.Group();
        /** the tray table, turning on its post */
        this.table = null;
        /** the frame inside: only drawn while the chair is see-through */
        this.inner = [];
        /** hidden while the chair is see-through, so the frame behind it shows */
        this.carcass = null;
        /** depth-only copies of the upholstery, used while it is see-through (see update) */
        this.skins = [];
        this.modules = [];
        this.disposables = [];
        this.v = new THREE.Vector3();
        const rig = (this.rig = rigOf(spec));
        const leather = spec.upholstery === 'leather';
        const form = spec.form ?? 'recliner';
        this.root.position.z = spec.shift ?? 0;
        this.fabric = new THREE.MeshPhysicalMaterial({
            color: spec.colour,
            roughness: leather ? 0.5 : 0.95,
            metalness: 0,
            sheen: leather ? 0 : 0.45,
            sheenRoughness: 0.6,
            sheenColor: new THREE.Color(spec.colour).lerp(WHITE, 0.25),
            clearcoat: leather ? 0.14 : 0,
            clearcoatRoughness: 0.45,
            bumpMap: leather ? textures.leather : textures.suede,
            bumpScale: leather ? 0.3 : 1.1,
            vertexColors: true,
        });
        const dark = new THREE.MeshStandardMaterial({ color: '#17120f', roughness: 0.9 });
        const steel = new THREE.MeshStandardMaterial({ color: '#2b2a2c', roughness: 0.42, metalness: 0.85 });
        const plastic = new THREE.MeshStandardMaterial({ color: '#0f0f10', roughness: 0.32 });
        const wood = new THREE.MeshStandardMaterial({ color: '#c48b4c', roughness: 0.62 });
        const brass = new THREE.MeshStandardMaterial({ color: '#c69a5c', roughness: 0.3, metalness: 0.9 });
        const thread = new THREE.MeshStandardMaterial({ name: 'thread', color: spec.thread ?? spec.colour, roughness: 0.85 });
        this.foam = new THREE.MeshStandardMaterial({ color: '#f1dc98', roughness: 0.95, transparent: true, opacity: 0, depthWrite: false });
        // writes depth but no colour
        const skin = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true });
        this.disposables.push(this.fabric, dark, steel, plastic, wood, brass, thread, this.foam, skin);
        // ── helpers ─────────────────────────────────────────────────────────
        const solid = (geo, mat, x, y, z, parent) => {
            this.disposables.push(geo);
            const m = new THREE.Mesh(geo, mat);
            m.position.set(x, y, z);
            parent.add(m);
            return m;
        };
        const block = (w, h, d, x, y, z, mat, parent) => solid(new THREE.BoxGeometry(w, h, d), mat, x, y, z, parent);
        const upholstered = (key, parent, material = this.fabric) => {
            const g = built.geometry.get(key);
            if (!g)
                return;
            const geo = toBufferGeometry(g);
            this.disposables.push(geo);
            const m = new THREE.Mesh(geo, material);
            m.castShadow = true;
            m.receiveShadow = true;
            // drawn after the frame and foam inside it, which matters once it is see-through
            m.renderOrder = 3;
            parent.add(m);
            if (spec.xray) {
                const twin = new THREE.Mesh(geo, skin);
                twin.renderOrder = 2;
                twin.visible = false;
                parent.add(twin);
                this.skins.push(twin);
            }
            // its stitching, on a chair sewn in thread that shows
            const sewn = built.stitching.get(key);
            if (!sewn)
                return;
            const stitches = toRibbonGeometry(sewn);
            this.disposables.push(stitches);
            const s = new THREE.Mesh(stitches, thread);
            s.name = 'stitching';
            s.renderOrder = 3;
            parent.add(s);
        };
        const anchor = (name, x, y, z, parent) => {
            const o = new THREE.Object3D();
            o.position.set(x, y, z);
            parent.add(o);
            this.anchors[name] = o;
        };
        // ── base ────────────────────────────────────────────────────────────
        const gap = rig.floorGap;
        if (spec.base === 'ring') {
            const ring = solid(new THREE.CylinderGeometry(0.31, 0.33, 0.028, 56), steel, 0, 0.014, 0, this.root);
            ring.castShadow = true;
            solid(new THREE.CylinderGeometry(0.075, 0.09, gap - 0.02, 28), steel, 0, gap / 2, 0, this.root);
        }
        else if (spec.base !== 'none') {
            // glides, or brass blocks that taper towards the floor — and a lounger has a pair under its far end too
            const blocks = spec.base === 'blocks';
            const foot = blocks
                ? new THREE.CylinderGeometry(0.066, 0.048, gap + 0.01, 4).rotateY(Math.PI / 4)
                : new THREE.CylinderGeometry(0.024, 0.02, gap + 0.01, 14);
            this.disposables.push(foot);
            const at = [];
            for (const sx of [-1, 1]) {
                for (const z of [rig.zRear + 0.08, rig.zFront - 0.08])
                    at.push([sx * rig.armX, z]);
                if (rig.chaiseFront !== null)
                    at.push([sx * (rig.seatWidth / 2 - 0.09), rig.chaiseFront - 0.11]);
            }
            for (const [x, z] of at) {
                const f = new THREE.Mesh(foot, blocks ? brass : plastic);
                f.position.set(x, (gap + 0.01) / 2, z);
                this.root.add(f);
            }
        }
        this.root.add(this.swivel);
        anchor('swivel', 0.22, 0.03, 0.24, this.root);
        anchor('swivelRight', -0.22, 0.03, 0.24, this.root);
        // rock around a low pivot, like a glider
        this.rocker.position.y = 0.08;
        this.body.position.y = -0.08;
        this.swivel.add(this.rocker);
        this.rocker.add(this.body);
        // ── body: arms, pads, rear panel ────────────────────────────────────
        upholstered('body:0', this.body);
        if (spec.casing) {
            // a massage chair's side pods: glossy moulded plastic, with a metal trim strip along each
            const casing = new THREE.MeshPhysicalMaterial({
                color: spec.casing, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.18, vertexColors: true,
            });
            this.disposables.push(casing);
            upholstered('shell:0', this.body, casing);
            for (const side of [1, -1]) {
                const trim = block(0.012, 0.03, 0.6, side * (rig.armX + rig.armWidth / 2 - 0.004), 0.36, 0.1, brass, this.body);
                trim.rotation.x = 0.2;
            }
        }
        if (form !== 'lounger') {
            // the dark box under the seat: what you see into when the footrest is open
            this.carcass = block(rig.span + 0.01, 0.34 - gap, 0.67, 0, (0.36 + gap) / 2, 0.03, dark, this.body);
            this.carcass.castShadow = true;
        }
        // cup holders set into the arm tops
        for (const side of spec.cups ?? []) {
            const cup = new THREE.Group();
            cup.name = 'cup';
            cup.position.set(side * rig.armX, rig.armTop + 0.005, rig.zFront - 0.125);
            this.body.add(cup);
            solid(new THREE.TorusGeometry(0.043, 0.007, 12, 40), steel, 0, 0, 0, cup).rotation.x = Math.PI / 2;
            solid(new THREE.CircleGeometry(0.043, 32), dark, 0, 0.002, 0, cup).rotation.x = -Math.PI / 2;
        }
        // tray table on a post at the front of an arm: parked it sticks out sideways, clear of
        // the armrest; it turns round the front of the arm to lie across the lap
        if (spec.table) {
            const out = spec.table.side;
            const tray = new THREE.MeshStandardMaterial({ color: spec.table.wood, roughness: 0.34 });
            this.disposables.push(tray);
            const table = (this.table = new THREE.Group());
            table.position.set(out * rig.armX, rig.armTop, rig.zFront - 0.1);
            this.body.add(table);
            solid(new THREE.CylinderGeometry(0.013, 0.013, 0.07, 18), steel, 0, 0.033, 0, table);
            block(0.2, 0.012, 0.05, out * 0.08, 0.066, 0, steel, table);
            const top = new THREE.Shape();
            const [hw, hd, r] = [TRAY[0] / 2, TRAY[1] / 2, 0.035];
            top.moveTo(-hw + r, -hd);
            top.lineTo(hw - r, -hd);
            top.quadraticCurveTo(hw, -hd, hw, -hd + r);
            top.lineTo(hw, hd - r);
            top.quadraticCurveTo(hw, hd, hw - r, hd);
            top.lineTo(-hw + r, hd);
            top.quadraticCurveTo(-hw, hd, -hw, hd - r);
            top.lineTo(-hw, -hd + r);
            top.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
            const slab = solid(new THREE.ExtrudeGeometry(top, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2 }).rotateX(-Math.PI / 2), tray, out * TRAY_REACH, 0.075, 0, table);
            slab.castShadow = true;
            anchor('table', out * TRAY_REACH, 0.094, 0, table);
        }
        // latch or button on the outside of the arm
        for (const c of rig.controls) {
            const holder = new THREE.Group();
            holder.position.set(c.at[0] + c.side * 0.002, c.at[1], c.at[2]);
            holder.rotation.y = (c.side * Math.PI) / 2; // local +z points out of the arm
            this.body.add(holder);
            if (spec.control === 'latch') {
                const bezel = solid(new THREE.TorusGeometry(0.036, 0.0075, 10, 40), plastic, 0, 0, 0.001, holder);
                bezel.scale.set(1.3, 0.86, 0.8);
                const well = solid(new THREE.CircleGeometry(0.036, 32), dark, 0, 0, 0.0012, holder);
                well.scale.set(1.3, 0.86, 1);
                // the paddle you pull, sitting towards the front of the well
                block(0.034, 0.042, 0.012, c.side * 0.012, 0, 0.004, plastic, holder);
            }
            else {
                solid(new THREE.TorusGeometry(0.029, 0.005, 10, 36), plastic, 0, 0, 0.001, holder);
                const face = solid(new THREE.CylinderGeometry(0.026, 0.026, 0.008, 32), dark, 0, 0, 0.002, holder);
                face.rotation.x = Math.PI / 2;
                block(0.004, 0.026, 0.003, 0, 0, 0.0075, plastic, holder);
                if (spec.headPivot)
                    block(0.026, 0.004, 0.003, 0, 0, 0.0075, plastic, holder); // four-way: back and headrest
            }
        }
        const first = rig.controls[0];
        if (first)
            anchor('button', first.at[0] + first.side * 0.02, first.at[1], first.at[2], this.body);
        // ── one seat, back and footrest per seat ────────────────────────────
        const barGeo = new THREE.BoxGeometry(0.028, 0.01, 1);
        this.disposables.push(barGeo);
        rig.modules.forEach((x, i) => {
            const slide = new THREE.Group();
            slide.position.x = x;
            this.body.add(slide);
            const seat = new THREE.Group();
            seat.position.set(0, rig.seat[0], rig.seat[1]);
            slide.add(seat);
            upholstered(`seat:${i}`, seat);
            const back = new THREE.Group();
            back.position.set(0, rig.back[0], rig.back[1]);
            slide.add(back);
            upholstered(`back:${i}`, back);
            const head = new THREE.Group();
            if (rig.head)
                head.position.set(0, rig.head[0], rig.head[1]);
            back.add(head);
            upholstered(`head:${i}`, head);
            const foot = new THREE.Group();
            foot.position.set(0, rig.foot[0], rig.foot[1]);
            slide.add(foot);
            upholstered(`foot:${i}`, foot);
            const flap = new THREE.Group();
            foot.add(flap);
            upholstered(`mid:${i}`, flap);
            // scissor linkage that carries the footrest
            const bars = [];
            for (const side of form === 'recliner' ? [1, -1] : []) {
                const pairs = [
                    [new THREE.Vector3(side * 0.21, 0.15, 0.28), new THREE.Vector3(side * 0.21, 0.03 - rig.boardHeight, -0.05)],
                    [new THREE.Vector3(side * 0.225, 0.22, 0.2), new THREE.Vector3(side * 0.225, -0.05, -0.05)],
                ];
                for (const [from, to] of pairs) {
                    const mesh = new THREE.Mesh(barGeo, steel);
                    mesh.castShadow = true;
                    slide.add(mesh);
                    bars.push({ mesh, from, to });
                }
            }
            this.modules.push({ slide, seat, back, head, foot, flap, bars });
        });
        // ── hotspot anchors the builder placed on the upholstery ────────────
        for (const [name, a] of Object.entries(built.anchors)) {
            const m = this.modules[a.module] ?? this.modules[0];
            const parent = a.group === 'body' || a.group === 'shell' ? this.body : a.group === 'mid' ? m.flap : m[a.group];
            anchor(name, a.at[0], a.at[1], a.at[2], parent);
        }
        const near = this.modules[this.modules.length - 1];
        anchor('mech', -0.225, 0.2, 0.44, near.slide);
        anchor('frame', -rig.armX, rig.boxTop - 0.03, 0.2, this.body);
        // ── what's inside (drawn only while the chair is see-through) ───────
        if (spec.xray) {
            const frame = new THREE.Group();
            this.body.add(frame);
            const half = rig.seatWidth / 2;
            const post = rig.boxTop - gap - 0.1;
            for (const side of [1, -1]) {
                block(0.035, 0.09, 0.66, side * (half - 0.03), 0.24, -0.03, wood, frame);
                for (const z of [-0.34, 0.34])
                    block(0.04, post, 0.04, side * rig.armX, gap + 0.05 + post / 2, z, wood, frame);
                block(0.04, 0.04, 0.72, side * rig.armX, rig.boxTop - 0.03, 0, wood, frame);
                block(0.04, 0.04, 0.72, side * rig.armX, gap + 0.07, 0, wood, frame);
                block(0.012, 0.11, 0.5, side * 0.2, 0.2, 0.02, steel, frame);
            }
            block(rig.seatWidth - 0.06, 0.09, 0.035, 0, 0.24, 0.28, wood, frame);
            block(rig.seatWidth - 0.06, 0.09, 0.035, 0, 0.24, -0.34, wood, frame);
            const backFrame = new THREE.Group();
            near.back.add(backFrame);
            const rise = rig.shell.top;
            for (const side of [1, -1])
                block(0.04, rise, 0.04, side * 0.22, rise / 2, -0.07, wood, backFrame);
            for (const y of [0.03, rise / 2, rise - 0.02])
                block(0.48, 0.04, 0.04, 0, y, -0.07, wood, backFrame);
            const backFoam = block(0.44, rise - 0.08, 0.07, 0, rise / 2, 0.02, this.foam, backFrame);
            const seatFoam = block(rig.seatWidth - 0.08, 0.1, 0.46, 0, 0.13, 0.3, this.foam, near.seat);
            backFoam.renderOrder = seatFoam.renderOrder = 1;
            this.inner.push(frame, backFrame, seatFoam);
            for (const part of this.inner)
                part.visible = false;
        }
        this.update(AT_REST);
    }
    update(p) {
        const rig = this.rig;
        const form = this.spec.form ?? 'recliner';
        this.swivel.rotation.y = p.swivel;
        this.rocker.rotation.x = p.rock;
        if (this.table && this.spec.table) {
            // half a turn, round the front of the arm
            const swung = this.spec.table.open ? 1 : ease(clamp01(p.table));
            this.table.rotation.y = -this.spec.table.side * Math.PI * swung;
        }
        this.modules.forEach((m, i) => {
            const r = ease(clamp01(p.recline[i] ?? p.recline[0] ?? 0));
            m.head.rotation.x = HEADREST_TILT * ease(clamp01(p.headrest));
            if (form === 'lounger') {
                // the seat is one fixed cushion: only the back moves
                m.back.rotation.x = -(LEAN + RECLINE * r);
                return;
            }
            if (form === 'massage') {
                const tilt = -ZERO_G_TILT * r;
                const [py, pz] = ZERO_G_PIVOT;
                m.slide.rotation.x = tilt;
                m.slide.position.y = py - (py * Math.cos(tilt) - pz * Math.sin(tilt));
                m.slide.position.z = pz - (py * Math.sin(tilt) + pz * Math.cos(tilt));
                m.back.rotation.x = -(LEAN + ZERO_G_BACK * r);
                m.foot.rotation.x = -ZERO_G_LEGS * r;
                return;
            }
            m.slide.position.z = SLIDE * r;
            m.back.rotation.x = -(LEAN + RECLINE * r);
            m.seat.rotation.x = -0.09 * r;
            // the footrest swings out from under the seat's roll: forward first, then up…
            m.foot.position.set(0, lerp(rig.foot[0], rig.footOpen[0], Math.pow(r, 1.5)), lerp(rig.foot[1], rig.footOpen[1], 1 - Math.pow(1 - r, 1.7)));
            m.foot.rotation.x = -FOOT_ANGLE * r;
            // …while its flap unfolds from inside the board to bridge the gap back to the seat
            m.flap.rotation.x = Math.PI * smoothstep(0.2, 1, r);
            // re-aim the linkage bars between the carcass and the footrest
            m.foot.updateMatrix();
            for (const bar of m.bars) {
                this.v.copy(bar.to).applyMatrix4(m.foot.matrix);
                bar.mesh.position.copy(bar.from).add(this.v).multiplyScalar(0.5);
                this.v.sub(bar.from);
                bar.mesh.scale.z = this.v.length();
                bar.mesh.quaternion.setFromUnitVectors(FORWARD, this.v.normalize());
            }
        });
        // X-ray: the upholstery turns to glass and the frame and foam show through.
        // Its pieces overlap, so drawn see-through as they are you would see every
        // hidden surface inside. Instead a depth-only copy is drawn first and the
        // real one after it: only the outermost surface survives the depth test.
        const xray = clamp01(p.xray);
        const seeThrough = xray > 0.01;
        if (this.fabric.transparent !== seeThrough) {
            // opaque materials compile with alpha forced to 1, so the switch needs a recompile
            this.fabric.transparent = seeThrough;
            this.fabric.needsUpdate = true;
            for (const twin of this.skins)
                twin.visible = seeThrough;
            for (const part of this.inner)
                part.visible = seeThrough;
            if (this.carcass)
                this.carcass.visible = !seeThrough;
        }
        this.fabric.opacity = 1 - GLASS * xray;
        this.foam.opacity = 0.62 * xray;
    }
    setColour(c) {
        this.fabric.color.copy(c);
        this.fabric.sheenColor.copy(c).lerp(WHITE, 0.25);
    }
    dispose() {
        for (const d of this.disposables)
            d.dispose();
    }
}
