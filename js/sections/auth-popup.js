import { profile, initial, signIn, signOut } from '../lib/account.js';
import { shopApi } from '../lib/shop-api.js';
import { $, file, link } from '../lib/dom.js';
import { appleStartUrl, features, googleStartUrl } from '../lib/features.js';
import { loadModelViewer } from '../lib/model-viewer.js';
import { closePopup, open } from '../lib/popups.js';
import { toast } from '../lib/toast.js';
import { TRUCK } from '../lib/truck.js';
import { ROLE_LABELS, digits, emailError, emailOrPhoneError, nameError, passwordError, phoneError } from '../lib/validators.js';
import { classes, clearError, html, on, patch, raw } from '../lib/view.js';

/**
 * What the sign-in has no server for yet: codes by SMS or email (account activation, forgotten passwords). Google
 * and Apple go through the website's own start pages once Site Features has each on (`google`, `apple`); while one is
 * off, its button shows the "coming soon" note. Login and Create Account use the backend (Customer Login / Register, through /api/shop/*).
 */
const DEMO = {
    resendSeconds: 30,
};
/** the website's account types → the backend's (Customer Register) */
const ACCOUNT_TYPE = { customer: 'customer', dealer: 'dealer', franchise: 'franchise_partner' };

const CODE_LENGTH = 4;
/** the one-time password that activates a new account */
const OTP_LENGTH = 6;
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([type=hidden]), [tabindex]:not([tabindex="-1"])';

/** Icons: path data for 24×24 stroke icons. */
const ICON = {
    password:
        'M5 7.5v5M2.8 8.75l4.4 2.5M2.8 11.25l4.4-2.5M12 7.5v5M9.8 8.75l4.4 2.5M9.8 11.25l4.4-2.5M19 7.5v5M16.8 8.75l4.4 2.5M16.8 11.25l4.4-2.5M2.5 17.5h19',
    mail: 'M4.5 5h15A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-11A1.5 1.5 0 0 1 4.5 5ZM3.5 6.5 12 13l8.5-6.5',
    lock: 'M6.5 11h11a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-7A1.5 1.5 0 0 1 6.5 11ZM8 11V8a4 4 0 0 1 8 0v3',
    person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM5 20a7 7 0 0 1 14 0',
    badge:
        'M5.5 6h13A1.5 1.5 0 0 1 20 7.5v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6ZM9.5 6V4h5v2M9.5 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM6.5 17a3 3 0 0 1 6 0M14.5 11h3M14.5 14h3',
    store: 'M3.5 9 5 4h14l1.5 5M4.5 9v11h15V9M3.5 9h17M9.5 20v-6h5v6',
    partner: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20a6.5 6.5 0 0 1 13 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14a6.5 6.5 0 0 1 3.5 6',
    admin: 'M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6zM9 12l2 2 4-4',
};

/** the ways to log in */
const METHODS = [{ id: 'password', label: 'Password', icon: ICON.password, button: 'Login' }];

const ROLES = [
    { id: 'customer', label: 'Customer', icon: ICON.person, description: 'Buy recliners for your home' },
    { id: 'dealer', label: 'Dealer', icon: ICON.store, description: 'Sell Little Nap through your business' },
    { id: 'franchise', label: 'Franchise Partner', icon: ICON.partner, description: 'Run a Little Nap franchise store' },
    // (admin accounts are never made here: they are added in the admin panel)
];

/** a 24×24 stroke icon of one path, as the popup's fields draw it */
const svg = (d, width = '1.7', size = 20) =>
    raw(
        `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${d}" /></svg>`,
    );

/**
 * Login and Sign Up in one centre popup (components/AuthPopup.tsx). Each side has its own pane, both always drawn, so
 * that switching side can slide one form out while the other slides in. It is the front end only (see DEMO): wire
 * `submit`, `sendCode`, `checkCode` and `changePassword` to the real service before this is a login.
 */
