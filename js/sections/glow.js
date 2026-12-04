import { glowBorder } from '../lib/dom.js';
/**
 * A card with the glowing border of the Contact us top cards (`[data-glow]`, About us : the milestones, the reach
 * cards) : a light on the border follows the mouse (--mx, --my), `.is-glowing` shows it (inner.css draws it).
 */
export default function glow(card) {
    glowBorder([card]);
}
