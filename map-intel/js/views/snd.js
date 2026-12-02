import * as S from '../store.js';
import { MapView } from '../mapview.js';
import { esc, label, $ } from '../ui.js';
import { SND_ATTACK_PLAYS, SND_DEFEND_PLAYS } from '../validate.js';

export function render(el, params, state) {
  const sndMaps = S.maps().filter((m) => m.modes.some((x) => x.id === 'snd'));
  let m = sndMaps.find((x) => x.id === (params.map || state.mapId)) || sndMaps[0];
  let side = params.side || (state.side === 'defend' ? 'defend' : 'attack');
  let playId = null;
  if (!m) { el.innerHTML = '<section class="panel"><p>No maps with Search &amp; Destroy recorded.</p></section>'; return; }

  el.innerHTML = `
    <div class="snd">
      <section class="panel">
        <h2>Search &amp; Destroy playbook</h2>
        <div class="filters">
          <select id="snd-map" aria-label="Map">${sndMaps.map((x) => `<option value="${esc(x.id)}" ${x.id === m.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
          <div class="seg" id="snd-side"><button data-side="attack">Attacking</button><button data-side="defend">Defending</button></div>
        </div>
        <p class="small muted" id="snd-variant"></p>
        <div id="snd-plays" class="plays"></div>
      </section>
      <aside class="panel">
        <div id="snd-map-view"></div>
        <div id="snd-play"></div>
      </aside>
    </div>`;
  const mv = new MapView($('#snd-map-view', el), {
    onSelect: (kind, id) => { location.hash = `#/explorer?map=${m.id}&focus=${id}`; },
  });

  function draw() {
    m = S.map(m.id);
    el.querySelectorAll('#snd-side button').forEach((b) => b.classList.toggle('on', b.dataset.side === side));
    const order = side === 'attack' ? SND_ATTACK_PLAYS : SND_DEFEND_PLAYS;
    const plays = (m.snd?.[side] || []).slice().sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    const tmpl = S.store.ds.playbookTemplates?.[side] || {};
    if (!playId || !plays.find((p) => p.id === playId)) playId = plays[0]?.id;
    $('#snd-variant', el).textContent = m.snd?.roundVariants || '';
    const missing = order.filter((id) => !plays.find((p) => p.id === id));
    $('#snd-plays', el).innerHTML = plays.map((p) => `<button class="play ${p.id === playId ? 'sel' : ''}" data-play="${esc(p.id)}">
        <b>${esc(p.title)}</b>${p.roundType ? ` <span class="chip">${esc(p.roundType)}</span>` : ''}<span class="small muted">${esc(tmpl[p.id] || '')}</span></button>`).join('')
      + (missing.length ? `<p class="alert warn small">Not yet written for this map: ${missing.map(esc).join(', ')}</p>` : '');
    const play = plays.find((p) => p.id === playId);
    const links = play?.links || {};
    mv.render(m, {
      mode: 'snd', side, layers: new Set(['callouts', 'spawns', 'objectives', 'routes', 'positions', 'lineups', 'sightlines']),
      filter: (k, e) => (k === 'routes' ? (links.routes || []).includes(e.id) : k === 'positions' ? (links.positions || []).includes(e.id) : k === 'lineups' ? (links.lineups || []).includes(e.id) : true),
    });
    if (!play) { $('#snd-play', el).innerHTML = ''; return; }
    const linkList = (kind, ids) => (ids || []).map((id) => { const h = S.findIn(m, id); return `<li><a href="#/explorer?map=${esc(m.id)}&focus=${esc(id)}">${esc(h?.entry.name || id)}</a></li>`; }).join('');
    const prov = S.prov(play, m);
    $('#snd-play', el).innerHTML = `<article class="detail">
      <h3>${esc(play.title)} <span class="muted small">${esc(label(side))}</span></h3>
      <p class="small">${esc(tmpl[play.id] || '')}</p>
      <ol>${(play.steps || []).map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      ${play.risks ? `<div class="alert warn"><b>Risk:</b> ${esc(play.risks)}</div>` : ''}
      <div class="cols3">
        <div><h4>Routes</h4><ul>${linkList('routes', links.routes) || '<li class="muted">-</li>'}</ul></div>
        <div><h4>Positions</h4><ul>${linkList('positions', links.positions) || '<li class="muted">-</li>'}</ul></div>
        <div><h4>Lineups</h4><ul>${linkList('lineups', links.lineups) || '<li class="muted">-</li>'}</ul></div>
      </div>
      <p class="small muted">Source confidence: ${esc(prov.confidence)} · status: ${esc(prov.status)}</p>
    </article>`;
  }

  $('#snd-map', el).addEventListener('change', (e) => { m = S.map(e.target.value); state.mapId = m.id; state.save(); playId = null; draw(); });
  $('#snd-side', el).addEventListener('click', (e) => { if (e.target.dataset.side) { side = e.target.dataset.side; playId = null; draw(); } });
  $('#snd-plays', el).addEventListener('click', (e) => { const b = e.target.closest('[data-play]'); if (b) { playId = b.dataset.play; draw(); } });
  draw();
}
