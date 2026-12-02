// Interactive overhead tactical map (SVG). Pan: drag. Zoom: wheel / pinch / buttons.
// Map coordinates are normalised 0-1000; a raster image is placed with a calibration matrix.
import * as S from './store.js';
import { esc } from './ui.js';

const NS = 'http://www.w3.org/2000/svg';
const ZONE_FILL = { building: 'var(--z-building)', elevated: 'var(--z-elevated)', open: 'var(--z-open)', fenced: 'var(--z-fenced)', water: 'var(--z-water)' };
const ROUTE_COLOR = { fastest: '#ff6b4a', safe: '#4ad49b', flank: '#c88bff', rotation: '#4aa8ff', retake: '#ffcf40', overwatch: '#7fe7ff', escape: '#c0c0c0' };
const POS_COLOR = { sniper: '#7fe7ff', power: '#ffcf40', headglitch: '#ff9f40', defensive: '#4aa8ff', objective: '#4ad49b', ambush: '#ff4f8b', camping: '#ff4f8b', flanking: '#c88bff', rotation: '#4aa8ff', escape: '#c0c0c0', antisniper: '#7fe7ff' };
export const ALL_LAYERS = ['callouts', 'spawns', 'objectives', 'lanes', 'engagements', 'routes', 'positions', 'sightlines', 'lineups', 'grid'];

export const routeColor = (t) => ROUTE_COLOR[t] || '#fff';
export const posColor = (p) => POS_COLOR[p.categories?.[0]] || '#fff';

const polar = (pos, compassDeg, r) => {
  const a = ((compassDeg - 90) * Math.PI) / 180;
  return [pos[0] + r * Math.cos(a), pos[1] + r * Math.sin(a)];
};
const pts = (path) => path.map((p) => p.join(',')).join(' ');

export function modeMatch(entry, mode) {
  if (!mode) return true;
  if ('mode' in entry && typeof entry.mode === 'string') return entry.mode === mode;
  return !entry.modes || entry.modes.length === 0 || entry.modes.includes(mode);
}
export function sideMatch(entry, mode, side) {
  const sided = S.mode(mode)?.sided;
  if (!sided || !side || !entry.side || entry.side === 'any') return true;
  return entry.side === side;
}

export class MapView {
  constructor(container, { onSelect, onPick, compact = false } = {}) {
    this.el = container;
    this.onSelect = onSelect;
    this.onPick = onPick;
    this.vb = { x: 0, y: 0, w: 1000, h: 1000 };
    this.el.classList.add('mapview');
    if (compact) this.el.classList.add('compact');
    this.el.innerHTML = `
      <svg xmlns="${NS}" viewBox="0 0 1000 1000" role="group" aria-label="Tactical map: use Tab to move between features, Enter to select">
        <defs>${Object.entries(ROUTE_COLOR).map(([k, c]) => `<marker id="arrow-${k}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${c}"/></marker>`).join('')}</defs>
        <g class="root"></g>
      </svg>
      ${compact ? '' : `<div class="map-ctrls">
        <button data-z="in" title="Zoom in">+</button><button data-z="out" title="Zoom out">&minus;</button><button data-z="reset" title="Reset view">&#8634;</button>
      </div>`}
      <div class="map-note"></div>`;
    this.svg = this.el.querySelector('svg');
    this.root = this.el.querySelector('.root');
    this.note = this.el.querySelector('.map-note');
    this.#bind();
  }

