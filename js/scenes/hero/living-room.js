import * as THREE from '../../vendor/three.module.min.js';
import { lerp, seededRandom } from '../film/math.js';
import { buildPlant } from './plant.js';
/** where the furniture on the front / back walls stands — the scene hides a set once the camera passes this line */
export const FRONT_SET_Z = 3.1;
export const BACK_SET_Z = -2.75;
const WALL_BACK = -3.3;
const WALL_FRONT = 3.7;
const WALL_LEFT = -4.7;
// the right wall sits beyond the furthest camera position (tall phones pull the camera back ~6 m)
const WALL_RIGHT = 6.8;
function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return [c, c.getContext('2d')];
}
function texture(c, keep, repeat) {
    const t = keep(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    if (repeat) {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(repeat[0], repeat[1]);
    }
    return t;
}
/** Eight oak planks with staggered joints; tiles seamlessly in both directions. */
function oakFloor() {
    const size = 1024;
    const [c, ctx] = canvas(size, size);
    const rnd = seededRandom(7);
    const planks = 8;
    const pw = size / planks;
    for (let i = 0; i < planks; i++) {
        let y = -rnd() * 500;
        while (y < size) {
            const len = 380 + rnd() * 460;
            const tone = `hsl(${29 + rnd() * 4} ${25 + rnd() * 6}% ${54 + rnd() * 6}%)`;
            const grain = [];
            for (let k = 0; k < 16; k++)
                grain.push(rnd() * pw, rnd() * 6 - 3, rnd() * 6 - 3, 0.04 + rnd() * 0.07);
            // draw each board twice so one that runs off the bottom wraps round to the top
            for (const off of [0, -size]) {
                const top = y + off;
                ctx.fillStyle = tone;
                ctx.fillRect(i * pw, top, pw, len);
                for (let k = 0; k < grain.length; k += 4) {
                    const x = i * pw + grain[k];
                    ctx.strokeStyle = `rgba(70, 42, 18, ${grain[k + 3]})`;
                    ctx.beginPath();
                    ctx.moveTo(x, top);
                    ctx.bezierCurveTo(x + grain[k + 1], top + len * 0.3, x + grain[k + 2], top + len * 0.65, x, top + len);
                    ctx.stroke();
                }
                ctx.fillStyle = 'rgba(45, 26, 12, 0.5)';
                ctx.fillRect(i * pw, top + len - 2, pw, 2);
            }
            y += len;
        }
        ctx.fillStyle = 'rgba(45, 26, 12, 0.45)';
        ctx.fillRect(i * pw, 0, 1.5, size);
    }
    return c;
}
/** A worn grey rug: mottled pile, a faint lattice and a darker border. */
function greyRug() {
    const [c, ctx] = canvas(1024, 720);
    const rnd = seededRandom(21);
    ctx.fillStyle = '#8c8985';
    ctx.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < 2600; i++) {
        const light = rnd() > 0.5;
        ctx.fillStyle = light ? `rgba(215, 212, 206, ${rnd() * 0.1})` : `rgba(48, 46, 44, ${rnd() * 0.1})`;
        ctx.fillRect(rnd() * c.width, rnd() * c.height, 6 + rnd() * 70, 2 + rnd() * 7);
    }
    ctx.strokeStyle = 'rgba(228, 224, 216, 0.16)';
    ctx.lineWidth = 3;
    for (let x = -c.height; x < c.width + c.height; x += 96) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + c.height, c.height);
        ctx.moveTo(x + c.height, 0);
        ctx.lineTo(x, c.height);
        ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(52, 50, 48, 0.55)';
    ctx.lineWidth = 16;
    ctx.strokeRect(34, 34, c.width - 68, c.height - 68);
    ctx.strokeStyle = 'rgba(226, 222, 214, 0.35)';
    ctx.lineWidth = 4;
    ctx.strokeRect(58, 58, c.width - 116, c.height - 116);
    return c;
}
/** An abstract ink-and-wash canvas for the wall. */
function artwork() {
    const [c, ctx] = canvas(512, 660);
    const rnd = seededRandom(5);
    ctx.fillStyle = '#e8e0d2';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.lineCap = 'round';
    const inks = ['rgba(28, 26, 24, 0.82)', 'rgba(92, 88, 82, 0.5)', 'rgba(176, 134, 92, 0.6)', 'rgba(28, 26, 24, 0.6)'];
    for (let i = 0; i < 9; i++) {
        ctx.strokeStyle = inks[i % inks.length];
        ctx.lineWidth = 18 + rnd() * 62;
        ctx.beginPath();
        ctx.moveTo(rnd() * c.width, rnd() * c.height);
        ctx.bezierCurveTo(rnd() * c.width, rnd() * c.height, rnd() * c.width, rnd() * c.height, rnd() * c.width, rnd() * c.height);
        ctx.stroke();
    }
    return c;
}
/** Out-of-focus stage lights — something warm for the TV to be showing. */
function tvPicture() {
    const [c, ctx] = canvas(512, 288);
    const rnd = seededRandom(11);
    const bg = ctx.createLinearGradient(0, 0, 0, c.height);
    bg.addColorStop(0, '#0d1626');
    bg.addColorStop(1, '#2a1410');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.globalCompositeOperation = 'lighter';
    const hues = [28, 40, 12, 205, 330];
    for (let i = 0; i < 46; i++) {
        const x = rnd() * c.width;
        const y = rnd() * c.height * 0.8;
        const r = 10 + rnd() * 34;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `hsla(${hues[i % hues.length]}, 90%, 62%, ${0.25 + rnd() * 0.35})`);
        g.addColorStop(1, 'hsla(0, 0%, 0%, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    return c;
}
/** Soft dark disc used as a contact shadow under furniture. */
function contactShadow() {
    const [c, ctx] = canvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 64);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
    g.addColorStop(0.55, 'rgba(0, 0, 0, 0.24)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return c;
}
export function buildLivingRoom(scene, keep) {
    const std = (color, roughness, metalness = 0) => keep(new THREE.MeshStandardMaterial({ color, roughness, metalness }));
    const mesh = (geo, mat, parent = scene) => {
        const m = new THREE.Mesh(keep(geo), mat);
        parent.add(m);
        return m;
    };
    const box = (w, h, d, x, y, z, mat, parent = scene) => {
        const m = mesh(new THREE.BoxGeometry(w, h, d), mat, parent);
        m.position.set(x, y, z);
        return m;
    };
    const front = new THREE.Group();
    const back = new THREE.Group();
    scene.add(front, back);
    // ── floor, rug ──────────────────────────────────────────────────────
    const floor = mesh(new THREE.PlaneGeometry(32, 32), keep(new THREE.MeshStandardMaterial({ map: texture(oakFloor(), keep, [22, 8]), roughness: 0.58 })));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    // the rug runs from behind the chair towards the TV
    const rug = mesh(new THREE.PlaneGeometry(4.1, 3.7), keep(new THREE.MeshStandardMaterial({ map: texture(greyRug(), keep), roughness: 1 })));
    rug.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
    rug.position.set(0, 0.006, 0.55);
    rug.receiveShadow = true;
    const shadowTex = keep(new THREE.CanvasTexture(contactShadow()));
    const shadowMat = keep(new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
    const groundShadow = (x, z, w, d, parent = scene) => {
        const sh = mesh(new THREE.PlaneGeometry(w, d), shadowMat, parent);
        sh.rotation.x = -Math.PI / 2;
        sh.position.set(x, 0.011, z);
    };
    groundShadow(0, 0, 2, 2); // under the recliner
    // ── walls ───────────────────────────────────────────────────────────
    const taupe = std('#7b7062', 0.92);
    const cream = std('#e4dccf', 0.92);
    const trim = std('#d9d2c6', 0.7);
    const width = WALL_RIGHT - WALL_LEFT;
    const midX = (WALL_LEFT + WALL_RIGHT) / 2;
    const backWall = mesh(new THREE.PlaneGeometry(width, 9), taupe);
    backWall.position.set(midX, 4.5, WALL_BACK);
    backWall.receiveShadow = true;
    const frontWall = mesh(new THREE.PlaneGeometry(width, 9), cream);
    frontWall.rotation.y = Math.PI;
    frontWall.position.set(midX, 4.5, WALL_FRONT);
    const left = mesh(new THREE.PlaneGeometry(13, 9), taupe);
    left.rotation.y = Math.PI / 2;
    left.position.set(WALL_LEFT, 4.5, WALL_BACK + 6.5);
    const right = mesh(new THREE.PlaneGeometry(13, 9), cream);
    right.rotation.y = -Math.PI / 2;
    right.position.set(WALL_RIGHT, 4.5, WALL_BACK + 6.5);
    box(width, 0.1, 0.02, midX, 0.05, WALL_BACK + 0.01, trim, back);
    box(width, 0.1, 0.02, midX, 0.05, WALL_FRONT - 0.01, trim, front);
    // window in the right wall — where the daylight comes from
    const windowMat = keep(new THREE.MeshBasicMaterial({ color: '#fff4e0' }));
    const windowGlow = mesh(new THREE.PlaneGeometry(2.5, 2.3), windowMat);
    windowGlow.rotation.y = -Math.PI / 2;
    windowGlow.position.set(WALL_RIGHT - 0.02, 1.6, -0.3);
    const mullion = std('#2b2622', 0.6);
    const bar = (w, h, y, z) => {
        const m = mesh(new THREE.PlaneGeometry(w, h), mullion);
        m.rotation.y = -Math.PI / 2;
        m.position.set(WALL_RIGHT - 0.04, y, z);
    };
    for (const z of [-1.55, -0.3, 0.95])
        bar(0.05, 2.3, 1.6, z);
    for (const y of [0.45, 1.6, 2.75])
        bar(2.55, 0.05, y, -0.3);
    const sheer = keep(new THREE.MeshStandardMaterial({ color: '#efe7da', roughness: 1, transparent: true, opacity: 0.92 }));
    for (const z of [-1.95, 1.35]) {
        const geo = new THREE.PlaneGeometry(0.9, 3, 28, 1);
        const pos = geo.attributes['position'];
        for (let i = 0; i < pos.count; i++)
            pos.setZ(i, Math.sin(pos.getX(i) * 24) * 0.035); // soft folds
        geo.computeVertexNormals();
        const curtain = mesh(geo, sheer);
        curtain.rotation.y = -Math.PI / 2;
        curtain.position.set(WALL_RIGHT - 0.12, 1.55, z);
    }
    // ── front wall: media unit and TV, facing the chair ─────────────────
    const unit = new THREE.Group();
    unit.position.set(0, 0, WALL_FRONT - 0.3);
    unit.rotation.y = Math.PI;
    front.add(unit);
    const walnut = std('#5a4a3d', 0.78);
    const walnutLight = std('#6b594a', 0.74);
    const iron = std('#221f1d', 0.5, 0.6);
    box(2.4, 0.64, 0.5, 0, 0.36, 0, walnut, unit).castShadow = true;
    box(2.48, 0.045, 0.56, 0, 0.7, 0, walnutLight, unit);
    box(2.3, 0.05, 0.44, 0, 0.025, 0, iron, unit);
    for (let i = 0; i < 4; i++) {
        const x = -0.87 + i * 0.58;
        box(0.53, 0.5, 0.02, x, 0.37, 0.255, walnutLight, unit);
        box(0.4, 0.37, 0.012, x, 0.37, 0.268, walnut, unit);
        box(0.02, 0.07, 0.02, x + (i % 2 ? -0.22 : 0.22), 0.37, 0.275, iron, unit);
    }
    groundShadow(0, WALL_FRONT - 0.45, 3.2, 1.4, front);
    const tv = new THREE.Group();
    tv.position.set(0, 0.722, 0.02);
    unit.add(tv);
    box(0.46, 0.02, 0.22, 0, 0.01, 0, iron, tv);
    box(0.07, 0.12, 0.04, 0, 0.07, 0, iron, tv);
    box(1.42, 0.83, 0.04, 0, 0.535, 0, iron, tv);
    const picture = mesh(new THREE.PlaneGeometry(1.36, 0.77), keep(new THREE.MeshBasicMaterial({ map: texture(tvPicture(), keep) })), tv);
    picture.position.set(0, 0.535, 0.022);
    box(0.26, 0.035, 0.19, 0.92, 0.74, 0.02, std('#2f4a52', 0.8), unit).rotation.y = 0.2;
    box(0.24, 0.03, 0.18, 0.92, 0.773, 0.02, std('#c9b99d', 0.8), unit).rotation.y = -0.1;
    const jar = mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.2, 24), std('#8d8a84', 0.6), unit);
    jar.position.set(-1.0, 0.82, 0.02);
    // a soft glow from the screen onto the floor in front of it
    // (kept in the scene, not the group: switching a light off recompiles every material)
    const tvLight = new THREE.PointLight('#9fb6ff', 2.2, 4.5, 2);
    tvLight.position.set(0, 1.2, WALL_FRONT - 0.9);
    scene.add(tvLight);
    // ── back wall: sideboard under a framed abstract ────────────────────
    const oak = std('#b08d62', 0.7);
    const oakDark = std('#8f6f49', 0.75);
    const board = new THREE.Group();
    board.position.set(-3.3, 0, WALL_BACK + 0.28);
    back.add(board);
    box(1.8, 0.5, 0.42, 0, 0.47, 0, oak, board).castShadow = true;
    box(1.86, 0.035, 0.46, 0, 0.737, 0, oakDark, board);
    for (const x of [-0.6, 0, 0.6])
        box(0.57, 0.42, 0.014, x, 0.47, 0.213, oakDark, board);
    for (const x of [-0.8, 0.8]) {
        for (const z of [-0.15, 0.15])
            box(0.04, 0.22, 0.04, x, 0.11, z, iron, board);
    }
    const jug = mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.26, 24), std('#d8d2c6', 0.5), board);
    jug.position.set(-0.55, 0.885, 0);
    box(0.3, 0.04, 0.2, 0.45, 0.775, 0.02, std('#2f4a52', 0.8), board).rotation.y = 0.15;
    box(0.26, 0.035, 0.18, 0.45, 0.812, 0.02, std('#c9b99d', 0.8), board).rotation.y = -0.2;
    groundShadow(-3.3, WALL_BACK + 0.4, 2.6, 1.3, back);
    const art = mesh(new THREE.PlaneGeometry(1.25, 1.6), keep(new THREE.MeshStandardMaterial({ map: texture(artwork(), keep), roughness: 0.85 })), back);
    art.position.set(-3.3, 1.85, WALL_BACK + 0.03);
    const frame = mesh(new THREE.PlaneGeometry(1.35, 1.7), std('#1c1815', 0.6), back);
    frame.position.set(-3.3, 1.85, WALL_BACK + 0.02);
    // ── tall plant behind the chair (see plant.ts) ──────────────────────
    const plant = new THREE.Group();
    plant.position.set(-0.75, 0, WALL_BACK + 0.45);
    back.add(plant);
    buildPlant(plant, keep);
    groundShadow(-0.75, WALL_BACK + 0.45, 0.9, 0.9, back);
    // grey floor vase
    const vase = mesh(new THREE.LatheGeometry([[0.001, 0], [0.13, 0], [0.19, 0.16], [0.2, 0.34], [0.14, 0.52], [0.08, 0.6], [0.1, 0.64]].map(([x, y]) => new THREE.Vector2(x, y)), 28), keep(new THREE.MeshStandardMaterial({ color: '#8a8782', roughness: 0.75, side: THREE.DoubleSide })), back);
    vase.position.set(0.6, 0, WALL_BACK + 0.42);
    vase.castShadow = true;
    groundShadow(0.6, WALL_BACK + 0.42, 0.7, 0.7, back);
    // floor lamp in the far corner
    const brass = std('#8a6a3c', 0.35, 0.9);
    const lamp = new THREE.Group();
    lamp.position.set(2.7, 0, WALL_BACK + 0.5);
    back.add(lamp);
    mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.025, 32), brass, lamp).position.y = 0.012;
    mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.5, 12), brass, lamp).position.y = 0.76;
    const shadeMat = keep(new THREE.MeshBasicMaterial({ color: '#ffe2b4', side: THREE.DoubleSide }));
    const shade = mesh(new THREE.CylinderGeometry(0.15, 0.2, 0.3, 36, 1, true), shadeMat, lamp);
    shade.position.y = 1.58;
    // (the light itself stays in the scene so hiding the lamp doesn't change the lighting)
    const lampLight = new THREE.PointLight('#ffc98a', 5, 7, 2);
    lampLight.position.set(2.7, 1.5, WALL_BACK + 0.6);
    scene.add(lampLight);
    // ── light ───────────────────────────────────────────────────────────
    const sky = new THREE.HemisphereLight('#fff3e2', '#6b5440', 0.6);
    scene.add(sky);
    // daylight from the window side; the only light that casts shadows
    const sun = new THREE.SpotLight('#fff1dc', 54, 0, 0.62, 0.85, 2);
    sun.position.set(3.6, 4.0, 3.1);
    sun.target.position.set(-0.4, 0.4, -0.4);
    sun.castShadow = true;
    const shadowSize = matchMedia('(pointer: coarse)').matches ? 1024 : 2048;
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 14;
    sun.shadow.bias = -0.0002;
    sun.shadow.normalBias = 0.02;
    scene.add(sun, sun.target);
    const fill = new THREE.DirectionalLight('#dfe7ff', 0.38);
    fill.position.set(-3.2, 2.4, 3);
    scene.add(fill);
    // light from behind: lifts the back of the chair when the camera looks over its shoulder
    const rim = new THREE.SpotLight('#ffcba0', 26, 0, 0.6, 1, 2);
    rim.position.set(-2.0, 3.0, -2.6);
    rim.target.position.set(0, 0.7, 0);
    scene.add(rim, rim.target);
    // ── night: one spotlight from the ceiling, straight onto the chair ───
    // (always in the scene, at zero by day: adding a light later would recompile every material)
    const SPOT_FROM = new THREE.Vector3(0, 4.7, 0.95);
    const SPOT_TO = new THREE.Vector3(0, 0.25, 0);
    const SPOT_ANGLE = 0.3;
    const spotLight = new THREE.SpotLight('#ffe7c7', 0, 0, SPOT_ANGLE, 0.55, 2);
    spotLight.position.copy(SPOT_FROM);
    spotLight.target.position.copy(SPOT_TO);
    spotLight.castShadow = true;
    spotLight.shadow.mapSize.set(shadowSize / 2, shadowSize / 2);
    spotLight.shadow.camera.near = 2;
    spotLight.shadow.camera.far = 7;
    spotLight.shadow.bias = -0.0002;
    spotLight.shadow.normalBias = 0.02;
    scene.add(spotLight, spotLight.target);
    // the beam: a soft cone of light in the dark air, brightest at its lamp and fading towards the floor
    const reach = SPOT_FROM.distanceTo(SPOT_TO) + 0.25;
    const beamMat = keep(new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color('#ffd9a6') }, uStrength: { value: 0 } },
        vertexShader: /* glsl */ `
        varying vec3 vNormal;
        varying vec3 vView;
        varying float vAlong;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vNormal = normalize(mat3(modelMatrix) * normal);
          vView = normalize(cameraPosition - world.xyz);
          vAlong = uv.y;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
        fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uStrength;
        varying vec3 vNormal;
        varying vec3 vView;
        varying float vAlong;
        void main() {
          // faint at the cone's silhouette, fuller where we look through its depth
          float body = pow(abs(dot(normalize(vNormal), normalize(vView))), 1.6);
          // vAlong: 0 at the floor, 1 at the lamp
          float fall = smoothstep(0.0, 0.45, vAlong) * mix(0.45, 1.0, vAlong);
          gl_FragColor = vec4(uColor * body * fall * uStrength, 1.0);
        }
      `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
    }));
    const beam = mesh(new THREE.ConeGeometry(Math.tan(SPOT_ANGLE) * reach * 0.86, reach, 64, 1, true), beamMat);
    const down = SPOT_TO.clone().sub(SPOT_FROM).normalize();
    // (a cone points up +Y: turn it to point along the beam, its tip at the lamp)
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), down);
    beam.position.copy(SPOT_FROM).addScaledVector(down, reach / 2);
    beam.renderOrder = 2;
    beam.frustumCulled = false;
    // the lamp itself: a black can with a glowing lens
    const can = new THREE.Group();
    can.position.copy(SPOT_FROM);
    can.quaternion.copy(beam.quaternion);
    scene.add(can);
    mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.26, 28), iron, can).position.y = 0.13;
    const lensMat = keep(new THREE.MeshBasicMaterial({ color: '#000000' }));
    const lens = mesh(new THREE.CircleGeometry(0.1, 28), lensMat, can);
    lens.rotation.x = Math.PI / 2;
    lens.position.y = -0.002;
    // daylight levels, and what each light falls to at night
    const sunDay = sun.intensity;
    const lampDay = lampLight.intensity;
    const windowDay = windowMat.color.clone();
    const windowNight = new THREE.Color('#141b2e');
    const shadeDay = shadeMat.color.clone();
    const shadeNight = new THREE.Color('#2e2722');
    const fillDay = fill.color.clone();
    const moon = new THREE.Color('#8ea4e0');
    const lensOn = new THREE.Color('#fff3dc');
    const lensOff = new THREE.Color('#1a1714');
    const setNight = (off, spot) => {
        sky.intensity = lerp(0.6, 0.012, off);
        sun.intensity = lerp(sunDay, 0, off);
        lampLight.intensity = lerp(lampDay, 0, off);
        // what is left: a little cool moonlight, the rim light low, the TV still on
        fill.intensity = lerp(0.38, 0.07, off);
        fill.color.lerpColors(fillDay, moon, off);
        rim.intensity = lerp(26, 3.5, off);
        tvLight.intensity = lerp(2.2, 1.1, off);
        windowMat.color.lerpColors(windowDay, windowNight, off);
        shadeMat.color.lerpColors(shadeDay, shadeNight, off);
        spotLight.intensity = 150 * spot;
        beamMat.uniforms['uStrength'].value = 0.22 * spot;
        lensMat.color.lerpColors(lensOff, lensOn, Math.min(1, spot * 1.4));
    };
    return { front, back, setNight };
}
