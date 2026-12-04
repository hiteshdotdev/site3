// A showroom visit's times, from the showroom's opening hours : the rule of lib/visit-slots.ts (two hours a slot from
// its opening, the last one shorter when an hour or more is left), for the Book a visit popup in the browser.

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const DEFAULT_DAY = { open: '10:30', close: '20:30' };

const minutesOf = (hhmm) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm ?? '').trim());
    if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
    return Number(m[1]) * 60 + Number(m[2]);
};
const clockOf = (min) => {
    const h = Math.floor(min / 60) % 24;
    return `${h % 12 || 12}:${String(min % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};

/** the times of a day the showroom is open ; closed (null) : none */
export function visitSlots(day = DEFAULT_DAY) {
    if (!day) return [];
    const open = minutesOf(day.open);
    const close = minutesOf(day.close);
    if (open == null || close == null || close <= open) return [];
    const out = [];
    let start = open;
    for (; start + 120 <= close; start += 120) out.push(`${clockOf(start)} – ${clockOf(start + 120)}`);
    if (close - start >= 60 || !out.length) out.push(`${clockOf(start)} – ${clockOf(close)}`);
    return out;
}

/**
 * The times a visit can be booked for, on `date` (YYYY-MM-DD) at a showroom of `week` hours (none : open every day,
 * littlenap.in's hours) and `holidays` : none when it is closed that day ; today, the ones not started yet (India time).
 */
export function slotsOn(week, holidays, date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return [];
    if ((holidays || []).includes(date)) return [];
    const day = WEEKDAYS[new Date(date + 'T00:00:00Z').getUTCDay()];
    const slots = week ? visitSlots(week[day] ?? null) : visitSlots();
    const now = new Date(Date.now() + 330 * 60_000);
    if (date !== now.toISOString().slice(0, 10)) return slots;
    const minute = now.getUTCHours() * 60 + now.getUTCMinutes();
    return slots.filter((s) => {
        const m = /^(\d{1,2}):(\d{2}) (am|pm)/.exec(s);
        const start = m ? ((Number(m[1]) % 12) + (m[3] === 'pm' ? 12 : 0)) * 60 + Number(m[2]) : 0;
        return start > minute;
    });
}
