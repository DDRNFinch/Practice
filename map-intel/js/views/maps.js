import * as S from '../store.js';
import { MapView } from '../mapview.js';
import { esc, label, $ } from '../ui.js';

export function render(el) {
  const cat = S.catalogue()?.maps || [];
  const comp = cat.filter((c) => c.competitive?.listed);
  const pub = cat.filter((c) => c.public?.listed);
  const row = (c, compCol) => {
    const m = S.map(c.id);
    const modes = m ? m.modes.map((x) => S.mode(x.id)?.short || x.id).join(', ') : '<span class="muted">not recorded</span>';
    return `<tr><td>${m ? `<a href="#/explorer?map=${esc(c.id)}">${esc(c.name)}</a>` : esc(c.name)}</td><td class="muted">${esc(c.origin || '')}</td>
      <td>${compCol ? esc((c.competitive.modes || []).map((x) => S.mode(x)?.short || x).join(', ') || 'modes not recorded') : modes}</td>
      <td>${m ? `<span class="badge mid">${esc(m.version)}</span>` : '<span class="badge warn">layout pending</span>'}</td>
      <td><span class="badge conf-${esc((compCol ? c.competitive : c.public).confidence || 'low')}">${esc((compCol ? c.competitive : c.public).confidence || 'low')}</span></td>
      <td class="small muted">${esc(compCol ? c.competitive.note || '' : '')}</td></tr>`;
  };
  el.innerHTML = `
    <section class="panel">
      <h2>Map database</h2>
      <p class="muted small">${esc(S.catalogue()?._note || '')}</p>
      <div class="cards wide" id="mp-cards">${S.maps().map((m) => card(m)).join('')}</div>
    </section>
    <section class="panel">
      <h2>Competitive tournament map pool</h2>
      <p class="muted small">Separate from public matchmaking. Pools change by season and organiser - every row needs a cited rule set before it is trusted.</p>
      <table class="tbl"><tr><th>Map</th><th>Origin</th><th>Competitive modes</th><th>Data</th><th>Confidence</th><th>Note</th></tr>${comp.map((c) => row(c, true)).join('')}</table>
    </section>
    <section class="panel">
      <h2>Public matchmaking maps</h2>
      <p class="muted small">Mode availability is listed only where recorded - a map is never assumed to support every mode.</p>
      <table class="tbl"><tr><th>Map</th><th>Origin</th><th>Recorded modes</th><th>Data</th><th>Confidence</th><th></th></tr>${pub.map((c) => row(c, false)).join('')}</table>
    </section>`;
  el.querySelectorAll('.thumb').forEach((t) => {
    const m = S.map(t.dataset.map);
    new MapView(t, { compact: true }).render(m, { layers: new Set(['callouts', 'objectives']), mode: 'snd' });
  });
}

function card(m) {
  const sv = m.seasonVerification || {};
  const zones = m.layout?.zones || [];
  const elevated = zones.filter((z) => z.kind === 'elevated').map((z) => z.name);
  const buildings = zones.filter((z) => z.kind === 'building').map((z) => z.name);
  const sites = (m.objectives || []).filter((o) => o.mode === 'snd').map((o) => `${o.label} (${S.calloutName(m, nearestCallout(m, o.pos))})`);
  const defensive = (m.positions || []).filter((p) => (p.categories || []).includes('defensive')).map((p) => p.name);
  return `<article class="mapcard">
    <div class="thumb" data-map="${esc(m.id)}"></div>
    <div>
      <h3><a href="#/explorer?map=${esc(m.id)}">${esc(m.name)}</a></h3>
      <div class="small"><span class="badge mid">${esc(m.version)}</span> <span class="badge ${sv.status === 'verified' ? 'ok' : 'warn'}">${sv.status === 'verified' ? `season ${esc(sv.season)}` : 'season unverified'}</span> <span class="badge">${m.image?.type === 'raster' ? 'calibrated image' : 'schematic'}</span></div>
      <dl class="kv small">
        <dt>Modes</dt><dd>${m.modes.map((x) => `${esc(S.mode(x.id)?.short || x.id)}`).join(', ')}</dd>
        <dt>Bomb sites</dt><dd>${esc(sites.join(', ') || '-')}</dd>
        <dt>Main lanes</dt><dd>${esc((m.lanes || []).filter((l) => l.kind === 'main').map((l) => l.name).join('; '))}</dd>
        <dt>Secondary routes</dt><dd>${esc((m.lanes || []).filter((l) => l.kind !== 'main').map((l) => l.name).join('; '))}</dd>
        <dt>Buildings</dt><dd>${esc(buildings.join(', ') || '-')}</dd>
        <dt>Elevated</dt><dd>${esc(elevated.join(', ') || '-')}</dd>
        <dt>Engagements</dt><dd>${esc((m.engagements || []).map((e) => e.name).join(', ') || '-')}</dd>
        <dt>Defensive</dt><dd>${esc(defensive.join(', ') || '-')}</dd>
        <dt>Annotations</dt><dd>${(m.callouts || []).length} callouts · ${(m.positions || []).length} positions · ${(m.routes || []).length} routes · ${(m.lineups || []).length} lineups</dd>
      </dl>
    </div></article>`;
}

function nearestCallout(m, pos) {
  let best = null; let d = Infinity;
  for (const c of m.callouts || []) { const x = Math.hypot(c.pos[0] - pos[0], c.pos[1] - pos[1]); if (x < d) { d = x; best = c.id; } }
  return best;
}

export { label, $ };
