import * as THREE from '../../vendor/three.module.min.js';
import { RoomEnvironment } from '../../vendor/RoomEnvironment.js';
import { clamp01, lerp, rad, smoother } from './math.js';
/** seconds the camera takes to travel from one chapter's shot to the next */
const TRANSITION = 1.9;
/** seconds to dip to black before a cut, and to come back up after it */
const FADE_OUT = 0.45;
const FADE_IN = 0.6;
/** when a film stacks its copy under the picture — keep in step with film.scss */
const STACKED_QUERY = '(max-aspect-ratio: 5/4)';
/** dragging: radians of orbit per pixel (about 840 px for a full turn) */
const DRAG_SPEED = 0.0075;
/** radians per arrow-key press on the orbit handle */
const KEY_STEP = Math.PI / 8;
/** after the visitor lets go, the tour picks up again this many ms later */
const RESUME_AFTER = 5000;
/** px the orbit handle keeps clear above the bottom edge (the timeline lives there) */
const HANDLE_CLEARANCE = 112;
const TAU = Math.PI * 2;
/**
 * Plays a real-time 3D scene like a short film: a timeline of chapters, a
 * camera that flies (or cuts) from one chapter's shot to the next, and
 * hotspot labels pinned to points in the scene. Nothing here is video — it is
 * rendered live, so it stays sharp at any size, can be paused or scrubbed,
 * and (if the scene allows it) dragged round to any angle.
 *
 * A scene extends this class: it builds its objects and lights in its
 * constructor, calls `begin()`, and implements `animate()` to pose itself for
 * the current moment.
 */
