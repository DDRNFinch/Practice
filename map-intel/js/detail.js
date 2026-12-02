// Detail renderers shared by the Explorer side panel and the library tabs.
import * as S from './store.js';
import { esc, coord, label, provBlock, equipChip, modeChips, safeUrl } from './ui.js';
import { load, KEYS } from './storage.js';

export const PRACTICE_STEPS = [
  'Watched the demonstration',
  'Found the start position',
  'Matched orientation, landmark and aim reference',
  'Landed it 3 times in a private match',
  'Used it successfully in a real match',
];

const list = (arr) => (arr?.length ? `<ul>${arr.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<span class="muted">-</span>');
const refLinks = (m, ids, kind) => (ids?.length
  ? ids.map((id) => `<a href="#/explorer?map=${esc(m.id)}&focus=${esc(id)}" class="ref">${esc(S.calloutName(m, id))}</a>`).join(', ')
  : '<span class="muted">-</span>');

export function isFav(id) { return (load(KEYS.favourites, []) || []).includes(id); }
export function practiceOf(id) { return (load(KEYS.practice, {}) || {})[id] || []; }

function staleNote(e, m) {
  return S.isStale(e, m) ? `<div class="alert bad stale-note"><span class="badge bad">STALE</span> Annotated for map version <b>${esc(e.mapVersion)}</b>; current version is <b>${esc(m.version)}</b>. Re-check before use.</div>` : '';
}

export function lineupDetail(l, m) {
  const p = S.prov(l, m);
  const done = practiceOf(l.id);
  const media = safeUrl(l.media?.url)
    ? (l.media.type === 'video'
      ? `<video src="${esc(l.media.url)}" controls preload="metadata"></video>`
      : `<img src="${esc(l.media.url)}" alt="Demonstration of ${esc(l.name)}">`)
    : '<div class="alert warn">No demonstration image or video recorded. This lineup is <b>not verified</b> - test it in a private match before relying on it.</div>';
  return `<article class="detail">
    <header><h3>${esc(l.name)}</h3>
      <button class="fav ${isFav(l.id) ? 'on' : ''}" data-action="fav" data-id="${esc(l.id)}" title="Favourite">&#9733;</button></header>
    ${staleNote(l, m)}
    <div class="chips">${equipChip(l.equipment)} <span class="chip">${esc(label(l.category))}</span> <span class="chip">${esc(label(l.side))}</span> ${modeChips(l.modes)}</div>
    <dl class="kv">
      <dt>Map</dt><dd>${esc(m.name)} <span class="muted">(${esc(l.mapVersion)})</span></dd>
      <dt>Start</dt><dd>${esc(l.start.desc)} <span class="muted">${coord(l.start.pos)}</span></dd>
      <dt>Orientation</dt><dd>${esc(l.orientation)}</dd>
      <dt>Landmark</dt><dd>${esc(l.landmark)}</dd>
      <dt>Aim reference</dt><dd>${esc(l.aim)}</dd>
      <dt>Throw</dt><dd>${esc(l.throw)}</dd>
      <dt>Stance</dt><dd>${esc(l.stance)}</dd>
      <dt>Lands</dt><dd>${esc(l.land.desc)} <span class="muted">${coord(l.land.pos)}</span></dd>
      <dt>Effect</dt><dd>${esc(l.effect)}</dd>
      <dt>Timing</dt><dd>${esc(l.timing)}</dd>
      <dt>Defensive counter</dt><dd>${esc(l.counter)}</dd>
      <dt>Verification date</dt><dd>${esc(l.verifiedOn || 'Not verified')}</dd>
    </dl>
    <div class="media">${media}</div>
    <h4>Practice checklist</h4>
    <ul class="checklist">${PRACTICE_STEPS.map((s, i) => `<li><label><input type="checkbox" data-action="practice" data-id="${esc(l.id)}" data-step="${i}" ${done.includes(i) ? 'checked' : ''}> ${esc(s)}</label></li>`).join('')}</ul>
    ${provBlock(p)}
  </article>`;
}

export function positionDetail(pos, m) {
  const p = S.prov(pos, m);
  const warn = (pos.warnings || []).map((w) => `<div class="alert warn"><b>${esc(w.type === 'grenade' ? 'Grenade risk' : w.type === 'flank' ? 'Flank risk' : 'Alternate angle')}:</b> ${esc(w.text)}</div>`).join('');
  return `<article class="detail">
    <header><h3>${esc(pos.name)}</h3></header>
    ${staleNote(pos, m)}
    <div class="chips">${(pos.categories || []).map((c) => `<span class="chip">${esc(label(c))}</span>`).join(' ')} <span class="chip">${esc(label(pos.side || 'any'))}</span> ${modeChips(pos.modes)}</div>
    ${warn}
    ${safeUrl(pos.image) ? `<img src="${esc(pos.image)}" alt="${esc(pos.name)}">` : '<p class="muted small">No position image recorded.</p>'}
    <dl class="kv">
      <dt>Map</dt><dd>${esc(m.name)} <span class="muted">(${esc(pos.mapVersion)})</span></dd>
      <dt>Coordinates</dt><dd>${coord(pos.pos)}</dd>
      <dt>Facing</dt><dd>${esc(pos.facing)}&deg; (${compass(pos.facing)})</dd>
      <dt>Weapons</dt><dd>${esc((pos.weapons || []).join(', '))}</dd>
      <dt>Visible approaches</dt><dd>${refLinks(m, pos.approaches)}</dd>
      <dt>Engagement ranges</dt><dd>${esc((pos.ranges || []).join(', '))} <span class="muted small">(qualitative - not measured)</span></dd>
      <dt>Strengths</dt><dd>${list(pos.strengths)}</dd>
      <dt>Vulnerabilities</dt><dd>${list(pos.vulnerabilities)}</dd>
      <dt>Counter-attack routes</dt><dd>${refLinks(m, pos.counterRoutes)}</dd>
      <dt>Reposition</dt><dd>${esc(pos.rotateAfter)}</dd>
      <dt>Holds</dt><dd>${refLinks(m, pos.holds)}</dd>
    </dl>
    ${provBlock(p)}
  </article>`;
}

export function routeDetail(r, m) {
  const p = S.prov(r, m);
  const meas = r.measured
    ? `${r.measured.length_m ?? '?'} m, ${r.measured.time_s ?? '?'} s <span class="muted">(${esc(r.measured.method)}, ${esc(r.measured.date)})</span>`
    : '<span class="muted">Not measured - length and travel time are only shown once measured in-game.</span>';
  return `<article class="detail">
    <header><h3>${esc(r.name)}</h3></header>
    ${staleNote(r, m)}
    <div class="chips"><span class="chip">${esc(label(r.type))}</span> <span class="chip">${esc(label(r.side))}</span> ${modeChips(r.modes)}</div>
    <dl class="kv">
      <dt>From / to</dt><dd>${refLinks(m, [r.from])} &rarr; ${refLinks(m, [r.to])}</dd>
      <dt>Risk</dt><dd>${'&#9679;'.repeat(r.risk || 0)}${'&#9675;'.repeat(5 - (r.risk || 0))} (${r.risk}/5)</dd>
      <dt>Length / time</dt><dd>${meas}</dd>
      <dt>Suits</dt><dd>${esc((r.profiles || []).map((x) => S.playstyle(x)?.name || x).join(', '))}</dd>
      <dt>Notes</dt><dd>${esc(r.notes || '-')}</dd>
    </dl>
    ${provBlock(p)}
  </article>`;
}

export function simpleDetail(kind, e, m) {
  const name = e.name || e.label || e.id;
  let body = `<dl class="kv"><dt>Type</dt><dd>${esc(kind.replace(/s$/, ''))}</dd>`;
  if (e.pos) body += `<dt>Coordinates</dt><dd>${coord(e.pos)}</dd>`;
  if (e.aliases?.length) body += `<dt>Also called</dt><dd>${esc(e.aliases.join(', '))}</dd>`;
  if (e.mode) body += `<dt>Mode</dt><dd>${esc(S.mode(e.mode)?.name || e.mode)}</dd>`;
  if (e.modes) body += `<dt>Modes</dt><dd>${modeChips(e.modes)}</dd>`;
  if (e.side) body += `<dt>Side</dt><dd>${esc(label(e.side))}</dd>`;
  if (e.note) body += `<dt>Note</dt><dd>${esc(e.note)}</dd>`;
  if (e.kind) body += `<dt>Kind</dt><dd>${esc(e.kind)}</dd>`;
  body += '</dl>';
  return `<article class="detail"><header><h3>${esc(name)}</h3></header>${body}${provBlock(S.prov(e, m))}</article>`;
}

export function detailFor(kind, e, m) {
  if (kind === 'lineups') return lineupDetail(e, m);
  if (kind === 'positions') return positionDetail(e, m);
  if (kind === 'routes') return routeDetail(e, m);
  return simpleDetail(kind, e, m);
}

export function compass(deg) {
  return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}
