/**
 * The data of a film, as the page wrote it (components/Film.tsx : `<script type="application/json" id="film-data-<name>">`)
 * : the chapters live once, in lib/film/ of the website, for the server and for the scenes.
 */
export function filmData(name) {
    const el = document.getElementById('film-data-' + name);
    if (!el) throw new Error(`The page has no data for the film "${name}"`);
    return JSON.parse(el.textContent);
}
