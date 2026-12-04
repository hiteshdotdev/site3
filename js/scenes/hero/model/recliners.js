import { assemble } from './assemble.js';
import { clamp01, smooth } from './blob.js';
import { band, bow, chevron, curved, diamond, DOUBLE_NEEDLE, flat, lean, lumps, mottle, piping, plane, pleat, press, quilt, seam, shift, taper, unflattened, } from './ops.js';
// ── measurements every model shares ──────────────────────────────────────
/** how far the back leans when the chair is upright (13°) */
export const LEAN = 0.227;
/** height of the top of the seat cushion — 20 in on every drawing */
const SEAT_TOP = 0.515;
/** front and back of the arm boxes */
const Z_FRONT = 0.43;
const Z_REAR = -0.31;
/** the seat's front roll stands this far proud of the arms */
const SEAT_NOSE = 0.04;
const SEAT_DEPTH = 0.66;
/** group origins as [y, z]; x is each seat's centre */
const SEAT_ORIGIN = [0.3, -0.2];
const BACK_ORIGIN = [0.4, -0.25];
/** where the footrest's hinge ends up when it is fully open, and how far the board has turned */
const FOOT_OPEN = [0.445, 0.725];
export const FOOT_ANGLE = 1.4;
/** length of the flap that unfolds between the seat and the footrest */
const FLAP = 0.22;
/** how far the top of the footrest board tucks up behind the curve of the seat's roll */
const TUCK = 0.05;
/** roundness of an arm box: its side outline, and the bulge of its faces */
const BOX_PLAN = 10;
const BOX_PROFILE = 3.6;
/** the underside of every arm pad is pressed flat with these `flat()` settings */
const PAD_FLAT = [0.3, 0.3];
/** height of the top of the plinth a lounger's cushion lies on */
const PLINTH_TOP = 0.31;
/** a massage chair's side pods: size before shaping, centre, and the `flat()` settings for the base they stand on */
const POD_HEIGHT = 0.74;
const POD_LENGTH = 1.12;
const POD_FLAT = [0.5, 0.12];
const POD_Y = 0.22;
const POD_Z = 0.05;
export function rigOf(spec) {
    const span = spec.seats * spec.seatWidth;
    const armWidth = (spec.width - span) / 2;
    const armX = span / 2 + armWidth / 2;
    const ring = spec.base === 'ring';
    const floorGap = ring ? 0.085 : spec.base === 'blocks' ? 0.065 : 0.03;
    const seatTop = spec.seat.top ?? SEAT_TOP;
    const rollBottom = seatTop - spec.seat.roll;
    const boxTop = spec.armTop - spec.pad.h;
    const modules = spec.seats === 1 ? [0] : [-spec.seatWidth / 2, spec.seatWidth / 2];
    // the control sits on the side panel, a little below the pad
    const profile = spec.box ?? BOX_PROFILE;
    const half = [armWidth / 2, (boxTop - floorGap) / 2, (Z_FRONT - Z_REAR) / 2];
    const y = boxTop - 0.075;
    const z = Z_FRONT - (spec.control === 'button' && !ring ? 0.13 : 0.19);
    const s = Math.pow(Math.abs((y - (boxTop + floorGap) / 2) / half[1]), BOX_PLAN) +
        Math.pow(Math.abs((z - (Z_FRONT + Z_REAR) / 2) / half[2]), BOX_PLAN);
    const out = half[0] * Math.pow(Math.max(0, 1 - Math.pow(s, profile / BOX_PLAN)), 1 / profile);
    // a real recliner has it on the sitter's right (−x here); a sofa has one at each end
    const sides = spec.control === 'none' ? [] : spec.seats === 2 ? [-1, 1] : [-1];
    return {
        modules,
        span,
        armWidth,
        armX,
        armTop: spec.armTop,
        boxTop,
        floorGap,
        seatWidth: spec.seatWidth,
        seatTop,
        rollBottom,
        zFront: Z_FRONT,
        zRear: Z_REAR,
        seat: SEAT_ORIGIN,
        back: BACK_ORIGIN,
        foot: [rollBottom + TUCK, Z_FRONT - 0.045],
        footOpen: FOOT_OPEN,
        head: spec.headPivot ?? null,
        boardHeight: rollBottom + TUCK - floorGap - 0.01,
        shell: spec.shell,
        controls: sides.map((side) => ({ at: [side * (armX + out), y, z], side })),
        chaiseFront: spec.chaise ? Z_REAR + spec.chaise : null,
    };
}
// ── shared pieces ────────────────────────────────────────────────────────
const UP = [0, 1, 0];
const FRONT = [0, 0, 1];
/** faces that look up or forward: where a seat's seams show */
const TOP_FRONT = [0, 0.7, 0.7];
/** Seams running front to back (or top to bottom) across a cushion, at the given x positions. */
const seams = (xs, face, facing, leather, along = 2, stitch) => xs.map((x, i) => seam(plane(0, x), {
    depth: 0.0042,
    width: 0.006,
    face,
    facing,
    pucker: { amp: 0.0013 * leather, wavelength: 0.03, reach: 0.03, along },
    shade: 0.3,
    seed: 11 + i,
    stitch,
}));
/** Presses a cushion's rear flat so it sits against the shell instead of poking through it. */
const flatRear = flat(2, -1, 0.25, 0.3);
function partsFor(spec, rig) {
    if (spec.form === 'massage')
        return massageParts(spec, rig);
    const leather = spec.upholstery === 'leather' ? 1 : 0.45;
    const { span, armWidth, armX, floorGap, boxTop } = rig;
    const last = rig.modules.length - 1;
    const parts = [];
    /** rows of thread along a seam, on a chair whose stitching shows */
    const stitch = spec.thread ? DOUBLE_NEEDLE : undefined;
    // ── arms ───────────────────────────────────────────────────────────
    const p = spec.pad;
    const padH = unflattened(p.h, ...PAD_FLAT);
    for (const side of [1, -1]) {
        const boxOps = [lumps(0.002, 0.24, side + 3)];
        // The panel on the outside of the arm, below a plain band along the top. On a rounded arm it
        // carries on round the front; a flat-sided arm with piping has it stop short of every edge instead.
        const framed = spec.piping && !spec.armFront;
        const band0 = spec.piping ? 0.62 : 0.72;
        const panel = (v) => smooth(0.45, 0.8, Math.max(v.n[0] * side, spec.armFront ? v.n[2] : 0)) *
            (framed
                ? (1 - smooth(0.87, 0.93, Math.abs(v.q[2]))) * (1 - smooth(0.87, 0.93, Math.abs(v.q[1])))
                : 1 - smooth(band0, band0 + 0.12, v.q[1]));
        if (spec.quilt) {
            // (with piping, the quilting starts just inside the cord rather than under it)
            const where = spec.piping ? (v) => smooth(0.6, 1, panel(v)) : panel;
            boxOps.unshift(quilt({ u: (v) => v.o[2] - v.o[0] * side, w: (v) => v.o[1], pitch: spec.quilt, depth: 0.006, where }));
        }
        if (spec.piping)
            boxOps.push(piping(panel));
        if (spec.armSeam) {
            const z = (Z_FRONT - Z_REAR) / 2 - spec.armSeam;
            boxOps.push(seam(plane(2, z), { depth: 0.003, width: 0.005, face: [side, 0, 0], facing: 0.3, shade: 0.3, stitch }));
        }
        parts.push({
            group: 'body',
            size: [armWidth, boxTop + 0.02 - floorGap, Z_FRONT - Z_REAR],
            axis: 0,
            plan: BOX_PLAN,
            profile: spec.box ?? BOX_PROFILE,
            at: [side * armX, (boxTop + 0.02 + floorGap) / 2, (Z_FRONT + Z_REAR) / 2],
            // (fine enough to carry the quilting, and finer still for the cord of the piping)
            res: spec.piping ? 0.0078 : spec.quilt ? 0.009 : spec.armSeam || spec.mottle ? 0.011 : 0.02,
            ops: boxOps,
        });
        const ops = [
            flat(1, -1, ...PAD_FLAT), // its underside sits on the arm
            taper(2, 0.93, 1.03, 0), // a little fuller towards the front…
            lean(2, 1, 0.012), // …and a little higher there
            shift(2, 0.3, 1, 1, -p.droop), // the nose droops over the front of the arm
        ];
        if (p.flange) {
            // a boxed cushion: a seam all the way round, just under the edge of its top panel
            ops.push(seam(plane(1, padH / 2 - 0.038), { depth: 0.0035, width: 0.005, shade: 0.3, stitch }));
        }
        for (const [i, back] of (p.cross ?? []).entries()) {
            ops.push(seam(plane(2, p.l / 2 - back), { depth: 0.003, width: 0.005, face: UP, facing: -0.2, shade: 0.3, seed: 15 + i }));
        }
        ops.push(
        // gathered where the cover is pulled under: along the outer edge and round the nose
        pleat({
            where: (v) => band(v.q[1], -0.85, -0.35, 0.3) * clamp01(Math.max(v.n[0] * side * 0.2, v.n[2] * 1.4)),
            along: (v) => v.o[2] - v.o[0] * side,
            amp: 0.0045 * p.pleat * leather,
            wavelength: 0.031,
            seed: side + 5,
        }), lumps(0.002, 0.14, side + 8));
        // its outer face stands just proud of the arm's side panel; the rest overhangs the seat
        const outer = armX + armWidth / 2 + (p.out ?? 0.008);
        parts.push({
            group: 'body',
            size: [p.w, padH, p.l],
            axis: 2,
            plan: p.plan,
            profile: p.profile,
            at: [side * (outer - p.w / 2), spec.armTop - padH / 2, Z_FRONT + p.nose - p.l / 2],
            ops,
            anchors: side === 1 ? { arm: [0, 1, 0.25] } : { armRight: [0, 1, 0.25] },
        });
    }
    // the panel that closes the back of the chair below the hinge
    parts.push({
        group: 'body',
        size: [span + 2 * armWidth - 0.08, BACK_ORIGIN[0] + 0.04 - floorGap, 0.1],
        axis: 2,
        plan: 10,
        profile: 4,
        at: [0, (BACK_ORIGIN[0] + 0.04 + floorGap) / 2, Z_REAR - 0.025],
        rot: [-LEAN * 0.5, 0, 0],
        res: 0.025,
    });
    // ── one set of seat, footrest and back per seat ────────────────────
    rig.modules.forEach((x, module) => {
        const near = module === last;
        if (spec.chaise)
            parts.push(...chaiseParts(spec, rig));
        else
            parts.push(...seatParts(spec, rig, module, near, leather));
        // back: the shell, and whatever cushions this model has on it
        const outward = rig.modules.length > 1 ? Math.sign(x) * 0.02 : 0;
        const depth = spec.shell.depth ?? 0.12;
        parts.push({
            group: 'back',
            module,
            size: [spec.shell.w, spec.shell.top + 0.1, depth],
            axis: 2,
            plan: 9,
            profile: 3.5,
            at: [outward, (spec.shell.top - 0.1) / 2, (spec.shell.front ?? -0.015) - depth / 2],
            // (finer where its sides are on show)
            res: spec.shell.depth ? 0.013 : 0.022,
        });
        for (const cushion of spec.back(leather)) {
            // only the seat nearest the camera carries the labels
            parts.push({ ...cushion, module, anchors: near ? cushion.anchors : undefined });
        }
    });
    // suede with an uneven nap: every piece gets its own patches
    if (spec.mottle) {
        parts.forEach((part, i) => (part.ops = [...(part.ops ?? []), mottle(spec.mottle, 0.045, 150 + i)]));
    }
    return parts;
}
/** One seat's cushion, and the footrest that swings out from under it. */
function seatParts(spec, rig, module, near, leather) {
    const sw = spec.seatWidth;
    const seatT = rig.seatTop - rig.rollBottom;
    const boardH = rig.boardHeight;
    const stitch = spec.thread ? DOUBLE_NEEDLE : undefined;
    const seatOps = seams(spec.seat.seams, TOP_FRONT, -0.25, leather, 2, stitch);
    if (spec.seat.cross) {
        seatOps.push(seam(plane(2, SEAT_DEPTH / 2 - spec.seat.cross), {
            depth: 0.006, width: 0.007, face: UP, facing: 0.2,
            pucker: { amp: 0.0012 * leather, wavelength: 0.032, reach: 0.03, along: 0 },
            stitch,
        }));
    }
    if (spec.seat.bucket) {
        // a bucket seat: the sides stand up, so you sit down into it
        seatOps.push(press((v) => smooth(0.38, 0.88, Math.abs(v.q[0])) * clamp01(v.n[1] * 1.4), -spec.seat.bucket, 0));
    }
    if (spec.seat.quilt) {
        // the panel between the seams, over the top and down round the front roll
        const edge = Math.abs(spec.seat.seams[0] ?? sw / 2) - 0.012;
        seatOps.push(quilt({
            u: (v) => v.o[0],
            w: (v) => v.o[2] - v.o[1],
            pitch: spec.seat.quilt,
            depth: spec.thread ? 0.002 : 0.0055,
            shade: spec.thread ? 0.14 : undefined,
            where: (v) => (1 - smooth(edge - 0.02, edge, Math.abs(v.o[0]))) * smooth(-0.3, 0.05, 0.7 * (v.n[1] + v.n[2])),
            stitch: !!spec.thread,
        }));
    }
    seatOps.push(
    // gathered at the ends of the roll, where it is sewn to the seat's sides
    pleat({
        where: (v) => band(Math.abs(v.q[0]), 0.9, 1.05, 0.05) * band(v.q[2], 0.5, 1.05, 0.2),
        along: (v) => Math.atan2(v.o[1], v.o[2] - SEAT_DEPTH * 0.28) * 0.12,
        amp: 0.0026 * leather,
        wavelength: 0.024,
        seed: 21 + module,
    }), lumps(0.0025, 0.17, 31 + module));
    let boardOps;
    if (spec.board.diamond) {
        boardOps = [seam(diamond(0, 0, sw * 0.4, boardH * 0.38), { depth: 0.003, width: 0.0045, face: FRONT, facing: 0.3, shade: 0.28 })];
    }
    else if (spec.board.chevron) {
        const v = chevron(boardH / 2 - 0.04, sw / 2, 0.075);
        boardOps = [
            seam(v, { depth: 0.004, width: 0.0055, face: FRONT, facing: 0.3, shade: 0.3 }),
            // the straight seams start at the V and run down to the floor
            ...spec.board.seams.map((x, i) => seam(plane(0, x), {
                depth: 0.0035, width: 0.005, face: FRONT, facing: 0.3, shade: 0.3, seed: 13 + i,
                where: (p) => smooth(0, 0.014, -v(p.o)),
            })),
        ];
    }
    else {
        boardOps = seams(spec.board.seams, FRONT, 0.2, leather, 1);
    }
    return [
        {
            group: 'seat',
            module,
            size: [sw + 0.012, seatT, SEAT_DEPTH],
            // a slab across the chair whose front edge is one fat roll
            axis: 0,
            plan: 3.4,
            profile: 9,
            at: [0, rig.seatTop - seatT / 2 - SEAT_ORIGIN[0], Z_FRONT + SEAT_NOSE - SEAT_DEPTH / 2 - SEAT_ORIGIN[1]],
            res: spec.seat.quilt ? 0.0085 : undefined,
            ops: seatOps,
            anchors: near ? { seat: [0.15, 1, 0.35], foam: [0.35, 0.5, 0.9] } : undefined,
        },
        // the board that hangs below the roll and swings up to become the footrest
        {
            group: 'foot',
            module,
            size: [sw + 0.004, boardH, 0.09],
            axis: 2,
            plan: 14,
            profile: spec.board.puff,
            at: [0, -boardH / 2, 0],
            res: 0.011,
            ops: [...boardOps, lumps(0.0015, 0.14, 41 + module)],
            anchors: near ? { leg: [0.25, -0.2, 1] } : undefined,
        },
        // the flap hinged to the board's top edge: folded away inside the board until the footrest opens
        {
            group: 'mid',
            module,
            size: [sw - 0.03, FLAP, 0.06],
            axis: 2,
            plan: 10,
            profile: 3.2,
            at: [0, -FLAP / 2, 0],
            res: 0.014,
            ops: seams(spec.board.diamond || spec.board.chevron ? [] : spec.board.seams, undefined, 0, leather, 1),
        },
    ];
}
/**
 * A lounger's seat: one long cushion on a quilted plinth, running forward
 * from between the arms. It belongs to the body — nothing in it moves.
 */
