import * as S from '../store.js';
import { MapView, routeColor, modeMatch } from '../mapview.js';
import { esc, label, mapSelect, options, $ } from '../ui.js';
import { routeDetail } from '../detail.js';
import { ROUTE_TYPES } from '../validate.js';

export function render(el, params, state) {
  let m = S.map(params.map || state.mapId) || S.maps()[0];
  let modeId = state.mode;
  let type = '';
  let sel = null;
  el.innerHTML = `
    <section class="panel">
      <h2>Route intelligence</h2>
      <p class="muted small">Attacking and defending routes on separate maps. Route length and travel time are shown only when they have been measured in-game; seed routes are unmeasured.</p>
      <div class="filters">${mapSelect('rt-map', m.id)}
        <select id="rt-mode" aria-label="Mode"></select>
        <select id="rt-type" aria-label="Route type">${options(ROUTE_TYPES.map((t) => [t, label(t)]), '', 'All route types')}</select></div>
      <div class="twin">
        <div><h3>Attacking routes</h3><div id="rt-atk"></div><div id="rt-atk-list" class="rlist"></div></div>
        <div><h3>Defending routes</h3><div id="rt-def"></div><div id="rt-def-list" class="rlist"></div></div>
      </div>
      <div id="rt-detail"></div>
    </section>`;
  const atk = new MapView($('#rt-atk', el), { onSelect: (k, id) => { sel = id; draw(); } });
  const def = new MapView($('#rt-def', el), { onSelect: (k, id) => { sel = id; draw(); } });

  function fillModes() {
    if (modeId && !m.modes.find((x) => x.id === modeId)) modeId = '';
    $('#rt-mode', el).innerHTML = options(m.modes.map((x) => [x.id, S.mode(x.id)?.name || x.id]), modeId, 'All recorded modes');
  }
  function routes(side) {
    return (m.routes || []).filter((r) => !S.isStale(r, m) && (r.side === side || r.side === 'any') && modeMatch(r, modeId) && (!type || r.type === type));
  }
  function list(rs) {
    return rs.map((r) => `<button class="rrow ${r.id === sel ? 'sel' : ''}" data-id="${esc(r.id)}"><i style="background:${routeColor(r.type)}"></i>${esc(r.name)} <span class="muted small">${esc(label(r.type))} · risk ${r.risk}/5 · ${r.measured ? 'measured' : 'unmeasured'}</span></button>`).join('') || '<p class="muted small">No routes recorded for this filter.</p>';
  }
  function draw() {
    const base = { mode: modeId, layers: new Set(['routes', 'callouts', 'objectives', 'spawns']), highlight: sel };
    atk.render(m, { ...base, side: 'attack', filter: (k, e) => k !== 'routes' || routes('attack').some((r) => r.id === e.id) });
    def.render(m, { ...base, side: 'defend', filter: (k, e) => k !== 'routes' || routes('defend').some((r) => r.id === e.id) });
    $('#rt-atk-list', el).innerHTML = list(routes('attack'));
    $('#rt-def-list', el).innerHTML = list(routes('defend'));
    const r = (m.routes || []).find((x) => x.id === sel);
    $('#rt-detail', el).innerHTML = r ? routeDetail(r, m) : '';
  }
  el.addEventListener('click', (e) => { const b = e.target.closest('.rrow'); if (b) { sel = b.dataset.id; draw(); } });
  $('#rt-map', el).addEventListener('change', (e) => { m = S.map(e.target.value); state.mapId = m.id; state.save(); sel = null; fillModes(); draw(); });
  $('#rt-mode', el).addEventListener('change', (e) => { modeId = e.target.value; draw(); });
  $('#rt-type', el).addEventListener('change', (e) => { type = e.target.value; draw(); });
  fillModes();
  draw();
}
