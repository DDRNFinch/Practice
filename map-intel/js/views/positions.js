import { renderLibrary } from './library.js';
import { esc, label } from '../ui.js';
import { POSITION_CATEGORIES, SIDES } from '../validate.js';

export function render(el, params, state) {
  renderLibrary(el, params, state, {
    kind: 'positions',
    title: 'Positioning intelligence',
    intro: 'Strategic positions with coordinates, facing, weapons, approaches, strengths, vulnerabilities and counter routes. Warnings flag positions that are easily countered by grenades, alternate angles or flanks.',
    layers: ['positions', 'sightlines', 'callouts', 'objectives'],
    filters: [
      { key: 'cat', label: 'All categories', values: POSITION_CATEGORIES.map((c) => [c, label(c)]), test: (e, v) => (e.categories || []).includes(v) },
      { key: 'side', label: 'Either side', values: SIDES.map((s) => [s, label(s)]), test: (e, v) => e.side === v || e.side === 'any' },
      { key: 'warn', label: 'Any risk', values: [['grenade', 'Grenade-vulnerable'], ['angle', 'Alternate-angle risk'], ['flank', 'Flank risk'], ['none', 'No recorded warnings']], test: (e, v) => (v === 'none' ? !(e.warnings || []).length : (e.warnings || []).some((w) => w.type === v)) },
      { key: 'weapon', label: 'Any weapon', values: [['Sniper', 'Sniper'], ['Marksman', 'Marksman'], ['Assault Rifle', 'Assault Rifle'], ['SMG', 'SMG'], ['Shotgun', 'Shotgun'], ['LMG', 'LMG']], test: (e, v) => (e.weapons || []).includes(v) },
    ],
    card: (e) => `<div class="card-title">${esc(e.name)}</div><div class="chips">${(e.categories || []).map((c) => `<span class="chip">${esc(label(c))}</span>`).join(' ')}</div>
      <div class="small">${esc((e.weapons || []).join(' / '))}${(e.warnings || []).length ? ` <span class="warnflag" title="Has counter warnings">&#9888; ${(e.warnings || []).length}</span>` : ''}</div>`,
  });
}
