// moon.js (5.20): the moon's phase, worked out here from where the sun and moon are, with no
// outside service. Good to a few hours for the next full and new moon, which is plenty for
// "Full moon Thu, Dec 24".

const RAD = Math.PI / 180;
const norm = (d) => ((d % 360) + 360) % 360;

/** The moon's angle past the sun (0 = new, 180 = full), in degrees, at a time in ms. */
export function elongation(ms) {
  const d = ms / 86400000 + 2440587.5 - 2451545.0; // days since J2000
  // the sun
  const g = norm(357.529 + 0.98560028 * d);
  const sunLon = norm(280.459 + 0.98564736 * d + 1.915 * Math.sin(g * RAD) + 0.020 * Math.sin(2 * g * RAD));
  // the moon, with its biggest corrections
  const L = norm(218.316 + 13.176396 * d);
  const Mm = norm(134.963 + 13.064993 * d);
  const D = norm(297.850 + 12.190749 * d);
  const moonLon = norm(L
    + 6.289 * Math.sin(Mm * RAD)
    - 1.274 * Math.sin((Mm - 2 * D) * RAD)
    + 0.658 * Math.sin(2 * D * RAD)
    + 0.214 * Math.sin(2 * Mm * RAD)
    - 0.186 * Math.sin(g * RAD)
    - 0.114 * Math.sin(2 * norm(93.272 + 13.229350 * d) * RAD));
  return norm(moonLon - sunLon);
}

const NAMES = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];

/** When the elongation next passes `target` degrees (0 or 180) after `fromMs`. */
function nextCrossing(fromMs, target) {
  const past = (ms) => norm(elongation(ms) - target); // grows from 0 to 360 over a month
  let a = fromMs, prev = past(a);
  for (let i = 0; i < 31 * 4; i++) {
    const b = a + 6 * 3600000, cur = past(b);
    if (cur < prev) { // wrapped past the target between a and b
      let lo = a, hi = b;
      for (let k = 0; k < 20; k++) { const mid = (lo + hi) / 2; if (past(mid) < 180) hi = mid; else lo = mid; }
      return (lo + hi) / 2;
    }
    a = b; prev = cur;
  }
  return null;
}

/**
 * Tonight's moon: { phase (0-7), name, illumination (0-100), waxing, elongation,
 * nextFull: { ms, label }, nextNew: { ms, label } }. fmt formats a date in the household's zone.
 */
export function moonInfo(nowMs, fmt) {
  const e = elongation(nowMs);
  const phase = Math.round(e / 45) % 8;
  const label = (ms) => (ms == null ? '' : fmt(new Date(ms)));
  const full = nextCrossing(nowMs, 180), nu = nextCrossing(nowMs, 0);
  return {
    phase,
    name: NAMES[phase],
    illumination: Math.round(((1 - Math.cos(e * RAD)) / 2) * 100),
    waxing: e < 180,
    elongation: Math.round(e * 10) / 10,
    nextFull: { ms: full ? Math.round(full) : null, label: label(full) },
    nextNew: { ms: nu ? Math.round(nu) : null, label: label(nu) }
  };
}
