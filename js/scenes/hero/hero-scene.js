import * as THREE from '../../vendor/three.module.min.js';
import { FilmStage } from '../film/film-stage.js';
import { clamp01, easeInOut, lerp } from '../film/math.js';
import { CHAPTERS, FABRIC_COLOURS } from './chapters.js';
import { BACK_SET_Z, buildLivingRoom, FRONT_SET_Z } from './living-room.js';
import { buildRecliner, RECLINERS } from './model/recliners.js';
import { AT_REST, makeUpholstery, Recliner } from './recliner.js';
/** the model each chapter shows, in chapter order */
const MODELS = CHAPTERS.map((c) => RECLINERS.find((r) => r.id === c.id));
/** the sofa is the chair whose colour the visitor can change (−1 while the film has no sofa chapter) */
const SOFA = MODELS.findIndex((s) => s.id === 'sofa');
/** radius the 360° ring is modelled at; it is scaled to suit each chair */
const RING = 1;
const RING_DASHES = 64;
/** seconds one chair takes to dissolve into the next */
const DISSOLVE = 0.9;
/** the size the incoming chair starts the dissolve at */
const SETTLE = 0.965;
/** seconds the room takes to go from day to night (lights out, then the spotlight) and back */
const NIGHTFALL = 1.8;
const DAY_BACKGROUND = new THREE.Color(0x2a241f);
const NIGHT_BACKGROUND = new THREE.Color(0x060504);
const DAY_ENV = 0.45;
const NIGHT_ENV = 0.025;
/**
 * Lays one finished picture over another at a given strength: the second half
 * of a cross-dissolve. The picture is already tone-mapped and sRGB-encoded
 * (see pictureFor), so it is passed through untouched.
 */
const OVERLAY_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;
const OVERLAY_FRAGMENT = /* glsl */ `
  uniform sampler2D uPicture;
  uniform float uMix;
  varying vec2 vUv;
  void main() {
    gl_FragColor = vec4(texture2D(uPicture, vUv).rgb, uMix);
  }
`;
/**
 * The hero film: one model from each category of the range, one living room.
 * Chapter n shows chair n and poses it to show what that model does. Between
 * chapters the two chairs cross-dissolve the way a film does — two finished
 * pictures blended — so neither is ever seen half-transparent. The visitor
 * can also drag the view right round the chair.
 */
