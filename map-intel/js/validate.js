// Data validation shared by the browser (Data tab) and node (scripts/validate-data.mjs).
// Returns { errors: [], warnings: [] }. Errors break integrity; warnings are honesty / staleness notices.

export const CONFIDENCE = ['high', 'medium', 'low'];
export const STATUS = ['verified', 'reviewed', 'unverified', 'disputed'];
export const POSITION_CATEGORIES = ['power', 'headglitch', 'sniper', 'ambush', 'camping', 'defensive', 'objective', 'rotation', 'escape', 'flanking', 'antisniper'];
export const ROUTE_TYPES = ['fastest', 'safe', 'flank', 'rotation', 'retake', 'overwatch', 'escape'];
export const LINEUP_CATEGORIES = ['spawn', 'preaim', 'bombsite', 'anticamper', 'defensive', 'retake', 'objective', 'escape'];
export const SIDES = ['attack', 'defend', 'any'];
export const SND_ATTACK_PLAYS = ['fast-a', 'fast-b', 'mid-control', 'split', 'fake', 'lurk', 'plant', 'post-plant', 'retake-survival'];
export const SND_DEFEND_PLAYS = ['a-site', 'b-site', 'mid-control', 'aggressive-open', 'passive', 'anti-rush', 'retake', 'defuse', 'clutch'];
// Fields that would imply live game data. Their presence is rejected (Module H security rule).
const FORBIDDEN_KEYS = ['liveEnemy', 'enemyPositions', 'radar', 'wallhack', 'memoryOffset', 'inputMacro', 'autoAim'];

const inBounds = (p) => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === 'number' && n >= 0 && n <= 1000);

/** Effective provenance for an entry (entry.prov overrides map default). */
export function provOf(entry, map) {
  return Object.assign({}, map?.defaultProv || {}, entry?.prov || {});
}

/** A claim of 'verified' is only honoured when it has evidence and a non-seed source. */
export function isVerifiedClaimValid(prov, sources, entry) {
  if (prov.status !== 'verified') return true;
  const src = sources.find((s) => s.id === prov.source);
  const ev = prov.evidence || {};
  const media = ev.media || entry?.media;
  return !!(src && src.type !== 'seed' && media && (ev.verifiedOn || entry?.verifiedOn));
}

function scanForbidden(obj, path, errors) {
  if (!obj || typeof obj !== 'object') return;
  for (const k of Object.keys(obj)) {
    if (FORBIDDEN_KEYS.includes(k)) errors.push(`${path}.${k}: live-gameplay field not permitted (security rule)`);
    scanForbidden(obj[k], `${path}.${k}`, errors);
  }
}

