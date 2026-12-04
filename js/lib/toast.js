const ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9" /><path d="m8 12.5 2.7 2.7L16 9.8" /></svg>';
let timer = 0;
/** A short message at the foot of the screen — "Signed in", "Address saved"… — that goes away by itself. */
export function toast(message) {
    const box = document.querySelector('[data-toast]');
    if (!box)
        return;
    clearTimeout(timer);
    box.innerHTML = ICON;
    box.append(document.createTextNode(' ' + message));
    box.classList.add('is-on');
    timer = window.setTimeout(() => {
        box.classList.remove('is-on');
        box.replaceChildren();
    }, 2800);
}
