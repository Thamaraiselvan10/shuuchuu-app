/**
 * Focus Time math: dial angles and hourglass sand levels.
 * Pure functions, no React, so they can be unit-tested.
 */

export const DIAL_MIN = 5;
export const DIAL_MAX = 120;
export const DIAL_STEP = 5;

/** Sessions this long (minutes) or longer end with an eye-rest suggestion (WELL-3). */
export const EYE_REST_AFTER_MINUTES = 45;
export const EYE_REST_MINUTES = 2;

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Angle in degrees, clockwise from 12 o'clock, for a pointer at (x, y) around center (cx, cy). */
export const pointToAngle = (x, y, cx, cy) => {
    const deg = (Math.atan2(x - cx, cy - y) * 180) / Math.PI;
    return (deg + 360) % 360;
};

/**
 * Dial angle -> minutes, snapped to DIAL_STEP and kept in [DIAL_MIN, DIAL_MAX].
 * A full turn is DIAL_MAX minutes. Angle 0 (top) maps to DIAL_MAX when `nearTopIsMax`
 * is set, so dragging past 12 o'clock does not jump from 120 to 5.
 */
export const angleToMinutes = (angle, { nearTopIsMax = false } = {}) => {
    const raw = (angle / 360) * DIAL_MAX;
    let snapped = Math.round(raw / DIAL_STEP) * DIAL_STEP;
    if (snapped === 0 && nearTopIsMax) snapped = DIAL_MAX;
    return clamp(snapped, DIAL_MIN, DIAL_MAX);
};

export const minutesToFraction = (minutes) => clamp(minutes / DIAL_MAX, 0, 1);

/**
 * Hourglass sand heights, as fractions (0..1) of each bulb's usable height.
 * The bulbs are roughly cone-shaped, so sand volume grows with height squared:
 *   top height    = sqrt(remaining)
 *   bottom height = 1 - sqrt(remaining)
 * `remaining` is the fraction of sand still in the top bulb (0..1).
 */
export const sandLevels = (remaining) => {
    const r = clamp(Number(remaining) || 0, 0, 1);
    const top = Math.sqrt(r);
    return { top, bottom: 1 - top };
};

/** Fraction of the session still to go. */
export const remainingFraction = (timeLeftSeconds, durationMinutes) => {
    const total = Math.max(1, Number(durationMinutes) * 60);
    return clamp(timeLeftSeconds / total, 0, 1);
};

/** "25:00" style clock. Hours are shown when needed: "1:05:00". */
export const formatClock = (seconds) => {
    const s = Math.max(0, Math.round(seconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const mm = String(m).padStart(2, '0');
    const ss = String(sec).padStart(2, '0');
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};

/** Minutes focused so far in a session. */
export const elapsedMinutes = (timeLeftSeconds, durationMinutes) =>
    Math.max(0, Math.floor((Number(durationMinutes) * 60 - timeLeftSeconds) / 60));

/** Duration to start from when a task is picked: its estimate, fitted to the dial. */
export const durationForTask = (task, fallback = 25) => {
    const est = Number(task?.estimated_minutes) || 0;
    if (!est) return fallback;
    return clamp(Math.round(est / DIAL_STEP) * DIAL_STEP, DIAL_MIN, DIAL_MAX);
};

export const shouldSuggestEyeRest = (minutes) => Number(minutes) >= EYE_REST_AFTER_MINUTES;