function chaiseParts(spec, rig) {
    const length = spec.chaise;
    const sw = spec.seatWidth;
    const z = Z_REAR + length / 2;
    const cushion = SEAT_TOP - PLINTH_TOP + 0.02;
    return [
        {
            group: 'body',
            size: [sw - 0.03, PLINTH_TOP - rig.floorGap, length - 0.05],
            axis: 1,
            plan: 14,
            profile: 8,
            at: [0, (PLINTH_TOP + rig.floorGap) / 2, z - 0.015],
            res: 0.0085,
            // the cushion covers its top and the floor its underside
            skip: ['+y', '-y'],
            ops: spec.quilt
                ? [quilt({ u: (v) => v.o[0] + v.o[2], w: (v) => v.o[1], pitch: spec.quilt, depth: 0.006 })]
                : [],
        },
        {
            group: 'body',
            size: [sw + 0.012, cushion, length],
            axis: 0,
            plan: 6,
            profile: 9,
            at: [0, SEAT_TOP - cushion / 2, z],
            res: 0.014,
            ops: [lumps(0.003, 0.3, 33)],
            anchors: { seat: [0.2, 1, -0.1], leg: [0.2, 1, 0.7] },
        },
    ];
}
/**
 * A massage chair: the seat, back and leg rest sit between two hard side
 * pods. The spec's `pad` is the trough a forearm lies in.
 */
