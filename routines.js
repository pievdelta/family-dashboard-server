// Kids' routines (server 5.16). A routine isn't a new kind of thing: it's the
// daily chores a kid has, grouped by the time of day they're set for.
//
//   before noon         -> Morning
//   4 PM or later       -> Evening
//   no time, or between -> Today
//
// A chore worth nothing (amount 0) needs no parent's OK: checking it off is
// enough. Two optional fields on a chore help routines along:
//   optional: true  -> nice to do, but the routine counts as done without it
//   streak:   number -> days in a row it was done, kept by whoever checks it off

const DAY = 86400000;

const isoAdd = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const weekdayOf = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay();

/** "07:15" -> minutes after midnight, or null */
export function minutesOf(text) {
  const m = String(text || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** Which part of the day a chore's time puts it in. */
export function routinePart(timeOfDay) {
  const t = minutesOf(timeOfDay);
  if (t === null) return 'today';
  if (t < 12 * 60) return 'morning';
  if (t >= 16 * 60) return 'evening';
  return 'today';
}

const daysOf = (c) => (Array.isArray(c.days) ? c.days.map(Number).filter(d => d >= 0 && d <= 6) : []);

/** Is this a daily chore that's on for the given day? */
export function scheduledOn(c, iso) {
  if ((c.repeat || 'NONE') !== 'DAILY') return false;
  const days = daysOf(c);
  return !days.length || days.includes(weekdayOf(iso));
}

/** The last day before `iso` this chore was on (within two weeks), or ''. */
export function previousDay(c, iso) {
  for (let i = 1; i <= 14; i++) {
    const d = isoAdd(iso, -i);
    if (scheduledOn(c, d)) return d;
  }
  return '';
}

/** A chore counts toward routines when it's daily and belongs to someone. */
export function isRoutineChore(c) {
  return (c.repeat || 'NONE') === 'DAILY' && Boolean(c.assignedTo);
}

/** True when checking this chore off needs a parent's OK. */
export function needsApproval(c, requireApproval) {
  return requireApproval !== false && (Number(c.amount) || 0) > 0;
}

/**
 * The streak to save when the chore is done on `iso`: one more than before if it
 * was also done on its previous day, else 1. Done twice in one day: unchanged.
 */
export function nextStreak(c, iso, isoOf) {
  const last = c.lastCompletedAt ? isoOf(new Date(Number(c.lastCompletedAt))) : '';
  const streak = Math.max(0, Math.floor(Number(c.streak) || 0));
  if (last === iso) return Math.max(1, streak);
  if (last && last === previousDay(c, iso)) return streak + 1;
  return 1;
}

/** The streak as of today: still alive if done today or on its previous day. */
export function liveStreak(c, iso, isoOf) {
  const last = c.lastCompletedAt ? isoOf(new Date(Number(c.lastCompletedAt))) : '';
  const streak = Math.max(0, Math.floor(Number(c.streak) || 0));
  if (!last || !streak) return 0;
  return last === iso || last === previousDay(c, iso) ? streak : 0;
}

const PARTS = [
  { id: 'morning', label: 'Morning' },
  { id: 'today', label: 'Today' },
  { id: 'evening', label: 'Evening' }
];

/**
 * Every kid's routine for today, for the TV.
 * kids: [{ userId, memberId, name, colorHex }]
 * Returns [{ userId, memberId, name, colorHex, parts: [{ id, label, items, done, total, streak }] }]
 */
export function buildRoutines({ chores = [], kids = [], now = new Date(), isoOf, nowMinutes }) {
  const today = isoOf(now);
  return kids.map((k) => {
    const mine = chores.filter(c => isRoutineChore(c) && String(c.assignedTo).toLowerCase() === k.userId && scheduledOn(c, today));
    const parts = PARTS.map((p) => {
      const items = mine
        .filter(c => routinePart(c.timeOfDay) === p.id)
        .sort((a, b) => (minutesOf(a.timeOfDay) ?? 1e4) - (minutesOf(b.timeOfDay) ?? 1e4) || String(a.title || '').localeCompare(String(b.title || '')))
        .map((c) => {
          const lastIso = c.lastCompletedAt ? isoOf(new Date(Number(c.lastCompletedAt))) : '';
          const pending = c.status === 'PENDING';
          const amount = Number(c.amount) || 0;
          return {
            id: c.id,
            title: String(c.title || 'Chore'),
            time: c.timeOfDay || '',
            done: lastIso === today && !pending,
            pending,
            optional: c.optional === true,
            amount,
            reward: amount > 0 ? (c.rewardType === 'TIME' ? `+${amount}m` : `+${amount}`) : '',
            streak: liveStreak(c, today, isoOf)
          };
        });
      const required = items.filter(i => !i.optional);
      const counted = required.length ? required : items;
      return {
        id: p.id,
        label: p.label,
        items,
        done: counted.filter(i => i.done).length,
        total: counted.length,
        // the whole routine's run: the shortest run among the ones it needs
        streak: counted.length ? Math.min(...counted.map(i => i.streak)) : 0
      };
    }).filter(p => p.items.length);
    // which part to show first: morning until noon, evening from 4 PM
    const t = typeof nowMinutes === 'number' ? nowMinutes : 12 * 60;
    const want = t < 12 * 60 ? 'morning' : t >= 16 * 60 ? 'evening' : 'today';
    const current = (parts.find(p => p.id === want) || parts.find(p => p.done < p.total) || parts[0] || {}).id || null;
    return { ...k, parts, current };
  }).filter(k => k.parts.length);
}
