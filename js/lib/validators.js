// The form checks of the website (as the mobile app's lib/core/utils/validators.dart): each returns what is wrong with
// the value, or '' when it is fine. The backend checks every field again.

export const digits = (text) => text.replace(/\D/g, '');

export function nameError(value) {
    const v = value.trim();
    if (!v) return 'Please enter your name';
    if (v.length < 2) return 'Name looks too short';
    if (v.length > 80) return 'Use at most 80 characters';
    // (the app's rule: a name needs a letter, and may carry digits and . ' - / & , : "Priya S/O Kumar", "Ravi 2";
    // letters only refused names the backend and the app accept, website test sheet W-052)
    if (!/\p{L}/u.test(v)) return 'Enter your name in letters';
    if (!/^[\p{L}\p{M}\d .'\-/&,]+$/u.test(v)) return "Use letters, numbers and . ' - / &";
    return '';
}

export function emailError(value) {
    const v = value.trim();
    if (!v) return 'Please enter your email';
    if (!/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(v)) return 'Enter a valid email address';
    return '';
}

/** Indian mobile number: 10 digits starting 6–9, optional +91 / 0 prefix. */
export function phoneError(value) {
    const v = value.replace(/[\s-]/g, '');
    if (!v) return 'Please enter your mobile number';
    if (!/^[6-9]\d{9}$/.test(v.replace(/^(\+91|0)/, ''))) return 'Enter a valid 10-digit mobile number';
    return '';
}

export function emailOrPhoneError(value) {
    const v = value.trim();
    if (!v) return 'Please enter your email or phone number';
    if (v.includes('@')) return emailError(v);
    if (/^[+\d][\d\s-]*$/.test(v)) return phoneError(v);
    return 'Enter a valid email or 10-digit mobile number';
}

/** The backend's rule (littlenap/Validators): 8 or more characters, with a letter and a number. */
export function passwordError(value) {
    if (!value) return 'Please enter a password';
    if (value.length < 8) return 'Use at least 8 characters';
    if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) return 'Use a letter and a number';
    return '';
}

export function pincodeError(value) {
    const v = value.trim();
    if (!v) return 'Please enter a pincode';
    if (!/^[1-9]\d{5}$/.test(v)) return 'Enter a valid 6-digit pincode';
    return '';
}

export function requiredError(value, field, min = 1) {
    const v = value.trim();
    if (!v) return `${field} is required`;
    if (v.length < min) return `${field} should be at least ${min} characters`;
    return '';
}

/** who an account is for, as the pages say it */
export const ROLE_LABELS = { customer: 'Customer', dealer: 'Dealer', franchise: 'Franchise Partner' };