function massageParts(spec, rig) {
    const { armX, armWidth } = rig;
    const sw = spec.seatWidth;
    const p = spec.pad;
    const padH = unflattened(p.h, ...PAD_FLAT);
    const parts = [];
    for (const side of [1, -1]) {
        // the pod: an egg seen from the side, tall at the back and low at the front, standing on a flat base
        parts.push({
            group: 'shell',
            size: [armWidth, POD_HEIGHT, POD_LENGTH],
            axis: 0,
            plan: 2.8,
            profile: 5,
            at: [side * armX, POD_Y, POD_Z],
            res: 0.016,
            ops: [
                flat(1, -1, POD_FLAT[0], POD_FLAT[1]),
                (v) => {
                    if (v.p[1] > 0)
                        v.p[1] *= 1.04 - 0.4 * smooth(-0.6, 1, v.q[2]);
                },
            ],
        });
        // the trough on top of it, sloping down with the pod
        parts.push({
            group: 'body',
            size: [p.w, padH, p.l],
            axis: 2,
            plan: p.plan,
            profile: p.profile,
            at: [side * armX, spec.armTop - padH / 2, 0.2],
            rot: [0.29, 0, 0],
            ops: [
                flat(1, -1, ...PAD_FLAT),
                press((v) => (1 - smooth(0.2, 0.66, Math.abs(v.q[0]))) * clamp01(v.n[1] * 1.3), 0.034, 0.25),
                lumps(0.002, 0.14, side + 8),
            ],
            anchors: side === 1 ? { arm: [0, 1, 0.25] } : { armRight: [0, 1, 0.25] },
        });
    }
    // ── seat ───────────────────────────────────────────────────────────
    const seatT = spec.seat.roll;
    parts.push({
        group: 'seat',
        size: [sw + 0.01, seatT, 0.58],
        axis: 0,
        plan: 3.4,
        profile: 9,
        at: [0, SEAT_TOP - 0.03 - seatT / 2 - SEAT_ORIGIN[0], 0.13 - SEAT_ORIGIN[1]],
        ops: [
            press((v) => smooth(0.4, 0.9, Math.abs(v.q[0])) * clamp01(v.n[1] * 1.4), -0.02, 0),
            ...seams([-0.085, 0.085], TOP_FRONT, -0.25, 1),
            lumps(0.0025, 0.17, 31),
        ],
        anchors: { seat: [0.15, 1, 0.35] },
    });
    // ── back: a tall shell, the pad the rollers run under, and the bolsters that hug the sitter ──
    const top = spec.shell.top;
    parts.push({
        group: 'back',
        size: [spec.shell.w, top + 0.1, 0.14],
        axis: 2,
        plan: 4.5,
        profile: 3.5,
        at: [0, (top - 0.1) / 2, -0.085],
        res: 0.02,
    });
    parts.push(pillow([0.34, 0.6, 0.13], [0, 0.36, 0], 6, 3, [
        // the track the massage rollers travel in
        seam(plane(0, 0), { depth: 0.012, width: 0.03, face: FRONT, facing: 0.2, shade: 0.25 }),
        lumps(0.0025, 0.15, 52),
    ], { anchors: { lumbar: [0.45, -0.35, 1] } }), pillow([0.27, 0.2, 0.12], [0, 0.7, 0.03], 4, 2.6, [lumps(0.003, 0.12, 53)], { anchors: { head: [0.3, 0.1, 1] } }));
    for (const side of [1, -1]) {
        // waist…
        parts.push({
            group: 'back',
            size: [0.12, 0.32, 0.2],
            axis: 1,
            plan: 3,
            profile: 4,
            at: [side * 0.225, 0.2, 0.035],
            ops: [lumps(0.002, 0.12, 54 + side)],
        });
        // …and shoulders, standing further forward
        parts.push({
            group: 'back',
            size: [0.125, 0.32, 0.27],
            axis: 1,
            plan: 3,
            profile: 4,
            at: [side * 0.235, 0.52, 0.07],
            ops: [lumps(0.002, 0.12, 57 + side)],
        });
    }
    // ── leg rest: hangs from the front of the seat; calves and feet lie in the two channels ──
    const drop = rig.foot[0] - 0.02;
    parts.push({
        group: 'foot',
        size: [sw, drop, 0.1],
        axis: 2,
        plan: 8,
        profile: 3,
        at: [0, -drop / 2, 0.015],
        res: 0.016,
    });
    parts.push({
        group: 'foot',
        size: [sw, 0.1, 0.34],
        axis: 1,
        plan: 8,
        profile: 3,
        at: [0, -drop + 0.05, 0.17],
        res: 0.016,
    });
    [-1, 0, 1].forEach((k, i) => {
        const x = k * (sw / 2 - 0.045);
        const w = k === 0 ? 0.1 : 0.09;
        parts.push({
            group: 'foot',
            size: [w, drop - 0.02, 0.17],
            axis: 1,
            plan: 2.6,
            profile: 7,
            at: [x, -drop / 2, 0.085],
            ops: [lumps(0.002, 0.12, 61 + i)],
            anchors: k === 0 ? { leg: [0, 0.2, 1] } : undefined,
        });
        parts.push({
            group: 'foot',
            size: [w, 0.17, 0.3],
            axis: 2,
            plan: 2.6,
            profile: 6,
            at: [x, -drop + 0.105, 0.2],
            ops: [lumps(0.002, 0.12, 64 + i)],
        });
    });
    return parts;
}
/** Where each group sits in the upright chair. */
function frames(rig) {
    const cos = Math.cos(LEAN);
    const sin = Math.sin(LEAN);
    return (group, module) => {
        const x = rig.modules[module] ?? 0;
        switch (group) {
            case 'seat':
                return { rot: [0, 0, 0], at: [x, rig.seat[0], rig.seat[1]] };
            case 'back':
                return { rot: [-LEAN, 0, 0], at: [x, rig.back[0], rig.back[1]] };
            case 'head': {
                const [hy, hz] = rig.head ?? [0, 0];
                return { rot: [-LEAN, 0, 0], at: [x, rig.back[0] + hy * cos + hz * sin, rig.back[1] - hy * sin + hz * cos] };
            }
            case 'foot':
            case 'mid':
                return { rot: [0, 0, 0], at: [x, rig.foot[0], rig.foot[1]] };
            default:
                return { rot: [0, 0, 0], at: [0, 0, 0] };
        }
    };
}
/** Builds one recliner's meshes. `coarse` > 1 makes lighter meshes for phones. */
export function buildRecliner(id, coarse = 1) {
    const spec = RECLINERS.find((r) => r.id === id);
    const rig = rigOf(spec);
    return { id, ...assemble(partsFor(spec, rig), frames(rig), coarse) };
}
// ── back cushions ────────────────────────────────────────────────────────
/** where the flattened rear of a back cushion sits: just inside the front face of the shell */
const SHELL_FACE = -0.03;
/**
 * A pillow: bulges towards the sitter. `at` is [x, y] on the back, plus how
 * far to stand it off the shell — its rear is pressed flat against that.
 */
