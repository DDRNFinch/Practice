// Pure merge helpers used to layer user/imported data packs over the base JSON files.
// Arrays of objects with `id` merge by id (entry with `_delete: true` removes it);
// plain objects merge recursively; anything else is replaced.

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const isIdArray = (a) => Array.isArray(a) && a.length > 0 && a.every((x) => isObj(x) && 'id' in x);

export function deepMerge(base, over) {
  if (over === undefined) return clone(base);
  if (Array.isArray(over) && over.length === 0 && Array.isArray(base)) return clone(base);
  if (isIdArray(over) && (Array.isArray(base) || base === undefined)) return mergeById(base || [], over);
  if (isObj(base) && isObj(over)) {
    const out = clone(base);
    for (const k of Object.keys(over)) out[k] = deepMerge(base[k], over[k]);
    return out;
  }
  return clone(over);
}

export function mergeById(base, over) {
  const out = base.map(clone);
  for (const o of over) {
    const i = out.findIndex((b) => b.id === o.id);
    if (o._delete) { if (i >= 0) out.splice(i, 1); continue; }
    if (i >= 0) out[i] = deepMerge(out[i], o);
    else out.push(clone(o));
  }
  return out;
}

export function clone(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

/** Normalise an imported pack: a bare map file becomes { maps: { id: map } }. */
export function normalisePack(pack) {
  if (!isObj(pack)) throw new Error('Pack must be a JSON object');
  if (pack.id && pack.version && pack.layout) return { maps: { [pack.id]: pack } };
  if (Array.isArray(pack.maps)) {
    const maps = {};
    for (const m of pack.maps) maps[m.id] = m;
    return { ...pack, maps };
  }
  return pack;
}

/** Combine base files + overlay into a dataset. base.maps is an array; overlay.maps is keyed by id. */
export function buildDataset(base, overlay = {}) {
  const ds = {};
  for (const k of Object.keys(base)) if (k !== 'maps') ds[k] = deepMerge(base[k], overlay[k]);
  for (const k of Object.keys(overlay)) if (!(k in base) && k !== 'maps') ds[k] = clone(overlay[k]);
  const maps = base.maps.map(clone);
  for (const [id, om] of Object.entries(overlay.maps || {})) {
    const i = maps.findIndex((m) => m.id === id);
    if (om._delete) { if (i >= 0) maps.splice(i, 1); continue; }
    if (i >= 0) maps[i] = deepMerge(maps[i], om);
    else maps.push(clone(om));
  }
  ds.maps = maps;
  return ds;
}
