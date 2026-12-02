import * as S from '../store.js';
import { MapView, ALL_LAYERS, routeColor } from '../mapview.js';
import { esc, label, coord, toast, $ } from '../ui.js';
import { detailFor } from '../detail.js';
import { POSITION_CATEGORIES, ROUTE_TYPES } from '../validate.js';

const LAYER_LABELS = { callouts: 'Callouts', spawns: 'Spawns', objectives: 'Objectives / bomb sites', lanes: 'Lanes', engagements: 'Engagement areas', routes: 'Recommended routes', positions: 'Positions', sightlines: 'Sniper / position sightlines', lineups: 'Grenade trajectories', grid: 'Grid' };
const ui = { layers: new Set(['callouts', 'spawns', 'objectives', 'lanes', 'routes', 'positions', 'lineups']), posCats: new Set(), routeTypes: new Set(), stale: false, edit: false, sel: null, landEdit: false };

export function render(el, params, state) {
  if (params.map && S.map(params.map)) state.mapId = params.map;
  let m = S.map(state.mapId) || S.maps()[0];
  state.mapId = m.id;
  if (state.mode && !m.modes.find((x) => x.id === state.mode)) state.mode = m.modes[0]?.id || '';
  if (params.focus) { const hit = S.findIn(m, params.focus); if (hit) ui.sel = { kind: hit.kind, id: params.focus }; }

  el.innerHTML = `
  <div class="explorer">
    <aside class="panel controls">
      <label>Map ${mapSel(m)}</label>
      <label>Mode <select id="ex-mode"><option value="">All recorded modes</option>${m.modes.map((x) => `<option value="${esc(x.id)}" ${x.id === state.mode ? 'selected' : ''}>${esc(S.mode(x.id)?.name || x.id)}</option>`).join('')}</select></label>
      <div class="seg" id="ex-side">${['attack', 'defend'].map((s) => `<button data-side="${s}" class="${state.side === s ? 'on' : ''}">${label(s)}</button>`).join('')}</div>
      <p class="muted small" id="ex-side-note"></p>
      <fieldset><legend>Layers</legend>${ALL_LAYERS.map((l) => `<label class="chk"><input type="checkbox" data-layer="${l}" ${ui.layers.has(l) ? 'checked' : ''}> ${LAYER_LABELS[l]}</label>`).join('')}</fieldset>
      <fieldset><legend>Position types</legend><div class="chips">${POSITION_CATEGORIES.map((c) => `<button class="chip toggle ${ui.posCats.has(c) ? 'on' : ''}" data-pc="${c}">${label(c)}</button>`).join('')}</div></fieldset>
      <fieldset><legend>Route types</legend><div class="chips">${ROUTE_TYPES.map((c) => `<button class="chip toggle ${ui.routeTypes.has(c) ? 'on' : ''}" data-rt="${c}" style="--c:${routeColor(c)}">${label(c)}</button>`).join('')}</div></fieldset>
      <label class="chk"><input type="checkbox" id="ex-stale" ${ui.stale ? 'checked' : ''}> Show annotations from older map versions</label>
      <label class="chk"><input type="checkbox" id="ex-edit" ${ui.edit ? 'checked' : ''}> Edit mode (reposition annotations)</label>
      <label>Find callout <input id="ex-find" list="ex-callouts" placeholder="e.g. Tower"></label>
      <datalist id="ex-callouts">${(m.callouts || []).map((c) => `<option value="${esc(c.name)}">`).join('')}</datalist>
    </aside>
    <section class="map-wrap">
      <div class="map-head" id="ex-head"></div>
      <div id="ex-map"></div>
      <div class="legend small">
        <span><i class="lg spawn-atk"></i>Attacker spawn</span><span><i class="lg spawn-def"></i>Defender spawn</span>
        <span><i class="lg obj"></i>Objective</span><span><i class="lg pos"></i>Position + facing</span>
        <span><i class="lg traj"></i>Grenade (dashed = unverified)</span>
      </div>
    </section>
    <aside class="panel detail-panel" id="ex-detail"></aside>
  </div>`;

  const mv = new MapView($('#ex-map', el), {
    onSelect: (kind, id) => { ui.sel = { kind, id }; ui.landEdit = false; draw(); },
    onPick: (pos) => {
      if (!ui.edit || !ui.sel) return;
      const hit = S.findIn(m, ui.sel.id);
      if (!hit) return;
      const patch = { prov: { source: 'src-user', date: today(), confidence: 'low', status: 'unverified' } };
      if (hit.kind === 'lineups') patch[ui.landEdit ? 'land' : 'start'] = { ...hit.entry[ui.landEdit ? 'land' : 'start'], pos };
      else if (hit.entry.pos) patch.pos = pos;
      else return toast('This annotation is a path; edit it via a JSON pack.');
      // Map-level entries (callouts etc.) carry no individual prov; keep the patch minimal for them.
      if (!['positions', 'routes', 'lineups'].includes(hit.kind)) delete patch.prov;
      S.editEntry(m.id, hit.kind, hit.entry.id, patch);
      m = S.map(m.id);
      toast(`Moved to ${coord(pos)} - saved to local overlay`);
      draw();
    },
  });

  function filter(kind, e) {
    if (kind === 'positions' && ui.posCats.size) return (e.categories || []).some((c) => ui.posCats.has(c));
    if (kind === 'routes' && ui.routeTypes.size) return ui.routeTypes.has(e.type);
    return true;
  }

  function draw() {
    m = S.map(m.id);
    const sided = S.mode(state.mode)?.sided;
    $('#ex-side', el).classList.toggle('disabled', !sided);
    $('#ex-side-note', el).textContent = sided ? '' : 'Side switching applies to sided modes (S&D, Control).';
    const ss = S.seasonStatus(m);
    const staleN = ['positions', 'routes', 'lineups'].reduce((n, k) => n + (m[k] || []).filter((e) => S.isStale(e, m)).length, 0);
    const orphan = S.store.orphaned.find((o) => o.id === m.id);
    $('#ex-head', el).innerHTML = `<b>${esc(m.name)}</b> <span class="muted">version ${esc(m.version)}</span>
      <span class="badge ${ss.ok ? 'ok' : 'warn'}">${esc(ss.label)}</span>
      ${staleN ? `<span class="badge bad">${staleN} stale annotation${staleN === 1 ? '' : 's'} ${ui.stale ? 'shown (grey, dashed)' : 'hidden'}</span>` : ''}
      ${orphan ? `<span class="badge bad">local edits for ${esc(orphan.editedFor)} not applied</span>` : ''}
      <span class="muted small">Modes recorded: ${m.modes.map((x) => `${esc(S.mode(x.id)?.short || x.id)} (${esc(x.confidence)})`).join(', ')}</span>`;
    mv.render(m, { mode: state.mode, side: state.side, layers: ui.layers, includeStale: ui.stale, filter, highlight: ui.sel?.id });
    mv.pickMode = ui.edit && !!ui.sel;
    const d = $('#ex-detail', el);
    if (!ui.sel) {
      d.innerHTML = `<h3>Select a location</h3><p class="muted">Tap any marker, route, position or trajectory on the map. Use the layer toggles to reduce clutter and the mode/side switch to see only what applies.</p>
        <p class="small muted">Overlays show static map knowledge only - nothing from a live match.</p>`;
      return;
    }
    const hit = S.findIn(m, ui.sel.id);
    if (!hit) { d.innerHTML = ''; return; }
    d.innerHTML = (ui.edit ? editBar(hit) : '') + detailFor(hit.kind, hit.entry, m);
    d.querySelector('[data-landedit]')?.addEventListener('click', (e) => { ui.landEdit = !ui.landEdit; e.target.classList.toggle('on', ui.landEdit); e.target.textContent = ui.landEdit ? 'Editing landing point' : 'Editing start point'; });
  }

  function editBar(hit) {
    if (!hit.entry.pos && hit.kind !== 'lineups') return '<div class="alert">Paths cannot be dragged here - export the map and edit the JSON.</div>';
    return `<div class="alert edit">Edit mode: tap the map to move <b>${esc(hit.entry.name || hit.entry.label || hit.entry.id)}</b>. Edits are saved to your local overlay and marked unverified.
      ${hit.kind === 'lineups' ? `<button class="chip toggle ${ui.landEdit ? 'on' : ''}" data-landedit>${ui.landEdit ? 'Editing landing point' : 'Editing start point'}</button>` : ''}</div>`;
  }

  el.querySelector('#ex-map-sel').addEventListener('change', (e) => { location.hash = `#/explorer?map=${e.target.value}`; ui.sel = null; });
  el.querySelector('#ex-mode').addEventListener('change', (e) => { state.mode = e.target.value; state.save(); draw(); });
  el.querySelector('#ex-side').addEventListener('click', (e) => {
    const s = e.target.dataset.side; if (!s) return;
    state.side = s; state.save();
    el.querySelectorAll('#ex-side button').forEach((b) => b.classList.toggle('on', b.dataset.side === s));
    draw();
  });
  el.querySelectorAll('[data-layer]').forEach((c) => c.addEventListener('change', () => { c.checked ? ui.layers.add(c.dataset.layer) : ui.layers.delete(c.dataset.layer); draw(); }));
  el.querySelectorAll('[data-pc]').forEach((b) => b.addEventListener('click', () => { toggle(ui.posCats, b.dataset.pc); b.classList.toggle('on'); ui.layers.add('positions'); draw(); }));
  el.querySelectorAll('[data-rt]').forEach((b) => b.addEventListener('click', () => { toggle(ui.routeTypes, b.dataset.rt); b.classList.toggle('on'); ui.layers.add('routes'); draw(); }));
  el.querySelector('#ex-stale').addEventListener('change', (e) => { ui.stale = e.target.checked; draw(); });
  el.querySelector('#ex-edit').addEventListener('change', (e) => { ui.edit = e.target.checked; draw(); });
  el.querySelector('#ex-find').addEventListener('change', (e) => {
    const c = (m.callouts || []).find((x) => x.name.toLowerCase() === e.target.value.toLowerCase() || (x.aliases || []).some((a) => a.toLowerCase() === e.target.value.toLowerCase()));
    if (c) { ui.sel = { kind: 'callouts', id: c.id }; mv.focus(c.pos); draw(); }
  });

  draw();
  if (ui.sel) { const hit = S.findIn(m, ui.sel.id); const p = hit?.entry.pos || hit?.entry.start?.pos || hit?.entry.path?.[0]; if (p) mv.focus(p, 600); }
}

const toggle = (set, v) => (set.has(v) ? set.delete(v) : set.add(v));
const today = () => new Date().toISOString().slice(0, 10);
const mapSel = (m) => `<select id="ex-map-sel">${S.maps().map((x) => `<option value="${esc(x.id)}" ${x.id === m.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`;
