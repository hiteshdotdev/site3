import { $$, signal, storage, text } from './dom.js';
import { features } from './features.js';
import { shopApi } from './shop-api.js';
import { toast } from './toast.js';

/**
 * The signed-in customer: the profile and the saved addresses, from the backend (Customer Me, Customer Update
 * Profile, through /api/shop/*). The session itself is an HttpOnly cookie of the server: this module never sees a
 * token. The header, the sign-in popup, My Account and the checkout all read `profile` and `addresses`.
 */

/** sessionStorage: the last answer about the customer, so the header shows the account at once on the next page */
const CACHE_KEY = 'lnAccount';
// (what the website kept before it had a backend: a demo profile and addresses of this device only)
for (const kind of ['local', 'session']) storage.remove(kind, 'lnAuthUser');
storage.remove('local', 'lnAddresses');

/** account types of the backend → the website's words (ROLE_LABELS of validators.js) */
const ROLE_OF = { customer: 'customer', dealer: 'dealer', franchise_partner: 'franchise' };

/** The customer of the backend as the pages show them. */
function toProfile(c) {
    if (!c) return null;
    return {
        id: c.id,
        name: c.name ?? '',
        email: c.email || undefined,
        phone: c.phone || undefined,
        // (YYYY-MM-DD : My Profile's date of birth)
        dob: c.dob || undefined,
        role: ROLE_OF[c.accountType] ?? 'customer',
        since: Date.parse(c.createdAt) || Date.now(),
        // (false for an account made with Google, until it gets a password : My Profile then asks no current one)
        passwordSet: c.passwordSet !== false,
        // (the mobile number was checked with a code : lib/codes.js)
        phoneVerified: c.phoneVerified === true,
        // Trade accounts (PENDING_DECISIONS.md C12a). `tradePct` is the franchise rate in force, and only an
        // approved, active franchise partner has one : the backend decides it (littlenap/Accounts tradeState),
        // and the cart only shows what it is told. `tradeNotice` is the one line to show about the account.
        tradePct: typeof c.business?.ratePct === 'number' && c.business.ratePct > 0 ? c.business.ratePct : null,
        tradeNotice: c.business?.notice ?? '',
        tradeApproval: c.business?.approval ?? '',
        // A dealer's or franchise partner's own business details, filled in from My Profile until the team
        // approves them (team test sheet M-009; littlenap/CustomerAccount businessChange).
        business: c.business
            ? {
                  name: c.business.name ?? '',
                  gstin: c.business.gstin ?? '',
                  approval: c.business.approval ?? 'pending',
                  rejectReason: c.business.rejectReason ?? '',
                  documents: Array.isArray(c.business.documents) ? c.business.documents : [],
              }
            : null,
    };
}

/** The addresses of the backend, the default one marked as the pages expect. */
const toAddresses = (c) => (c?.addresses ?? []).map((a) => ({ ...a, line2: a.line2 ?? '', isDefault: a.id === c.defaultAddressId }));

function readCache() {
    try {
        return JSON.parse(storage.get('session', CACHE_KEY) ?? 'null');
    } catch {
        return null;
    }
}

/** the customer as the backend last answered */
let customer = readCache();
export const profile = signal(toProfile(customer));
export const addresses = signal(toAddresses(customer));
export const firstName = (p = profile.get()) => p?.name.trim().split(/\s+/)[0] || 'Account';
export const initial = (p = profile.get()) => (p?.name.trim()[0] ?? 'L').toUpperCase();

/** Takes what the backend answered about the customer, or null once signed out. */
export function setCustomer(next) {
    customer = next ?? null;
    if (customer) storage.set('session', CACHE_KEY, JSON.stringify(customer));
    else storage.remove('session', CACHE_KEY);
    profile.set(toProfile(customer));
    addresses.set(toAddresses(customer));
}

// The page was written for a visitor who is not signed in: ask the server who this is.
shopApi('me')
    .then((out) => setCustomer(out?.customer ?? null))
    .catch(() => {
        // the server could not say: keep what this tab knew
    });

/** After the sign-in popup signed in (the backend's customer): the header and the pages follow. */
export function signIn(next) {
    setCustomer(next);
    return profile.get();
}

/** Signs out here at once; resolves once the server ended the session (wait for it before leaving the page). */
export function signOut() {
    setCustomer(null);
    return shopApi('logout').catch(() => undefined);
}

/** Saves changes of the account on the backend; on a refusal the page goes back to what was saved, with why. */
async function save(changes) {
    const before = customer;
    try {
        const out = await shopApi('profile', changes);
        setCustomer(out?.customer ?? before);
        return true;
    } catch (error) {
        setCustomer(before);
        toast(error.message);
        if (error.status === 401) setCustomer(null);
        return false;
    }
}