const pillow = (size, at, plan, profile, ops = [], extra = {}) => ({
    group: 'back',
    size,
    axis: 2,
    plan,
    profile,
    at: [at[0], at[1], SHELL_FACE + at[2] + 0.475 * (size[2] / 2)],
    ops: [flatRear, ...ops],
    ...extra,
});
/** A bolster: a fat roll lying across the back, with seams dividing it into panels. */
const bolster = (size, at, leather, seed, panels, extra = {}) => ({
    group: 'back',
    size,
    axis: 0,
    plan: 2.9,
    profile: 7,
    at: [at[0], at[1], SHELL_FACE + at[2] + 0.44 * (size[2] / 2)],
    ops: [
        flat(2, -1, 0.2, 0.3),
        ...panels.map((x, i) => seam(plane(0, x), { depth: 0.0055, width: 0.007, face: FRONT, facing: -0.3, seed: seed + i })),
        // gathered where each end is sewn shut
        pleat({
            where: (v) => band(Math.abs(v.q[0]), 0.9, 1.05, 0.06) * clamp01(v.n[2] + 0.5),
            along: (v) => v.o[1] - v.o[2],
            amp: 0.0022 * leather,
            wavelength: 0.024,
            seed,
        }),
        lumps(0.003, 0.13, seed),
    ],
    ...extra,
});
/** A deep tufted channel down a cushion at `x`, dividing it into plump lobes. */
const channel = (x, leather, seed, depth = 0.028) => seam(plane(0, x), {
    depth,
    width: 0.021,
    shade: 0.3,
    pucker: { amp: 0.0042 * leather, wavelength: 0.032, reach: 0.05, along: 1 },
    seed,
});
/** Which faces look towards the sitter. */
const frontal = (v) => smooth(0.15, 0.5, v.n[2]);
/**
 * The chair the AR section puts in the visitor's room: a manual recliner with
 * a head pillow over a lumbar roll. Every finish is the same chair, except
 * that a fabric one has fat pillow arms and a leatherette one flatter, boxed
 * arm cushions.
 */
