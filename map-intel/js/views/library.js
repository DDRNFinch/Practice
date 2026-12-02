// Generic searchable library (lineups, positions, routes) with a mini-map preview of the selected item.
import * as S from '../store.js';
import { MapView } from '../mapview.js';
import { esc, label, options, matchesText, $ } from '../ui.js';
import { detailFor, isFav, practiceOf, PRACTICE_STEPS } from '../detail.js';

const memo = {};

/**
 * cfg: { kind, title, intro, filters: [{key, label, values:[[v,t]], test(entry, v)}], card(entry)->html, layers:[...], favourites?:bool }
 */
export function renderLibrary(el, params, state, cfg) {
  const f = (memo[cfg.kind] ||= { q: '', sel: null, favOnly: false, stale: false, vals: {} });
  if (params.id) f.sel = params.id;
  el.innerHTML = `
    <div class="library">
      <section class="panel">
        <h2>${esc(cfg.title)}</h2>
        <p class="muted small">${cfg.intro}</p>
        <div class="filters">
          <input type="search" aria-label="Search" id="lib-q" placeholder="Search name, callout, effect, weapon…" value="${esc(f.q)}">
          <select id="lib-map" aria-label="Map">${options(S.maps().map((m) => [m.id, m.name]), f.vals.map || '', 'All maps')}</select>
          <select id="lib-mode" aria-label="Mode">${options(S.modes().map((m) => [m.id, m.name]), f.vals.mode || '', 'All modes')}</select>
          ${cfg.filters.map((fl) => `<select data-f="${fl.key}" aria-label="${esc(fl.label)}">${options(fl.values, f.vals[fl.key] || '', fl.label)}</select>`).join('')}
          <select id="lib-status" aria-label="Verification status">${options([['verified', 'Verified only'], ['unverified', 'Unverified only']], f.vals.status || '', 'Any verification')}</select>
          ${cfg.favourites ? `<label class="chk"><input type="checkbox" id="lib-fav" ${f.favOnly ? 'checked' : ''}> Favourites only</label>` : ''}
          <label class="chk"><input type="checkbox" id="lib-stale" ${f.stale ? 'checked' : ''}> Include older map versions</label>
        </div>
        <div class="count muted small" id="lib-count"></div>
        <div class="cards" id="lib-list"></div>
      </section>
      <aside class="panel">
        <div id="lib-mini" class="mini"></div>
        <div id="lib-detail"></div>
      </aside>
    </div>`;

  const mini = new MapView($('#lib-mini', el), { compact: false, onSelect: () => {} });

  function items() {
    return S.all(cfg.kind, { includeStale: f.stale }).filter((e) => {
      if (f.vals.map && e._map.id !== f.vals.map) return false;
      if (f.vals.mode && e.modes?.length && !e.modes.includes(f.vals.mode)) return false;
      for (const fl of cfg.filters) if (f.vals[fl.key] && !fl.test(e, f.vals[fl.key])) return false;
      const st = S.prov(e, e._map).status;
      if (f.vals.status === 'verified' && st !== 'verified') return false;
      if (f.vals.status === 'unverified' && st === 'verified') return false;
      if (f.favOnly && !isFav(e.id)) return false;
      return matchesText(e, f.q);
    });
  }

  function draw() {
    const list = items();
    $('#lib-count', el).textContent = `${list.length} result${list.length === 1 ? '' : 's'}`;
    $('#lib-list', el).innerHTML = list.map((e) => `<button class="card ${e.id === f.sel ? 'sel' : ''}" data-id="${esc(e.id)}" data-map="${esc(e._map.id)}">
        ${cfg.card(e)}
        <div class="card-foot"><span class="muted small">${esc(e._map.name)}</span>${statusDot(e)}${cfg.favourites && isFav(e.id) ? '<span class="star">&#9733;</span>' : ''}${cfg.favourites ? progress(e.id) : ''}</div>
      </button>`).join('') || '<p class="muted">No matches. Clear filters or search terms.</p>';
    const cur = list.find((e) => e.id === f.sel) || S.all(cfg.kind, { includeStale: true }).find((e) => e.id === f.sel);
    if (cur) {
      mini.render(cur._map, { layers: new Set(cfg.layers), includeStale: true, filter: (k, x) => (k === cfg.kind ? x.id === cur.id : k === 'callouts' || k === 'objectives'), highlight: cur.id });
      $('#lib-detail', el).innerHTML = detailFor(cfg.kind, cur, cur._map) + `<p><a href="#/explorer?map=${esc(cur._map.id)}&focus=${esc(cur.id)}">Open in map explorer &rarr;</a></p>`;
      $('#lib-mini', el).hidden = false;
    } else {
      $('#lib-mini', el).hidden = true;
      $('#lib-detail', el).innerHTML = '<p class="muted">Select an entry to see details and a map preview.</p>';
    }
  }

  el.addEventListener('click', (e) => {
    const c = e.target.closest('.card');
    if (c) { f.sel = c.dataset.id; draw(); }
  });
  $('#lib-q', el).addEventListener('input', (e) => { f.q = e.target.value; draw(); });
  $('#lib-map', el).addEventListener('change', (e) => { f.vals.map = e.target.value; draw(); });
  $('#lib-mode', el).addEventListener('change', (e) => { f.vals.mode = e.target.value; draw(); });
  $('#lib-status', el).addEventListener('change', (e) => { f.vals.status = e.target.value; draw(); });
  $('#lib-stale', el).addEventListener('change', (e) => { f.stale = e.target.checked; draw(); });
  $('#lib-fav', el)?.addEventListener('change', (e) => { f.favOnly = e.target.checked; draw(); });
  el.querySelectorAll('[data-f]').forEach((s) => s.addEventListener('change', () => { f.vals[s.dataset.f] = s.value; draw(); }));
  el.addEventListener('mi:changed', draw);
  draw();
}

function statusDot(e) {
  const st = S.prov(e, e._map).status;
  return `<span class="dot ${st === 'verified' ? 'ok' : 'warn'}" title="${esc(st)}"></span>`;
}
function progress(id) {
  const n = practiceOf(id).length;
  return n ? `<span class="small prog">${n}/${PRACTICE_STEPS.length}</span>` : '';
}

export { label };