  #bind() {
    const pointers = new Map();
    let start = null;
    let moved = false;
    this.svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoomAt(this.toMap(e.clientX, e.clientY), e.deltaY < 0 ? 1 / 1.15 : 1.15);
    }, { passive: false });
    this.svg.addEventListener('pointerdown', (e) => {
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      this.svg.setPointerCapture(e.pointerId);
      moved = false;
      start = { vb: { ...this.vb }, pts: new Map(pointers) };
    });
    this.svg.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      const rect = this.svg.getBoundingClientRect();
      const scale = start.vb.w / Math.min(rect.width, rect.height);
      if (pointers.size === 1) {
        const [sx, sy] = start.pts.get(e.pointerId) || [e.clientX, e.clientY];
        const dx = e.clientX - sx; const dy = e.clientY - sy;
        if (Math.hypot(dx, dy) > 4) moved = true;
        if (moved) this.setVB({ ...start.vb, x: start.vb.x - dx * scale, y: start.vb.y - dy * scale });
      } else if (pointers.size === 2 && start.pts.size === 2) {
        moved = true;
        const [a, b] = [...pointers.values()];
        const [a0, b0] = [...start.pts.values()];
        const k = Math.hypot(a0[0] - b0[0], a0[1] - b0[1]) / Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]));
        const mid = [(a0[0] + b0[0]) / 2, (a0[1] + b0[1]) / 2];
        this.vb = { ...start.vb };
        this.zoomAt(this.toMap(mid[0], mid[1]), k);
      }
    });
    const end = (e) => {
      const wasTap = !moved && pointers.size === 1;
      pointers.delete(e.pointerId);
      start = pointers.size ? { vb: { ...this.vb }, pts: new Map(pointers) } : null;
      if (wasTap && e.type === 'pointerup') this.#tap(e);
    };
    this.svg.addEventListener('pointerup', end);
    this.svg.addEventListener('keydown', (e) => {
      const hit = e.target.closest?.('[data-kind]');
      if (hit && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); this.onSelect?.(hit.dataset.kind, hit.dataset.id); }
    });
    this.svg.addEventListener('pointercancel', end);
    this.el.querySelector('.map-ctrls')?.addEventListener('click', (e) => {
      const z = e.target.dataset.z;
      if (z === 'in') this.zoomAt([this.vb.x + this.vb.w / 2, this.vb.y + this.vb.h / 2], 1 / 1.4);
      if (z === 'out') this.zoomAt([this.vb.x + this.vb.w / 2, this.vb.y + this.vb.h / 2], 1.4);
      if (z === 'reset') this.setVB({ x: 0, y: 0, w: 1000, h: 1000 });
    });
  }

  #tap(e) {
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-kind]');
    const pos = this.toMap(e.clientX, e.clientY);
    if (this.onPick && this.pickMode) return this.onPick(pos);
    if (hit && this.onSelect) this.onSelect(hit.dataset.kind, hit.dataset.id);
    else if (this.onPick) this.onPick(pos);
  }

  toMap(cx, cy) {
    const pt = this.svg.createSVGPoint();
    pt.x = cx; pt.y = cy;
    const m = this.svg.getScreenCTM();
    if (!m) return [0, 0];
    const p = pt.matrixTransform(m.inverse());
    return [Math.round(p.x), Math.round(p.y)];
  }

  setVB(vb) {
    const w = Math.min(1400, Math.max(80, vb.w));
    const h = w;
    this.vb = { x: Math.min(1000 - w * 0.2, Math.max(-w * 0.8, vb.x)), y: Math.min(1000 - h * 0.2, Math.max(-h * 0.8, vb.y)), w, h };
    this.svg.setAttribute('viewBox', `${this.vb.x} ${this.vb.y} ${this.vb.w} ${this.vb.h}`);
  }

  zoomAt([mx, my], k) {
    const w = Math.min(1400, Math.max(80, this.vb.w * k));
    const f = w / this.vb.w;
    this.setVB({ x: mx - (mx - this.vb.x) * f, y: my - (my - this.vb.y) * f, w, h: w });
  }

  focus(pos, w = 450) { this.setVB({ x: pos[0] - w / 2, y: pos[1] - w / 2, w, h: w }); }

  /**
   * opts: { mode, side, layers:Set, includeStale, filter(kind, entry)->bool, highlight: id, temp: [{pos,label}] }
   */
  render(map, opts = {}) {
    this.map = map;
    const L = opts.layers || new Set(ALL_LAYERS);
    const show = (kind, e) => {
      if (['positions', 'routes', 'lineups'].includes(kind) && !opts.includeStale && S.isStale(e, map)) return false;
      if (!modeMatch(e, opts.mode) || !sideMatch(e, opts.mode, opts.side)) return false;
      return opts.filter ? opts.filter(kind, e) : true;
    };
    const hl = (id) => (opts.highlight === id ? ' hl' : '');
    const st = (e) => (S.isStale(e, map) ? ' stale' : '');
    // Keyboard/screen-reader access for every selectable feature.
    const a11y = (e, what) => `tabindex="0" role="button" aria-label="${esc(what)}: ${esc(e.name || e.label || e.id)}${S.isStale(e, map) ? ' (stale - older map version)' : ''}"`;
    let out = '';

    // Base layer: calibrated raster or schematic
    const img = map.image;
    if (img?.type === 'raster' && img.src && img.calibration?.matrix) {
      const c = img.calibration;
      out += `<image href="${esc(img.src)}" width="${img.calibration.imageSize[0]}" height="${img.calibration.imageSize[1]}" transform="matrix(${img.calibration.matrix.map(Number).join(' ')})" opacity="0.95"/>`;
      const staleCal = c.mapVersion && c.mapVersion !== map.version;
      this.note.textContent = `${staleCal ? 'STALE calibration' : 'Image aligned'} (${c.method || 'unknown method'}, ${c.date || 'undated'}) - alignment only; annotation positions remain unverified`;
    } else {
      if (map.layout?.bounds) out += `<polygon class="bounds" points="${pts(map.layout.bounds)}"/>`;
      for (const z of map.layout?.zones || []) {
        out += `<polygon class="zone ${esc(z.kind)}" points="${pts(z.poly)}" style="fill:${ZONE_FILL[z.kind] || 'var(--z-open)'}"><title>${esc(z.name)}</title></polygon>`;
      }
      this.note.textContent = `Schematic (approximate) - ${map.version}. Calibrate an in-game capture in Data → Calibrate.`;
    }
    if (L.has('grid')) {
      for (let i = 0; i <= 10; i++) out += `<line class="grid" x1="${i * 100}" y1="0" x2="${i * 100}" y2="1000"/><line class="grid" x1="0" y1="${i * 100}" x2="1000" y2="${i * 100}"/>`;
      for (let i = 0; i < 10; i++) out += `<text class="gridlbl" x="${i * 100 + 50}" y="14">${'ABCDEFGHIJ'[i]}</text><text class="gridlbl" x="8" y="${i * 100 + 55}">${i + 1}</text>`;
    }
    if (L.has('lanes')) for (const l of map.lanes || []) if (show('lanes', l)) {
      out += `<polyline data-kind="lanes" data-id="${esc(l.id)}" class="lane ${esc(l.kind)}${hl(l.id)}" points="${pts(l.path)}"><title>${esc(l.name)}</title></polyline>`;
    }
    if (L.has('engagements')) for (const e of map.engagements || []) if (show('engagements', e)) {
      out += `<circle data-kind="engagements" data-id="${esc(e.id)}" class="engage${hl(e.id)}" cx="${e.pos[0]}" cy="${e.pos[1]}" r="${e.radius || 50}"><title>${esc(e.name)}</title></circle>`;
    }
    if (L.has('routes')) for (const r of map.routes || []) if (show('routes', r)) {
      out += `<polyline ${a11y(r, 'Route')} data-kind="routes" data-id="${esc(r.id)}" class="route${hl(r.id)}${st(r)}" points="${pts(r.path)}" stroke="${routeColor(r.type)}" marker-end="url(#arrow-${esc(r.type)})"><title>${esc(r.name)}</title></polyline>`;
    }
    if (L.has('sightlines') || L.has('positions')) for (const p of map.positions || []) if (show('positions', p)) {
      const c = posColor(p);
      if (L.has('sightlines')) for (const s of p.sightlines || []) out += `<line class="sight${hl(p.id)}" x1="${p.pos[0]}" y1="${p.pos[1]}" x2="${s[0]}" y2="${s[1]}" stroke="${c}"/>`;
      if (L.has('positions')) {
        const fov = p.fov || 70;
        const a = polar(p.pos, p.facing - fov / 2, 70); const b = polar(p.pos, p.facing + fov / 2, 70);
        out += `<g ${a11y(p, 'Position')} data-kind="positions" data-id="${esc(p.id)}" class="pos${hl(p.id)}${st(p)}">
          <path class="cone" d="M${p.pos[0]},${p.pos[1]} L${a[0]},${a[1]} A70,70 0 0 1 ${b[0]},${b[1]} Z" fill="${c}"/>
          <rect x="${p.pos[0] - 9}" y="${p.pos[1] - 9}" width="18" height="18" rx="3" transform="rotate(45 ${p.pos[0]} ${p.pos[1]})" fill="${c}"/>
          <title>${esc(p.name)}</title></g>`;
      }
    }
    if (L.has('lineups')) for (const l of map.lineups || []) if (show('lineups', l)) {
      const [x1, y1] = l.start.pos; const [x2, y2] = l.land.pos;
      const len = Math.hypot(x2 - x1, y2 - y1) || 1;
      const cx = (x1 + x2) / 2 + ((y2 - y1) / len) * len * 0.2; const cy = (y1 + y2) / 2 - ((x2 - x1) / len) * len * 0.2;
      const col = S.equipment(l.equipment)?.color || '#fff';
      const verified = S.prov(l, map).status === 'verified';
      out += `<g ${a11y(l, 'Grenade lineup')} data-kind="lineups" data-id="${esc(l.id)}" class="lineup${hl(l.id)}${st(l)}">
        <path d="M${x1},${y1} Q${cx},${cy} ${x2},${y2}" stroke="${col}" class="traj ${verified ? '' : 'unverified'}"/>
        <circle cx="${x1}" cy="${y1}" r="7" fill="${col}"/>
        <path d="M${x2 - 9},${y2 - 9} L${x2 + 9},${y2 + 9} M${x2 + 9},${y2 - 9} L${x2 - 9},${y2 + 9}" stroke="${col}" class="landx"/>
        <title>${esc(l.name)}</title></g>`;
    }
    if (L.has('spawns')) for (const s of map.spawns || []) if (show('spawns', s)) {
      const cls = s.side === 'attack' ? 'atk' : s.side === 'defend' ? 'def' : 'any';
      out += `<g ${a11y(s, 'Spawn')} data-kind="spawns" data-id="${esc(s.id)}" class="spawn ${cls}${hl(s.id)}"><circle cx="${s.pos[0]}" cy="${s.pos[1]}" r="16"/><text x="${s.pos[0]}" y="${s.pos[1] + 5}">S</text><title>${esc(s.label)}</title></g>`;
    }
    if (L.has('objectives')) for (const o of map.objectives || []) if (show('objectives', o)) {
      out += `<g ${a11y({ ...o, name: `${S.mode(o.mode)?.short || o.mode} ${o.label}` }, 'Objective')} data-kind="objectives" data-id="${esc(o.id)}" class="obj ${esc(o.type)}${hl(o.id)}"><rect x="${o.pos[0] - 18}" y="${o.pos[1] - 18}" width="36" height="36" rx="${o.type === 'hill' ? 18 : 4}"/><text x="${o.pos[0]}" y="${o.pos[1] + 6}">${esc(o.label)}</text><title>${esc(S.mode(o.mode)?.short || o.mode)} ${esc(o.label)}</title></g>`;
    }
    if (L.has('callouts')) for (const c of map.callouts || []) if (!opts.filter || opts.filter('callouts', c)) {
      out += `<g ${a11y(c, 'Callout')} data-kind="callouts" data-id="${esc(c.id)}" class="callout${hl(c.id)}"><circle cx="${c.pos[0]}" cy="${c.pos[1]}" r="4"/><text x="${c.pos[0]}" y="${c.pos[1] - 9}">${esc(c.name)}</text></g>`;
    }
    for (const t of opts.temp || []) {
      out += `<g class="temp ${esc(t.cls || '')}"><circle cx="${t.pos[0]}" cy="${t.pos[1]}" r="${t.r || 12}"/>${t.label ? `<text x="${t.pos[0]}" y="${t.pos[1] - 16}">${esc(t.label)}</text>` : ''}</g>`;
    }
    this.root.innerHTML = out;
  }
}
