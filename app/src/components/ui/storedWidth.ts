// A resizable panel's width, remembered per viewer in localStorage: a convenience, so
// every storage failure falls back to the default or to "not remembered".

export type WidthLimits = { min: number; max: number; default: number };

/** The stored width, or `limits.default` when missing, invalid, out of range or unreadable. */
export function readWidth(key: string, limits: WidthLimits): number {
  try {
    const stored = localStorage.getItem(key);
    if (stored === null || stored.trim() === "") return limits.default;
    const n = Number(stored);
    return n >= limits.min && n <= limits.max ? n : limits.default;
  } catch {
    return limits.default;
  }
}

export function writeWidth(key: string, width: number) {
  try {
    localStorage.setItem(key, String(Math.round(width)));
  } catch {
    // No storage: it just won't be remembered.
  }
}

/**
 * `width` within `min`..`max` and, when `room` is given, no wider than it. When the room
 * is too small, the minimum wins.
 */
export function clampWidth(width: number, min: number, max: number, room: number = max): number {
  return Math.round(Math.max(min, Math.min(width, max, room)));
}
