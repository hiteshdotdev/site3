import * as THREE from '../../vendor/three.module.min.js';
import { mergeGeometries } from '../../vendor/BufferGeometryUtils.js';
import { seededRandom } from '../film/math.js';
import { RISE, ROWS, rowZ } from './seating.js';
import { file } from '../../lib/dom.js';
/** half-width of the hall, and where its end walls are */
const HALF_W = 6.6;
const BACK = -9.6;
const FRONT = 9.6;
const CEILING = 6.2;
/** x of the middle of each aisle */
const AISLES = [-3.215, 3.215];
const AISLE_W = 1.15;
/** half a row's depth: each tier's front edge is this far ahead of its seats */
const TIER_EDGE = 0.95;
function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return [c, c.getContext('2d')];
}
/** Seigaiha ("blue sea wave") carpet — the pattern in Little Nap's multiplex installs. Tiles seamlessly. */
function carpet() {
    const size = 256;
    const [c, ctx] = canvas(size, size);
    ctx.fillStyle = '#0e1d2c';
    ctx.fillRect(0, 0, size, size);
    ctx.lineWidth = 3;
    for (let row = -2; row <= size / 16 + 2; row++) {
        const y = row * 16;
        const shift = row % 2 ? 32 : 0;
        for (let x = -64 + shift; x <= size + 64; x += 64) {
            // each fan covers the ones in the row behind it
            ctx.fillStyle = '#0e1d2c';
            ctx.beginPath();
            ctx.arc(x, y, 32, 0, Math.PI * 2);
            ctx.fill();
            [30, 22, 14, 6].forEach((r, i) => {
                ctx.strokeStyle = i % 2 ? '#1d405f' : '#346589';
                ctx.beginPath();
                ctx.arc(x, y, r, Math.PI, Math.PI * 2);
                ctx.stroke();
            });
        }
    }
    return c;
}
/** Backlit onyx for the wall sconces. */
function onyx() {
    const [c, ctx] = canvas(128, 512);
    const rnd = seededRandom(17);
    const g = ctx.createLinearGradient(0, 0, 128, 0);
    g.addColorStop(0, '#ff9c2f');
    g.addColorStop(0.5, '#ffd884');
    g.addColorStop(1, '#ff9c2f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 512);
    ctx.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
        ctx.strokeStyle = rnd() > 0.5 ? `rgba(255, 246, 214, ${0.2 + rnd() * 0.3})` : `rgba(196, 96, 12, ${0.15 + rnd() * 0.25})`;
        ctx.lineWidth = 2 + rnd() * 9;
        const y = rnd() * 512;
        ctx.beginPath();
        ctx.moveTo(-10, y);
        ctx.bezierCurveTo(40, y + rnd() * 90 - 45, 90, y + rnd() * 90 - 45, 138, y + rnd() * 120 - 60);
        ctx.stroke();
    }
    return c;
}
/** Tall soft glow that sits behind each sconce. */
function sconceHalo() {
    const [c, ctx] = canvas(128, 256);
    ctx.globalCompositeOperation = 'lighter';
    for (let y = 64; y <= 192; y += 8) {
        const g = ctx.createRadialGradient(64, y, 0, 64, y, 62);
        g.addColorStop(0, 'rgba(190, 232, 255, 0.11)');
        g.addColorStop(1, 'rgba(190, 232, 255, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 128, 256);
    }
    return c;
}
/** Soft round glow around the projector lens. */
function lensFlare() {
    const [c, ctx] = canvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(200, 220, 255, 0.9)');
    g.addColorStop(0.18, 'rgba(170, 195, 255, 0.32)');
    g.addColorStop(1, 'rgba(170, 195, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return c;
}
/** A box already moved into place, with UVs laid out in metres so the carpet pattern keeps its size. */
function carpetBox(w, h, d, x, y, z) {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    const pos = g.attributes['position'];
    const nor = g.attributes['normal'];
    const uv = g.attributes['uv'];
    const k = 1 / 0.8; // one pattern tile = 80 cm
    for (let i = 0; i < pos.count; i++) {
        if (Math.abs(nor.getY(i)) > 0.5)
            uv.setXY(i, pos.getX(i) * k, pos.getZ(i) * k);
        else if (Math.abs(nor.getX(i)) > 0.5)
            uv.setXY(i, pos.getZ(i) * k, pos.getY(i) * k);
        else
            uv.setXY(i, pos.getX(i) * k, pos.getY(i) * k);
    }
    return g;
}
/** A capsule outline (a tall rounded rectangle) centred on the origin. */
function capsule(w, h) {
    const r = w / 2;
    const s = new THREE.Shape();
    s.absarc(0, h / 2 - r, r, 0, Math.PI, false);
    s.absarc(0, -h / 2 + r, r, Math.PI, Math.PI * 2, false);
    s.closePath();
    return s;
}
const SCREEN_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
// Slow drifting colour — reads as "a film is playing" without showing anyone's film.
const SCREEN_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uLogo;
  uniform sampler2D uLogoTex;
  uniform float uLogoAspect;
  uniform float uLogoScale;
  varying vec2 vUv;

  void main() {
    float t = uTime * 0.14;
    float a = sin(vUv.x * 3.1 + t * 5.0) + sin(vUv.y * 4.3 - t * 3.0) + sin((vUv.x + vUv.y) * 2.6 + t * 4.0);
    vec3 warm = vec3(1.0, 0.55, 0.22);
    vec3 cool = vec3(0.12, 0.32, 0.85);
    vec3 rose = vec3(0.85, 0.16, 0.3);
    vec3 col = mix(warm, cool, smoothstep(-1.2, 1.6, a));
    col = mix(col, rose, 0.6 * smoothstep(0.1, 1.0, sin(vUv.x * 5.0 - t * 6.0) * sin(vUv.y * 3.0 + t * 2.0)));
    vec2 edge = vUv * (1.0 - vUv);
    col *= 0.55 + 0.45 * smoothstep(0.0, 0.08, edge.x * edge.y * 4.0);

    // brand card: logo on warm white, letter-boxed to the logo's own shape
    float screenAspect = 10.4 / 4.4;
    vec2 p = (vUv - 0.5) * vec2(screenAspect / uLogoAspect, 1.0) / uLogoScale + 0.5;
    vec4 logo = texture2D(uLogoTex, p);
    float inside = step(0.0, p.x) * step(p.x, 1.0) * step(0.0, p.y) * step(p.y, 1.0);
    vec3 card = mix(vec3(0.97, 0.95, 0.92), logo.rgb, logo.a * inside);

    gl_FragColor = vec4(mix(col, card * 1.8, uLogo), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
export function buildAuditorium(scene, keep) {
    const std = (color, roughness) => keep(new THREE.MeshStandardMaterial({ color, roughness }));
    const add = (geo, mat) => {
        const m = new THREE.Mesh(keep(geo), mat);
        scene.add(m);
        return m;
    };
    // ── stepped floor, as one mesh ──────────────────────────────────────
    const carpetTex = keep(new THREE.CanvasTexture(carpet()));
    carpetTex.wrapS = carpetTex.wrapT = THREE.RepeatWrapping;
    carpetTex.colorSpace = THREE.SRGBColorSpace;
    carpetTex.anisotropy = 8;
    const boxes = [carpetBox(HALF_W * 2, 0.1, FRONT - BACK, 0, -0.05, 0)];
    const strips = [];
    for (let row = 1; row < ROWS; row++) {
        const edge = rowZ(row) + TIER_EDGE;
        boxes.push(carpetBox(HALF_W * 2, RISE, edge - BACK, 0, (row - 0.5) * RISE, (edge + BACK) / 2));
        for (const x of AISLES) {
            // a half-height step in each aisle, and a light strip on both nosings
            boxes.push(carpetBox(AISLE_W, RISE / 2, 0.42, x, (row - 1) * RISE + RISE / 4, edge + 0.21));
            strips.push(new THREE.Matrix4().makeTranslation(x, (row - 0.5) * RISE + 0.006, edge + 0.405));
            strips.push(new THREE.Matrix4().makeTranslation(x, row * RISE + 0.006, edge - 0.015));
        }
    }
    const floorGeo = mergeGeometries(boxes);
    boxes.forEach((b) => b.dispose());
    add(floorGeo, keep(new THREE.MeshStandardMaterial({ map: carpetTex, roughness: 1 })));
    const stripMesh = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(AISLE_W - 0.1, 0.012, 0.024)), keep(new THREE.MeshBasicMaterial({ color: '#fff3d8' })), strips.length);
    strips.forEach((m, i) => stripMesh.setMatrixAt(i, m));
    scene.add(stripMesh);
    // ── shell ───────────────────────────────────────────────────────────
    const depth = FRONT - BACK;
    const wallMat = std('#0c171e', 0.92);
    for (const side of [-1, 1]) {
        const wall = add(new THREE.PlaneGeometry(depth, CEILING), wallMat);
        wall.rotation.y = (-side * Math.PI) / 2;
        wall.position.set(side * HALF_W, CEILING / 2, 0);
    }
    const back = add(new THREE.PlaneGeometry(HALF_W * 2, CEILING), std('#0c1419', 0.95));
    back.position.set(0, CEILING / 2, BACK);
    const front = add(new THREE.PlaneGeometry(HALF_W * 2, CEILING), std('#050607', 1));
    front.rotation.y = Math.PI;
    front.position.set(0, CEILING / 2, FRONT);
    const ceiling = add(new THREE.PlaneGeometry(HALF_W * 2, depth), std('#07090b', 1));
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, CEILING, 0);
    // recessed ceiling downlights
    const spotsGeo = keep(new THREE.CircleGeometry(0.06, 16));
    const spotsMat = keep(new THREE.MeshBasicMaterial({ color: '#ffe3b5' }));
    const downlights = [];
    const faceDown = new THREE.Matrix4().makeRotationX(Math.PI / 2);
    for (const x of [-4.4, -1.5, 1.5, 4.4]) {
        for (let z = BACK + 1.4; z < 4; z += 2.6) {
            downlights.push(new THREE.Matrix4().makeTranslation(x, CEILING - 0.01, z).multiply(faceDown));
        }
    }
    const downMesh = new THREE.InstancedMesh(spotsGeo, spotsMat, downlights.length);
    downlights.forEach((m, i) => downMesh.setMatrixAt(i, m));
    scene.add(downMesh);
    // ── wall sconces: backlit onyx capsules with a pale neon edge ───────
    const onyxTex = keep(new THREE.CanvasTexture(onyx()));
    onyxTex.colorSpace = THREE.SRGBColorSpace;
    const W = 0.62;
    const H = 2.5;
    // shape UVs are in metres from the centre; remap them onto the whole texture
    onyxTex.repeat.set(1 / W, 1 / H);
    onyxTex.offset.set(0.5, 0.5);
    const face = keep(new THREE.ShapeGeometry(capsule(W, H), 20));
    const rimShape = capsule(W + 0.12, H + 0.12);
    rimShape.holes.push(capsule(W + 0.03, H + 0.03));
    const rim = keep(new THREE.ShapeGeometry(rimShape, 20));
    const halo = keep(new THREE.PlaneGeometry(2.1, 4.2));
    const faceMat = keep(new THREE.MeshBasicMaterial({ map: onyxTex }));
    const rimMat = keep(new THREE.MeshBasicMaterial({ color: '#e6f8ff' }));
    const haloTex = keep(new THREE.CanvasTexture(sconceHalo()));
    const haloMat = keep(new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    for (const side of [-1, 1]) {
        for (const z of [-7.6, -4.1, -0.6, 2.9, 6.4]) {
            const sconce = new THREE.Group();
            sconce.rotation.y = (-side * Math.PI) / 2;
            sconce.position.set(side * (HALF_W - 0.02), 3.35, z);
            const glowPlane = new THREE.Mesh(halo, haloMat);
            const rimMesh = new THREE.Mesh(rim, rimMat);
            rimMesh.position.z = 0.01;
            const faceMesh = new THREE.Mesh(face, faceMat);
            faceMesh.position.z = 0.02;
            sconce.add(glowPlane, rimMesh, faceMesh);
            scene.add(sconce);
        }
    }
    // ── screen ──────────────────────────────────────────────────────────
    const logoTex = keep(new THREE.TextureLoader().load(file('assets/logo.png')));
    logoTex.colorSpace = THREE.SRGBColorSpace;
    const screen = keep(new THREE.ShaderMaterial({
        uniforms: {
            uTime: { value: 0 },
            uLogo: { value: 0 },
            uLogoTex: { value: logoTex },
            uLogoAspect: { value: 790 / 481 },
            // logo height as a share of the screen's height
            uLogoScale: { value: 0.58 },
        },
        vertexShader: SCREEN_VERTEX,
        fragmentShader: SCREEN_FRAGMENT,
        fog: false,
    }));
    const screenMesh = add(new THREE.PlaneGeometry(10.4, 4.4), screen);
    screenMesh.rotation.y = Math.PI;
    screenMesh.position.set(0, 3.3, FRONT - 0.06);
    // ── projector: a lit port in the back wall and a faint beam ─────────
    const lens = add(new THREE.CircleGeometry(0.07, 24), keep(new THREE.MeshBasicMaterial({ color: '#eef4ff', fog: false })));
    lens.position.set(0, 5.1, BACK + 0.03);
    const flare = add(new THREE.PlaneGeometry(1.5, 1.5), keep(new THREE.MeshBasicMaterial({
        map: keep(new THREE.CanvasTexture(lensFlare())),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
    })));
    flare.position.set(0, 5.1, BACK + 0.025);
    const from = [0.2, 0.11, 0, 5.1, BACK + 0.05];
    const to = [5.2, 2.2, 0, 3.3, FRONT - 0.1];
    const corner = ([hw, hh, x, y, z], sx, sy) => [x + sx * hw, y + sy * hh, z];
    const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const verts = [];
    for (let i = 0; i < 4; i++) {
        const [ax, ay] = ring[i];
        const [bx, by] = ring[(i + 1) % 4];
        const a0 = corner(from, ax, ay);
        const b0 = corner(from, bx, by);
        const a1 = corner(to, ax, ay);
        const b1 = corner(to, bx, by);
        verts.push(...a0, ...a1, ...b1, ...a0, ...b1, ...b0);
    }
    const beamGeo = new THREE.BufferGeometry();
    beamGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    const beam = keep(new THREE.MeshBasicMaterial({
        color: '#a9c2ff',
        transparent: true,
        opacity: 0.035,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
    }));
    add(beamGeo, beam);
    // ── light ───────────────────────────────────────────────────────────
    const house = new THREE.HemisphereLight('#95a3c6', '#151010', 0.26);
    scene.add(house);
    const screenLight = new THREE.SpotLight('#ffffff', 220, 0, 0.95, 1, 1.6);
    screenLight.position.set(0, 3.4, FRONT - 0.8);
    screenLight.target.position.set(0, 0.8, -3.5);
    scene.add(screenLight, screenLight.target);
    // overhead wash that gives the front rows their shape
    const key = new THREE.SpotLight('#ffd9ae', 120, 0, 0.78, 1, 2);
    key.position.set(1.5, CEILING - 0.2, 4.6);
    key.target.position.set(0, 0.4, -1.2);
    scene.add(key, key.target);
    for (const side of [-1, 1]) {
        for (const z of [-5.8, 1.2]) {
            const sconceLight = new THREE.PointLight('#ffad5c', 40, 13, 2);
            sconceLight.position.set(side * (HALF_W - 0.5), 3.2, z);
            scene.add(sconceLight);
        }
    }
    return { screen, screenLight, house, key, beam };
}
