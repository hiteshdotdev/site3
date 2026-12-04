import { $, $$ } from '../lib/dom.js';
import { toast } from '../lib/toast.js';
/**
 * Share on Social Media (pages/blogs/[slug].tsx) : the networks are plain links ; the last button opens the phone's
 * share sheet when there is one, else copies the post's address. The page writes the post's production address ; the
 * links share the one it is read at (the staging website's on staging), never another website's.
 */
export default function share(box) {
    const written = box.dataset['sharePost'] || '';
    const url = location.origin + location.pathname;
    if (written && written !== url) {
        for (const a of $$('a.share__btn', box)) {
            const href = a.getAttribute('href') ?? '';
            a.setAttribute('href', href.split(encodeURIComponent(written)).join(encodeURIComponent(url)));
        }
    }
    const title = box.dataset['shareTitle'] || document.title;
    $('[data-share-native]', box)?.addEventListener('click', async () => {
        if (navigator.share) {
            try {
                await navigator.share({ title, url });
                return;
            }
            catch (error) {
                // (closed by the person : nothing to do ; any other failure : copy instead)
                if (error?.name === 'AbortError')
                    return;
            }
        }
        try {
            await navigator.clipboard.writeText(url);
            toast('Link copied');
        }
        catch {
            toast('Could not copy the link');
        }
    });
}
