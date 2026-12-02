// Safe localStorage wrapper: the app must work when storage is unavailable (private mode etc.).
const mem = {};

export function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw != null) return JSON.parse(raw);
  } catch { /* fall through */ }
  return key in mem ? JSON.parse(mem[key]) : fallback;
}

export function save(key, value) {
  const raw = JSON.stringify(value);
  mem[key] = raw;
  try { localStorage.setItem(key, raw); return true; } catch { return false; }
}

export function remove(key) {
  delete mem[key];
  try { localStorage.removeItem(key); } catch { /* ignore */ }
}

export const KEYS = {
  overlay: 'mi.overlay.v1',
  favourites: 'mi.favourites.v1',
  practice: 'mi.practice.v1',
  training: 'mi.training.v1',
  matches: 'mi.matches.v1',
  prefs: 'mi.prefs.v1',
};