/**
 * A trade account's business details: { name?, gstin?, addDocuments?: [ref], removeDocuments?: [id] }. Resolves once
 * saved; a refusal rejects with the backend's words (the page shows them beside the form).
 */
export async function saveBusiness(changes) {
    const out = await shopApi('profile', { business: changes });
    if (out?.customer) setCustomer(out.customer);
}

/** The product ids of the customer's wishlist, as the backend keeps it ([] signed out). */
export const wishlistIds = () => (Array.isArray(customer?.wishlist) ? customer.wishlist.filter((id) => typeof id === 'string') : []);

/** Keeps the wishlist (product ids) on the backend : quietly, the likes stay in the browser either way. */
export async function saveWishlist(ids) {
    if (!customer) return false;
    try {
        const out = await shopApi('profile', { wishlist: ids });
        setCustomer(out?.customer ?? { ...customer, wishlist: ids });
        return true;
    } catch {
        return false;
    }
}

/**
 * The name and the email. A new mobile number : saved unchecked while phone codes are off ; with them on, it is
 * checked by an SMS code first (lib/codes.js), which saves it.
 */
export function updateProfile(changes) {
    const next = {};
    if (changes.name !== undefined) next.name = changes.name;
    if (changes.email !== undefined) next.email = changes.email ?? '';
    // (the date of birth went nowhere before : website test sheet W-079)
    if (changes.dob !== undefined && (changes.dob ?? '') !== (customer?.dob ?? '')) next.dob = changes.dob ?? '';
    const ten = (v) => String(v ?? '').replace(/\D/g, '').slice(-10);
    if (changes.phone !== undefined && ten(changes.phone) !== ten(customer?.phone)) {
        if (features().codes?.phone) import('./codes.js').then((m) => m.checkPhone(changes.phone)).catch(() => undefined);
        else next.phone = changes.phone ?? '';
    }
    // shown at once, saved behind
    if (customer) profile.set(toProfile({ ...customer, ...next }));
    return save(next);
}

// ── addresses ──

/** The addresses as the backend keeps them: the default one is the account's defaultAddressId. */
function storeAddresses(list) {
    addresses.set(list);
    const clean = list.map(({ isDefault: _default, ...a }) => a);
    return save({ addresses: clean, defaultAddressId: list.find((a) => a.isDefault)?.id ?? clean[0]?.id ?? '' });
}

export function saveAddress(address) {
    const all = addresses.get();
    let list = all.filter((a) => a.id !== address.id);
    // the first one is the default; a new default takes over from the old one
    if (!list.length) address = { ...address, isDefault: true };
    if (address.isDefault) list = list.map((a) => ({ ...a, isDefault: false }));
    const at = all.findIndex((a) => a.id === address.id);
    if (at < 0) list.push(address);
    else list.splice(at, 0, address);
    return storeAddresses(list);
}

export function removeAddress(id) {
    const list = addresses.get().filter((a) => a.id !== id);
    if (list.length && !list.some((a) => a.isDefault)) list[0] = { ...list[0], isDefault: true };
    return storeAddresses(list);
}

export function setDefaultAddress(id) {
    return storeAddresses(addresses.get().map((a) => ({ ...a, isDefault: a.id === id })));
}

/**
 * The parts of the page the server wrote for a visitor who is not signed in : `[data-signed-in]` and
 * `[data-signed-out]` show or hide, `[data-account="name|first-name|initial|contact|email|phone"]` take the profile.
 */
export function bindAccount(root = document) {
    profile.watch((me) => {
        for (const el of $$('[data-signed-in]', root)) el.hidden = !me;
        for (const el of $$('[data-signed-out]', root)) el.hidden = !!me;
        for (const el of $$('[data-account]', root)) {
            const field = el.dataset['account'];
            const value = field === 'first-name' ? firstName(me) : field === 'initial' ? initial(me) : field === 'contact' ? (me?.email ?? me?.phone ?? '') : String(me?.[field ?? ''] ?? '');
            text(el, value);
            // a field that says nothing shows nothing : the trade notice is empty for a retail customer (C12a)
            if (el.hasAttribute('data-account-hide-empty')) el.hidden = !value;
        }
        // the dealer's own pages (My Sales, My Commission) : hidden for everyone else (C12b). The pages themselves
        // show nothing to a non-dealer too, so a guessed address gives nothing away.
        for (const el of $$('[data-dealer-only]', root)) el.hidden = me?.role !== 'dealer';
    });
}
