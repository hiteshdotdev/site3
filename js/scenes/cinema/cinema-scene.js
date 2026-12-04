import * as THREE from '../../vendor/three.module.min.js';
import { FilmStage } from '../film/film-stage.js';
import { clamp01, easeInOut, lerp } from '../film/math.js';
import { buildAuditorium } from './auditorium.js';
import { CINEMA_CHAPTERS } from './chapters.js';
import { HERO_SEATS, Seating } from './seating.js';
/** how bright the house lights are in each chapter: [ambient, overhead wash] */
const HOUSE = {
    intro: [0.26, 120],
    recline: [0.3, 150],
    backrest: [0.34, 170],
    table: [0.34, 170],
    layout: [0.9, 220], // lights up, so the floor plan reads clearly
    screen: [0.1, 16], // lights down, film on
};
/**
 * "Ultimate Cinema Seating": a tour of a multiplex hall. The camera opens on
 * the tiered rows, moves in on the front row as it reclines, shows the
 * backrest and the swivel tables, cranes up to a plan view, then cuts to the
 * back row looking at the screen.
 */
export class CinemaScene extends FilmStage {
    constructor(o) {
        super(o, {
            chapters: CINEMA_CHAPTERS,
            background: 0x050607,
            fog: { near: 18, far: 52 },
            exposure: 1.0,
            shadows: false,
            envIntensity: 0.22,
            cameraFar: 90,
            spanV: 1.2,
            phiRange: [0.1, 1.55],
            parallax: 0.035,
            layouts: {
                // copy on the left, picture weighted to the right
                wide: { fov: 38, shiftX: 0.15, shiftY: 0, fracW: 0.56, fracH: 0.62 },
                // picture on top, copy underneath
                tall: { fov: 44, shiftX: 0, shiftY: 0.12, fracW: 0.8, fracH: 0.5 },
                phone: { fov: 50, shiftX: 0, shiftY: 0.15, fracW: 1, fracH: 0.5 },
            },
        });
        this.movie = new THREE.Color();
        this.warm = new THREE.Color('#ffb070');
        this.cool = new THREE.Color('#86aaff');
        this.white = new THREE.Color('#fff4e2');
        this.clock = 0;
        this.logo = 0;
        const keep = (thing) => {
            this.disposables.push(thing);
            return thing;
        };
        this.room = buildAuditorium(this.scene, keep);
        this.seating = new Seating(this.scene, keep);
        this.begin();
    }
    anchor(name) {
        return this.seating.anchors[name];
    }
    animate({ chapter, p, dt, snap, follow }) {
        const { recline, tray } = this.seating;
        // ── the front row ──
        for (let k = 0; k < HERO_SEATS; k++) {
            let reclineGoal = 0;
            let trayGoal = 0;
            switch (chapter.id) {
                case 'recline':
                    // a wave along the row, starting with the seat nearest the camera
                    reclineGoal = easeInOut(clamp01((p - 0.14 - (HERO_SEATS - 1 - k) * 0.07) / 0.3));
                    break;
                case 'backrest':
                    reclineGoal = 1;
                    break;
                case 'table': {
                    reclineGoal = 0.45;
                    // tables swing in over the lap, hold, then swing clear again
                    const out = easeInOut(clamp01((p - 0.16 - Math.abs(k - 2.5) * 0.05) / 0.26));
                    trayGoal = out * (1 - easeInOut(clamp01((p - 0.82) / 0.14)));
                    break;
                }
            }
            recline[k] = lerp(recline[k], reclineGoal, follow(chapter.id === 'recline' ? 8 : 2.6));
            tray[k] = lerp(tray[k], trayGoal, follow(8));
        }
        this.seating.update();
        // ── house lights ──
        const [ambient, wash] = HOUSE[chapter.id] ?? HOUSE['intro'];
        this.room.house.intensity = lerp(this.room.house.intensity, ambient, follow(2));
        this.room.key.intensity = lerp(this.room.key.intensity, wash, follow(2));
        // ── the screen, and the light it throws back on the audience ──
        if (!snap)
            this.clock += dt;
        this.logo = lerp(this.logo, chapter.id === 'screen' ? 1 : 0, follow(1.6));
        const uniforms = this.room.screen.uniforms;
        uniforms['uTime'].value = this.clock;
        uniforms['uLogo'].value = this.logo;
        // a tall, narrow frame only sees the middle of the screen
        uniforms['uLogoScale'].value = this.stacked ? 0.42 : 0.58;
        this.movie.copy(this.warm).lerp(this.cool, 0.5 + 0.5 * Math.sin(this.clock * 0.55)).lerp(this.white, this.logo);
        this.room.screenLight.color.copy(this.movie);
        this.room.screenLight.intensity = (210 + 45 * Math.sin(this.clock * 1.7)) * (chapter.id === 'layout' ? 0.5 : 1);
        // projector beam: flickers a little; off for the plan view, where it would hang over the seats
        const beamGoal = chapter.id === 'layout' ? 0 : 0.034 + 0.01 * Math.sin(this.clock * 9);
        this.room.beam.opacity = lerp(this.room.beam.opacity, beamGoal, follow(4));
    }
}
