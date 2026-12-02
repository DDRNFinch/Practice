// Small DOM/formatting helpers. All data-derived strings go through esc() - imported packs are untrusted.
import * as S from './store.js';

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function gridRef(pos) {
  if (!pos) return '-';
  const col = 'ABCDEFGHIJ'[Math.min(9, Math.floor(pos[0] / 100))];
  const row = Math.min(10, Math.floor(pos[1] / 100) + 1);
  return `${col}${row}`;
}

export const coord = (pos) => (pos ? `${gridRef(pos)} (${Math.round(pos[0])}, ${Math.round(pos[1])})` : '-');

const LABELS = {
  spawn: 'Spawn', preaim: 'Pre-aim', bombsite: 'Bombsite', anticamper: 'Anti-camper', defensive: 'Defensive',
  retake: 'Retake', objective: 'Objective', escape: 'Emergency escape',
  power: 'Power position', headglitch: 'Head glitch', sniper: 'Sniper', ambush: 'Ambush', camping: 'Camping',
  rotation: 'Rotation', flanking: 'Flanking', antisniper: 'Anti-sniper',
  fastest: 'Fastest', safe: 'Safe', flank: 'Flank', overwatch: 'Sniper overwatch',
  attack: 'Attacking', defend: 'Defending', any: 'Either side',
};
export const label = (k) => LABELS[k] || k;

export function provBadge(p) {
  const cls = p.status === 'verified' ? 'ok' : p.status === 'disputed' ? 'bad' : p.status === 'reviewed' ? 'mid' : 'warn';
  const src = S.source(p.source);
  return `<span class="badge ${cls}" title="${esc(src?.title || p.source)}">${esc(p.status || 'unverified')}${p.downgraded ? ' (claim lacks evidence)' : ''}</span>
    <span class="badge conf-${esc(p.confidence)}">confidence: ${esc(p.confidence)}</span>`;
}

export function provBlock(p) {
  const src = S.source(p.source);
  return `<div class="prov">
    <div>${provBadge(p)}</div>
    <dl class="kv small">
      <dt>Source</dt><dd>${esc(src?.title || p.source)}${src?.url ? ` - <a href="${esc(src.url)}" target="_blank" rel="noopener">link</a>` : ''}</dd>
      <dt>Recorded</dt><dd>${esc(p.date || 'unknown')}</dd>
      ${p.evidence?.verifiedOn ? `<dt>Verified</dt><dd>${esc(p.evidence.verifiedOn)} by ${esc(p.evidence.verifiedBy || 'unknown')}</dd>` : ''}
    </dl></div>`;
}

export function equipChip(id) {
  const e = S.equipment(id);
  return `<span class="chip" style="--c:${esc(e?.color || '#888')}">${esc(e?.name || id)}</span>`;
}

export function modeChips(ids) {
  return (ids || []).map((m) => `<span class="chip mode">${esc(S.mode(m)?.short || m)}</span>`).join(' ') || '<span class="muted">all recorded modes</span>';
}

export function mapSelect(id, selected, { all = false } = {}) {
  return `<select id="${id}">${all ? '<option value="">All maps</option>' : ''}${S.maps().map((m) => `<option value="${esc(m.id)}" ${m.id === selected ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>`;
}

export function options(list, selected, allLabel) {
  return (allLabel ? `<option value="">${esc(allLabel)}</option>` : '') +
    list.map(([v, t]) => `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(t)}</option>`).join('');
}

export function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

export function download(name, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function matchesText(entry, q) {
  if (!q) return true;
  return JSON.stringify(entry, (k, v) => (k === '_map' ? v.name : v)).toLowerCase().includes(q.toLowerCase());
}
