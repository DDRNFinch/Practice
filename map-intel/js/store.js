// Runtime data store. All tactical data is fetched from data/*.json at startup, so content can be
// updated by editing/deploying JSON (or importing a pack in-app) without rebuilding the application.
import { buildDataset, deepMerge, normalisePack } from './merge.js';
import { validateDataset, provOf, isVerifiedClaimValid } from './validate.js';
import { load, save, remove, KEYS } from './storage.js';

const DATA_ROOT = 'data/';
const listeners = new Set();

export const store = {
  manifest: null,
  base: null,
  overlay: load(KEYS.overlay, {}),
  ds: null,
  validation: { errors: [], warnings: [] },
};

async function fetchJson(path) {
  const res = await fetch(DATA_ROOT + path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Failed to load ${path}: HTTP ${res.status}`);
  return res.json();
}

export async function init() {
  const manifest = await fetchJson('manifest.json');
  const base = {};
  await Promise.all(Object.entries(manifest.files).map(async ([k, p]) => { base[k] = await fetchJson(p); }));
  base.maps = await Promise.all(manifest.maps.map(fetchJson));
  store.manifest = manifest;
  store.base = base;
  rebuild();
}

export function rebuild() {
  store.ds = buildDataset(store.base, store.overlay);
  store.validation = validateDataset(store.ds);
  listeners.forEach((fn) => fn());
}

export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

// ---------- overlay management ----------
export function persistOverlay() { save(KEYS.overlay, store.overlay); rebuild(); }

export function importPack(raw) {
  const pack = normalisePack(raw);
  // Dry-run validation before accepting the pack.
  const trial = deepMerge(store.overlay, pack);
  const result = validateDataset(buildDataset(store.base, trial));
  if (result.errors.length) return { ok: false, errors: result.errors };
  store.overlay = trial;
  persistOverlay();
  return { ok: true, warnings: result.warnings };
}

/** Patch one entry of a map (e.g. move a callout). Records a user-edit provenance. */
export function editEntry(mapId, kind, id, patch) {
  const om = (store.overlay.maps ||= {})[mapId] ||= {};
  const arr = (om[kind] ||= []);
  let e = arr.find((x) => x.id === id);
  if (!e) { e = { id }; arr.push(e); }
  Object.assign(e, patch);
  persistOverlay();
}

export function addEntry(mapId, kind, entry) {
  const om = (store.overlay.maps ||= {})[mapId] ||= {};
  (om[kind] ||= []).push(entry);
  persistOverlay();
}

export function setMapField(mapId, field, value) {
  const om = (store.overlay.maps ||= {})[mapId] ||= {};
  om[field] = value;
  persistOverlay();
}

export function resetOverlay() { store.overlay = {}; remove(KEYS.overlay); rebuild(); }

// ---------- accessors ----------
export const maps = () => store.ds.maps;
export const map = (id) => store.ds.maps.find((m) => m.id === id);
export const modes = () => store.ds.modes;
export const mode = (id) => store.ds.modes.find((m) => m.id === id);
export const equipment = (id) => store.ds.equipment.find((e) => e.id === id);
export const source = (id) => store.ds.sources.find((s) => s.id === id);
export const playstyles = () => store.ds.playstyles;
export const playstyle = (id) => store.ds.playstyles.find((p) => p.id === id);
export const counters = () => store.ds.counters;
export const catalogue = () => store.ds.catalogue;

export function isStale(entry, m) { return !!entry.mapVersion && entry.mapVersion !== m.version; }

/** Effective provenance with honesty downgrade: an unsupported 'verified' claim is shown as unverified. */
export function prov(entry, m) {
  const p = provOf(entry, m);
  if (!isVerifiedClaimValid(p, store.ds.sources, entry)) return { ...p, status: 'unverified', downgraded: true };
  return p;
}

/** Flatten an annotation kind across all maps, attaching the parent map. */
export function all(kind, { includeStale = false } = {}) {
  const out = [];
  for (const m of store.ds.maps) for (const e of m[kind] || []) {
    if (!includeStale && isStale(e, m)) continue;
    out.push({ ...e, _map: m });
  }
  return out;
}

export function findIn(m, id) {
  for (const kind of ['callouts', 'spawns', 'objectives', 'lanes', 'engagements', 'positions', 'routes', 'lineups']) {
    const e = (m[kind] || []).find((x) => x.id === id);
    if (e) return { kind, entry: e };
  }
  return null;
}

export function calloutName(m, id) {
  const hit = findIn(m, id);
  return hit ? (hit.entry.name || hit.entry.label || id) : id;
}
