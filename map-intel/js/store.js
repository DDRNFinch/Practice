// Runtime data store. All tactical data is fetched from data/*.json at startup, so content can be
// updated by editing/deploying JSON (or importing a pack in-app) without rebuilding the application.
import { buildDataset, deepMerge, normalisePack } from './merge.js';
import { validateDataset, provOf, verificationProblems } from './validate.js';
import { load, save, remove, KEYS } from './storage.js';

const DATA_ROOT = 'data/';
const listeners = new Set();

export const store = {
  manifest: null,
  base: null,
  overlay: load(KEYS.overlay, {}),
  ds: null,
  validation: { errors: [], warnings: [] },
  orphaned: [], // local overlay maps recorded against a base map version that has since changed
  storageOk: true,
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

/**
 * Local overlay edits are pinned to the base map version they were made against (_baseVersion).
 * If the shipped map version changes, those edits are NOT applied - they are listed as orphaned so
 * old-version corrections never silently move geometry on a new map version.
 */
export function effectiveOverlay(base, overlay) {
  const orphaned = [];
  const maps = {};
  for (const [id, om] of Object.entries(overlay.maps || {})) {
    const bm = base.maps.find((m) => m.id === id);
    const { _baseVersion, ...rest } = om;
    if (bm && _baseVersion !== undefined && _baseVersion !== bm.version) { orphaned.push({ id, editedFor: _baseVersion, current: bm.version }); continue; }
    maps[id] = rest;
  }
  return { overlay: { ...overlay, maps }, orphaned };
}

export function rebuild() {
  const { overlay, orphaned } = effectiveOverlay(store.base, store.overlay);
  store.orphaned = orphaned;
  store.ds = buildDataset(store.base, overlay);
  store.ds.manifest = store.manifest;
  store.validation = validateDataset(store.ds);
  for (const o of orphaned) store.validation.warnings.push(`local overlay for map:${o.id} was made for version '${o.editedFor}' but the map is now '${o.current}' - edits not applied (re-check and re-apply)`);
  listeners.forEach((fn) => fn());
}

export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

// ---------- overlay management ----------
/** Persist the overlay. Returns false (and sets store.storageOk) when browser storage refused the write. */
export function persistOverlay() {
  store.storageOk = save(KEYS.overlay, store.overlay);
  rebuild();
  return store.storageOk;
}

function overlayMap(mapId) {
  const om = (store.overlay.maps ||= {})[mapId] ||= {};
  const bm = store.base.maps.find((m) => m.id === mapId);
  if (bm && om._baseVersion === undefined) om._baseVersion = bm.version;
  return om;
}

export function importPack(raw) {
  const pack = normalisePack(raw);
  for (const [id, pm] of Object.entries(pack.maps || {})) {
    const bm = store.base.maps.find((m) => m.id === id);
    if (bm && pm && typeof pm === 'object' && pm._baseVersion === undefined) pm._baseVersion = bm.version;
  }
  // Dry-run validation before accepting the pack.
  const trial = deepMerge(store.overlay, pack);
  const eff = effectiveOverlay(store.base, trial);
  const trialDs = buildDataset(store.base, eff.overlay);
  trialDs.manifest = store.manifest;
  const result = validateDataset(trialDs);
  if (result.errors.length) return { ok: false, errors: result.errors };
  store.overlay = trial;
  const stored = persistOverlay();
  return { ok: true, stored, warnings: result.warnings };
}

/** Patch one entry of a map (e.g. move a callout). Records a user-edit provenance. */
export function editEntry(mapId, kind, id, patch) {
  const om = overlayMap(mapId);
  const arr = (om[kind] ||= []);
  let e = arr.find((x) => x.id === id);
  if (!e) { e = { id }; arr.push(e); }
  Object.assign(e, patch);
  return persistOverlay();
}

export function addEntry(mapId, kind, entry) {
  const om = overlayMap(mapId);
  (om[kind] ||= []).push(entry);
  return persistOverlay();
}

export function setMapField(mapId, field, value) {
  const om = overlayMap(mapId);
  om[field] = value;
  return persistOverlay();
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

/** True when a 'verified' status for this entry comes from this browser's overlay rather than reviewed repo data. */
function locallyClaimed(entryId, m) {
  const om = store.overlay.maps?.[m.id];
  if (!om) return false;
  for (const k of ['positions', 'routes', 'lineups']) if ((om[k] || []).some((e) => e.id === entryId && e.prov?.status === 'verified')) return true;
  return false;
}

/**
 * Effective provenance with honesty downgrades:
 *  - a 'verified' claim with missing/invalid evidence is shown as unverified (downgraded);
 *  - a 'verified' claim that exists only in the local overlay is shown as unverified (localClaim)
 *    until it is committed to data/ through a reviewed pull request.
 */
export function prov(entry, m) {
  const p = provOf(entry, m);
  if (p.status !== 'verified') return p;
  const problems = verificationProblems(p, store.ds.sources);
  if (problems.length) return { ...p, status: 'unverified', downgraded: true, problems };
  if (locallyClaimed(entry.id, m)) return { ...p, status: 'unverified', localClaim: true };
  return p;
}

/** Season-check status for a map, with the same local-claim rule. */
export function seasonStatus(m) {
  const sv = m.seasonVerification || {};
  if (sv.status !== 'verified') return { label: 'season unverified', ok: false };
  if (store.overlay.maps?.[m.id]?.seasonVerification) return { label: `season check pending review (${sv.season})`, ok: false, localClaim: true };
  const cur = store.manifest?.currentSeason;
  if (cur && sv.season !== cur) return { label: `checked for ${sv.season} - stale`, ok: false, stale: true };
  return { label: `verified ${sv.season} · ${sv.gameVersion} · ${sv.date}`, ok: true };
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
