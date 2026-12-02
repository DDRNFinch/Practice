// Playstyle coach engine. Fully data-driven: profile weights (playstyles.json), map traits, annotations
// and match-review rules (coach-rules.json) can all be edited without rebuilding.
import * as S from './store.js';
import { modeMatch } from './mapview.js';

const TRAIT_NAMES = { size: 'map size', longSightlines: 'long sightlines', verticality: 'verticality', cqb: 'close-quarters density', flankRoutes: 'flank routes' };

export function suitability(profile, map, modeId) {
  let score = 50;
  const parts = [];
  for (const [k, w] of Object.entries(profile.traitWeights || {})) {
    const t = map.traits?.[k] ?? 3;
    const d = w * (t - 3) * 4;
    score += d;
    if (d) parts.push({ text: `${d > 0 ? '+' : ''}${d} ${TRAIT_NAMES[k] || k} (${t}/5)`, d });
  }
  const mb = profile.modeBias?.[modeId] ?? 0;
  score += mb;
  if (mb) parts.push({ text: `${mb > 0 ? '+' : ''}${mb} suits ${S.mode(modeId)?.name || modeId}`, d: mb });
  parts.sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  return { score: Math.max(0, Math.min(100, Math.round(score))), reasons: parts.map((p) => p.text) };
}

const sideOk = (e, modeId, side) => !S.mode(modeId)?.sided || !e.side || e.side === 'any' || e.side === side;

export function recommend(profile, map, modeId, side) {
  const routes = (map.routes || []).filter((r) => !S.isStale(r, map) && modeMatch(r, modeId) && sideOk(r, modeId, side));
  // Earlier entries in profile.routeTypes are preferred; side-specific annotations beat generic ones.
  const typeScore = (t) => { const i = profile.routeTypes.indexOf(t); return i < 0 ? 0 : profile.routeTypes.length - i; };
  const sideBonus = (e) => (S.mode(modeId)?.sided && e.side === side ? 1.5 : 0);
  const route = best(routes, (r) => ((r.profiles || []).includes(profile.id) ? 3 : 0) + typeScore(r.type) + sideBonus(r) - (r.risk || 3) * 0.2);
  const positions = (map.positions || []).filter((p) => !S.isStale(p, map) && modeMatch(p, modeId) && sideOk(p, modeId, side));
  const position = best(positions, (p) => (p.categories || []).filter((c) => profile.positionCategories.includes(c)).length * 2 + (p.strength || 0) * 0.5 + sideBonus(p));
  const obj = profile.objectives?.[modeId] || profile.objectives?.default || {};
  let weapon = profile.weapons.join(' / ');
  if ((map.traits?.longSightlines ?? 3) >= 4 && !profile.weapons.includes(profile.longRangeAlt)) weapon += ` - carry a ${profile.longRangeAlt} class for this map's long lanes`;
  if ((map.traits?.cqb ?? 3) >= 4 && profile.id === 'sniper') weapon += ' - consider a Marksman over a bolt-action here';
  const risks = [...(profile.risks || [])];
  for (const w of position?.warnings || []) risks.push(`${position.name}: ${w.text}`);
  const counters = S.counters().filter((c) => (c.vsProfiles || []).includes(profile.id));
  return { route, position, weapon, main: obj.main, secondary: obj.secondary, risks, counters };
}

function best(list, scoreFn) {
  let top = null; let s = -Infinity;
  for (const x of list) { const v = scoreFn(x); if (v > s) { s = v; top = x; } }
  return top;
}

// ---------- match review ----------
export function metrics(match) {
  return {
    profile: match.profile, mode: match.mode, map: match.map,
    kd: +(match.kills / Math.max(1, match.deaths)).toFixed(2),
    objScore: Number(match.objScore) || 0,
    won: !!match.won,
    deathsFrom: match.deathsFrom || 'unknown',
    range: match.range || 'unknown',
  };
}

function test(cond, val) {
  if (Array.isArray(cond)) return cond.includes(val);
  if (cond && typeof cond === 'object') {
    if ('eq' in cond && val !== cond.eq) return false;
    if ('lt' in cond && !(val < cond.lt)) return false;
    if ('lte' in cond && !(val <= cond.lte)) return false;
    if ('gt' in cond && !(val > cond.gt)) return false;
    if ('gte' in cond && !(val >= cond.gte)) return false;
    if ('in' in cond && !cond.in.includes(val)) return false;
    return true;
  }
  return cond === val;
}

export function reviewMatch(match, history = []) {
  const mt = metrics(match);
  const out = [];
  for (const r of S.store.ds.coachRules || []) {
    if (Object.entries(r.when).every(([k, c]) => test(c, mt[k])) && r.suggest !== mt.profile) {
      out.push({ profile: r.suggest, reason: r.reason, rule: r.id });
    }
  }
  // Trend: three recent matches on the same profile with K/D < 0.8 -> suggest the best-suited alternative.
  const recent = history.filter((h) => h.profile === match.profile).slice(-3);
  if (recent.length === 3 && recent.every((h) => metrics(h).kd < 0.8)) {
    const m = S.map(match.map);
    if (m) {
      const ranked = S.playstyles().filter((p) => p.id !== match.profile).map((p) => ({ p, s: suitability(p, m, match.mode).score })).sort((a, b) => b.s - a.s);
      if (ranked[0]) out.push({ profile: ranked[0].p.id, reason: `Three recent matches as ${S.playstyle(match.profile)?.name} below 0.8 K/D. ${ranked[0].p.name} rates ${ranked[0].s}/100 for ${m.name} ${S.mode(match.mode)?.short || ''}.`, rule: 'trend-3' });
    }
  }
  const seen = new Set();
  return { metrics: mt, suggestions: out.filter((s) => (seen.has(s.profile) ? false : seen.add(s.profile))) };
}