function studioChair(f) {
    const fabric = f.upholstery === 'suede';
    return {
        id: f.id,
        seats: 1,
        upholstery: f.upholstery,
        colour: f.colour,
        base: 'feet',
        control: 'latch',
        thread: f.thread,
        width: 0.97,
        seatWidth: 0.64,
        armTop: fabric ? 0.68 : 0.66,
        box: 5,
        armSeam: 0.075,
        mottle: fabric ? 0.34 : undefined,
        cups: f.cups ? [1, -1] : undefined,
        pad: fabric
            ? { w: 0.275, h: 0.18, l: 0.76, plan: 2.9, profile: 3.2, nose: 0.06, droop: 0.06, pleat: 0.9, out: 0.01, flange: true }
            : { w: 0.255, h: 0.15, l: 0.75, plan: 3.4, profile: 3.4, nose: 0.04, droop: 0.03, pleat: 0.4, out: 0.01, flange: true },
        seat: f.quilted
            ? { top: 0.475, roll: 0.215, seams: [-0.2, 0.2], quilt: 0.076 }
            : { top: 0.475, roll: 0.215, seams: [], cross: 0.12 },
        board: { seams: [], puff: 3 },
        // wider than the cushions and thick: its sides stand as a pillar either side of them
        shell: { w: 0.86, top: 0.555, depth: 0.26, front: 0.17 },
        ring: 1.08,
        back: (leather) => [
            // a plain panel behind the seat…
            pillow([0.66, 0.3, 0.25], [0, 0.07, 0.06], 9, 3.2, [lumps(0.002, 0.15, 141)]),
            // …the lumbar roll above it…
            bolster([0.66, 0.23, 0.3], [0, 0.255, 0.064], leather, 142, [], { anchors: { lumbar: [0.3, 0.1, 1] } }),
            // …and the head pillow, which hangs over the roll
            pillow([0.74, 0.32, 0.3], [0, 0.505, 0.085], 6, 2.8, [
                ...(f.quilted
                    ? [
                        // (diamonds taller than they are wide)
                        quilt({
                            u: (v) => v.o[0],
                            w: (v) => v.o[1] * 0.74,
                            pitch: 0.076,
                            depth: 0.002,
                            shade: 0.14,
                            where: (v) => frontal(v) * (1 - smooth(0.24, 0.258, Math.abs(v.o[0]))),
                            stitch: true,
                        }),
                        ...seams([-0.266, 0.266], FRONT, 0.1, leather, 1, DOUBLE_NEEDLE),
                    ]
                    : // the seam where its front panel meets the band round its edge
                        seams([-0.328, 0.328], undefined, 0, leather, 1, DOUBLE_NEEDLE)),
                lumps(0.003, 0.15, 145),
            ], { res: f.quilted ? 0.0085 : undefined, anchors: { head: [0.3, 0.1, 1] } }),
        ],
    };
}
// ── the models ───────────────────────────────────────────────────────────
export const RECLINERS = [
    {
        // Galaxy — beige suede. One big back cushion with a gathered band across it,
        // flanked by two upright wings; three-panel seat.  39 × 41 × 37 in, seat 23 in.
        id: 'galaxy',
        seats: 1,
        upholstery: 'suede',
        colour: '#998a73',
        base: 'feet',
        control: 'latch',
        width: 0.99,
        seatWidth: 0.585,
        armTop: 0.71,
        pad: { w: 0.285, h: 0.2, l: 0.72, plan: 3.1, profile: 4, nose: 0.035, droop: 0.03, pleat: 0.5 },
        seat: { roll: 0.29, seams: [-0.0975, 0.0975] },
        board: { seams: [-0.0975, 0.0975], puff: 3.2 },
        shell: { w: 0.8, top: 0.59 },
        ring: 1.08,
        back: (leather) => {
            // the band: a straight seam above, one that curves up at its ends below
            const upper = plane(1, 0.125);
            const lower = curved(1, 0.045, 0, 0.06, 0.3175);
            // …and it stops short of the cushion's edges
            const across = (v) => 1 - smooth(0.74, 0.93, Math.abs(v.q[0]));
            const inBand = (v) => smooth(-0.012, 0.012, lower(v.o)) * smooth(-0.012, 0.012, -upper(v.o)) * frontal(v) * across(v);
            return [
                ...[-1, 1].map((side) => ({
                    group: 'back',
                    size: [0.125, 0.5, 0.17],
                    axis: 1,
                    plan: 3.6,
                    profile: 5,
                    at: [side * 0.35, 0.345, -0.005],
                    res: 0.012,
                })),
                pillow([0.635, 0.69, 0.27], [0, 0.315, 0.012], 6.5, 3.2, [
                    press(inBand, 0.004, 0.03),
                    // the head and the lumbar swell either side of it
                    press((v) => smooth(0.0, 0.09, upper(v.o)) * frontal(v), -0.012, 0),
                    press((v) => smooth(0.0, 0.11, -lower(v.o)) * frontal(v), -0.008, 0),
                    press((v) => Math.exp(-((upper(v.o) / 0.007) ** 2)) * frontal(v) * across(v), 0.0035, 0.3),
                    press((v) => Math.exp(-((lower(v.o) / 0.007) ** 2)) * frontal(v) * across(v), 0.0035, 0.3),
                    pleat({ where: inBand, along: (v) => v.o[0], amp: 0.0022, wavelength: 0.04, seed: 17 }),
                    lumps(0.003, 0.17, 51),
                ], { anchors: { head: [0.3, 0.66, 1], lumbar: [0.25, -0.35, 1] } }),
            ];
        },
    },
    {
        // Trident — home theater, blue-grey leatherette. Square box arms with a cup
        // holder, a tall back split down the middle under a stitched V, a headrest
        // block on top that tilts, and the same V on the footrest; a bucket seat.
        id: 'trident',
        seats: 1,
        upholstery: 'leather',
        colour: '#5b6379',
        base: 'feet',
        control: 'button',
        width: 0.91,
        seatWidth: 0.6,
        armTop: 0.725,
        box: 9,
        cups: [1],
        pad: { w: 0.158, h: 0.035, l: 0.75, plan: 10, profile: 8, nose: 0.004, droop: 0, pleat: 0, out: 0.0015 },
        seat: { roll: 0.16, seams: [], bucket: 0.02 },
        board: { seams: [0], chevron: true, puff: 3.4 },
        shell: { w: 0.54, top: 0.67 },
        headPivot: [0.5, -0.02],
        ring: 1.06,
        back: () => {
            const v = chevron(0.2, 0.26, 0.07);
            return [
                pillow([0.52, 0.5, 0.17], [0, 0.245, 0], 9, 3.4, [
                    seam(v, { depth: 0.0045, width: 0.006, face: FRONT, facing: 0.3, shade: 0.32 }),
                    // the centre seam runs down from the point of the V
                    seam(plane(0, 0), {
                        depth: 0.004, width: 0.0055, face: FRONT, facing: 0.3, shade: 0.3,
                        where: (p) => smooth(0, 0.014, -v(p.o)),
                    }),
                    lumps(0.002, 0.16, 101),
                ], { anchors: { lumbar: [0.35, -0.25, 1] } }),
                // in the headrest's own frame, which hinges at headPivot
                pillow([0.54, 0.23, 0.2], [0, 0.105, 0.03], 8, 3, [lumps(0.002, 0.14, 102)], {
                    group: 'head',
                    anchors: { head: [0.3, 0.1, 1], headrest: [0, 0.1, 1] },
                }),
            ];
        },
    },
    {
        // Primus Lounger — green leatherette. A chair-high back and arms at one end
        // of a long fixed cushion, on a quilted plinth with brass feet; quilted arm
        // sides, a cup holder, a tray table, and a quilted panel on the head pillow.
        id: 'primus',
        form: 'lounger',
        seats: 1,
        upholstery: 'leather',
        colour: '#31553a',
        base: 'blocks',
        control: 'button',
        width: 0.98,
        seatWidth: 0.62,
        armTop: 0.665,
        box: 7,
        quilt: 0.062,
        cups: [1],
        table: { side: -1, wood: '#b5854f', open: true },
        chaise: 1.66,
        shift: -0.4,
        pad: { w: 0.19, h: 0.065, l: 0.76, plan: 7, profile: 6, nose: 0.012, droop: 0, pleat: 0, out: 0.005 },
        seat: { roll: 0.2, seams: [] },
        board: { seams: [], puff: 3 },
        shell: { w: 0.64, top: 0.64 },
        ring: 1.42,
        back: () => [
            // a back that cups the sitter: its sides stand forward of the middle…
            pillow([0.6, 0.47, 0.2], [0, 0.265, 0], 6, 3, [press((v) => (1 - smooth(0.25, 0.85, Math.abs(v.q[0]))) * frontal(v), 0.03, 0.05), lumps(0.003, 0.16, 121)], { anchors: { lumbar: [0.3, -0.2, 1] } }),
            // …under a head pillow with a quilted panel
            pillow([0.62, 0.25, 0.23], [0, 0.565, 0.018], 6, 2.8, [
                quilt({
                    u: (v) => v.o[0],
                    w: (v) => v.o[1],
                    pitch: 0.048,
                    depth: 0.004,
                    where: (v) => frontal(v) * (1 - smooth(0.12, 0.15, Math.abs(v.o[0]))) * (1 - smooth(0.055, 0.08, Math.abs(v.o[1]))),
                }),
                lumps(0.003, 0.15, 122),
            ], { anchors: { head: [0.45, 0.1, 1] } }),
        ],
    },
    {
        // Aderia — multiplex, tan leatherette. Quilted panels down the seat, the
        // back and the arm sides; a winged back that wraps round the sitter, and a
        // tray table that swivels in over the lap.
        id: 'aderia',
        seats: 1,
        upholstery: 'leather',
        colour: '#a9521c',
        base: 'feet',
        control: 'button',
        width: 0.99,
        seatWidth: 0.57,
        armTop: 0.675,
        box: 4.5,
        quilt: 0.058,
        piping: true,
        armFront: true,
        table: { side: -1, wood: '#3b2418' },
        pad: { w: 0.225, h: 0.09, l: 0.76, plan: 3.6, profile: 3.6, nose: 0.03, droop: 0.045, pleat: 0, out: 0.006 },
        seat: { roll: 0.25, seams: [-0.15, 0.15], quilt: 0.052 },
        board: { seams: [], puff: 2.8 },
        shell: { w: 0.68, top: 0.66 },
        ring: 1.1,
        back: () => [
            ...[-1, 1].map((side) => ({
                group: 'back',
                size: [0.14, 0.6, 0.21],
                axis: 1,
                plan: 3.4,
                profile: 5,
                at: [side * 0.27, 0.36, 0.02],
                res: 0.012,
            })),
            pillow([0.42, 0.42, 0.15], [0, 0.22, 0], 8, 3, [
                quilt({
                    u: (v) => v.o[0],
                    w: (v) => v.o[1],
                    pitch: 0.052,
                    depth: 0.005,
                    where: (v) => frontal(v) * (1 - smooth(0.8, 0.94, Math.max(Math.abs(v.q[0]), Math.abs(v.q[1])))),
                }),
                lumps(0.002, 0.15, 131),
            ], { res: 0.0085, anchors: { lumbar: [0.3, -0.1, 1] } }),
            pillow([0.43, 0.2, 0.22], [0, 0.545, 0.012], 4, 2.8, [lumps(0.003, 0.13, 132)], { anchors: { head: [0.3, 0.1, 1] } }),
        ],
    },
    {
        // The recliner Little Nap fits in luxury coaches (the Automobiles segment) —
        // red leatherette. Slim flat-sided arms and three fat rolls up the back.
        id: 'coach',
        seats: 1,
        upholstery: 'leather',
        colour: '#8c1a21',
        base: 'feet',
        control: 'latch',
        width: 0.76,
        seatWidth: 0.53,
        armTop: 0.67,
        box: 8,
        piping: true,
        pad: { w: 0.122, h: 0.05, l: 0.75, plan: 6, profile: 6, nose: 0.008, droop: 0, pleat: 0, out: 0.0035 },
        seat: { roll: 0.25, seams: [] },
        board: { seams: [], puff: 2.5 },
        shell: { w: 0.58, top: 0.66 },
        ring: 1.0,
        back: (leather) => [
            bolster([0.55, 0.25, 0.2], [0, 0.14, 0], leather, 111, []),
            bolster([0.56, 0.24, 0.22], [0, 0.36, 0.004], leather, 114, [], { anchors: { lumbar: [0.3, 0.1, 1] } }),
            bolster([0.6, 0.3, 0.27], [0, 0.6, 0.012], leather, 117, [], { anchors: { head: [0.3, 0.1, 1] } }),
        ],
    },
    {
        // Massage chair — tan leatherette between two glossy brown side pods, as in
        // the photo on littlenap.in's massage chair page. Forearm troughs on the
        // pods, bolsters at the waist and shoulders, and a leg rest with two channels.
        id: 'massage',
        form: 'massage',
        seats: 1,
        upholstery: 'leather',
        colour: '#a56a3d',
        casing: '#4a2f24',
        base: 'none',
        control: 'none',
        width: 0.84,
        seatWidth: 0.5,
        armTop: 0.585,
        pad: { w: 0.15, h: 0.1, l: 0.5, plan: 4, profile: 3.5, nose: 0, droop: 0, pleat: 0 },
        seat: { roll: 0.17, seams: [] },
        board: { seams: [], puff: 3 },
        shell: { w: 0.56, top: 0.8 },
        ring: 1.12,
        // (its back is built with the rest of it, in massageParts)
        back: () => [],
    },
    {
        // Versatil — chocolate leatherette, motorised. A fat head pillow across the
        // top of a lower panel stitched with a diamond; the same diamond on the footrest.  101 × 107 × 99 cm.
        id: 'versatil',
        seats: 1,
        upholstery: 'leather',
        colour: '#301f19',
        base: 'feet',
        control: 'button',
        width: 1.01,
        seatWidth: 0.57,
        armTop: 0.715,
        pad: { w: 0.31, h: 0.2, l: 0.74, plan: 2.9, profile: 3.4, nose: 0.045, droop: 0.04, pleat: 1.2 },
        seat: { roll: 0.24, seams: [], cross: 0.15 },
        board: { seams: [], diamond: true, puff: 3 },
        shell: { w: 0.74, top: 0.6 },
        ring: 1.1,
        back: () => [
            pillow([0.665, 0.48, 0.17], [0, 0.2, 0], 9, 3.2, [seam(diamond(0, 0.04, 0.29, 0.17), { depth: 0.003, width: 0.0045, face: FRONT, facing: 0.3, shade: 0.28 }), lumps(0.002, 0.15, 52)], { anchors: { lumbar: [0.3, -0.2, 1] } }),
            pillow([0.665, 0.31, 0.27], [0, 0.53, 0.005], 4.2, 2.6, [lumps(0.004, 0.15, 53)], {
                anchors: { head: [0.25, 0.1, 1] },
            }),
        ],
    },
    {
        // Quies — tan leather with a powered headrest, on a swivel base. Three
        // bolsters up the back, the top one the headrest; slim flat-topped arms.  34 × 42 × 39 in.
        id: 'quies',
        seats: 1,
        upholstery: 'leather',
        colour: '#a85c24',
        base: 'ring',
        control: 'button',
        width: 0.86,
        seatWidth: 0.55,
        armTop: 0.675,
        pad: {
            w: 0.24, h: 0.125, l: 0.72, plan: 3.8, profile: 3.6, nose: 0.035, droop: 0.04, pleat: 1, out: 0.02, flange: true, cross: [0.2, 0.42],
        },
        seat: { roll: 0.26, seams: [-0.11, 0.11] },
        board: { seams: [-0.11, 0.11], puff: 2.8 },
        shell: { w: 0.66, top: 0.6 },
        headPivot: [0.455, -0.02],
        ring: 1.04,
        back: (leather) => [
            bolster([0.55, 0.25, 0.21], [0, 0.14, 0], leather, 61, [-0.105, 0.105], { anchors: { lumbar: [0.3, 0.1, 1] } }),
            bolster([0.56, 0.235, 0.21], [0, 0.35, 0.004], leather, 64, [-0.105, 0.105]),
            // in the headrest's own frame, which hinges at headPivot
            bolster([0.6, 0.275, 0.255], [0, 0.09, 0.03], leather, 67, [-0.105, 0.105], {
                group: 'head',
                anchors: { head: [0.3, 0.2, 1], headrest: [0, 0.1, 1] },
            }),
        ],
    },
    {
        // Helios recliner sofa — suede two-seater. Each back is three tall puffs
        // over two wide ones; fat round arm pillows.
        id: 'sofa',
        seats: 2,
        upholstery: 'suede',
        colour: '#83848a',
        base: 'feet',
        control: 'latch',
        width: 1.52,
        seatWidth: 0.56,
        armTop: 0.75,
        pad: { w: 0.31, h: 0.235, l: 0.68, plan: 2.9, profile: 3.6, nose: 0.03, droop: 0.03, pleat: 0.5 },
        seat: { roll: 0.27, seams: [0] },
        board: { seams: [0], puff: 3.2 },
        shell: { w: 0.59, top: 0.55 },
        ring: 1.5,
        back: () => [
            // two wide puffs below…
            ...[-0.142, 0.142].map((x, i) => pillow([0.305, 0.37, 0.23], [x, 0.185, 0], 3.6, 2.5, [lumps(0.003, 0.12, 71 + i)], i === 1 ? { anchors: { lumbar: [0, 0.2, 1] } } : {})),
            // …and three taller ones above, leaning out over them
            ...[-0.19, 0, 0.19].map((x, i) => pillow([0.222, 0.34, 0.275], [x, 0.47, 0.01], 3.2, 2.3, [lumps(0.003, 0.11, 74 + i)], i === 2 ? { anchors: { head: [0, 0.3, 1] } } : {})),
        ],
    },
    {
        // Livo — espresso leather swivel glider. A wide hood of a headrest whose
        // ends hang down like ears, over a three-panel back; a second roll under the seat.  37 × 42 × 39 in.
        id: 'livo',
        seats: 1,
        upholstery: 'leather',
        colour: '#2b1b16',
        base: 'ring',
        control: 'latch',
        width: 0.94,
        seatWidth: 0.56,
        armTop: 0.675,
        pad: {
            w: 0.255, h: 0.13, l: 0.72, plan: 3.8, profile: 3.6, nose: 0.04, droop: 0.045, pleat: 0.8, out: 0.02, flange: true, cross: [0.22, 0.44],
        },
        seat: { roll: 0.235, seams: [-0.1, 0.1] },
        board: { seams: [-0.1, 0.1], puff: 2.3 },
        shell: { w: 0.7, top: 0.58 },
        ring: 1.08,
        back: (leather) => [
            pillow([0.58, 0.5, 0.2], [0, 0.235, 0], 5, 2.6, [...seams([-0.1, 0.1], FRONT, 0.2, leather, 1), lumps(0.003, 0.15, 81)], { anchors: { lumbar: [0.3, -0.2, 1] } }),
            pillow([0.7, 0.3, 0.29], [0, 0.53, 0.01], 3.4, 2.3, [bow(0, 1, -0.07, 2.2), ...seams([-0.115, 0.115], FRONT, 0.1, leather, 1), lumps(0.004, 0.15, 82)], { anchors: { head: [0.25, 0.1, 1] } }),
        ],
    },
    {
        // Amet — black leatherette, heavily overstuffed. Three rows of three
        // tufted puffs up the back and big gathered arm pillows.  92 × 110 × 99 cm.
        id: 'amet',
        seats: 1,
        upholstery: 'leather',
        colour: '#242120',
        base: 'feet',
        control: 'latch',
        width: 0.92,
        seatWidth: 0.55,
        armTop: 0.75,
        pad: { w: 0.295, h: 0.225, l: 0.72, plan: 2.8, profile: 3.6, nose: 0.04, droop: 0.035, pleat: 1.4 },
        seat: { roll: 0.25, seams: [], cross: 0.16 },
        board: { seams: [-0.095, 0.095], puff: 2.5 },
        shell: { w: 0.68, top: 0.62 },
        ring: 1.06,
        xray: true,
        back: (leather) => [
            { w: 0.585, h: 0.25, y: 0.125, d: 0.22, z: 0 },
            { w: 0.6, h: 0.245, y: 0.345, d: 0.235, z: 0.004 },
            { w: 0.63, h: 0.3, y: 0.57, d: 0.29, z: 0.01 },
        ].map((row, r) => pillow([row.w, row.h, row.d], [0, row.y, row.z], 3.6, 2.4, [channel(-row.w / 6, leather, 90 + r * 3), channel(row.w / 6, leather, 91 + r * 3), lumps(0.003, 0.11, 92 + r * 3)], r === 2 ? { anchors: { head: [0.62, 0.2, 1] } } : r === 0 ? { anchors: { lumbar: [0.62, 0.2, 1] } } : {})),
    },
    // the AR section's chair in each of its finishes (see studioChair)
    studioChair({ id: 'object_1', upholstery: 'suede', colour: '#2c2c2e', thread: '#4c4c50' }),
    studioChair({ id: 'object_2', upholstery: 'leather', colour: '#57282c', thread: '#8f5256', cups: true, quilted: true }),
    studioChair({ id: 'object_3', upholstery: 'leather', colour: '#5c4234', thread: '#c7a078', cups: true }),
];