export function validateDataset(ds) {
  const errors = [];
  const warnings = [];
  const modeIds = new Set((ds.modes || []).map((m) => m.id));
  const equipIds = new Set((ds.equipment || []).map((e) => e.id));
  const sources = ds.sources || [];
  const sourceIds = new Set(sources.map((s) => s.id));
  const profileIds = new Set((ds.playstyles || []).map((p) => p.id));
  const seen = new Set();

  scanForbidden(ds, 'dataset', errors);

  const checkProv = (where, prov, entry) => {
    if (prov.source && !sourceIds.has(prov.source)) errors.push(`${where}: unknown source '${prov.source}'`);
    if (prov.confidence && !CONFIDENCE.includes(prov.confidence)) errors.push(`${where}: bad confidence '${prov.confidence}'`);
    if (prov.status && !STATUS.includes(prov.status)) errors.push(`${where}: bad status '${prov.status}'`);
    if (!prov.source || !prov.date || !prov.confidence) errors.push(`${where}: provenance must record source, date and confidence`);
    if (!isVerifiedClaimValid(prov, sources, entry)) errors.push(`${where}: marked verified without demonstration media + verification date + non-seed source`);
  };

  for (const map of ds.maps || []) {
    const W = `map:${map.id}`;
    if (!map.id || !map.name || !map.version) errors.push(`${W}: id, name and version are required`);
    if (!map.defaultProv) errors.push(`${W}: defaultProv missing`);
    else checkProv(`${W}.defaultProv`, map.defaultProv, null);
    if (map.seasonVerification?.status !== 'verified') warnings.push(`${W}: not verified for the current season`);
    const mapModes = new Set((map.modes || []).map((m) => m.id));
    for (const m of mapModes) if (!modeIds.has(m)) errors.push(`${W}: unknown mode '${m}'`);
    if (!mapModes.size) warnings.push(`${W}: no supported modes recorded`);

    const ids = new Set();
    const reg = (kind, e) => {
      const key = `${map.id}/${e.id}`;
      if (!e.id) errors.push(`${W}.${kind}: entry without id`);
      else if (seen.has(key)) errors.push(`${W}.${kind}: duplicate id '${e.id}'`);
      seen.add(key);
      ids.add(e.id);
    };
    const modesOk = (where, modes) => {
      for (const m of modes || []) if (!mapModes.has(m)) errors.push(`${where}: mode '${m}' is not recorded as supported on this map`);
    };

    for (const z of map.layout?.zones || []) for (const p of z.poly || []) if (!inBounds(p)) errors.push(`${W}.zone ${z.id}: point out of bounds`);
    for (const c of map.callouts || []) { reg('callouts', c); if (!inBounds(c.pos)) errors.push(`${W}.callout ${c.id}: pos out of bounds`); }
    for (const s of map.spawns || []) { reg('spawns', s); if (!inBounds(s.pos)) errors.push(`${W}.spawn ${s.id}: bad pos`); modesOk(`${W}.spawn ${s.id}`, s.modes); }
    for (const o of map.objectives || []) { reg('objectives', o); if (!inBounds(o.pos)) errors.push(`${W}.objective ${o.id}: bad pos`); modesOk(`${W}.objective ${o.id}`, [o.mode]); }
    for (const l of map.lanes || []) { reg('lanes', l); if (!(l.path || []).every(inBounds)) errors.push(`${W}.lane ${l.id}: bad path`); }
    for (const e of map.engagements || []) { reg('engagements', e); if (!inBounds(e.pos)) errors.push(`${W}.engagement ${e.id}: bad pos`); }

    const versioned = (kind, e) => {
      const where = `${W}.${kind} ${e.id}`;
      if (!e.mapVersion) errors.push(`${where}: mapVersion required`);
      else if (e.mapVersion !== map.version) warnings.push(`${where}: annotated for map version '${e.mapVersion}' but current is '${map.version}' (stale - hidden by default)`);
      checkProv(where, provOf(e, map), e);
      modesOk(where, e.modes);
      if (e.side && !SIDES.includes(e.side)) errors.push(`${where}: bad side '${e.side}'`);
    };

    for (const p of map.positions || []) {
      reg('positions', p); versioned('position', p);
      if (!inBounds(p.pos)) errors.push(`${W}.position ${p.id}: bad pos`);
      for (const c of p.categories || []) if (!POSITION_CATEGORIES.includes(c)) errors.push(`${W}.position ${p.id}: bad category '${c}'`);
      for (const s of p.sightlines || []) if (!inBounds(s)) errors.push(`${W}.position ${p.id}: bad sightline`);
    }
    for (const r of map.routes || []) {
      reg('routes', r); versioned('route', r);
      if (!ROUTE_TYPES.includes(r.type)) errors.push(`${W}.route ${r.id}: bad type '${r.type}'`);
      if (!(r.path || []).length || !(r.path || []).every(inBounds)) errors.push(`${W}.route ${r.id}: bad path`);
      if (r.measured && (!r.measured.method || !r.measured.date)) errors.push(`${W}.route ${r.id}: measured length/time must record method and date`);
      for (const pr of r.profiles || []) if (!profileIds.has(pr)) errors.push(`${W}.route ${r.id}: unknown profile '${pr}'`);
    }
    for (const l of map.lineups || []) {
      reg('lineups', l); versioned('lineup', l);
      if (!LINEUP_CATEGORIES.includes(l.category)) errors.push(`${W}.lineup ${l.id}: bad category '${l.category}'`);
      if (!equipIds.has(l.equipment)) errors.push(`${W}.lineup ${l.id}: unknown equipment '${l.equipment}'`);
      if (!inBounds(l.start?.pos) || !inBounds(l.land?.pos)) errors.push(`${W}.lineup ${l.id}: start/land pos invalid`);
      for (const f of ['orientation', 'landmark', 'aim', 'throw', 'stance', 'effect', 'timing', 'counter']) if (!l[f]) errors.push(`${W}.lineup ${l.id}: missing '${f}'`);
      if (!l.media) warnings.push(`${W}.lineup ${l.id}: no demonstration media - cannot be verified`);
    }

    const refCheck = (where, kind, list) => {
      const pool = new Set((map[kind] || []).map((x) => x.id));
      for (const id of list || []) if (!pool.has(id)) errors.push(`${where}: unknown ${kind} reference '${id}'`);
    };
    for (const p of map.positions || []) refCheck(`${W}.position ${p.id}.counterRoutes`, 'routes', p.counterRoutes);
    for (const side of ['attack', 'defend']) {
      const plays = map.snd?.[side] || [];
      const required = side === 'attack' ? SND_ATTACK_PLAYS : SND_DEFEND_PLAYS;
      if (mapModes.has('snd')) for (const req of required) if (!plays.find((p) => p.id === req)) warnings.push(`${W}.snd.${side}: missing play '${req}'`);
      for (const play of plays) {
        const where = `${W}.snd.${side}.${play.id}`;
        refCheck(where, 'routes', play.links?.routes);
        refCheck(where, 'lineups', play.links?.lineups);
        refCheck(where, 'positions', play.links?.positions);
      }
    }
  }

  for (const c of ds.counters || []) {
    for (const g of c.grenades || []) if (!equipIds.has(g)) errors.push(`counter ${c.id}: unknown equipment '${g}'`);
    for (const p of c.vsProfiles || []) if (!profileIds.has(p)) errors.push(`counter ${c.id}: unknown profile '${p}'`);
  }
  for (const r of ds.coachRules || []) if (!profileIds.has(r.suggest)) errors.push(`coach rule ${r.id}: unknown profile '${r.suggest}'`);
  for (const cat of ds.catalogue?.maps || []) {
    if (cat.detail && !(ds.maps || []).find((m) => m.id === cat.id)) errors.push(`catalogue ${cat.id}: marked detailed but no map file loaded`);
    for (const m of cat.competitive?.modes || []) if (!modeIds.has(m)) errors.push(`catalogue ${cat.id}: unknown mode '${m}'`);
  }
  return { errors, warnings };
}
