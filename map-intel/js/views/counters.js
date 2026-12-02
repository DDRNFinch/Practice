import * as S from '../store.js';
import { esc, label, equipChip, matchesText, $ } from '../ui.js';

export function render(el, params) {
  let q = '';
  let sel = params.id || null;
  el.innerHTML = `
    <div class="library">
      <section class="panel">
        <h2>Counter-strategy database</h2>
        <p class="muted small">How to beat common positions and strategies: grenades, weapon classes, routes and positioning. Each counter links to the map positions it applies to.</p>
        <div class="filters"><input type="search" aria-label="Search counters" id="ct-q" placeholder="Search: sniper, head glitch, retake, rush…"></div>
        <div class="cards" id="ct-list"></div>
      </section>
      <aside class="panel" id="ct-detail"></aside>
    </div>`;

  function applies(c) {
    const hits = [];
    for (const m of S.maps()) {
      for (const p of m.positions || []) if (!S.isStale(p, m) && (p.categories || []).some((x) => c.appliesTo.includes(x))) hits.push({ m, e: p, kind: 'position' });
      for (const r of m.routes || []) if (!S.isStale(r, m) && (c.routeTypes || []).includes(r.type)) hits.push({ m, e: r, kind: 'route' });
    }
    return hits;
  }

  function draw() {
    const list = S.counters().filter((c) => matchesText(c, q));
    $('#ct-list', el).innerHTML = list.map((c) => `<button class="card ${c.id === sel ? 'sel' : ''}" data-id="${esc(c.id)}"><div class="card-title">${esc(c.title)}</div><div class="small muted">${esc(c.threat)}</div><div class="chips">${(c.grenades || []).map(equipChip).join(' ')}</div></button>`).join('') || '<p class="muted">No matches.</p>';
    const c = S.counters().find((x) => x.id === sel);
    if (!c) { $('#ct-detail', el).innerHTML = '<p class="muted">Select a counter-strategy.</p>'; return; }
    const hits = applies(c);
    const byMap = {};
    for (const h of hits) (byMap[h.m.id] ||= { m: h.m, pos: [], routes: [] })[h.kind === 'position' ? 'pos' : 'routes'].push(h.e);
    $('#ct-detail', el).innerHTML = `<article class="detail">
      <h3>${esc(c.title)}</h3><p class="muted">${esc(c.threat)}</p>
      <h4>Steps</h4><ol>${c.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      <dl class="kv">
        <dt>Grenades</dt><dd>${(c.grenades || []).map(equipChip).join(' ') || '-'}</dd>
        <dt>Weapon classes</dt><dd>${esc((c.weaponClasses || []).join(', ') || '-')}</dd>
        <dt>Route types</dt><dd>${esc((c.routeTypes || []).map(label).join(', ') || '-')}</dd>
        <dt>Positioning</dt><dd>${esc(c.positioning)}</dd>
        <dt>Applies to</dt><dd>${esc(c.appliesTo.map(label).join(', '))}</dd>
      </dl>
      <h4>Where this applies</h4>
      ${Object.values(byMap).map(({ m, pos, routes }) => `<div class="applies"><b>${esc(m.name)}</b>
        ${pos.length ? `<div class="small">Threat positions: ${pos.map((p) => `<a href="#/explorer?map=${esc(m.id)}&focus=${esc(p.id)}">${esc(p.name)}</a>`).join(', ')}</div>` : ''}
        ${routes.length ? `<div class="small">Useful routes: ${routes.map((r) => `<a href="#/explorer?map=${esc(m.id)}&focus=${esc(r.id)}">${esc(r.name)}</a>`).join(', ')}</div>` : ''}
        ${lineupsFor(m, c)}</div>`).join('') || '<p class="muted small">No matching map annotations recorded yet.</p>'}
    </article>`;
  }

  function lineupsFor(m, c) {
    const ls = (m.lineups || []).filter((l) => !S.isStale(l, m) && (c.grenades || []).includes(l.equipment));
    return ls.length ? `<div class="small">Matching lineups: ${ls.map((l) => `<a href="#/lineups?id=${esc(l.id)}">${esc(l.name)}</a>`).join(', ')}</div>` : '';
  }

  el.addEventListener('click', (e) => { const b = e.target.closest('.card'); if (b) { sel = b.dataset.id; draw(); } });
  $('#ct-q', el).addEventListener('input', (e) => { q = e.target.value; draw(); });
  draw();
}
