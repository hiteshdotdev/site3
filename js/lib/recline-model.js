/**
 * Opens and closes a recliner model of `public/assets/ar/` inside a <model-viewer> : the back lies down, the seat
 * glides forward and tips, the footrest swings out from under the seat and its flap unfolds, the linkage bars follow.
 *
 * The models were made by the landing page's recliner builder (`scenes/hero/model/`), so their parts keep its rig :
 * a group per seat (the "slide") holding the seat, the back, the footrest and the bars. The moves are the ones of
 * `scenes/hero/recliner.js` (Recliner.update) with the same measurements. model-viewer carries its own three.js : the
 * parts are moved through their own objects, and nothing of three.js is imported here.
 */

/** how far the back leans when the chair is upright, and how much further it goes when fully reclined (radians) */
const LEAN = 0.227;
const RECLINE = (38 * Math.PI) / 180;
/** how far the seat, back and footrest glide forward as the chair opens */
const SLIDE = 0.06;
/** where the footrest's hinge ends up when it is fully open ([y, z]), and how far the board has turned */
const FOOT_OPEN = [0.445, 0.725];
const FOOT_ANGLE = 1.4;
/** the rig's group origins ([y, z]) : how the seat, the back and the footrest are recognised */
const SEAT_AT = [0.3, -0.2];
const BACK_AT = [0.4, -0.25];
const FOOT_Z = 0.385;

const near = (a, b, within = 0.012) => Math.abs(a - b) < within;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => x * x * (3 - 2 * x);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => ease(clamp01((x - e0) / (e1 - e0)));

/** model-viewer's three.js scene (an internal of the element : null if a later version renames it) */
function sceneOf(viewer) {
    const key = Object.getOwnPropertySymbols(viewer).find((s) => s.description === 'scene');
    return key ? viewer[key] : null;
}

/** the seat groups of the model, each with the parts that move (none : not one of our recliners) */
function findSlides(scene) {
    const slides = [];
    scene.traverse((node) => {
        const kids = node.children;
        const seat = kids.find((c) => !c.isMesh && near(c.position.y, SEAT_AT[0]) && near(c.position.z, SEAT_AT[1]));
        const back = kids.find((c) => !c.isMesh && near(c.position.y, BACK_AT[0]) && near(c.position.z, BACK_AT[1]));
        const foot = kids.find((c) => !c.isMesh && c !== seat && c !== back && near(c.position.z, FOOT_Z, 0.03) && c.position.y > 0.2);
        if (!seat || !back || !foot) return;
        // the bars : the meshes straight under the group, a unit box stretched along its length
        const bars = kids.filter((c) => c.isMesh && c.scale.z < 0.5);
        slides.push({ slide: node, seat, back, foot, flap: foot.children.find((c) => !c.isMesh) ?? null, bars });
    });
    return slides;
}

/**
 * The recliner of a <model-viewer> whose model has loaded, ready to open : `set(r)` poses it (0 upright, 1 fully open).
 * Null when the model is not one of ours.
 */
export function reclinerOf(viewer) {
    const scene = sceneOf(viewer);
    if (!scene) return null;
    const slides = findSlides(scene);
    if (!slides.length) return null;
    for (const s of slides) {
        const Vector3 = s.slide.position.constructor;
        s.footAt = [s.foot.position.y, s.foot.position.z];
        s.forward = new Vector3(0, 0, 1);
        s.v = new Vector3();
        // each bar as the builder placed it : from a point on the frame to a point on the footrest (in the footrest's
        // own space, so it follows the board) — the bar's middle, and its length along its own z
        s.foot.updateMatrix();
        const toFoot = s.foot.matrix.clone().invert();
        s.links = s.bars.map((mesh) => {
            const half = new Vector3(0, 0, 1).applyQuaternion(mesh.quaternion).multiplyScalar(mesh.scale.z / 2);
            const from = mesh.position.clone().sub(half);
            const to = mesh.position.clone().add(half).applyMatrix4(toFoot);
            return { mesh, from, to };
        });
    }
    const set = (open) => {
        const r = ease(clamp01(open));
        for (const s of slides) {
            s.slide.position.z = SLIDE * r;
            s.back.rotation.x = -(LEAN + RECLINE * r);
            s.seat.rotation.x = -0.09 * r;
            // the footrest swings out from under the seat's roll : forward first, then up…
            s.foot.position.y = lerp(s.footAt[0], FOOT_OPEN[0], Math.pow(r, 1.5));
            s.foot.position.z = lerp(s.footAt[1], FOOT_OPEN[1], 1 - Math.pow(1 - r, 1.7));
            s.foot.rotation.x = -FOOT_ANGLE * r;
            // …while its flap unfolds to bridge the gap back to the seat
            if (s.flap) s.flap.rotation.x = Math.PI * smoothstep(0.2, 1, r);
            // the bars, aimed again between the frame and the footrest
            s.foot.updateMatrix();
            for (const bar of s.links) {
                s.v.copy(bar.to).applyMatrix4(s.foot.matrix);
                bar.mesh.position.copy(bar.from).add(s.v).multiplyScalar(0.5);
                s.v.sub(bar.from);
                bar.mesh.scale.z = s.v.length();
                bar.mesh.quaternion.setFromUnitVectors(s.forward, s.v.normalize());
            }
        }
        scene.queueShadowRender?.();
        scene.queueRender?.();
    };
    return {
        set,
        /** the shadow, measured again for the chair's new size (once it has stopped moving) */
        settle: () => {
            scene.updateShadow?.();
            scene.queueRender?.();
        },
    };
}