export class HeroScene extends FilmStage {
    constructor(o) {
        super(o, {
            chapters: CHAPTERS,
            background: DAY_BACKGROUND.getHex(),
            exposure: 1.0,
            shadows: true,
            envIntensity: 0.45,
            cameraFar: 60,
            spanV: 0.74,
            phiRange: [0.6, 1.52],
            parallax: 0.07,
            layouts: {
                // copy on the left, chair on the right
                wide: { fov: 30, shiftX: 0.2, shiftY: -0.01, fracW: 0.5, fracH: 0.6 },
                // chair up top, copy underneath
                tall: { fov: 34, shiftX: 0, shiftY: 0.13, fracW: 0.78, fracH: 0.46 },
                phone: { fov: 40, shiftX: 0, shiftY: 0.17, fracW: 1.03, fracH: 0.5 },
            },
            orbit: { centre: [0, 0.02, 0], radius: MODELS[0].ring },
        });
        this.textures = makeUpholstery();
        this.chairs = MODELS.map(() => null);
        // ── building the chairs (in a worker; see model/recliner.worker.ts) ──
        /** phones get lighter meshes */
        this.coarse = matchMedia('(pointer: coarse)').matches ? 1.5 : 1;
        this.worker = null;
        /** chairs still to build, soonest first */
        this.queue = MODELS.map((_, i) => i);
        this.building = false;
        this.timer = 0;
        this.disposed = false;
        /** starts the film: called when the first chair arrives */
        this.onFirstChair = null;
        // ── which chair is on show ──
        /** the chair in the picture, and the one it is dissolving from (−1 = none) */
        this.shown = -1;
        this.leaving = -1;
        /** 0 → 1 as `leaving` dissolves into `shown` */
        this.mix = 1;
        this.picture = null;
        this.overlayScene = new THREE.Scene();
        this.overlayCamera = new THREE.Camera();
        this.bufferSize = new THREE.Vector2();
        // ── per-chair state (index = chapter) ──
        this.recline = MODELS.map((s) => new Array(s.seats).fill(0));
        this.headrest = MODELS.map(() => 0);
        this.swivel = MODELS.map(() => 0);
        this.xray = MODELS.map(() => 0);
        this.table = MODELS.map(() => 0);
        this.colourIndex = 0;
        this.userColour = null;
        this.colour = new THREE.Color(FABRIC_COLOURS[0].fabric);
        this.colourTarget = new THREE.Color(FABRIC_COLOURS[0].fabric);
        this.palette = FABRIC_COLOURS.map((c) => new THREE.Color(c.fabric));
        // ── night (the site's dark theme): 0 = day, 1 = lights out and the spotlight on ──
        this.nightGoal = document.documentElement.dataset['theme'] === 'dark' ? 1 : 0;
        this.night = this.nightGoal;
        const keep = (thing) => {
            this.disposables.push(thing);
            return thing;
        };
        keep(this.textures);
        this.room = buildLivingRoom(this.scene, keep);
        // the dashed ring on the floor that the drag handle rides on
        this.ring = new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(0.058, 0.011)), keep(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, depthWrite: false })), RING_DASHES);
        const m = new THREE.Matrix4();
        const flat = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
        for (let i = 0; i < RING_DASHES; i++) {
            const a = (i / RING_DASHES) * Math.PI * 2;
            // turned so each dash lies along the circle rather than across it
            m.makeRotationY(-(a + Math.PI / 2)).setPosition(Math.cos(a) * RING, 0, Math.sin(a) * RING);
            this.ring.setMatrixAt(i, m.multiply(flat));
        }
        this.ring.position.y = 0.016;
        this.scene.add(this.ring);
        // the theme the page opened in, before the first frame is drawn
        this.applyNight(0);
        // one triangle that covers the whole screen, for laying the incoming chair's picture over the outgoing one
        this.overlay = keep(new THREE.ShaderMaterial({
            uniforms: { uPicture: { value: null }, uMix: { value: 0 } },
            vertexShader: OVERLAY_VERTEX,
            fragmentShader: OVERLAY_FRAGMENT,
            transparent: true,
            depthTest: false,
            depthWrite: false,
            toneMapped: false,
        }));
        const cover = keep(new THREE.BufferGeometry());
        cover.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
        cover.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
        const screen = new THREE.Mesh(cover, this.overlay);
        screen.frustumCulled = false;
        this.overlayScene.add(screen);
        // the film starts once the first chair has been built
        this.ready = new Promise((resolve) => {
            this.onFirstChair = () => {
                this.begin();
                this.rehearse();
                resolve();
            };
        });
        this.startBuilding();
    }
    dispose() {
        this.disposed = true;
        clearTimeout(this.timer);
        this.worker?.terminate();
        this.picture?.dispose();
        for (const chair of this.chairs)
            chair?.dispose();
        super.dispose();
    }
    /** The visitor picked a sofa colour — it sticks until they pick another. */
    receive(name, value) {
        if (name === 'colour')
            this.userColour = value;
        // the site switched theme: the room's lights go out (or come back on)
        if (name === 'theme')
            this.nightGoal = value ? 1 : 0;
    }
    anchor(name) {
        return this.chairs[this.shown]?.anchors[name];
    }
    // ── building ────────────────────────────────────────────────────────
    startBuilding() {
        try {
            this.worker = new Worker(new URL('./model/recliner.worker.js', import.meta.url), { type: 'module' });
            this.worker.onmessage = ({ data }) => this.onBuilt(data);
            // no worker after all (blocked, or it failed to load): build on this thread instead
            this.worker.onerror = () => {
                this.worker?.terminate();
                this.worker = null;
                this.building = false;
                this.buildNext();
            };
        }
        catch {
            this.worker = null;
        }
        this.buildNext();
    }
    buildNext() {
        if (this.building || this.disposed)
            return;
        const next = this.queue[0];
        if (next === undefined) {
            this.worker?.terminate();
            this.worker = null;
            return;
        }
        this.building = true;
        const request = { id: MODELS[next].id, coarse: this.coarse };
        if (this.worker) {
            this.worker.postMessage(request);
        }
        else {
            // one chair per pause, so the page can breathe in between
            this.timer = window.setTimeout(() => this.onBuilt(buildRecliner(request.id, request.coarse)), this.shown < 0 ? 0 : 250);
        }
    }
    onBuilt(built) {
        if (this.disposed)
            return;
        const index = MODELS.findIndex((r) => r.id === built.id);
        this.queue.splice(this.queue.indexOf(index), 1);
        this.building = false;
        const chair = new Recliner(MODELS[index], built, this.textures);
        chair.root.visible = false;
        this.scene.add(chair.root);
        this.chairs[index] = chair;
        if (index === SOFA)
            chair.setColour(this.colour);
        if (this.onFirstChair) {
            this.shown = index;
            chair.root.visible = true;
            this.onFirstChair();
            this.onFirstChair = null;
        }
        else {
            // create its shaders now rather than on the frame it first appears, which would stutter
            chair.root.visible = true;
            this.renderer.compile(chair.root, this.camera, this.scene);
            if (MODELS[index].xray) {
                chair.update({ ...AT_REST, xray: 1 });
                this.renderer.compile(chair.root, this.camera, this.scene);
                chair.update(AT_REST);
            }
            chair.root.visible = false;
        }
        this.buildNext();
    }
    /** Move a chair up the queue: its chapter has come up before it was built. */
    hurry(index) {
        const at = this.queue.indexOf(index);
        // the head of the queue may already be under way
        const front = this.building ? 1 : 0;
        if (at > front) {
            this.queue.splice(at, 1);
            this.queue.splice(front, 0, index);
        }
    }
    // ── each frame ──────────────────────────────────────────────────────
    animate({ chapter, index, p, time, dt, snap, follow }) {
        // ── which chair is in the picture ──
        if (!this.chairs[index]) {
            this.hurry(index);
        }
        else if (index !== this.shown) {
            this.finishDissolve();
            this.leaving = snap ? -1 : this.shown;
            this.shown = index;
            this.mix = this.leaving < 0 ? 1 : 0;
        }
        if (this.mix < 1) {
            this.mix = snap ? 1 : Math.min(1, this.mix + dt / DISSOLVE);
            if (this.mix >= 1)
                this.finishDissolve();
        }
        const chair = this.chairs[this.shown];
        if (!chair)
            return;
        const i = this.shown;
        // ── what it should be doing: only the chapter's own chair performs ──
        const reclineGoal = this.recline[i].map(() => 0);
        let headrestGoal = 0;
        let swivelGoal = 0;
        let xrayGoal = 0;
        let tableGoal = 0;
        let rock = 0;
        if (i === index) {
            switch (chapter.id) {
                case 'trident':
                    // lies back, then the headrest tilts up to meet the head
                    reclineGoal[0] = 0.85 * easeInOut(clamp01((p - 0.14) / 0.42));
                    headrestGoal = easeInOut(clamp01((p - 0.52) / 0.2));
                    break;
                case 'primus':
                    // from sitting up to lying back and part of the way up again: a posture for every hour
                    reclineGoal[0] = easeInOut(clamp01((p - 0.14) / 0.36)) * (1 - 0.55 * easeInOut(clamp01((p - 0.66) / 0.24)));
                    break;
                case 'aderia':
                    // the table swings in over the lap, then the seat opens under it
                    tableGoal = easeInOut(clamp01((p - 0.12) / 0.26));
                    reclineGoal[0] = 0.6 * easeInOut(clamp01((p - 0.46) / 0.36));
                    break;
                case 'coach':
                    reclineGoal[0] = 0.8 * easeInOut(clamp01((p - 0.18) / 0.46));
                    break;
                case 'massage':
                    // tips back into the zero-gravity position
                    reclineGoal[0] = easeInOut(clamp01((p - 0.16) / 0.5));
                    break;
                case 'versatil':
                    reclineGoal[0] = easeInOut(clamp01((p - 0.16) / 0.56));
                    break;
                case 'quies':
                    reclineGoal[0] = 0.5;
                    // headrest tilts forward, holds, eases back
                    headrestGoal = easeInOut(clamp01((p - 0.16) / 0.26)) * (1 - 0.55 * easeInOut(clamp01((p - 0.72) / 0.2)));
                    break;
                case 'sofa':
                    // only the seat nearest the camera opens
                    reclineGoal[reclineGoal.length - 1] = easeInOut(clamp01((p - 0.16) / 0.4));
                    break;
                case 'livo':
                    swivelGoal = easeInOut(clamp01((p - 0.2) / 0.56)) * Math.PI * 2;
                    rock = 0.04 * Math.sin(time * 2.3) * clamp01((p - 0.78) / 0.05) * clamp01((1 - p) / 0.06);
                    break;
                case 'amet':
                    reclineGoal[0] = 0.5;
                    xrayGoal = p > 0.1 && p < 0.88 ? 1 : 0;
                    break;
            }
        }
        // (a goal that is already eased over time is followed closely; a fixed one is eased into here)
        const rate = chapter.id === 'quies' || chapter.id === 'amet' || chapter.id === 'livo' ? 2.6 : 9;
        this.recline[i] = this.recline[i].map((r, k) => lerp(r, reclineGoal[k], follow(rate)));
        this.headrest[i] = lerp(this.headrest[i], headrestGoal, follow(8));
        this.swivel[i] = lerp(this.swivel[i], swivelGoal, follow(12));
        this.xray[i] = lerp(this.xray[i], xrayGoal, follow(2.6));
        this.table[i] = lerp(this.table[i], tableGoal, follow(9));
        chair.update({
            recline: this.recline[i], swivel: this.swivel[i], rock, xray: this.xray[i], headrest: this.headrest[i], table: this.table[i],
        });
        // ── sofa colour: the visitor's pick wins, otherwise the sofa chapter cycles through the range ──
        let colourIndex = 0;
        if (this.userColour !== null)
            colourIndex = this.userColour;
        else if (chapter.id === 'sofa')
            colourIndex = Math.min(FABRIC_COLOURS.length - 1, Math.floor(p * FABRIC_COLOURS.length));
        if (colourIndex !== this.colourIndex) {
            this.colourIndex = colourIndex;
            this.colourTarget.copy(this.palette[colourIndex]);
            this.o.emit('colour', colourIndex);
        }
        this.colour.lerp(this.colourTarget, follow(3.2));
        this.chairs[SOFA]?.setColour(this.colour);
        // ── day / night ──
        if (this.night !== this.nightGoal) {
            const step = snap ? 1 : dt / NIGHTFALL;
            this.night = this.nightGoal > this.night ? Math.min(this.nightGoal, this.night + step) : Math.max(this.nightGoal, this.night - step);
        }
        this.applyNight(time);
        // the ring grows to fit the wider and longer models
        this.orbitRadius = lerp(this.orbitRadius, MODELS[i].ring, follow(4));
        this.ring.scale.setScalar(this.orbitRadius / RING);
    }
    /**
     * Poses the lights for `this.night`. The room goes dark over the first half
     * and the spotlight comes up over the second — with a flicker as it strikes,
     * like a real lamp — so going back to day, the spotlight goes first.
     */
    applyNight(time) {
        const n = this.night;
        const off = easeInOut(clamp01(n / 0.55));
        let spot = easeInOut(clamp01((n - 0.5) / 0.5));
        if (this.nightGoal === 1 && n < 1 && n > 0.5) {
            // two quick stutters as it strikes
            const strike = (n - 0.5) / 0.5;
            if ((strike > 0.08 && strike < 0.18) || (strike > 0.3 && strike < 0.36))
                spot *= 0.15;
        }
        // a barely-there breathing once it is lit, so it reads as a live lamp
        if (spot > 0 && this.nightGoal === 1 && n >= 1)
            spot *= 1 - 0.025 * (0.5 + 0.5 * Math.sin(time * 1.7));
        this.room.setNight(off, spot);
        this.scene.background.lerpColors(DAY_BACKGROUND, NIGHT_BACKGROUND, off);
        this.scene.environmentIntensity = lerp(DAY_ENV, NIGHT_ENV, off);
        // the floor ring dims with the room
        this.ring.material.opacity = lerp(0.8, 0.5, off);
    }
    /** The outgoing chair has gone: put it back upright for next time. */
    finishDissolve() {
        const gone = this.leaving;
        this.leaving = -1;
        this.mix = 1;
        if (gone < 0)
            return;
        this.recline[gone].fill(0);
        this.headrest[gone] = this.swivel[gone] = this.xray[gone] = this.table[gone] = 0;
        const chair = this.chairs[gone];
        if (!chair)
            return;
        chair.update(AT_REST);
        chair.root.visible = false;
    }
    /** Furniture the camera has moved behind would block the shot — hide it. */
    afterCamera() {
        const z = this.camera.position.z;
        this.room.front.visible = z < FRONT_SET_Z;
        this.room.back.visible = z > BACK_SET_Z;
    }
    /**
     * Draws the frame. Mid-dissolve that means two pictures: the room with the
     * outgoing chair, straight to the screen, then the room with the incoming
     * one into a texture that is laid over it at the strength of the dissolve.
     */
    render() {
        const outgoing = this.chairs[this.leaving];
        const incoming = this.chairs[this.shown];
        if (!outgoing || !incoming || this.mix >= 1) {
            if (incoming) {
                incoming.root.visible = true;
                incoming.root.scale.setScalar(1);
            }
            this.renderer.render(this.scene, this.camera);
            return;
        }
        const t = easeInOut(this.mix);
        incoming.root.visible = false;
        outgoing.root.visible = true;
        this.renderer.render(this.scene, this.camera);
        // the incoming chair grows the last few percent as it appears, so it seems to settle into place
        outgoing.root.visible = false;
        incoming.root.visible = true;
        incoming.root.scale.setScalar(lerp(SETTLE, 1, t));
        this.overlayPicture(t);
    }
    /** Draws the scene as it stands into the off-screen picture and lays that over the screen at strength `mix`. */
    overlayPicture(mix) {
        const picture = this.pictureFor(this.renderer.getDrawingBufferSize(this.bufferSize));
        this.renderer.setRenderTarget(picture);
        this.renderer.render(this.scene, this.camera);
        this.renderer.setRenderTarget(null);
        this.overlay.uniforms['uPicture'].value = picture.texture;
        this.overlay.uniforms['uMix'].value = mix;
        this.renderer.autoClear = false;
        this.renderer.render(this.overlayScene, this.overlayCamera);
        this.renderer.autoClear = true;
    }
    /**
     * Runs one dissolve frame at zero strength, before the film is shown: the
     * off-screen picture gets allocated and the overlay's shader compiled now,
     * not on the first frame of the first dissolve.
     */
    rehearse() {
        this.overlayPicture(0);
    }
    /** The off-screen picture the incoming chair is drawn into, kept at the canvas's size. */
    pictureFor(size) {
        if (!this.picture) {
            // Three is told to draw into it exactly as it draws to the screen — tone-mapped
            // and sRGB-encoded, stored as it comes — so the same shaders serve both. An
            // ordinary render target needs a second, linear variant of every shader in the
            // scene, and compiling those froze the film for over a second at the first dissolve.
            const picture = new THREE.WebGLRenderTarget(size.x, size.y, { samples: 4, colorSpace: THREE.SRGBColorSpace });
            picture.texture.internalFormat = 'RGBA8';
            picture.isXRRenderTarget = true;
            this.picture = picture;
        }
        else if (this.picture.width !== size.x || this.picture.height !== size.y) {
            this.picture.setSize(size.x, size.y);
        }
        return this.picture;
    }
}
