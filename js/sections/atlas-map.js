import { bindAtlas } from '../lib/atlas.js';
import { $$ } from '../lib/dom.js';

/**
 * The showrooms on the map of India outside the Store page (About us : components/ShowroomAtlas.tsx), as the Store
 * shows them : a pin and its line light up together, the name of the pin pointed at over it. A pin or a line opens
 * its card on the Store page (their links).
 */
export default function atlasMap(host) {
    const names = new Map($$('[data-spot]', host).map((el) => [el.dataset['spot'], el.dataset['name'] ?? '']));
    bindAtlas(host, { nameOf: (id) => names.get(id) ?? '' });
}
