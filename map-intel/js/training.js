// Map-knowledge question generators. Every question is generated from the live dataset.
import * as S from './store.js';
import { label } from './ui.js';

export const TYPES = {
  locate: 'Identify the map location',
  callout: 'Identify the correct callout',
  route: 'Select the safest route',
  lineup: 'Select the correct grenade lineup',
  sightline: 'Identify dangerous sightlines',
  defence: 'Find the strongest defensive position',
  counter: 'Identify the correct counter',
};

const shuffle = (a) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const live = (m, kind) => (m[kind] || []).filter((e) => !S.isStale(e, m));

/** Returns { type, map, prompt, options?:[{id,text}], answer, pick?:{pos,radius}, show:{...render opts}, explain } or null */
export function generate(type, m) {
  const g = GEN[type];
  for (let i = 0; i < 8; i++) { const q = g(m); if (q) return { type, map: m.id, ...q }; }
  return null;
}

const GEN = {
  locate(m) {
    const cs = m.callouts || [];
    if (cs.length < 4) return null;
    const target = pick(cs);
    const opts = shuffle([target, ...shuffle(cs.filter((c) => c.id !== target.id)).slice(0, 3)]);
    return {
      prompt: 'What is the callout for the highlighted location?',
      options: opts.map((c) => ({ id: c.id, text: c.name })), answer: target.id,
      show: { layers: ['grid'], temp: [{ pos: target.pos, cls: 'quiz', r: 22 }] },
      explain: `${target.name}${target.aliases?.length ? ` (also: ${target.aliases.join(', ')})` : ''}.`,
    };
  },
  callout(m) {
    const cs = m.callouts || [];
    if (!cs.length) return null;
    const target = pick(cs);
    return {
      prompt: `Tap the map where "${target.name}" is.`,
      pick: { pos: target.pos, radius: 80 }, answer: target.id,
      show: { layers: ['grid'] },
      explain: `${target.name} is at the marked location.`,
    };
  },
  route(m) {
    const side = pick(['attack', 'defend']);
    const rs = live(m, 'routes').filter((r) => r.side === side || r.side === 'any');
    if (rs.length < 3) return null;
    const opts = shuffle(rs).slice(0, 4);
    const min = Math.min(...opts.map((r) => r.risk));
    if (opts.filter((r) => r.risk === min).length !== 1) return null;
    const ans = opts.find((r) => r.risk === min);
    return {
      prompt: `${label(side)}: which of these routes is the safest (lowest risk)?`,
      options: opts.map((r) => ({ id: r.id, text: `${r.name} (${label(r.type)})` })), answer: ans.id,
      show: { layers: ['routes', 'callouts'], filter: (k, e) => k !== 'routes' || opts.some((o) => o.id === e.id) },
      explain: `${ans.name} has risk ${ans.risk}/5. ${ans.notes || ''}`,
    };
  },
  lineup(m) {
    const ls = live(m, 'lineups');
    if (ls.length < 3) return null;
    const target = pick(ls);
    const opts = shuffle([target, ...shuffle(ls.filter((l) => l.id !== target.id && l.effect !== target.effect)).slice(0, 3)]);
    return {
      prompt: `Which lineup achieves this: "${target.effect}"`,
      options: opts.map((l) => ({ id: l.id, text: `${l.name} (${S.equipment(l.equipment)?.name || l.equipment})` })), answer: target.id,
      show: { layers: ['callouts', 'objectives'] },
      explain: `${target.name}: from ${target.start.desc} - ${target.aim}`,
    };
  },
  sightline(m) {
    const ps = live(m, 'positions').filter((p) => (p.approaches || []).length);
    if (!ps.length) return null;
    const p = pick(ps);
    const visible = (m.callouts || []).filter((c) => p.approaches.includes(c.id));
    const hidden = (m.callouts || []).filter((c) => !p.approaches.includes(c.id) && Math.hypot(c.pos[0] - p.pos[0], c.pos[1] - p.pos[1]) > 120);
    if (!visible.length || hidden.length < 3) return null;
    const ans = pick(visible);
    const opts = shuffle([ans, ...shuffle(hidden).slice(0, 3)]);
    return {
      prompt: `An enemy holds "${p.name}" (marked). Which area is in their sightline - dangerous to cross?`,
      options: opts.map((c) => ({ id: c.id, text: c.name })), answer: ans.id,
      show: { layers: ['positions', 'grid'], filter: (k, e) => k !== 'positions' || e.id === p.id },
      explain: `${p.name} watches: ${visible.map((c) => c.name).join(', ')}.`,
    };
  },
  defence(m) {
    const objs = (m.objectives || []).filter((o) => live(m, 'positions').some((p) => (p.holds || []).includes(o.id)));
    if (!objs.length) return null;
    const o = pick(objs);
    const holders = live(m, 'positions').filter((p) => (p.holds || []).includes(o.id));
    const best = holders.reduce((a, b) => ((b.strength || 0) > (a.strength || 0) ? b : a));
    const others = live(m, 'positions').filter((p) => !(p.holds || []).includes(o.id) || (p.strength || 0) < (best.strength || 0));
    if (others.length < 2) return null;
    const opts = shuffle([best, ...shuffle(others.filter((p) => p.id !== best.id)).slice(0, 3)]);
    return {
      prompt: `Strongest defensive position for ${S.mode(o.mode)?.short || o.mode} ${o.label}?`,
      options: opts.map((p) => ({ id: p.id, text: p.name })), answer: best.id,
      show: { layers: ['objectives', 'callouts'], filter: (k, e) => k !== 'objectives' || e.id === o.id },
      explain: `${best.name} (strength ${best.strength}/5): ${(best.strengths || []).join('; ')}.`,
    };
  },
  counter(m) {
    const ps = live(m, 'positions');
    const cs = S.counters();
    if (!ps.length || cs.length < 4) return null;
    const p = pick(ps);
    const good = cs.filter((c) => (p.categories || []).some((x) => c.appliesTo.includes(x)));
    const bad = cs.filter((c) => !good.includes(c));
    if (!good.length || bad.length < 3) return null;
    const ans = pick(good);
    const opts = shuffle([ans, ...shuffle(bad).slice(0, 3)]);
    return {
      prompt: `An enemy is in "${p.name}" (${(p.categories || []).map(label).join(', ')}). Which counter fits best?`,
      options: opts.map((c) => ({ id: c.id, text: c.title })), answer: ans.id,
      show: { layers: ['positions', 'callouts'], filter: (k, e) => k !== 'positions' || e.id === p.id },
      explain: `${ans.title}: ${ans.steps[0]}`,
    };
  },
};
