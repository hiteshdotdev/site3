import { $, $$ } from '../lib/dom.js';
import { dark } from '../lib/theme.js';

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** the scene of each film : its own module (with three.js), fetched only when the film nears the viewport */
const SCENES = {
    hero: () => import('../scenes/hero/hero-scene.js').then((m) => m.HeroScene),
    cinema: () => import('../scenes/cinema/cinema-scene.js').then((m) => m.CinemaScene),
};

/**
 * Player for a real-time 3D "film" (components/Film.tsx): the canvas, the chapter copy, the hotspot labels and the
 * timeline. The 3D scene is only loaded once the film is near the viewport — so three.js and the scene code stay out
 * of the first page load. Without WebGL it shows the photograph instead.
 *
 * The hero adds two things : the dark theme turns the living room's lights out (a spotlight finds the chair), and a
 * sofa chapter's swatches pick the fabric.
 */
export default function film(host) {
    const name = host.dataset['film'];
    const canvas = $('.film__canvas', host);
    const bar = $('.film__bar', host);
    const timecode = $('[data-timecode]', host);
    const playButton = $('[data-film-play]', host);
    const slides = $$('[data-slide]', host);
    const segments = $$('[data-goto]', host);
    /** the chapters' ids, for `data-chapter` (the styles key some chapters off it) */
    const chapterIds = JSON.parse(document.getElementById('film-data-' + name).textContent).chapters.map((c) => c.id);

    let stage;
    let shownSecond = -1;
    let chapter = 0;

    // ── what the page shows of the film's state ──

    const setChapter = (index) => {
        chapter = index;
        host.dataset['chapter'] = chapterIds[index];
        slides.forEach((slide, i) => {
            slide.classList.toggle('is-active', i === index);
            if (i === index) slide.removeAttribute('aria-hidden');
            else slide.setAttribute('aria-hidden', 'true');
            slide.inert = i !== index;
        });
        segments.forEach((seg, i) => {
            seg.classList.toggle('is-active', i === index);
            seg.classList.toggle('is-done', i < index);
            if (i === index) seg.setAttribute('aria-current', 'step');
            else seg.removeAttribute('aria-current');
        });
    };
    const setPlaying = (playing) => {
        host.classList.toggle('is-paused', !playing);
        playButton.setAttribute('aria-label', playing ? 'Pause the tour' : 'Play the tour');
        $('[data-icon="pause"]', playButton).toggleAttribute('hidden', !playing);
        $('[data-icon="play"]', playButton).toggleAttribute('hidden', playing);
    };
    const playing = () => !host.classList.contains('is-paused');

    /** Runs every frame, so it writes straight to the DOM. */
    const onProgress = (progress, elapsed) => {
        bar.style.setProperty('--progress', progress.toFixed(4));
        const second = Math.floor(elapsed);
        if (second !== shownSecond) {
            shownSecond = second;
            timecode.textContent = clock(elapsed);
        }
    };

    // ── the hero's own : the fabric swatches ──

    const onStageEvent = (event, value) => {
        if (event !== 'colour') return;
        $$('.swatch[data-colour]', host).forEach((swatch, i) => {
            swatch.classList.toggle('is-active', i === value);
            swatch.setAttribute('aria-pressed', String(i === value));
        });
    };

    // ── the controls ──

    playButton.addEventListener('click', () => {
        const next = !playing();
        setPlaying(next);
        stage?.setPlaying(next);
    });
    segments.forEach((seg, i) => seg.addEventListener('click', () => stage?.goTo(i)));
    host.addEventListener('click', (event) => {
        const swatch = event.target.closest('.swatch[data-colour]');
        if (swatch) stage?.receive('colour', Number(swatch.dataset['colour']));
    });

    async function boot() {
        const spots = new Map();
        for (const el of $$('[data-spot]', host)) spots.set(el.dataset['spot'], el);

        try {
            const Stage = await SCENES[name]();
            stage = new Stage({
                canvas,
                host,
                spots,
                onChapter: setChapter,
                onProgress,
                onPlaying: setPlaying,
                emit: onStageEvent,
            });
            await stage.ready;
        } catch (err) {
            console.warn(`3D ${name} film unavailable, showing the still image instead.`, err);
            host.classList.add('is-fallback');
            return;
        }

        // `?hero=2:0.6` holds the hero film's chapter 3 at 60% — handy for posters and screenshots
        const frame = new URLSearchParams(location.search).get(name);
        if (frame) {
            const [c, p] = frame.split(':').map(Number);
            stage.freeze(c || 0, p || 0);
            setPlaying(false);
        } else if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
            // respect the setting: open on a still (the end of the opening move); the visitor can press play
            stage.freeze(0, 0.9);
            setPlaying(false);
        }

        host.classList.add('is-ready');

        // dark theme: the living room's lights go out and a spotlight finds the chair
        if (name === 'hero') dark.watch((on) => stage.receive('theme', on ? 1 : 0));

        // only burn GPU while the film is actually on screen
        const visible = new IntersectionObserver(([entry]) => (entry.isIntersecting ? stage.start() : stage.stop()), { threshold: 0.05 });
        visible.observe(host);
    }

    // build the scene only when the film is about to scroll into view
    const near = new IntersectionObserver(
        (entries) => {
            if (!entries.some((e) => e.isIntersecting)) return;
            near.disconnect();
            void boot();
        },
        { rootMargin: '700px 0px' },
    );
    near.observe(host);
    setChapter(chapter);
}
