import * as S from '../store.js';
import { renderLibrary } from './library.js';
import { esc, label, equipChip } from '../ui.js';
import { LINEUP_CATEGORIES, SIDES } from '../validate.js';

export function render(el, params, state) {
  renderLibrary(el, params, state, {
    kind: 'lineups',
    title: 'Grenade lineup library',
    intro: 'Every lineup records start, orientation, landmark, aim reference, throw, stance, landing point, effect, timing, counter and verification date. A lineup is only shown as <b>verified</b> when it has a demonstration and a verification date from a non-seed source.',
    favourites: true,
    layers: ['lineups', 'callouts', 'objectives'],
    filters: [
      { key: 'cat', label: 'All categories', values: LINEUP_CATEGORIES.map((c) => [c, label(c)]), test: (e, v) => e.category === v },
      { key: 'equip', label: 'All equipment', values: S.store.ds.equipment.map((x) => [x.id, x.name]), test: (e, v) => e.equipment === v },
      { key: 'side', label: 'Either side', values: SIDES.map((s) => [s, label(s)]), test: (e, v) => e.side === v || e.side === 'any' },
    ],
    card: (e) => `<div class="card-title">${esc(e.name)}</div><div class="chips">${equipChip(e.equipment)} <span class="chip">${esc(label(e.category))}</span></div><div class="small">${esc(e.effect)}</div>`,
  });
}
