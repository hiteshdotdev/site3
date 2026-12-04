import { $ } from '../lib/dom.js';
const PLAYER = 'https://www.youtube-nocookie.com/embed/';
const YOUTUBE = /^https:\/\/www\.youtube(-nocookie)?\.com$/;
/**
 * The video gallery (components/Videos.tsx): every film (the featured one and the cards) plays on a loop without sound
 * once the section scrolls into view, and pauses while it is out of view (the featured one has a button to turn the
 * sound on); any film played (the featured one's picture or Watch button, a card) opens in a window, with sound.
 */
export default function videos(host) {
    const modal = $('[data-modal]', host);
    const frame = $('[data-modal-frame]', host);
    const closeButton = $('[data-modal-close]', host);
    const sound = $('[data-sound]', host);
    /** the silent players, the featured film's first */
    const previews = [];
    let featuredPreview = null;
    let muted = true;
    let inView = false;
    /** the button that opened the window, so that focus can go back to it */
    let opener = null;
    // ── the films' silent, looping previews (not for those who ask for less motion or less data) ──
    /** tells a preview's player what to do (YouTube's iframe API, by message) */
    const command = (player, func) => player?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args: [] }), '*');
    const all = (func) => previews.forEach((p) => command(p, func));
    /** a film's preview over its picture ; the picture stays until its player says the film is playing (no black
     *  frame, no paused player when the browser blocks autoplay): it is asked to report its state once loaded */
    const start = (media, i) => {
        const from = media.closest('[data-video]');
        const id = encodeURIComponent(from.dataset['video']);
        const player = document.createElement('iframe');
        player.className = `${media.dataset['preview']}__preview`;
        player.src = `${PLAYER}${id}?autoplay=1&mute=1&loop=1&playlist=${id}&controls=0&disablekb=1&playsinline=1&rel=0&iv_load_policy=3&enablejsapi=1`;
        player.title = from.dataset['title'] + ' (preview)';
        player.tabIndex = -1;
        player.setAttribute('aria-hidden', 'true');
        player.allow = 'autoplay; encrypted-media';
        player.referrerPolicy = 'strict-origin-when-cross-origin';
        const playing = (event) => {
            if (event.source !== player.contentWindow || !YOUTUBE.test(event.origin))
                return;
            let data;
            try {
                data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
            }
            catch {
                return;
            }
            const state = data?.event === 'onStateChange' ? data.info : data?.event === 'infoDelivery' ? data.info?.playerState : undefined;
            if (state !== 1)
                return;
            window.removeEventListener('message', playing);
            player.classList.add('is-ready');
            media.closest('.feature, .film')?.classList.add('is-playing');
            // (it may have loaded while the section was scrolled away or a film was playing in the window)
            if (!inView || !modal.hidden)
                command(player, 'pauseVideo');
        };
        window.addEventListener('message', playing);
        player.addEventListener('load', () => player.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: `ln-films-${i}`, channel: 'widget' }), '*'));
        $('img', media).after(player);
        previews.push(player);
        return player;
    };
    const medias = [...host.querySelectorAll('[data-preview]')];
    const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData === true;
    if (medias.length && !quiet) {
        const io = new IntersectionObserver(([entry]) => {
            inView = entry.isIntersecting;
            if (!inView) {
                all('pauseVideo');
                return;
            }
            if (!previews.length) {
                medias.forEach((media, i) => {
                    const player = start(media, i);
                    if (media.dataset['preview'] === 'feature')
                        featuredPreview = player;
                });
                if (sound && featuredPreview)
                    sound.hidden = false;
            }
            else if (modal.hidden) {
                all('playVideo');
            }
        }, { rootMargin: '200px 0px' });
        io.observe(host);
    }
    sound?.addEventListener('click', () => {
        muted = !muted;
        sound.setAttribute('aria-label', muted ? 'Turn sound on' : 'Turn sound off');
        sound.setAttribute('aria-pressed', String(!muted));
        $('[data-icon="muted"]', sound).toggleAttribute('hidden', !muted);
        $('[data-icon="sound"]', sound).toggleAttribute('hidden', muted);
        command(featuredPreview, muted ? 'mute' : 'unMute');
    });
    // ── the window a film plays in ──
    const close = () => {
        if (modal.hidden)
            return;
        modal.hidden = true;
        frame.replaceChildren();
        if (inView)
            all('playVideo');
        document.body.style.overflow = '';
        opener?.focus();
    };
    const open = (from) => {
        // the featured picture is not focusable: focus goes back to its Watch button
        opener = from.matches('button') ? from : $('.feature__watch', host);
        const player = document.createElement('iframe');
        // (built from our own video ids only)
        player.src = `${PLAYER}${encodeURIComponent(from.dataset['video'])}?autoplay=1&rel=0`;
        player.title = from.dataset['title'];
        player.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
        player.allowFullscreen = true;
        player.referrerPolicy = 'strict-origin-when-cross-origin';
        frame.replaceChildren(player);
        modal.setAttribute('aria-label', from.dataset['title']);
        modal.hidden = false;
        all('pauseVideo');
        document.body.style.overflow = 'hidden';
        // the window's close button takes focus as soon as the window is there
        closeButton.focus();
    };
    host.addEventListener('click', (event) => {
        const from = event.target.closest('[data-video]');
        if (from && !modal.contains(from))
            open(from);
    });
    modal.addEventListener('click', (event) => {
        if (!frame.contains(event.target))
            close();
    });
    document.addEventListener('keydown', (event) => event.key === 'Escape' && close());
}