export default function authPopup(host) {
    // (the page gives paths of public/ : their addresses, with the base path of the website)
    const given = JSON.parse(host.dataset['auth']);
    const chairs = given.chairs.map((c) => ({ ...c, image: file(c.image), model: file(c.model) }));
    // Settings → Business profile's phone (components/AuthPopup.tsx)
    const phone = given.phone || '+91 88828 00600';
    const card = $('.auth', host);
    const PANES = { login: $('[data-pane="login"]', host), signup: $('[data-pane="signup"]', host) };
    const INFOS = { login: $('[data-info="login"]', host), signup: $('[data-info="signup"]', host) };
    const noticeBox = $('[data-auth-notice]', host);
    const stage = $('.stage', host);
    const viewerEl = $('model-viewer', host);
    const poster = $('.stage__poster', host);
    const picks = $('.showcase__picks', host);

    /** the visitor asked for less motion: no turning, no handing over */
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // (sign in with a code by SMS, when the backend allows it: Settings → Sign-in methods and an SMS provider)
    const CODE_METHOD = { id: 'code', label: 'Code', icon: ICON.password, button: 'Send code' };
    // (Settings → Sign-in methods, through Site Features : Email and password, and the code to the phone ; one at least)
    const passwordOn = () => features().password !== false;
    const codeSignInOn = () => !!features().codes?.signin;
    const shown = [...(passwordOn() ? METHODS : []), ...(codeSignInOn() ? [CODE_METHOD] : [])];
    const methods = shown.length ? shown : METHODS;
    /** Sign Up asks for the email unless the phone can sign in by a code */
    const emailNeeded = () => passwordOn() || !codeSignInOn();
    /** what a code to reset the password can go to (Settings → Integrations : email, SMS) */
    const resetBy = () => ({ email: !!features().codes?.email, phone: !!features().codes?.phone });
    /** codes by email or SMS are on (pages/api/shop/[action].ts → Customer Request Code) */
    const codesOn = () => !!(features().codes?.email || features().codes?.phone);
    /** the length of the codes: the backend's (Settings → Sign-in methods), else this page's */
    const codeLength = () => (codesOn() ? Number(s.codeLength) || Number(features().codes?.length) || 6 : CODE_LENGTH);

    const s = {
        mode: 'login',
        method: methods[0].id,
        view: 'form',
        // what is typed (shared by Login and Sign Up, as in the app)
        name: '',
        id: '',
        // Sign Up's mobile number (its own field : the email is how the account signs in)
        phone: '',
        password: '',
        remember: true,
        passwordShown: false,
        role: null,
        roleOpen: false,
        roleActive: 0,
        // forgot password → code → new password
        forgotId: '',
        sentTo: '',
        code: '',
        newPassword: '',
        confirm: '',
        resendIn: 0,
        // activating a new account
        otp: '',
        errors: {},
        busy: false,
        /** the "coming soon" note for Google or Apple */
        notice: null,
        // the stage
        chairIndex: 0,
        modelReady: false,
    };
    let timer = 0;
    let viewer = null;
    let stageStarted = false;
    let aims = 0;
    let noticeOpener = null;

    const isOpen = () => open.get() === 'auth';
    /** the side on show: activating a new account is Sign Up's last step, the rest of the views are Login's */
    const sideOf = () => (s.view === 'form' ? s.mode : s.view === 'activate' ? 'signup' : 'login');
    const viaEmail = () => s.id.includes('@');
    const resendTime = () => `0:${String(s.resendIn).padStart(2, '0')}`;
    const cycling = () => isOpen() && s.modelReady && !calm && sideOf() === 'login';
    const focusSoon = (selector) => setTimeout(() => host.querySelector(selector)?.focus(), 40);

    // ── the views ──

    const err = (field) => html`<p class="err" role="alert">${s.errors[field] ?? ''}</p>`;
    const eye = () =>
        html`<button type="button" class="eye" aria-label="${s.passwordShown ? 'Hide password' : 'Show password'}" aria-pressed="${String(s.passwordShown)}" data-act="eye">
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true" focusable="false">
                <path d="M1.5 10S4.6 4.5 10 4.5 18.5 10 18.5 10 15.4 15.5 10 15.5 1.5 10 1.5 10z" />
                <circle cx="10" cy="10" r="2.6" />
                ${s.passwordShown ? raw('<path d="M3 17 17 3" />') : ''}
            </svg>
        </button>`;
    /**
     * A field as the card draws it: a line to type on with its icon at the start, its label in it that rises when
     * the field is in use or filled, and the eye of a password at the end. The input takes `placeholder=" "`: an
     * empty one shows it, which is what puts the label back down.
     */
    const field = (name, label, iconD, input, extra = '') =>
        html`<div class="${classes('field', s.errors[name] && 'has-error')}">
            <div class="input">${input} ${label} ${svg(iconD)} ${extra}</div>
            ${err(name)}
        </div>`;
    const pwType = () => (s.passwordShown ? 'text' : 'password');
    /** the first control of the side on show: where focus goes when the popup opens */
    const first = (active) => on('data-popup-focus', active);

    const social = () =>
        html`<div class="or">Or continue with</div>
            <div class="social">
                <button type="button" class="sbtn" aria-label="Continue with Google" data-social="Google">
                    <span class="sbtn__mark">
                        <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
                            <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
                            <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.81.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z" />
                            <path fill="#FBBC05" d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33z" />
                            <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.46.89 11.42 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
                        </svg>
                    </span>
                    Google
                </button>
                <button type="button" class="sbtn" aria-label="Continue with Apple" data-social="Apple">
                    <span class="sbtn__mark">
                        <svg width="14" height="17" viewBox="0 0 16 19" aria-hidden="true" focusable="false">
                            <path fill="#000" d="M13.2 10.05c-.02-2.06 1.68-3.05 1.76-3.1-.96-1.4-2.45-1.6-2.98-1.62-1.27-.13-2.48.75-3.12.75-.64 0-1.63-.73-2.68-.71-1.38.02-2.65.8-3.36 2.04-1.43 2.48-.37 6.15 1.03 8.16.68.98 1.5 2.09 2.57 2.05 1.03-.04 1.42-.67 2.67-.67 1.25 0 1.6.67 2.69.65 1.11-.02 1.81-1 2.49-1.99.78-1.14 1.1-2.24 1.12-2.3-.02-.01-2.15-.83-2.19-3.26zM11.2 3.6c.56-.69.94-1.63.84-2.6-.81.04-1.8.54-2.38 1.22-.52.6-.98 1.57-.86 2.5.9.07 1.83-.46 2.4-1.12z" />
                        </svg>
                    </span>
                    Apple
                </button>
            </div>`;

    /** Login: the way to log in (on a phone), its fields and one button named after it */
    function loginForm(active) {
        const method = methods.find((m) => m.id === s.method) ?? methods[0];
        const ways =
            methods.length > 1
                ? html`<div class="ways" role="tablist" aria-label="Login method">
                      ${methods.map(
                          (m) => html`<button type="button" class="way" role="tab" aria-selected="${String(s.method === m.id)}" data-method="${m.id}">
                              <span class="way__disc">${svg(m.icon, '1.8', 24)}</span>
                              <span class="way__label">${m.label}</span>
                          </button>`,
                      )}
                  </div>`
                : '';
        // (each field is an item of the pane of its own, so that each slides on its own turn)
        const body =
            s.method === 'code'
                ? html`${field(
                      'id',
                      html`<label for="auth-login-id">Mobile number</label>`,
                      ICON.badge,
                      html`<input id="auth-login-id" type="tel" autocomplete="tel" inputmode="tel" placeholder=" " value="${s.id}" data-field="id" data-enter="submit" ${first(active)} />`,
                  )}
                  <p class="card__text">We’ll send a code by SMS to sign you in.</p>`
                : html`${field(
                      'id',
                      html`<label for="auth-login-id">Email</label>`,
                      ICON.mail,
                      html`<input id="auth-login-id" type="email" autocomplete="username" placeholder=" " value="${s.id}" data-field="id" data-enter="submit" ${first(active)} />`,
                  )}
                  ${field(
                      'password',
                      html`<label for="auth-login-password">Password</label>`,
                      ICON.lock,
                      html`<input id="auth-login-password" type="${pwType()}" autocomplete="current-password" placeholder=" " value="${s.password}" data-field="password" data-enter="submit" />`,
                      eye(),
                  )}
                  <div class="row">
                      <label class="check"><input type="checkbox" ${on('checked', s.remember)} data-act="remember" /> Remember me</label>
                      <button type="button" class="link" data-act="forgot-id">Forgot password?</button>
                  </div>`;
        return html`<h3 class="pane__title">Login</h3>
            ${ways} ${body}
            <button type="button" class="submit truck-btn" aria-busy="${String(s.busy)}" ${s.busy ? raw('aria-label="Logging in…"') : ''} data-act="submit">
                <span class="truck-btn__label">${TRUCK}<span class="truck-btn__text">${method.button}</span></span>
            </button>
            ${social()}
            <p class="alt">Don’t have an account? <button type="button" data-mode="signup">Sign Up</button></p>`;
    }

    /** Sign Up: who for, the name, the email or phone and a password */
    function signupForm(active) {
        const roleEntry = ROLES.find((r) => r.id === s.role) ?? null;
        return html`<h3 class="pane__title">Sign Up</h3>
            <div class="${classes('field', s.errors.role && 'has-error')}">
                <div class="${classes('select', roleEntry && 'is-filled')}" data-select>
                    <button
                        type="button"
                        id="auth-role"
                        class="select__btn"
                        aria-haspopup="listbox"
                        aria-controls="auth-roles"
                        aria-labelledby="auth-role-label auth-role"
                        aria-expanded="${String(s.roleOpen)}"
                        ${s.roleOpen ? html`aria-activedescendant="${'auth-role-' + ROLES[s.roleActive].id}"` : ''}
                        data-act="roles"
                        ${first(active)}
                    >
                        ${svg(roleEntry?.icon ?? ICON.badge)}
                        <span class="select__value">${roleEntry?.label ?? ''}</span>
                        <svg class="select__caret" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m4 6 4 4 4-4" /></svg>
                    </button>
                    <span class="select__label" id="auth-role-label">Sign up as <b>*</b></span>
                    <ul class="select__list" id="auth-roles" role="listbox" aria-labelledby="auth-role-label" ${on('hidden', !s.roleOpen)}>
                        ${ROLES.map(
                            (r, i) => html`<li class="${classes('select__opt', s.roleActive === i && 'is-active')}" role="option" id="${'auth-role-' + r.id}" aria-selected="${String(s.role === r.id)}" data-role="${r.id}" data-role-index="${i}">
                                ${svg(r.icon)}
                                <span><strong>${r.label}</strong> <small>${r.description}</small></span>
                            </li>`,
                        )}
                    </ul>
                </div>
                ${err('role')}
            </div>
            ${field(
                'name',
                html`<label for="auth-name">Full name <b>*</b></label>`,
                ICON.person,
                html`<input id="auth-name" type="text" autocomplete="name" autocapitalize="words" placeholder=" " value="${s.name}" data-field="name" data-enter="submit" />`,
            )}
            ${field(
                'id',
                html`<label for="auth-signup-id">Email ${emailNeeded() ? html`<b>*</b>` : ''}</label>`,
                ICON.mail,
                html`<input id="auth-signup-id" type="email" autocomplete="email" placeholder=" " value="${s.id}" data-field="id" data-enter="submit" />`,
            )}
            ${field(
                'phone',
                html`<label for="auth-signup-phone">Mobile number ${emailNeeded() ? '' : html`<b>*</b>`}</label>`,
                ICON.badge,
                html`<input id="auth-signup-phone" type="tel" autocomplete="tel" inputmode="tel" placeholder=" " value="${s.phone}" data-field="phone" data-enter="submit" />`,
            )}
            ${field(
                'password',
                html`<label for="auth-signup-password">Password <b>*</b></label>`,
                ICON.lock,
                html`<input id="auth-signup-password" type="${pwType()}" autocomplete="new-password" placeholder=" " value="${s.password}" data-field="password" data-enter="submit" />`,
                eye(),
            )}
            <p class="terms">
                By continuing, you agree to our <a href="${link('/term-use')}" target="_blank" rel="noopener">Terms of Use</a> and
                <a href="${link('/privacy-policy')}" target="_blank" rel="noopener">Privacy Policy</a>.
            </p>
            <button type="button" class="submit" aria-busy="${String(s.busy)}" data-act="submit"><span>${s.busy ? 'Sending OTP…' : 'Create Account'}</span></button>
            ${social()}
            <p class="alt">Already have an account? <button type="button" data-mode="login">Login</button></p>`;
    }

    function activateView() {
        const email = viaEmail();
        return html`<div class="activate">
                <span class="activate__icon" aria-hidden="true">
                    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false">
                        ${email
                            ? raw(`<path d="${ICON.mail}" /><path d="M16.5 17.5l1.6 1.6 3-3.2" />`)
                            : raw('<rect x="6.5" y="2.5" width="11" height="19" rx="2.4" /><path d="M10.5 18.5h3" /><path d="M9.5 11l2 2 3.5-3.6" />')}
                    </svg>
                </span>
                <h3 class="auth__title">Verify Your ${email ? 'Email' : 'Phone'}</h3>
                <p class="auth__lede">Enter the ${OTP_LENGTH}-digit OTP sent to your ${email ? 'email' : 'phone'} to activate your account.</p>
                <span class="activate__to">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
                        ${email ? raw(`<path d="${ICON.mail}" />`) : raw('<rect x="6.5" y="2.5" width="11" height="19" rx="2.4" /><path d="M10.5 18.5h3" />')}
                    </svg>
                    ${s.id.trim()}
                </span>
            </div>
            <div class="${classes('field', s.errors.otp && 'has-error')}">
                <label class="field__label" for="auth-otp">One-Time Password</label>
                <input id="auth-otp" class="otp-input" type="text" inputmode="numeric" autocomplete="one-time-code" placeholder="000000" maxlength="${OTP_LENGTH}" value="${s.otp}" data-digits="otp" data-enter="activate" />
                <p class="err err--icon" role="alert">
                    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="10" fill="currentColor" /><path d="M12 7v6M12 16.5v.5" stroke="#fff" stroke-width="2.4" stroke-linecap="round" /></svg>
                    ${s.errors.otp ?? ''}
                </p>
            </div>
            <button type="button" class="submit submit--icon" aria-busy="${String(s.busy)}" data-act="activate"><span>${svg(ICON.admin, '2', 17)} ${s.busy ? 'Verifying…' : 'Verify & Activate Account'}</span></button>
            <button type="button" class="ghost ghost--icon" ${on('disabled', s.resendIn > 0)} data-act="resend-otp">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v4.5h-4.5" /></svg>
                ${s.resendIn > 0 ? 'Resend OTP in ' + resendTime() : 'Resend OTP'}
            </button>
            <p class="alt">Wrong ${email ? 'email' : 'number'}? <button type="button" data-act="back-signup">Go back</button></p>`;
    }

    /** what the reset code goes to, as the backend can send it : the email, the mobile number, or either */
    const resetWhat = () => (resetBy().phone && !resetBy().email ? 'mobile number' : resetBy().phone ? 'email or phone number' : 'email');

    const forgotView = () =>
        html`<button type="button" class="back" data-act="back-login">← Back</button>
            <h3 class="auth__title">Forgot Password</h3>
            <p class="auth__lede">Enter your ${resetWhat()} and we'll send a code.</p>
            ${field(
                'forgotId',
                html`<label for="auth-forgotId">${resetWhat().replace(/^./, (c) => c.toUpperCase())}</label>`,
                ICON.mail,
                html`<input id="auth-forgotId" type="email" autocomplete="username" placeholder=" " value="${s.forgotId}" data-field="forgotId" data-enter="send-code" />`,
            )}
            <button type="button" class="submit submit--gap" data-act="send-code"><span>Send code</span></button>`;

    const verifyView = () =>
        html`<button type="button" class="back" data-act="back-login">← Back</button>
            <div class="activate">
                <span class="activate__icon" aria-hidden="true">${svg(ICON.lock, '1.8', 26)}</span>
                <h3 class="auth__title">Verification</h3>
                <p class="auth__lede">Enter the ${codeLength()}-digit code we sent to</p>
                <span class="activate__to">
                    ${svg(s.sentTo.includes('@') ? ICON.mail : 'M8.5 2.5h7a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2ZM10.5 18.5h3', '2', 15)}
                    ${s.sentTo}
                </span>
            </div>
            <div class="code code--wide" style="--n: ${codeLength()}">
                <input id="auth-code" class="code__input" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="${codeLength()}" aria-label="${`Verification code, ${s.code.length} of ${codeLength()} digits entered`}" value="${s.code}" data-digits="code" data-enter="check-code" />
                <div class="code__boxes" aria-hidden="true">
                    ${Array.from({ length: codeLength() }, (_, i) => html`<span class="${classes('code__box', i === s.code.length && 'is-current', i < s.code.length && 'is-filled')}">${s.code[i] ?? ''}</span>`)}
                </div>
            </div>
            <button type="button" class="submit submit--gap" ${on('disabled', s.code.length !== codeLength() || s.busy)} data-act="check-code"><span>Continue</span></button>
            <p class="resend">${s.resendIn > 0 ? `Resend code in ${resendTime()}` : html`<button type="button" class="link" data-act="resend">Resend code</button>`}</p>`;

    const resetView = () =>
        html`<button type="button" class="back" data-act="back-verify">← Back</button>
            <h3 class="auth__title">Create new password</h3>
            <p class="auth__lede">Use at least 6 characters.</p>
            ${field(
                'newPassword',
                html`<label for="auth-newPassword">New password</label>`,
                ICON.lock,
                html`<input id="auth-newPassword" type="${pwType()}" autocomplete="new-password" placeholder=" " value="${s.newPassword}" data-field="newPassword" data-enter="change-password" />`,
                eye(),
            )}
            ${field(
                'confirm',
                html`<label for="auth-confirm">Confirm password</label>`,
                ICON.lock,
                html`<input id="auth-confirm" type="${pwType()}" autocomplete="new-password" placeholder=" " value="${s.confirm}" data-field="confirm" data-enter="change-password" />`,
            )}
            <button type="button" class="submit submit--gap" data-act="change-password"><span>Change password</span></button>`;

    function accountView() {
        const me = profile.get();
        const role = me?.role ? ROLE_LABELS[me.role] : '';
        return html`<div class="me">
            <span class="me__avatar" aria-hidden="true">${initial()}</span>
            <h3 class="auth__title">Hi, ${me?.name ?? ''}</h3>
            ${role ? html`<span class="me__role">${role}</span>` : ''}
            <p class="auth__lede">${me?.email ?? ''}${me?.email && me?.phone ? html`<br />` : ''}${me?.phone ?? ''}</p>
            <button type="button" class="submit" data-popup-focus data-act="my-account"><span>My Account</span></button>
            <button type="button" class="ghost" data-popup-close>Continue shopping</button>
            <button type="button" class="ghost" data-act="sign-out">Log out</button>
        </div>`;
    }

    /** what each side's pane can show: its form, or one of the steps that follow it */
    const VIEWS = {
        login: { form: loginForm, forgot: forgotView, verify: verifyView, reset: resetView, account: accountView },
        signup: { form: signupForm, activate: activateView },
    };

    /** the view each pane last drew : another one gets new controls, not patched ones */
    const drawn = { login: '', signup: '' };
    let enterTimer = 0;
    function draw() {
        const side = sideOf();
        // the side on show: the card's two shapes and both panes' fields move to it (site.css, .is-signup)
        card.classList.toggle('is-signup', side === 'signup');
        for (const name of ['login', 'signup']) {
            const active = name === side;
            // (the side not on show keeps its form, ready to slide back in)
            const view = active ? s.view : 'form';
            const pane = PANES[name];
            if (view !== drawn[name]) {
                // a new step on the side on show slides in, as the fields do (not a side coming in: it has its own way)
                if (drawn[name] && active && pane.inert === false && isOpen()) enter(pane);
                pane.replaceChildren();
            }
            drawn[name] = view;
            pane.inert = !active;
            patch(pane, VIEWS[name][view](active));
            INFOS[name].inert = !active;
            INFOS[name].setAttribute('aria-hidden', String(!active));
        }
        patch(
            noticeBox,
            s.notice
                ? html`<div class="notice" role="alertdialog" aria-modal="true" aria-labelledby="auth-notice-title" aria-describedby="auth-notice-text">
                      <div class="notice__box">
                          <h4 id="auth-notice-title">${s.notice} sign-in</h4>
                          <p id="auth-notice-text">${s.notice} sign-in is coming soon. Please use your email or phone number for now.</p>
                          <button type="button" class="notice__ok" data-act="notice-ok">OK</button>
                      </div>
                  </div>`
                : '',
        );
        // the stage: the finish on show
        stage.classList.toggle('is-live', s.modelReady);
        const chair = chairs[s.chairIndex];
        poster.src = chair.image;
        poster.alt = chair.alt;
        patch(
            picks,
            chairs.map(
                (o, i) => html`<button type="button" class="pick" aria-pressed="${String(i === s.chairIndex)}" aria-label="${o.label}" title="${o.label}" data-chair="${i}">
                    <img src="${o.image}" alt="" width="44" height="44" loading="lazy" decoding="async" />
                    ${cycling() && i === s.chairIndex ? html`<i class="pick__bar"></i>` : ''}
                </button>`,
            ),
        );
    }

    /** The items of a pane's new step slide in one after the other (site.css, .is-entering). */
    function enter(pane) {
        clearTimeout(enterTimer);
        for (const p of Object.values(PANES)) p.classList.remove('is-entering');
        pane.classList.add('is-entering');
        enterTimer = setTimeout(() => pane.classList.remove('is-entering'), 2000);
    }

    /** Focus into the side that has just come in (the control that switched has gone with the other side). */
    function focusSide() {
        const pane = PANES[sideOf()];
        const target = pane.querySelector('[data-popup-focus]') ?? pane.querySelector(FOCUSABLE);
        target?.focus({ preventScroll: true });
    }

    // ── the actions ──

    const clearErrors = () => (s.errors = {});

    function startResendTimer(seconds = DEMO.resendSeconds) {
        clearInterval(timer);
        s.resendIn = seconds;
        timer = window.setInterval(() => {
            s.resendIn -= 1;
            if (s.resendIn <= 0) clearInterval(timer);
            draw();
        }, 1000);
    }

    function resetForm() {
        Object.assign(s, { name: '', id: '', phone: '', password: '', otp: '', role: null, passwordShown: false });
        clearErrors();
    }

    /** The backend signed the visitor in (`customer`): the header's account button shows it, and the popup closes. */
    function doSignIn(customer, message) {
        signIn(customer);
        resetForm();
        closePopup();
        toast(message);
    }

    /** A refusal of the backend under the field it is about (the password for a wrong sign-in). */
    function showRefusal(field, error) {
        s.busy = false;
        s.errors = { [field]: error.message };
        draw();
    }

    /** Sign Up with an email or phone that has an account (409, pages/api/shop/[action].ts): Log in, the id kept. */
    function toLogin(error) {
        Object.assign(s, { busy: false, mode: 'login', method: methods[0].id, view: 'form', password: '', passwordShown: false, roleOpen: false });
        clearErrors();
        draw();
        toast(error.message);
        focusSoon('#auth-login-password');
    }

    /** the field of each error of Sign Up, in the order of the form */
    const SIGNUP_FIELDS = { role: '#auth-role', name: '#auth-name', id: '#auth-signup-id', phone: '#auth-signup-phone', password: '#auth-signup-password' };

    function checkSignUp() {
        const errors = {};
        if (!s.role) errors.role = 'Please choose an account type';
        const name = nameError(s.name);
        if (name) errors.name = name;
        // the email (how the account signs in), unless the phone can sign in by a code ; the mobile number, when given
        const email = s.id.trim() || emailNeeded() ? emailError(s.id) : '';
        if (email) errors.id = email;
        const phone = s.phone.trim() ? phoneError(s.phone) : !s.id.trim() && !emailNeeded() ? 'Please enter your mobile number or your email' : '';
        if (phone) errors.phone = phone;
        const password = passwordError(s.password);
        if (password) errors.password = password;
        s.errors = errors;
        draw();
        const firstWrong = Object.keys(SIGNUP_FIELDS).find((f) => errors[f]);
        if (firstWrong) host.querySelector(SIGNUP_FIELDS[firstWrong])?.focus();
        return !firstWrong;
    }

    /**
     * Login: the email of the account and its password (a phone signs in by a code). Create Account: its fields are checked here, then by
     * the backend, which signs the new account in (no activation code yet: no SMS or email service is connected).
     */
    function submit() {
        if (s.busy) return;
        const login = s.mode === 'login';
        if (login && s.method === 'code') {
            const id = s.id.trim();
            const error = id.includes('@') ? 'Enter your mobile number: the code comes by SMS.' : phoneError(id);
            s.errors = error ? { id: error } : {};
            if (error) {
                draw();
                return focusSoon('#auth-login-id');
            }
            return requestCode(id, 'signin');
        }
        if (login) {
            const errors = {};
            const id = emailError(s.id);
            if (id) errors.id = id;
            if (!s.password) errors.password = 'Please enter your password';
            s.errors = errors;
            if (errors.id || errors.password) {
                draw();
                return focusSoon(errors.id ? '#auth-login-id' : '#auth-login-password');
            }
        } else if (!checkSignUp()) return;
        s.busy = true;
        draw();
        const id = s.id.trim();
        const request = login
            ? shopApi('login', { identifier: id, password: s.password })
            : shopApi('register', {
                  name: s.name.trim(),
                  email: id || undefined,
                  phone: s.phone.trim() || undefined,
                  password: s.password,
                  accountType: ACCOUNT_TYPE[s.role] ?? 'customer',
              });
        request
            .then((out) => {
                s.busy = false;
                doSignIn(out.customer, login ? 'Signed in' : 'Welcome to Little Nap');
            })
            .catch((error) => (!login && error.status === 409 ? toLogin(error) : showRefusal('password', error)));
    }

    /** (the activation by code waits for an SMS or email service: Create Account signs in at once) */
    function activate() {
        clearInterval(timer);
        s.view = 'form';
        draw();
    }

    /**
     * A code by email or SMS (pages/api/shop/[action].ts → Customer Request Code), then the code's view. The backend
     * answers the same for an account that doesn't exist.
     */
    function requestCode(identifier, purpose) {
        s.busy = true;
        draw();
        shopApi('code-request', { identifier, purpose })
            .then((out) => {
                Object.assign(s, { busy: false, challengeId: out.challengeId, codeLength: out.length, codePurpose: purpose, sentTo: identifier, code: '', view: 'verify' });
                clearErrors();
                startResendTimer(Number(out.resendIn) || DEMO.resendSeconds);
                draw();
                focusSoon('#auth-code');
            })
            .catch((error) => {
                s.busy = false;
                s.errors = purpose === 'signin' ? { id: error.message } : { forgotId: error.message };
                draw();
                focusSoon(purpose === 'signin' ? '#auth-login-id' : '#auth-forgotId');
            });
    }

    /** A code to reset the password: by email or SMS once the backend sends codes; until then the team helps. */
    function sendCode() {
        if (codesOn()) {
            const error = resetBy().phone && !resetBy().email ? phoneError(s.forgotId) : resetBy().phone ? emailOrPhoneError(s.forgotId) : emailError(s.forgotId);
            s.errors = error ? { forgotId: error } : {};
            if (error) {
                draw();
                return focusSoon('#auth-forgotId');
            }
            return requestCode(s.forgotId.trim(), 'reset');
        }
        const error = emailOrPhoneError(s.forgotId) || `Resetting a password by code is coming soon. Call us on ${phone} and our team will reset it for you.`;
        s.errors = error ? { forgotId: error } : {};
        if (error) {
            draw();
            return focusSoon('#auth-forgotId');
        }
        s.sentTo = s.forgotId.trim();
        s.code = '';
        s.view = 'verify';
        startResendTimer();
        draw();
        focusSoon('#auth-code');
    }

    function checkCode() {
        if (s.code.length !== codeLength() || s.busy) return;
        if (codesOn()) {
            s.busy = true;
            draw();
            shopApi('code-verify', { challengeId: s.challengeId, code: s.code })
                .then((out) => {
                    s.busy = false;
                    clearInterval(timer);
                    if (out.purpose === 'signin') return doSignIn(out.customer, 'Signed in');
                    s.newPassword = '';
                    s.confirm = '';
                    clearErrors();
                    s.view = 'reset';
                    draw();
                    focusSoon('#auth-newPassword');
                })
                .catch((error) => {
                    s.busy = false;
                    s.code = '';
                    draw();
                    toast(error.message);
                    focusSoon('#auth-code');
                });
            return;
        }
        clearInterval(timer);
        s.newPassword = '';
        s.confirm = '';
        clearErrors();
        s.view = 'reset';
        draw();
        focusSoon('#auth-newPassword');
    }

    function changePassword() {
        const errors = {};
        const password = passwordError(s.newPassword);
        if (password) errors.newPassword = password;
        if (s.confirm !== s.newPassword) errors.confirm = 'Passwords don’t match';
        s.errors = errors;
        if (errors.newPassword || errors.confirm) {
            draw();
            return focusSoon(errors.newPassword ? '#auth-newPassword' : '#auth-confirm');
        }
        if (codesOn()) {
            // the reset's ticket waits in an HttpOnly cookie of the website (pages/api/shop/[action].ts)
            s.busy = true;
            draw();
            shopApi('reset-password', { newPassword: s.newPassword })
                .then((out) => {
                    s.busy = false;
                    doSignIn(out.customer, 'Password changed: you’re signed in');
                })
                .catch((error) => {
                    s.busy = false;
                    s.errors = { newPassword: error.message };
                    draw();
                    focusSoon('#auth-newPassword');
                });
            return;
        }
        s.mode = 'login';
        s.method = 'password';
        s.view = 'form';
        draw();
        toast('Password updated - please log in');
        focusSoon('#auth-login-id');
    }

    function openForgot(initialId = '') {
        clearErrors();
        s.forgotId = initialId;
        s.view = 'forgot';
        draw();
        focusSoon('#auth-forgotId');
    }

    function backToLogin() {
        clearInterval(timer);
        clearErrors();
        s.view = 'form';
        draw();
    }

    // Sign up as: a list box
    function toggleRoles() {
        if (s.roleOpen) s.roleOpen = false;
        else {
            s.roleActive = Math.max(0, ROLES.findIndex((r) => r.id === s.role));
            s.roleOpen = true;
        }
        draw();
    }
    function pickRole(role) {
        s.role = role;
        s.roleOpen = false;
        if (s.errors.role) s.errors = { ...s.errors, role: '' };
        draw();
        host.querySelector('#auth-role')?.focus();
    }

    const ACTIONS = {
        submit,
        activate,
        eye: () => ((s.passwordShown = !s.passwordShown), draw()),
        remember: () => ((s.remember = !s.remember), draw()),
        'forgot-id': () => openForgot(s.id.trim()),
        roles: toggleRoles,
        'resend-otp': () => {
            s.otp = '';
            clearErrors();
            startResendTimer();
            draw();
            toast(`A new OTP has been sent to your ${viaEmail() ? 'email' : 'phone'}`);
            focusSoon('#auth-otp');
        },
        // "Wrong email? Go back": to the Sign Up form, as it was filled in
        'back-signup': () => {
            clearInterval(timer);
            clearErrors();
            s.mode = 'signup';
            s.view = 'form';
            draw();
            focusSoon('#auth-signup-id');
        },
        'back-login': backToLogin,
        'back-verify': () => ((s.view = 'verify'), draw()),
        'send-code': sendCode,
        'check-code': checkCode,
        resend: () => {
            if (codesOn()) return requestCode(s.sentTo, s.codePurpose || 'reset');
            startResendTimer();
            draw();
            toast('A new code has been sent');
            focusSoon('#auth-code');
        },
        'change-password': changePassword,
        'my-account': () => {
            closePopup();
            location.href = link('/account/profile');
        },
        'sign-out': () => {
            signOut();
            s.mode = 'login';
            s.view = 'form';
            closePopup();
            toast('Signed out');
        },
        'notice-ok': () => closeNotice(),
    };

    function closeNotice() {
        s.notice = null;
        draw();
        noticeOpener?.focus();
        noticeOpener = null;
    }

    host.addEventListener('click', (event) => {
        const target = event.target;
        const act = target.closest('[data-act]');
        if (act && host.contains(act)) {
            if (act.dataset['act'] === 'remember') return ACTIONS.remember();
            return ACTIONS[act.dataset['act']]?.();
        }
        const mode = target.closest('[data-mode]');
        if (mode) {
            if (mode.dataset['mode'] === s.mode) return;
            clearErrors();
            s.roleOpen = false;
            s.mode = mode.dataset['mode'];
            draw();
            return focusSide();
        }
        const method = target.closest('[data-method]');
        if (method) {
            if (method.dataset['method'] === s.method) return;
            s.method = method.dataset['method'];
            return draw();
        }
        const role = target.closest('[data-role]');
        if (role) return pickRole(role.dataset['role']);
        const social = target.closest('[data-social]');
        if (social) {
            // Google and Apple sign-in, once the backend has each on (pages/auth/google/start.ts,
            // pages/auth/apple/start.ts) ; else the "coming soon" note
            const which = social.dataset['social'];
            if (which === 'Google' && features().google) return location.assign(googleStartUrl());
            if (which === 'Apple' && features().apple) return location.assign(appleStartUrl());
            noticeOpener = social;
            s.notice = social.dataset['social'];
            draw();
            return focusSoon('.notice .notice__ok');
        }
        const chair = target.closest('[data-chair]');
        if (chair) showChair(Number(chair.dataset['chair']));
    });

    // typing : the value is kept ; an error on the field goes
    host.addEventListener('input', (event) => {
        const input = event.target;
        if (input.dataset['field']) {
            const name = input.dataset['field'];
            s[name] = input.value;
            if (s.errors[name]) {
                s.errors = { ...s.errors, [name]: '' };
                clearError(input, 'field', 'err', false);
            }
        } else if (input.dataset['digits']) {
            // the codes: one real field (under a row of boxes for the code)
            const name = input.dataset['digits'];
            const length = name === 'otp' ? OTP_LENGTH : codeLength();
            const value = digits(input.value).slice(0, length);
            input.value = value;
            s[name] = value;
            if (name === 'otp' && s.errors.otp) s.errors = { ...s.errors, otp: '' };
            draw();
        }
    });

    host.addEventListener('keydown', (event) => {
        const target = event.target;
        if (event.key === 'Enter' && target.dataset?.['enter']) {
            event.preventDefault();
            return ACTIONS[target.dataset['enter']]?.();
        }
        if (event.key === 'Escape' && s.notice) {
            event.stopPropagation();
            return closeNotice();
        }
        if (target.id === 'auth-role') onRoleKey(event);
    });

    function onRoleKey(event) {
        const last = ROLES.length - 1;
        switch (event.key) {
            case 'ArrowDown':
            case 'ArrowUp': {
                event.preventDefault();
                if (!s.roleOpen) return toggleRoles();
                const step = event.key === 'ArrowDown' ? 1 : -1;
                s.roleActive = Math.min(last, Math.max(0, s.roleActive + step));
                return draw();
            }
            case 'Home':
            case 'End':
                if (!s.roleOpen) return;
                event.preventDefault();
                s.roleActive = event.key === 'Home' ? 0 : last;
                return draw();
            case 'Enter':
            case ' ':
                event.preventDefault();
                if (s.roleOpen) pickRole(ROLES[s.roleActive].id);
                else toggleRoles();
                return;
            case 'Escape':
                // (only the list closes, not the whole popup)
                if (!s.roleOpen) return;
                event.stopPropagation();
                s.roleOpen = false;
                return draw();
            case 'Tab':
                s.roleOpen = false;
                draw();
        }
    }
    // (the Esc of the popups' shell listens on the document : the role list and the notice close first)
    host.addEventListener('mousedown', (event) => event.target.closest('[data-role]') && event.preventDefault());
    host.addEventListener('mouseover', (event) => {
        const option = event.target.closest('[data-role-index]');
        if (option && Number(option.dataset['roleIndex']) !== s.roleActive) {
            s.roleActive = Number(option.dataset['roleIndex']);
            draw();
        }
    });
    host.addEventListener('focusout', (event) => {
        const select = event.target.closest?.('[data-select]');
        if (!select || !s.roleOpen) return;
        const into = event.relatedTarget;
        if (!into || !select.contains(into)) {
            s.roleOpen = false;
            draw();
        }
    });

    // ── the 3D stage ──

    stage.addEventListener('pointerenter', () => INFOS.login.classList.add('is-holding'));
    stage.addEventListener('pointerleave', () => INFOS.login.classList.remove('is-holding'));
    // the bar under the finish on show has filled: the next one takes over
    host.addEventListener('animationend', (event) => event.target.classList?.contains('pick__bar') && showChair(s.chairIndex + 1));

    /** Picks a finish (the strip wraps round). */
    function showChair(index) {
        const next = (index + chairs.length) % chairs.length;
        if (next === s.chairIndex) return;
        s.chairIndex = next;
        loadChair();
        draw();
    }

    /**
     * The viewer (1 MB) and the models (about 3 MB each) are fetched the first time the popup opens on a screen wide
     * enough to show the stage; a phone never fetches them.
     */
    async function startStage() {
        if (stageStarted || !window.matchMedia('(min-width: 861px)').matches) return;
        stageStarted = true;
        try {
            await loadModelViewer();
        } catch {
            // the pictures stay: the next opening tries again
            stageStarted = false;
            return;
        }
        viewer = viewerEl;
        viewer.addEventListener('load', () => {
            // (a model that arrives after the stage has moved on is not the one to show)
            if (viewer.src !== chairs[s.chairIndex].model) return;
            s.modelReady = true;
            viewer.autoRotate = isOpen() && !calm;
            draw();
        });
        viewer.addEventListener('error', () => ((s.modelReady = false), draw()));
        loadChair();
    }

    /** Hands the viewer the finish on show, seen from the angle its picture was taken from. */
    function loadChair() {
        if (!viewer) return;
        const chair = chairs[s.chairIndex];
        s.modelReady = false;
        // (model-viewer ignores an orbit equal to the last one it was given, so alternate by a hair)
        // (a little further back than the AR section, so the chair has air round it in the smaller box)
        const [theta, phi, radius] = chair.orbit.split(' ');
        viewer.resetTurntableRotation(0);
        viewer.cameraOrbit = `${parseFloat(theta) + (++aims % 2) * 0.001}deg ${phi} ${parseFloat(radius) * 1.18}%`;
        viewer.jumpCameraToGoal();
        viewer.src = chair.model;
    }

    // it opens on the account for someone signed in, otherwise on Login; closing it stops the resend countdown
    open.watch((name) => {
        const now = name === 'auth';
        clearInterval(timer);
        s.roleOpen = false;
        s.notice = null;
        if (viewer) viewer.autoRotate = now && !calm;
        if (now) {
            void startStage();
            clearErrors();
            s.view = profile.get() ? 'account' : 'form';
            if (!profile.get()) s.mode = 'login';
            // (it opens on its side as it is, with nothing swinging into place)
            card.classList.add('is-still');
            requestAnimationFrame(() => requestAnimationFrame(() => card.classList.remove('is-still')));
        }
        clearTimeout(enterTimer);
        for (const p of Object.values(PANES)) p.classList.remove('is-entering');
        draw();
    });
}