export class FilmStage {
    constructor(o, setup) {
        this.o = o;
        this.setup = setup;
        this.scene = new THREE.Scene();
        /** anything with a dispose() the scene creates — released when the film is torn down */
        this.disposables = [];
        /** resolves once the scene has called begin(); a scene that loads things first replaces it */
        this.ready = Promise.resolve();
        this.width = 1;
        this.height = 1;
        /** true on tall screens, where the copy sits under the picture */
        this.stacked = false;
        /** radius of the drag-to-rotate ring; a scene may change it as its subject changes */
        this.orbitRadius = 0;
        this.pixelRatio = 1;
        this.raf = 0;
        this.last = 0;
        this.running = false;
        this.wanted = false;
        this.playing = true;
        this.slowFrames = 0;
        this.chapter = 0;
        this.time = 0;
        this.elapsedBefore = 0;
        this.fade = 0;
        /** seconds since the film last cut to a new shot (starts "long ago": no fade on first load) */
        this.sinceCut = FADE_IN;
        /** extra rotation the visitor has dragged in: wanted, and currently applied */
        this.orbitGoal = 0;
        this.orbit = 0;
        this.dragging = false;
        this.dragX = 0;
        /** the drag paused a playing tour, so it should start again by itself */
        this.autoResume = false;
        this.resumeAt = 0;
        this.handle = null;
        /** top edge of the chapter copy (px from the top of the film), re-measured a few times a second */
        this.copyTop = Infinity;
        this.copyMeasuredAt = 0;
        this.pointer = new THREE.Vector2();
        this.parallax = new THREE.Vector2();
        this.target = new THREE.Vector3();
        this.v = new THREE.Vector3();
        this.spotState = new Map();
        /** px between a hotspot dot and its label (read from CSS) */
        this.spotGap = 40;
        this.frame = (now) => {
            if (!this.running)
                return;
            this.raf = requestAnimationFrame(this.frame);
            // (the first frame's timestamp can be a hair earlier than the moment we resumed)
            const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
            this.last = now;
            // if the device can't keep up, trade resolution for smoothness
            if (dt > 0.034) {
                if (++this.slowFrames > 40 && this.pixelRatio > 1) {
                    this.slowFrames = 0;
                    this.pixelRatio = Math.max(1, this.pixelRatio - 0.25);
                    this.renderer.setPixelRatio(this.pixelRatio);
                    this.renderer.setSize(this.width, this.height, false);
                }
            }
            else if (this.slowFrames > 0) {
                this.slowFrames--;
            }
            // the visitor let go of the view a while ago: carry on with the tour
            if (this.resumeAt && now >= this.resumeAt) {
                this.setPlaying(true);
                this.o.onPlaying(true);
            }
            if (this.playing) {
                this.time += dt;
                if (this.time >= this.chapters[this.chapter].duration)
                    this.enter((this.chapter + 1) % this.chapters.length);
            }
            this.draw(dt);
        };
        this.onDragStart = (e) => {
            if (e.pointerType === 'mouse' && e.button !== 0)
                return;
            this.dragging = true;
            this.dragX = e.clientX;
            e.currentTarget.setPointerCapture(e.pointerId);
            this.o.host.classList.add('is-dragging');
            this.hold();
        };
        this.onDragMove = (e) => {
            if (!this.dragging)
                return;
            // drag right → the subject turns to the right, i.e. the camera goes round to the left
            this.orbitGoal -= (e.clientX - this.dragX) * DRAG_SPEED;
            this.dragX = e.clientX;
        };
        this.onDragEnd = (e) => {
            if (!this.dragging)
                return;
            this.dragging = false;
            const el = e.currentTarget;
            if (el.hasPointerCapture(e.pointerId))
                el.releasePointerCapture(e.pointerId);
            this.o.host.classList.remove('is-dragging');
            this.release();
        };
        this.onHandleKey = (e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')
                return;
            e.preventDefault();
            this.hold();
            this.orbitGoal += e.key === 'ArrowLeft' ? KEY_STEP : -KEY_STEP;
            this.release();
        };
        /** The mouse nudges the camera a little — but not while it is dragging the view round. */
        this.onPointer = (e) => {
            if (e.pointerType !== 'mouse' || this.dragging)
                return;
            const box = this.o.host.getBoundingClientRect();
            this.pointer.set(((e.clientX - box.left) / box.width) * 2 - 1, ((e.clientY - box.top) / box.height) * 2 - 1);
        };
        /** Don't render to a tab nobody is looking at. */
        this.onVisibility = () => {
            if (document.hidden)
                this.halt();
            else
                this.resume();
        };
        this.chapters = setup.chapters;
        this.layout = setup.layouts.wide;
        this.orbitRadius = setup.orbit?.radius ?? 0;
        this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, setup.cameraFar);
        this.renderer = new THREE.WebGLRenderer({
            canvas: o.canvas,
            antialias: true,
            powerPreference: 'high-performance',
        });
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = setup.exposure;
        this.renderer.shadowMap.enabled = setup.shadows;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.scene.background = new THREE.Color(setup.background);
        if (setup.fog)
            this.scene.fog = new THREE.Fog(setup.background, setup.fog.near, setup.fog.far);
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        const room = new RoomEnvironment();
        const env = pmrem.fromScene(room, 0.04).texture;
        this.scene.environment = env;
        this.scene.environmentIntensity = setup.envIntensity;
        room.dispose();
        pmrem.dispose();
        this.disposables.push(env);
        const readouts = new Set(setup.chapters.flatMap((c) => c.hotspots.filter((h) => h.readout).map((h) => h.id)));
        for (const [id, el] of o.spots) {
            this.spotState.set(id, {
                el,
                label: el.querySelector('[data-label]'),
                readout: readouts.has(id),
                w: 0, h: 0, on: false, left: false, x: 0, y: 0, goal: 0, dy: 0, text: '',
            });
        }
    }
    /** Called just before the film moves to another chapter. */
    onEnter(_index) { }
    /** Called each frame once the camera is in place, just before drawing. */
    afterCamera() { }
    /** Draws the frame. A scene overrides this to composite more than one pass. */
    render() {
        this.renderer.render(this.scene, this.camera);
    }
    /** A message from the page (e.g. the visitor picked a colour). */
    receive(_name, _value) { }
    /** Call once the scene is built: sizes the canvas and draws the first frame. */
    begin() {
        this.resize(true);
        this.pose = this.shot(0, 0);
        this.from = { ...this.pose };
        this.resizeObserver = new ResizeObserver(() => this.resize(false));
        this.resizeObserver.observe(this.o.host);
        this.o.host.addEventListener('pointermove', this.onPointer, { passive: true });
        document.addEventListener('visibilitychange', this.onVisibility);
        if (this.setup.orbit) {
            this.handle = this.o.host.querySelector('[data-orbit]');
            for (const el of [this.o.canvas, this.handle]) {
                if (!el)
                    continue;
                el.addEventListener('pointerdown', this.onDragStart);
                el.addEventListener('pointermove', this.onDragMove);
                el.addEventListener('pointerup', this.onDragEnd);
                el.addEventListener('pointercancel', this.onDragEnd);
            }
            this.handle?.addEventListener('keydown', this.onHandleKey);
        }
        // Create every shader up front. Otherwise each one is compiled the first time
        // something using it comes into view, and the film stutters at that moment.
        this.renderer.compile(this.scene, this.camera);
        this.markSpots();
        this.draw(0);
    }
    /** Replace the text of a read-out hotspot (cheap: only touches the DOM when it changes). */
    setSpotText(id, text) {
        const st = this.spotState.get(id);
        if (!st?.label || st.text === text)
            return;
        st.text = text;
        st.label.textContent = text;
    }
    // ── public controls ─────────────────────────────────────────────────
    /** Start (or resume) rendering. Called when the film scrolls into view. */
    start() {
        this.wanted = true;
        this.resume();
    }
    /** Stop rendering entirely — the film is off screen. */
    stop() {
        this.wanted = false;
        this.halt();
    }
    /** The play / pause button. */
    setPlaying(playing) {
        this.playing = playing;
        this.autoResume = false;
        this.resumeAt = 0;
        if (playing)
            this.unwind();
    }
    /**
     * Jump to a chapter; the camera flies (or cuts) there from wherever it is.
     * Like seeking in a video player, this also starts a paused tour playing.
     */
    goTo(index) {
        const n = this.chapters.length;
        if (!this.playing) {
            this.setPlaying(true);
            this.o.onPlaying(true);
        }
        this.unwind();
        this.enter(((index % n) + n) % n);
    }
    /** Hold one exact frame of the film (reduced motion, screenshots). */
    freeze(chapter, progress) {
        this.playing = false;
        this.autoResume = false;
        this.resumeAt = 0;
        this.orbit = this.orbitGoal = 0;
        this.chapter = Math.min(this.chapters.length - 1, Math.max(0, chapter));
        this.time = clamp01(progress) * this.chapters[this.chapter].duration;
        this.elapsedBefore = this.elapsedUpTo(this.chapter);
        this.markSpots();
        this.o.onChapter(this.chapter);
        // let everything that normally eases settle instantly
        this.draw(1000);
        this.from = { ...this.pose };
        this.draw(1000);
    }
    dispose() {
        this.stop();
        this.resizeObserver?.disconnect();
        this.o.host.removeEventListener('pointermove', this.onPointer);
        document.removeEventListener('visibilitychange', this.onVisibility);
        for (const el of [this.o.canvas, this.handle]) {
            if (!el)
                continue;
            el.removeEventListener('pointerdown', this.onDragStart);
            el.removeEventListener('pointermove', this.onDragMove);
            el.removeEventListener('pointerup', this.onDragEnd);
            el.removeEventListener('pointercancel', this.onDragEnd);
        }
        this.handle?.removeEventListener('keydown', this.onHandleKey);
        for (const d of this.disposables)
            d.dispose();
        this.renderer.dispose();
    }
    // ── timeline ────────────────────────────────────────────────────────
    resume() {
        if (this.running || !this.wanted || document.hidden)
            return;
        this.running = true;
        this.last = performance.now();
        this.raf = requestAnimationFrame(this.frame);
    }
    halt() {
        this.running = false;
        cancelAnimationFrame(this.raf);
    }
    elapsedUpTo(index) {
        return this.chapters.slice(0, index).reduce((s, c) => s + c.duration, 0);
    }
    enter(index) {
        this.onEnter(index);
        // a cut starts on the new shot; otherwise the camera travels from where it is
        const cut = !!this.chapters[index].cut;
        this.from = cut ? this.shot(index, 0) : { ...this.pose };
        if (cut)
            this.sinceCut = 0;
        this.chapter = index;
        this.time = 0;
        this.elapsedBefore = this.elapsedUpTo(index);
        this.markSpots();
        this.o.onChapter(index);
    }
    /** The camera shot a chapter asks for, `p` of the way through it. */
    shot(index, p) {
        const base = this.chapters[index].cam;
        const c = this.stacked && base.tall ? { ...base, ...base.tall } : base;
        const q = c.ease ? smoother(p) : p;
        const d = c.dTarget ?? [0, 0, 0];
        return {
            theta: rad(c.theta + (c.dTheta ?? 0) * q),
            phi: rad(c.phi + (c.dPhi ?? 0) * q),
            span: c.span + (c.dSpan ?? 0) * q,
            spanV: c.spanV ?? this.setup.spanV,
            tx: c.target[0] + d[0] * q,
            ty: c.target[1] + d[1] * q,
            tz: c.target[2] + d[2] * q,
        };
    }
    draw(dt) {
        const snap = dt >= 1000;
        const ch = this.chapters[this.chapter];
        const p = clamp01(this.time / ch.duration);
        const blend = snap ? 1 : smoother(clamp01(this.time / TRANSITION));
        const follow = (rate) => (snap ? 1 : 1 - Math.exp(-dt * rate));
        this.animate({ chapter: ch, index: this.chapter, p, time: this.time, dt, blend, snap, follow });
        // ── camera ──
        const to = this.shot(this.chapter, p);
        const f = this.from;
        this.pose = {
            theta: lerp(f.theta, to.theta, blend),
            phi: lerp(f.phi, to.phi, blend),
            span: lerp(f.span, to.span, blend),
            spanV: lerp(f.spanV, to.spanV, blend),
            tx: lerp(f.tx, to.tx, blend),
            ty: lerp(f.ty, to.ty, blend),
            tz: lerp(f.tz, to.tz, blend),
        };
        this.parallax.lerp(this.pointer, follow(3));
        // the visitor's own rotation: follows the drag with a little inertia, unwinds when the tour resumes
        this.orbit = lerp(this.orbit, this.orbitGoal, follow(this.dragging ? 14 : 3));
        if (!this.dragging && Math.abs(this.orbit - this.orbitGoal) < 0.0005) {
            // a whole number of turns is the same view as none
            const turns = Math.round(this.orbitGoal / TAU) * TAU;
            this.orbit = this.orbitGoal -= turns;
        }
        const L = this.layout;
        const vf = Math.tan(rad(L.fov) / 2);
        const hf = vf * (this.width / this.height);
        const radius = Math.max(this.pose.span / (L.fracW * hf), this.pose.spanV / (L.fracH * vf));
        const [phiMin, phiMax] = this.setup.phiRange;
        const theta = this.pose.theta + this.parallax.x * this.setup.parallax + this.orbit;
        const phi = Math.min(phiMax, Math.max(phiMin, this.pose.phi + this.parallax.y * this.setup.parallax * 0.5));
        this.target.set(this.pose.tx, this.pose.ty, this.pose.tz);
        this.camera.position.set(this.target.x + radius * Math.sin(phi) * Math.sin(theta), this.target.y + radius * Math.cos(phi), this.target.z + radius * Math.sin(phi) * Math.cos(theta));
        this.camera.lookAt(this.target);
        this.afterCamera();
        this.render();
        this.placeSpots(p, blend, snap);
        this.placeHandle();
        if (snap)
            this.sinceCut = FADE_IN;
        else
            this.sinceCut += dt;
        this.setFade(this.fadeFor(ch));
        this.o.onProgress(p, this.elapsedBefore + this.time);
    }
    /** How dark the dip-to-black is right now (0 = none, 1 = black). */
    fadeFor(ch) {
        const fadeIn = 1 - clamp01(this.sinceCut / FADE_IN);
        const next = this.chapters[(this.chapter + 1) % this.chapters.length];
        const fadeOut = next.cut && this.playing ? clamp01((this.time - (ch.duration - FADE_OUT)) / FADE_OUT) : 0;
        return Math.max(fadeIn, fadeOut);
    }
    setFade(fade) {
        if (Math.abs(fade - this.fade) < 0.004)
            return;
        this.fade = fade;
        this.o.host.style.setProperty('--film-fade', fade.toFixed(3));
    }
    // ── drag to look round ──────────────────────────────────────────────
    /** Bring the view back to the tour's own camera by the shortest way round. */
    unwind() {
        this.orbitGoal = Math.round(this.orbitGoal / TAU) * TAU;
    }
    /** The visitor has taken hold of the view: stop the tour while they look. */
    hold() {
        this.resumeAt = 0;
        if (!this.playing)
            return;
        this.playing = false;
        this.autoResume = true;
        this.o.onPlaying(false);
    }
    /** …and let it start again a few seconds after they let go. */
    release() {
        if (this.autoResume)
            this.resumeAt = performance.now() + RESUME_AFTER;
    }
    /** Keep the drag handle on the near edge of the ring on the floor. */
    placeHandle() {
        const ring = this.setup.orbit;
        if (!this.handle || !ring)
            return;
        const [cx, cy, cz] = ring.centre;
        const toCamera = Math.atan2(this.camera.position.x - cx, this.camera.position.z - cz);
        this.v
            .set(cx + this.orbitRadius * Math.sin(toCamera), cy, cz + this.orbitRadius * Math.cos(toCamera))
            .project(this.camera);
        const x = (this.v.x * 0.5 + 0.5) * this.width;
        // on tall screens the copy lies over the bottom of the picture; find where it starts
        const now = performance.now();
        if (now > this.copyMeasuredAt) {
            this.copyMeasuredAt = now + 350;
            const slide = this.stacked ? this.o.host.querySelector('.slide.is-active') : null;
            this.copyTop = slide ? slide.getBoundingClientRect().top - this.o.host.getBoundingClientRect().top : Infinity;
        }
        // never let it slide down over the copy, or over the timeline at the bottom of the film
        const y = Math.min((-this.v.y * 0.5 + 0.5) * this.height, this.height - HANDLE_CLEARANCE, this.copyTop - 30);
        this.handle.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    }
    // ── hotspot labels ──────────────────────────────────────────────────
    /** Only the current chapter's hotspots are in play. */
    markSpots() {
        const live = new Set(this.chapters[this.chapter].hotspots.map((h) => h.id));
        for (const [id, st] of this.spotState) {
            if (live.has(id))
                continue;
            st.on = false;
            st.el.classList.remove('is-on');
        }
    }
    /** Pin each live hotspot to its point in the scene. */
    placeSpots(p, blend, snap) {
        const live = this.chapters[this.chapter].hotspots;
        const gap = this.spotGap;
        for (const h of live) {
            const st = this.spotState.get(h.id);
            const anchor = this.anchor(h.anchor);
            if (!st || !anchor)
                continue;
            anchor.getWorldPosition(this.v).project(this.camera);
            st.x = (this.v.x * 0.5 + 0.5) * this.width;
            st.y = (-this.v.y * 0.5 + 0.5) * this.height;
            const on = blend > 0.55 && p >= h.at && p < 0.955 && this.v.z < 1;
            if (on && !st.on) {
                // as it appears, put the label on the side it prefers if it fits there, otherwise where there is more room
                const roomLeft = st.x - gap - st.w;
                const roomRight = this.width - (st.x + gap + st.w);
                let left = h.side === 'l';
                if ((left ? roomLeft : roomRight) < 8)
                    left = roomLeft > roomRight;
                st.left = left;
                st.dy = st.goal = 0;
                st.el.classList.toggle('spot--left', left);
            }
            else if (on && st.w > 0) {
                // its point has since moved so far that the label runs off the screen: swap sides if it fits on the other
                const off = st.left ? st.x - gap - st.w < 4 : st.x + gap + st.w > this.width - 4;
                const fits = st.left ? st.x + gap + st.w <= this.width - 8 : st.x - gap - st.w >= 8;
                if (off && fits) {
                    st.left = !st.left;
                    st.el.classList.toggle('spot--left', st.left);
                }
            }
            if (on !== st.on) {
                st.on = on;
                st.el.classList.toggle('is-on', on);
            }
        }
        // labels that would sit on top of each other fan out vertically, whichever side of their dots they are on
        const shown = live
            .map((h) => this.spotState.get(h.id))
            .filter((st) => !!st && st.on && !st.readout && st.h > 0)
            .sort((m, n) => m.y - n.y);
        const stacks = [];
        for (const st of shown) {
            const x0 = st.left ? st.x - gap - st.w : st.x + gap;
            const x1 = x0 + st.w;
            // everything above it that it shares some width with is one stack; it goes underneath
            const over = stacks.filter((s) => x0 < s.x1 + 6 && x1 > s.x0 - 6);
            const stack = over[0] ?? { x0, x1, floor: -Infinity, labels: [], pushed: 0 };
            if (!over.length)
                stacks.push(stack);
            for (const other of over.slice(1)) {
                stack.x0 = Math.min(stack.x0, other.x0);
                stack.x1 = Math.max(stack.x1, other.x1);
                stack.floor = Math.max(stack.floor, other.floor);
                stack.labels.push(...other.labels);
                stack.pushed += other.pushed;
                stacks.splice(stacks.indexOf(other), 1);
            }
            const y = Math.max(st.y, stack.floor);
            st.goal = y - st.y;
            stack.x0 = Math.min(stack.x0, x0);
            stack.x1 = Math.max(stack.x1, x1);
            stack.floor = y + st.h + 6;
            stack.labels.push(st);
            stack.pushed += st.goal;
        }
        // spread the correction both ways instead of only pushing down
        for (const stack of stacks) {
            for (const st of stack.labels)
                st.goal -= stack.pushed / stack.labels.length;
        }
        for (const h of live) {
            const st = this.spotState.get(h.id);
            if (!st)
                continue;
            st.dy = snap ? st.goal : lerp(st.dy, st.goal, 0.18);
            const css = st.el.style;
            css.transform = `translate3d(${st.x.toFixed(1)}px, ${st.y.toFixed(1)}px, 0)`;
            css.setProperty('--dy', `${st.dy.toFixed(1)}px`);
            css.setProperty('--len', `${Math.hypot(gap, st.dy).toFixed(1)}px`);
            css.setProperty('--ang', `${Math.atan2(st.dy, st.left ? -gap : gap).toFixed(3)}rad`);
        }
    }
    /** Label sizes and the dot-to-label gap come from the stylesheet, which changes with screen size. */
    measureSpots() {
        for (const st of this.spotState.values()) {
            if (!st.label || st.readout)
                continue;
            st.w = st.label.offsetWidth;
            st.h = st.label.offsetHeight;
            this.spotGap = parseFloat(getComputedStyle(st.el).getPropertyValue('--gap')) || 40;
        }
    }
    // ── sizing ──────────────────────────────────────────────────────────
    resize(first) {
        const w = Math.max(1, this.o.host.clientWidth);
        const h = Math.max(1, this.o.host.clientHeight);
        if (w === this.width && h === this.height)
            return;
        this.width = w;
        this.height = h;
        const aspect = w / h;
        // wide screens: copy beside the subject. tall screens: subject on top, copy underneath.
        // (same media query as film.scss, so the picture and the copy always agree)
        this.stacked = matchMedia(STACKED_QUERY).matches;
        const { wide, tall, phone } = this.setup.layouts;
        this.layout = !this.stacked ? wide : aspect >= 0.85 ? tall : phone;
        const coarse = matchMedia('(pointer: coarse)').matches;
        this.pixelRatio = Math.min(window.devicePixelRatio || 1, coarse ? 1.75 : 2);
        this.renderer.setPixelRatio(this.pixelRatio);
        this.renderer.setSize(w, h, false);
        this.camera.fov = this.layout.fov;
        this.camera.aspect = aspect;
        this.camera.setViewOffset(w, h, -this.layout.shiftX * w, this.layout.shiftY * h, w, h);
        this.camera.updateProjectionMatrix();
        this.measureSpots();
        if (!first && !this.running)
            this.draw(0);
    }
}
