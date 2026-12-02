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

/**
 * URL policy for anything rendered as a link, image, video or map image.
 * Allowed: https/http URLs, repo-relative paths (e.g. media/clip.mp4), and data:image/* when allowData.
 * Rejected: javascript:, vbscript:, file:, blob:, protocol-relative and any other scheme.
 */
export function isSafeUrl(u, { allowData = false } = {}) {
  if (u == null || u === '') return true;
  if (typeof u !== 'string') return false;
  const t = u.trim();
  if (/^https?:\/\//i.test(t)) return true;
  if (allowData && /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(t)) return true;
  if (/^[a-z][a-z0-9+.-]*:/i.test(t) || t.startsWith('//') || t.startsWith('\\')) return false;
  return !t.split(/[\\/]/).includes('..');
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Evidence that must accompany every 'verified' claim. All of it lives in prov.evidence. */
export const REQUIRED_EVIDENCE = ['media', 'verifiedOn', 'verifiedBy', 'season', 'gameVersion'];

/** Lists what is missing or wrong for a 'verified' claim (empty array = acceptable, or not claimed). */
export function verificationProblems(prov, sources) {
  if (prov.status !== 'verified') return [];
  const out = [];
  const src = sources.find((s) => s.id === prov.source);
  if (!src) out.push('unknown source');
  else if (src.type === 'seed') out.push('seed source cannot verify');
  const ev = prov.evidence || {};
  for (const k of REQUIRED_EVIDENCE) if (!ev[k] || !String(ev[k]).trim()) out.push(`evidence.${k} missing`);
  if (ev.media && !isSafeUrl(ev.media)) out.push('evidence.media is not an http(s) URL or repo path');
  if (ev.verifiedOn && !ISO_DATE.test(ev.verifiedOn)) out.push('evidence.verifiedOn must be YYYY-MM-DD');
  return out;
}

/** Back-compat boolean form. */
export function isVerifiedClaimValid(prov, sources) {
  return verificationProblems(prov, sources).length === 0;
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
    const vp = verificationProblems(prov, sources);
    if (vp.length) errors.push(`${where}: marked verified with invalid evidence (${vp.join('; ')})`);
  };

  for (const map of ds.maps || []) {
    const W = `map:${map.id}`;
    if (!map.id || !map.name || !map.version) errors.push(`${W}: id, name and version are required`);
    if (!map.defaultProv) errors.push(`${W}: defaultProv missing`);
    else checkProv(`${W}.defaultProv`, map.defaultProv, null);
    const sv = map.seasonVerification || {};
    if (sv.status === 'verified') {
      for (const k of ['season', 'gameVersion', 'date', 'by', 'source']) if (!sv[k]) errors.push(`${W}.seasonVerification: verified check must record '${k}'`);
      if (ds.manifest?.currentSeason && sv.season !== ds.manifest.currentSeason) warnings.push(`${W}: season check is for '${sv.season}', current season is '${ds.manifest.currentSeason}' (stale)`);
    } else warnings.push(`${W}: not verified for the current season`);
    if (map.image?.type === 'raster') {
      const c = map.image.calibration || {};
      if (!isSafeUrl(map.image.src, { allowData: true })) errors.push(`${W}.image.src: unsafe URL`);
      if (!Array.isArray(c.matrix) || c.matrix.length !== 6) errors.push(`${W}.image: raster image without a calibration matrix`);
      for (const k of ['method', 'date', 'refs']) if (!c[k]) errors.push(`${W}.image.calibration: must record '${k}'`);
      if (c.mapVersion && c.mapVersion !== map.version) warnings.push(`${W}.image: calibrated for map version '${c.mapVersion}', current is '${map.version}' (stale calibration)`);
      warnings.push(`${W}.image: calibration is fitted to reference callouts whose coordinates are ${map.defaultProv?.status || 'unverified'} - image alignment does not verify any annotation`);
    }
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
      if (!isSafeUrl(p.image)) errors.push(`${W}.position ${p.id}: unsafe image URL`);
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
      if (l.media && !isSafeUrl(l.media.url)) errors.push(`${W}.lineup ${l.id}: unsafe media URL`);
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

  for (const src of sources) if (!isSafeUrl(src.url)) errors.push(`source ${src.id}: unsafe URL`);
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
