import { profile, saveWishlist, wishlistIds } from './account.js';
import { track } from './analytics.js';
import { $, $$, signal, storage } from './dom.js';
/**
 * localStorage: the names of the recliners liked on this device. A signed-in customer's likes are also their wishlist
 * on the backend (product ids, Customer Update Profile) : merged both ways on sign-in, kept in step after each heart.
 */
const LIKED_KEY = 'lnLiked';
function load() {
    try {
        const saved = JSON.parse(storage.get('local', LIKED_KEY) ?? '[]');
        return Array.isArray(saved) ? [...new Set(saved.filter((n) => typeof n === 'string'))] : [];
    }
    catch {
        return [];
    }
}
/** The recliners liked with a card's heart, remembered on this device only : the names, in the order they were liked. */
export const liked = signal(load());
storage.remove('local', 'lnLikedDemo');
export const isLiked = (name) => liked.get().includes(name);
export function toggleLike(name) {
    const next = isLiked(name) ? liked.get().filter((n) => n !== name) : [...liked.get(), name];
    if (next.includes(name)) track('wishlist_add', productIds()[name] ?? '');
    liked.set(next);
    storage.set('local', LIKED_KEY, JSON.stringify(next));
    if (profile.get()) queueSave();
}

/** the website's chairs : name → product id (the layout writes them into `[data-ln-products]`) */
function productIds() {
    try {
        return JSON.parse($('[data-ln-products]')?.textContent ?? '{}') ?? {};
    }
    catch {
        return {};
    }
}

let saving = 0;
/** the likes as the backend keeps them, a moment after the last heart (several hearts : one save) */
function queueSave() {
    clearTimeout(saving);
    saving = setTimeout(() => {
        const map = productIds();
        const ids = [...new Set(liked.get().map((n) => map[n]).filter(Boolean))];
        const known = wishlistIds();
        if (ids.length === known.length && ids.every((id) => known.includes(id))) return;
        saveWishlist(ids);
    }, 600);
}

/** Signed in : the wishlist of the backend joins the likes of this device, and the backend gets the likes of both. */
function syncWithProfile() {
    if (!profile.get()) return;
    const map = productIds();
    const nameOf = Object.fromEntries(Object.entries(map).map(([name, id]) => [id, name]));
    const fromServer = wishlistIds().map((id) => nameOf[id]).filter(Boolean);
    const merged = [...new Set([...liked.get(), ...fromServer])];
    if (merged.length !== liked.get().length) {
        liked.set(merged);
        storage.set('local', LIKED_KEY, JSON.stringify(merged));
    }
    queueSave();
}
profile.watch((me) => me && syncWithProfile());
if (profile.get()) syncWithProfile();
/**
 * The hearts of the cards (`<button class="like" data-like="<name>">`, see components/Like.tsx), wherever they are,
 * and the liked count of the header.
 */
export function bindLikes() {
    document.addEventListener('click', (event) => {
        const button = event.target?.closest('[data-like]');
        if (!button)
            return;
        event.preventDefault();
        toggleLike(button.dataset['like']);
    });
    liked.watch(() => paintLikes());
}
/** Gives every heart of `root` its state : after the page loads, and after a script adds cards. */
export function paintLikes(root = document) {
    for (const button of $$('[data-like]', root)) {
        const name = button.dataset['like'];
        const on = isLiked(name);
        button.classList.toggle('is-liked', on);
        button.setAttribute('aria-pressed', String(on));
        button.setAttribute('aria-label', on ? `Remove ${name} from your likes` : `Like ${name}`);
    }
    const count = liked.get().length;
    for (const badge of $$('[data-liked-count]', root)) {
        badge.hidden = !count;
        badge.textContent = String(count);
    }
    for (const link of $$('[data-wishlist-link]', root))
        link.setAttribute('aria-label', 'Wishlist' + (count ? `, ${count} saved` : ''));
}
