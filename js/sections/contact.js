import { $$, glowBorder } from '../lib/dom.js';
import { toast } from '../lib/toast.js';
/**
 * Contact Us (pages/contact-us.tsx) :
 * - the copy buttons. A phone link does nothing on most computers, so each number (and the head office's address) can
 *   be copied. `data-copy` is the text, `data-copy-done` what the toast says.
 * - the glowing border of the top cards and the self-help cards : the light follows the mouse (--mx, --my),
 *   `.is-glowing` shows it (inner.css).
 */
export default function contact(host) {
    for (const button of $$('[data-copy]', host)) {
        button.addEventListener('click', async () => {
            const value = button.dataset.copy ?? '';
            try {
                await navigator.clipboard.writeText(value);
                toast(button.dataset.copyDone ?? `${value} copied`);
                button.classList.add('is-copied');
                setTimeout(() => button.classList.remove('is-copied'), 1600);
            }
            catch {
                toast('Could not copy — please note it down');
            }
        });
    }
    glowBorder($$('.way, .shortcut', host));
}
