import { file } from './dom.js';

/** the viewer library: a copy in public/, so it needs no CDN */
const VIEWER_SCRIPT = 'assets/vendor/model-viewer.min.js';

let loading = null;

/**
 * Fetches Google's <model-viewer> (https://modelviewer.dev) once, for every part of the page that shows a 3D chair —
 * the AR section and the sign-in popup.
 */
export function loadModelViewer() {
    if (customElements.get('model-viewer')) return Promise.resolve();
    loading ??= new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.type = 'module';
        script.src = file(VIEWER_SCRIPT);
        script.onload = () => resolve();
        script.onerror = () => {
            script.remove();
            reject(new Error('model-viewer did not load'));
        };
        document.head.append(script);
    })
        .then(() => customElements.whenDefined('model-viewer'))
        .catch((error) => {
            // (a later call may try again)
            loading = null;
            throw error;
        });
    return loading;
}
