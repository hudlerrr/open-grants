// @ts-nocheck

type PeriodSnapshot = {
  rag: string;
  officerNotes: string;
  shortDescription: string;
  progressUpdate: string;
  progressExcerpt: string;
  status: string;
};

type Project = {
  id: string;
  org: string;
  projectName: string;
  themeId: number;
  schemeId: string;
  schemeLabel: string;
  geography: { raw: string; wards: string[]; boroughwide: boolean };
  annualGrantGbp: number | null;
  snapshots: Record<string, PeriodSnapshot>;
};

type Theme = { themeId: number; label: string; shortLabel: string };
type ThemeSummaryRow = { themeId: number; label: string; green: number; amber: number; red: number; total: number };
type Ward = { name: string; lat: number; lng: number };

const RAG_CLASS: Record<string, string> = { GREEN: 'green', AMBER: 'amber', RED: 'red' };
const RAG_LABEL: Record<string, string> = { GREEN: 'Green', AMBER: 'Amber', RED: 'Red' };

const MAP_BOUNDS = { latMin: 51.482, latMax: 51.538, lngMin: -0.084, lngMax: -0.002 };

const THAMES = [
  { lat: 51.509, lng: -0.080 },
  { lat: 51.506, lng: -0.066 },
  { lat: 51.509, lng: -0.048 },
  { lat: 51.511, lng: -0.034 },
  { lat: 51.506, lng: -0.022 },
  { lat: 51.498, lng: -0.016 },
  { lat: 51.488, lng: -0.009 },
  { lat: 51.494, lng: -0.004 },
  { lat: 51.504, lng: -0.006 },
];

const WARD_SHORT: Record<string, string> = {
  'Bethnal Green East': 'Bethnal E',
  'Bethnal Green West': 'Bethnal W',
  'Blackwall and Cubitt Town': 'Blackwall',
  'Bow East': 'Bow E',
  'Bow West': 'Bow W',
  'Bromley North': 'Bromley N',
  'Bromley South': 'Bromley S',
  'Island Gardens': 'Island Gdns',
  Lansbury: 'Lansbury',
  Limehouse: 'Limehouse',
  'Mile End': 'Mile End',
  Poplar: 'Poplar',
  Shadwell: 'Shadwell',
  "St Katherine's and Wapping": 'Wapping',
  'Stepney Green': 'Stepney',
  Whitechapel: 'Whitechapel',
  'Spitalfields and Banglatown': 'Spitalfields',
  Weavers: 'Weavers',
  "St Dunstan's": "St Dunstan's",
  "St Peter's": "St Peter's",
  'Canary Wharf': 'Canary Wharf',
};

function projectToSvg(lat: number, lng: number, w: number, h: number) {
  const padX = 28;
  const padY = 22;
  const padBottom = 58;
  const x = padX + ((lng - MAP_BOUNDS.lngMin) / (MAP_BOUNDS.lngMax - MAP_BOUNDS.lngMin)) * (w - padX * 2);
  const y = padY + ((MAP_BOUNDS.latMax - lat) / (MAP_BOUNDS.latMax - MAP_BOUNDS.latMin)) * (h - padY - padBottom);
  return { x, y };
}

function separateNodes(nodes: Array<{ x: number; y: number; r: number }>, w: number, h: number) {
  const labelGap = 16;
  for (let k = 0; k < 16; k++) {
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const dx = nodes[j].x - nodes[i].x;
        const dy = nodes[j].y - nodes[i].y;
        const dist = Math.hypot(dx, dy) || 0.01;
        const min = nodes[i].r + nodes[j].r + 10 + labelGap * 0.35;
        if (dist >= min) continue;
        const push = (min - dist) / 2;
        const ux = dx / dist;
        const uy = dy / dist;
        nodes[i].x -= ux * push;
        nodes[i].y -= uy * push;
        nodes[j].x += ux * push;
        nodes[j].y += uy * push;
      }
    }
  }
  for (const n of nodes) {
    n.x = Math.max(n.r + 10, Math.min(w - n.r - 10, n.x));
    n.y = Math.max(n.r + 10, Math.min(h - n.r - 22, n.y));
  }
}

function packDots(n: number, cx: number, cy: number, maxR: number) {
  const pts: Array<{ x: number; y: number }> = [];
  if (n <= 0) return pts;
  if (n === 1) return [{ x: cx, y: cy }];
  let placed = 0;
  let ring = 0;
  while (placed < n) {
    const capacity = ring === 0 ? 1 : Math.round(6 * ring);
    const r = ring === 0 ? 0 : Math.min(maxR, 6.5 * ring);
    const take = Math.min(capacity, n - placed);
    for (let i = 0; i < take; i++) {
      const a = (i / take) * Math.PI * 2 - Math.PI / 2;
      pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    placed += take;
    ring++;
  }
  return pts;
}

function formatGbp(n: number | null) {
  if (!n) return '—';
  return `£${n.toLocaleString('en-GB')}`;
}

function formatGbpShort(n: number) {
  if (n >= 1_000_000) return `£${(n / 1_000_000).toFixed(1)}m`;
  if (n >= 1_000) return `£${Math.round(n / 1000)}k`;
  return `£${n}`;
}

function wardLookup(wards: Ward[]) {
  const map = new Map<string, Ward>();
  for (const w of wards) map.set(w.name.toLowerCase(), w);
  return map;
}

function matchWard(name: string, lookup: Map<string, Ward>) {
  const key = name.toLowerCase().trim();
  if (lookup.has(key)) return lookup.get(key);
  for (const [k, v] of lookup) {
    if (key.includes(k) || k.includes(key)) return v;
  }
  return null;
}

function seededJitter(seed: string, scale: number) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (Math.imul(31, h) + seed.charCodeAt(i)) | 0;
  const x = ((h & 0xffff) / 0xffff - 0.5) * scale;
  const y = (((h >> 16) & 0xffff) / 0xffff - 0.5) * scale;
  return { x, y };
}

export async function initMcgpGrants() {
  const [projects, meta, themeSummary, wardData] = await Promise.all([
    fetch('/data/mcgp-grants/mcgp-projects.json').then((r) => r.json()) as Promise<Project[]>,
    fetch('/data/mcgp-grants/meta.json').then((r) => r.json()),
    fetch('/data/mcgp-grants/mcgp-theme-summary.json').then((r) => r.json()) as Promise<
      Record<string, ThemeSummaryRow[]>
    >,
    fetch('/data/mcgp-grants/ward-centroids.json').then((r) => r.json()) as Promise<{ wards: Ward[] }>,
  ]);

  const themes: Theme[] = meta.themes;
  const periods = meta.periods as Array<{ id: string; label: string; shortLabel?: string }>;
  const wardMap = wardLookup(wardData.wards);

  initViewToggle();
  initExplorer(projects, themes, periods, themeSummary, wardMap);
  initInsights(projects, themes, periods);
}

function initExplorer(
  projects: Project[],
  themes: Theme[],
  periods: Array<{ id: string; label: string }>,
  themeSummary: Record<string, ThemeSummaryRow[]>,
  wardMap: Map<string, Ward>
) {
  let periodId = periods[periods.length - 1]?.id ?? 'oct25-dec25';
  let themeFilter: number | null = null;
  let ragFilter: string | null = null;
  let selectedId: string | null = null;
  let cardExpanded = false;

  const stripEl = document.getElementById('mgh-theme-strip');
  const mapSvg = document.getElementById('mgh-map-svg');
  const boroughList = document.getElementById('mgh-boroughwide-list');
  const cardPanel = document.getElementById('mgh-card-panel');
  const periodGroup = document.getElementById('mgh-period-btns');
  const themeBtns = document.querySelectorAll('[data-theme-filter]');
  const ragBtns = document.querySelectorAll('[data-rag-filter]');

  // Build quarter buttons from meta.periods (all 8 packs)
  if (periodGroup) {
    for (const p of periods) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mgh-btn';
      btn.setAttribute('data-period', p.id);
      btn.textContent = (p as { shortLabel?: string }).shortLabel || p.label;
      periodGroup.appendChild(btn);
    }
  }
  const periodBtns = document.querySelectorAll('[data-period]');

  function getSnapshot(p: Project) {
    return p.snapshots[periodId];
  }

  function filteredProjects() {
    return projects.filter((p) => {
      const snap = getSnapshot(p);
      if (!snap) return false;
      if (themeFilter && p.themeId !== themeFilter) return false;
      if (ragFilter && snap.rag !== ragFilter) return false;
      return true;
    });
  }

  function themeSpendMap() {
    const spend = new Map<number, number>();
    for (const p of projects) {
      if (!p.snapshots[periodId]) continue;
      const curr = spend.get(p.themeId) ?? 0;
      spend.set(p.themeId, curr + (p.annualGrantGbp ?? 0));
    }
    return spend;
  }

  function renderThemeStrip() {
    if (!stripEl) return;
    const rows = themeSummary[periodId] ?? [];
    const spend = themeSpendMap();
    stripEl.innerHTML = rows
      .map((row) => {
        const total = row.total || 1;
        const g = (row.green / total) * 100;
        const a = (row.amber / total) * 100;
        const r = (row.red / total) * 100;
        const gbp = spend.get(row.themeId) ?? 0;
        return `
          <div class="mgh-theme-bar">
            <div class="mgh-theme-bar-title">${row.label}</div>
            <div class="mgh-theme-bar-track">
              <div class="mgh-theme-bar-seg green" style="flex:${g}"></div>
              <div class="mgh-theme-bar-seg amber" style="flex:${a}"></div>
              <div class="mgh-theme-bar-seg red" style="flex:${r}"></div>
            </div>
            <div class="mgh-theme-bar-counts">
              <span class="c-green">${row.green}G</span> ·
              <span class="c-amber">${row.amber}A</span> ·
              <span class="c-red">${row.red}R</span>
              <span class="mgh-theme-spend">${formatGbpShort(gbp)}</span>
            </div>
          </div>`;
      })
      .join('');
  }

  function projectCentroid(p: Project): { lat: number; lng: number } | null {
    if (!p.geography.wards.length) return null;
    const matched = p.geography.wards
      .map((w) => matchWard(w, wardMap))
      .filter(Boolean) as Ward[];
    if (!matched.length) return null;
    const lat = matched.reduce((s, w) => s + w.lat, 0) / matched.length;
    const lng = matched.reduce((s, w) => s + w.lng, 0) / matched.length;
    return { lat, lng };
  }

  function hasMapPin(p: Project) {
    return !!projectCentroid(p);
  }

  // RAG palette for SVG fill/stroke (hex, not CSS vars)
  const RAG_FILL   = { green: '#dcfce7', amber: '#fef9c3', red: '#fee2e2' };
  const RAG_STROKE = { green: '#86efac', amber: '#fcd34d', red: '#fca5a5' };

  function wardDominantRag(group: Project[]): 'green' | 'amber' | 'red' | null {
    if (!group.length) return null;
    let g = 0, a = 0, r = 0;
    for (const p of group) {
      const rag = getSnapshot(p)?.rag;
      if (rag === 'GREEN') g++;
      else if (rag === 'AMBER') a++;
      else if (rag === 'RED') r++;
    }
    if (r > 0) return 'red';
    if (a > g) return 'amber';
    return 'green';
  }

  function renderMap() {
    if (!mapSvg) return;
    const rect = mapSvg.parentElement?.getBoundingClientRect();
    const w = rect?.width || 500;
    const h = Math.max(400, Math.min(560, w * 0.86));
    mapSvg.setAttribute('viewBox', `0 0 ${w} ${h}`);

    const filtered = filteredProjects();
    const primaryPins = new Map();
    for (const ward of wardMap.values()) {
      primaryPins.set(ward.name, []);
    }
    for (const p of filtered) {
      const matched = p.geography.wards
        .map((name) => matchWard(name, wardMap))
        .filter(Boolean);
      if (!matched.length) continue;
      primaryPins.get(matched[0].name).push(p);
    }

    const nodes = [...wardMap.values()].map((ward) => {
      const { x, y } = projectToSvg(ward.lat, ward.lng, w, h);
      const pins = (primaryPins.get(ward.name) || []).length;
      const r = pins === 0 ? 16 : Math.min(34, 14 + Math.sqrt(pins) * 6.5);
      return { ward, x, y, r, pins };
    });
    separateNodes(nodes, w, h);

    let svg = '';

    for (const n of nodes.slice().sort((a, b) => b.r - a.r)) {
      const group = primaryPins.get(n.ward.name) || [];
      const dom = wardDominantRag(group);
      if (!dom) {
        svg += `<circle class="mgh-map-ward is-empty" cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${n.r}" />`;
      } else {
        svg += `<circle class="mgh-map-ward" cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${n.r.toFixed(1)}"
          fill="${RAG_FILL[dom]}" stroke="${RAG_STROKE[dom]}" stroke-width="1.2" />`;
      }
    }

    let pinned = 0;
    for (const n of nodes) {
      const group = primaryPins.get(n.ward.name) || [];
      const pts = packDots(group.length, n.x, n.y, Math.max(5, n.r * 0.62));
      group.forEach((p, i) => {
        const snap = getSnapshot(p);
        const rag = RAG_CLASS[snap.rag] ?? 'green';
        const grant = p.annualGrantGbp ?? 20000;
        const pinR = Math.max(5, Math.min(9, Math.sqrt(grant / 3600)));
        const dimmed = selectedId && selectedId !== p.id;
        const selected = selectedId === p.id;
        const orgSafe = displayOrg(p).replace(/"/g, '&quot;').replace(/</g, '&lt;');
        const pt = pts[i] || { x: n.x, y: n.y };
        pinned++;
        svg += `<circle class="mgh-map-pin ${rag}${dimmed ? ' dimmed' : ''}${selected ? ' selected' : ''}"
          cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${pinR}"
          data-id="${p.id}" data-org="${orgSafe}">
          <title>${orgSafe}</title></circle>`;
      });
    }

    for (const n of nodes) {
      const label = (WARD_SHORT[n.ward.name] || n.ward.name).replace(/</g, '&lt;');
      const ly = n.y + n.r + 12;
      svg += `<text class="mgh-map-ward-label" x="${n.x.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle">${label}</text>`;
    }

    mapSvg.innerHTML = svg;
    mapSvg.setAttribute('aria-label', `Tower Hamlets ward schematic — ${pinned} of ${filtered.length} projects pinned`);

    mapSvg.querySelectorAll('.mgh-map-pin').forEach((el) => {
      el.addEventListener('click', () => {
        selectedId = el.getAttribute('data-id');
        cardExpanded = false;
        renderMap();
        renderCard();
        renderProjectList();
      });
    });

    renderProjectList();
  }

  function renderProjectList() {
    if (!boroughList) return;
    const filtered = filteredProjects().slice().sort((a, b) => displayOrg(a).localeCompare(displayOrg(b)));
    const titleEl = document.getElementById('mgh-project-list-title');
    if (titleEl) {
      const onMap = filtered.filter(hasMapPin).length;
      titleEl.textContent = `Projects (${filtered.length})`;
      titleEl.title = `${onMap} on map · ${filtered.length - onMap} list-only (no ward pin)`;
    }

    boroughList.innerHTML = filtered
      .map((p) => {
        const snap = getSnapshot(p);
        const ragCls = snap ? RAG_CLASS[snap.rag] : 'green';
        const active = selectedId === p.id ? ' selected' : '';
        const name = displayOrg(p);
        const label = name.length > 28 ? name.slice(0, 28) + '…' : name;
        const pin = hasMapPin(p) ? '' : '<span class="mgh-bw-tag" aria-hidden="true">list</span>';
        return `<button type="button" class="mgh-bw-item${active}" data-id="${p.id}" title="${escapeHtml(name)}${hasMapPin(p) ? '' : ' · no ward pin'}">
          <span class="mgh-bw-dot mgh-bw-dot-${ragCls}" aria-hidden="true"></span>
          <span class="mgh-bw-label">${escapeHtml(label)}</span>
          ${pin}
        </button>`;
      })
      .join('');

    boroughList.querySelectorAll('.mgh-bw-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedId = btn.getAttribute('data-id');
        cardExpanded = false;
        renderMap();
        renderCard();
      });
    });

    if (selectedId) {
      boroughList.querySelector(`[data-id="${selectedId}"]`)?.scrollIntoView({ block: 'nearest' });
    }
  }

  function renderCard() {
    if (!cardPanel) return;
    if (!selectedId) {
      cardPanel.innerHTML = `<div class="mgh-card-empty">Select a project from the list or map</div>`;
      return;
    }

    const p = projects.find((x) => x.id === selectedId);
    if (!p) return;

    const theme = themes.find((t) => t.themeId === p.themeId);
    const snap = getSnapshot(p);

    const title = p.projectName || p.org;
    const body = cardExpanded
      ? snap?.progressUpdate || snap?.shortDescription || ''
      : snap?.progressExcerpt || snap?.shortDescription || '';

    const geoLabel = p.geography.boroughwide
      ? 'Boroughwide'
      : p.geography.wards.slice(0, 3).join(', ') + (p.geography.wards.length > 3 ? ' +more' : '') || '—';

    const ragPills = periods
      .map((per) => {
        const label = (per as { shortLabel?: string }).shortLabel || per.label;
        return periodRagPill(label, p.snapshots[per.id]?.rag);
      })
      .join('');

    cardPanel.innerHTML = `
      <div class="mgh-card-org">${escapeHtml(p.org)}</div>
      <h3 class="mgh-card-title">${escapeHtml(title)}</h3>
      <div class="mgh-card-meta">
        <span class="mgh-meta-tag">Project ${escapeHtml(p.id)}</span>
        <span class="mgh-meta-tag">Theme ${p.themeId}: ${theme?.shortLabel ?? ''}</span>
        <span class="mgh-meta-tag">${escapeHtml(p.schemeLabel || `Scheme ${p.schemeId}`)}</span>
        <span class="mgh-meta-tag">${formatGbp(p.annualGrantGbp)}</span>
        <span class="mgh-meta-tag">${geoLabel}</span>
      </div>
      <div class="mgh-rag-row">
        ${ragPills}
      </div>
      ${snap?.officerNotes ? `<p class="mgh-card-notes">"${escapeHtml(snap.officerNotes)}" ${ogFlag('Officer note auto-extracted from Appendix 3. May be truncated.')}</p>` : ''}
      <div class="mgh-card-body">${escapeHtml(body)}${body ? ' ' + ogFlag('Progress text auto-extracted from PDF. May include neighbouring lines.') : ''}</div>
      ${
        snap?.progressUpdate && snap.progressUpdate.length > 320
          ? `<button type="button" class="mgh-card-expand" id="mgh-card-toggle">${cardExpanded ? '↑ Show less' : '↓ Full progress update'}</button>`
          : ''
      }
    `;

    document.getElementById('mgh-card-toggle')?.addEventListener('click', () => {
      cardExpanded = !cardExpanded;
      renderCard();
    });
  }

  function periodRagPill(label: string, rag?: string) {
    if (!rag) return `<span class="mgh-rag-pill missing">${label}: —</span>`;
    const cls = RAG_CLASS[rag] ?? '';
    return `<span class="mgh-rag-pill ${cls}">${label}: ${RAG_LABEL[rag] ?? rag}</span>`;
  }

  function escapeHtml(s: string) {
    return (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function ogFlag(title: string) {
    return `<span class="og-flag" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}"><svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M8 1.2 15.2 14.2H.8L8 1.2z"/><path fill="#fff" d="M7.35 6.1h1.3v4.1h-1.3zM7.35 11.1h1.3v1.3h-1.3z"/></svg></span>`;
  }

  function syncControls() {
    periodBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-period') === periodId);
    });
    themeBtns.forEach((btn) => {
      const v = btn.getAttribute('data-theme-filter');
      btn.classList.toggle('active', v === 'all' ? !themeFilter : Number(v) === themeFilter);
    });
    ragBtns.forEach((btn) => {
      const v = btn.getAttribute('data-rag-filter');
      btn.classList.toggle('active', v === 'all' ? !ragFilter : v === ragFilter);
    });
  }

  function refresh() {
    renderThemeStrip();
    renderMap();
    renderCard();
    syncControls();
  }

  periodBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      periodId = btn.getAttribute('data-period')!;
      refresh();
    });
  });

  themeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = btn.getAttribute('data-theme-filter');
      themeFilter = v === 'all' ? null : Number(v);
      refresh();
    });
  });

  ragBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = btn.getAttribute('data-rag-filter');
      ragFilter = v === 'all' ? null : v;
      refresh();
    });
  });

  refresh();

  window.addEventListener('resize', () => {
    renderMap();
  });
}

function initViewToggle() {
  const tabs = document.querySelectorAll<HTMLButtonElement>('.mgh-view-toggle [data-view], .mgh-insights-cta[data-view]');
  const explorer = document.getElementById('mgh-panel-explorer');
  const insights = document.getElementById('mgh-panel-insights');
  if (!explorer || !insights) return;

  function currentView() {
    return location.hash === '#insights' ? 'insights' : 'explorer';
  }

  function setView(view: string, pushHash = true) {
    const isInsights = view === 'insights';
    explorer.hidden = isInsights;
    insights.hidden = !isInsights;
    document.querySelectorAll<HTMLButtonElement>('.mgh-view-toggle [data-view]').forEach((tab) => {
      const on = tab.getAttribute('data-view') === view;
      tab.classList.toggle('active', on);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (pushHash) {
      const next = isInsights ? '#insights' : '#explorer';
      if (location.hash !== next) history.replaceState(null, '', next);
    }
    if (!isInsights) {
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    }
  }

  tabs.forEach((tab) => {
    tab.addEventListener('click', (e) => {
      e.preventDefault();
      setView(tab.getAttribute('data-view') || 'explorer');
    });
  });

  setView(currentView(), false);
  // Astro/Vite can hydrate before the hash is applied on first paint
  requestAnimationFrame(() => setView(currentView(), false));
  window.addEventListener('hashchange', () => setView(currentView(), false));
}

type PeriodMeta = { id: string; label: string; shortLabel?: string };

function periodLabel(p: PeriodMeta) {
  return p.shortLabel || p.label;
}

function displayOrg(p: Project) {
  if (p.org && !/^\d{4}$/.test(p.org)) return p.org;
  const text = Object.values(p.snapshots)
    .map((s) => `${s.officerNotes} ${s.progressExcerpt} ${s.shortDescription}`)
    .join(' ');
  const m = text.match(
    /\b([A-Z][A-Za-z&'.-]+(?:\s+[A-Z][A-Za-z&'.-]+){0,5}\s+(?:Trust|Centre|Center|Project|Ltd|CIC|Association|Foundation|Bureau|Network|Organisation|Organization))\b/
  );
  if (m) return m[1];
  if (p.projectName && !/^\d{4}$/.test(p.projectName)) return p.projectName;
  return `Project ${p.id}`;
}

function initInsights(
  projects: Project[],
  themes: Theme[],
  periods: PeriodMeta[]
) {
  const movements = buildMovements(projects, periods);
  const stuckCount = projects.filter((p) => longestRiskStretch(p, periods)).length;

  renderKpis(projects, periods, movements, stuckCount);
  renderPortfolioChart(projects, periods);
  renderThemeRisk(projects, themes, periods);
  renderArcs(projects, periods);
  renderStuckList(projects, themes, periods);
  renderMovement(projects, periods, movements);
}

const RAG_RANK: Record<string, number> = { GREEN: 0, AMBER: 1, RED: 2 };

type Movement = {
  id: string;
  org: string;
  from: string;
  to: string;
  fromPeriod: string;
  toPeriod: string;
  dir: 'up' | 'down';
};

function buildMovements(projects: Project[], periods: PeriodMeta[]): Movement[] {
  const out: Movement[] = [];
  for (const p of projects) {
    const present = periods.filter((per) => p.snapshots[per.id]);
    for (let i = 1; i < present.length; i++) {
      const fromId = present[i - 1].id;
      const toId = present[i].id;
      const from = p.snapshots[fromId].rag;
      const to = p.snapshots[toId].rag;
      if (from === to) continue;
      const dir = RAG_RANK[to] < RAG_RANK[from] ? 'up' : 'down';
      out.push({
        id: p.id,
        org: displayOrg(p),
        from,
        to,
        fromPeriod: fromId,
        toPeriod: toId,
        dir,
      });
    }
  }
  return out;
}

function renderKpis(
  projects: Project[],
  periods: PeriodMeta[],
  movements: Movement[],
  stuckCount: number
) {
  const el = document.getElementById('mgh-kpi-strip');
  if (!el) return;
  const last = periods[periods.length - 1];
  const lastSnaps = projects.filter((p) => p.snapshots[last.id]);
  const atRisk = lastSnaps.filter((p) => {
    const r = p.snapshots[last.id].rag;
    return r === 'AMBER' || r === 'RED';
  }).length;
  const improved = movements.filter((m) => m.dir === 'up').length;
  const worsened = movements.filter((m) => m.dir === 'down').length;

  el.innerHTML = `
    <div class="mgh-kpi">
      <div class="mgh-kpi-value">${periods.length}</div>
      <div class="mgh-kpi-label">Reporting packs</div>
    </div>
    <div class="mgh-kpi">
      <div class="mgh-kpi-value warn">${atRisk}</div>
      <div class="mgh-kpi-label">At risk · ${periodLabel(last)}</div>
    </div>
    <div class="mgh-kpi">
      <div class="mgh-kpi-value">${improved}<span style="color:var(--text-muted);font-size:0.85rem"> / </span><span class="down">${worsened}</span></div>
      <div class="mgh-kpi-label">Improved / worsened</div>
    </div>
    <div class="mgh-kpi">
      <div class="mgh-kpi-value warn">${stuckCount}</div>
      <div class="mgh-kpi-label">Stuck (≥2q at risk)</div>
    </div>`;
}

function renderPortfolioChart(projects: Project[], periods: PeriodMeta[]) {
  const el = document.getElementById('mgh-portfolio-chart');
  const foot = document.getElementById('mgh-portfolio-foot');
  if (!el) return;

  const rows = periods.map((per) => {
    const counts = { green: 0, amber: 0, red: 0, total: 0 };
    for (const p of projects) {
      const rag = p.snapshots[per.id]?.rag;
      if (!rag) continue;
      counts.total++;
      const k = rag.toLowerCase() as 'green' | 'amber' | 'red';
      if (k in counts) counts[k]++;
    }
    return { ...per, ...counts };
  });

  el.innerHTML = rows
    .map((r) => {
      const risk = r.amber + r.red;
      const riskFloor = risk ? 10 : 0;
      const greenShare = r.total ? r.green / r.total : 0;
      const amberShare = r.total ? r.amber / r.total : 0;
      const redShare = r.total ? r.red / r.total : 0;
      const g = Math.max(0, 100 - riskFloor) * greenShare;
      const a = risk ? Math.max(4, (100 - g) * (amberShare / (amberShare + redShare || 1))) : 0;
      const redH = risk ? Math.max(r.red ? 4 : 0, 100 - g - a) : 0;
      return `
        <div class="mgh-port-col">
          <div class="mgh-port-bar" title="${r.green} green · ${r.amber} amber · ${r.red} red">
            <div class="mgh-port-seg green" style="height:${g}%"></div>
            <div class="mgh-port-seg amber" style="height:${a}%"></div>
            <div class="mgh-port-seg red" style="height:${redH}%"></div>
          </div>
          <div class="mgh-port-label">${escapeHtml(periodLabel(r))}</div>
          <div class="mgh-port-risk">${risk ? risk + ' risk' : '—'}</div>
        </div>`;
    })
    .join('');

  if (foot) {
    const first = rows[0];
    const last = rows[rows.length - 1];
    foot.textContent = `${first.amber + first.red} → ${last.amber + last.red} at risk · peak green ${Math.max(
      ...rows.map((r) => Math.round((100 * r.green) / (r.total || 1)))
    )}%`;
  }
}

function renderThemeRisk(projects: Project[], themes: Theme[], periods: PeriodMeta[]) {
  const el = document.getElementById('mgh-theme-risk');
  if (!el) return;

  const latest = periods[periods.length - 1]?.id;
  const rows = themes
    .map((theme) => {
      const inTheme = projects.filter((p) => p.themeId === theme.themeId);
      const everRisk = inTheme.filter((p) =>
        Object.values(p.snapshots).some((s) => s.rag === 'AMBER' || s.rag === 'RED')
      ).length;
      const latestRisk = inTheme.filter((p) => {
        const rag = p.snapshots[latest]?.rag;
        return rag === 'AMBER' || rag === 'RED';
      }).length;
      const pct = inTheme.length ? Math.round((100 * everRisk) / inTheme.length) : 0;
      return { theme, n: inTheme.length, everRisk, latestRisk, pct };
    })
    .sort((a, b) => b.pct - a.pct || b.everRisk - a.everRisk);

  el.innerHTML = rows
    .map((r) => {
      const hot = r.pct >= 40;
      return `
        <div class="mgh-theme-risk-row" title="${r.everRisk}/${r.n} ever at risk · ${r.latestRisk} now">
          <div class="mgh-theme-risk-label">${escapeHtml(r.theme.shortLabel)}</div>
          <div class="mgh-theme-risk-track">
            <div class="mgh-theme-risk-fill${hot ? ' hot' : ''}" style="width:${r.pct}%"></div>
          </div>
          <div class="mgh-theme-risk-pct">${r.pct}%</div>
        </div>`;
    })
    .join('');
}

function miniRagRow(p: Project, periods: PeriodMeta[]) {
  return periods
    .map((per) => {
      const rag = p.snapshots[per.id]?.rag;
      const cls = rag ? RAG_CLASS[rag] : 'missing';
      const title = `${periodLabel(per)}: ${rag || '—'}`;
      return `<span class="mgh-mini-rag ${cls}" title="${title}"></span>`;
    })
    .join('');
}

function renderArcs(projects: Project[], periods: PeriodMeta[]) {
  const el = document.getElementById('mgh-arcs');
  if (!el) return;

  const byId = new Map(projects.map((p) => [p.id, p]));
  const arcs = [
    { id: '8662', kind: 'Steady', kindClass: 'steady', quoteKey: 'oct25-dec25' },
    { id: '8939', kind: 'Bounce', kindClass: 'bounce', quoteKey: 'oct25-dec25' },
    { id: '8722', kind: 'Late drop', kindClass: 'fail', quoteKey: 'oct25-dec25' },
  ];

  el.innerHTML = arcs
    .map((arc) => {
      const p = byId.get(arc.id);
      if (!p) return '';
      const snap = p.snapshots[arc.quoteKey] || Object.values(p.snapshots).at(-1);
      const quote = (snap?.officerNotes || snap?.progressExcerpt || '').slice(0, 140);
      const title = p.projectName && !/^\d{4}$/.test(p.projectName) ? p.projectName : displayOrg(p);
      return `
        <article class="mgh-arc-card ${arc.kindClass}">
          <div class="mgh-arc-kind">${arc.kind}</div>
          <h4 class="mgh-arc-org">${escapeHtml(displayOrg(p))}</h4>
          <p class="mgh-arc-title">${escapeHtml(title)}</p>
          <div class="mgh-mini-rag-row">${miniRagRow(p, periods)}</div>
          ${quote ? `<p class="mgh-arc-quote">${escapeHtml(quote)}</p>` : ''}
        </article>`;
    })
    .join('');
}

function longestRiskStretch(p: Project, periods: PeriodMeta[]) {
  let best: { len: number; from: string; to: string; rags: string[] } | null = null;
  let run: { id: string; rag: string }[] = [];

  const flush = () => {
    if (run.length >= 2) {
      const candidate = {
        len: run.length,
        from: run[0].id,
        to: run[run.length - 1].id,
        rags: run.map((r) => r.rag),
      };
      if (!best || candidate.len > best.len) best = candidate;
    }
    run = [];
  };

  for (const per of periods) {
    const rag = p.snapshots[per.id]?.rag;
    if (rag === 'AMBER' || rag === 'RED') run.push({ id: per.id, rag });
    else flush();
  }
  flush();
  return best;
}

function renderStuckList(projects: Project[], themes: Theme[], periods: PeriodMeta[]) {
  const el = document.getElementById('mgh-stuck-list');
  if (!el) return;

  const labelById = new Map(periods.map((p) => [p.id, periodLabel(p)]));
  const rows = projects
    .map((p) => ({ p, stretch: longestRiskStretch(p, periods) }))
    .filter((x): x is { p: Project; stretch: NonNullable<ReturnType<typeof longestRiskStretch>> } => !!x.stretch)
    .sort((a, b) => b.stretch.len - a.stretch.len || displayOrg(a.p).localeCompare(displayOrg(b.p)));

  if (!rows.length) {
    el.innerHTML = `<p class="mgh-stuck-empty">No projects with two consecutive amber/red quarters.</p>`;
    return;
  }

  el.innerHTML = `
    <div class="mgh-stuck-head">
      <span>${rows.length} projects</span>
      <span>Longest run</span>
    </div>
    ${rows
      .map(({ p, stretch }) => {
        const theme = themes.find((t) => t.themeId === p.themeId);
        const from = labelById.get(stretch.from) || stretch.from;
        const to = labelById.get(stretch.to) || stretch.to;
        return `
          <div class="mgh-stuck-row">
            <div class="mgh-stuck-main">
              <div class="mgh-stuck-org">${escapeHtml(displayOrg(p))}</div>
              <div class="mgh-stuck-sub">T${p.themeId}${theme ? ' ' + theme.shortLabel : ''} · ${from}→${to}</div>
            </div>
            <div class="mgh-mini-rag-row">${miniRagRow(p, periods)}</div>
            <div class="mgh-stuck-badge">${stretch.len}q</div>
          </div>`;
      })
      .join('')}`;
}

function renderMovement(projects: Project[], periods: PeriodMeta[], movements: Movement[]) {
  const el = document.getElementById('mgh-movement');
  if (!el) return;

  const improved = movements.filter((m) => m.dir === 'up').length;
  const worsened = movements.filter((m) => m.dir === 'down').length;
  const labelById = new Map(periods.map((p) => [p.id, periodLabel(p)]));

  // Recent deteriorations (prefer latest toPeriod)
  const periodIndex = new Map(periods.map((p, i) => [p.id, i]));
  const recentDown = [...movements]
    .filter((m) => m.dir === 'down')
    .sort((a, b) => (periodIndex.get(b.toPeriod) ?? 0) - (periodIndex.get(a.toPeriod) ?? 0))
    .slice(0, 5);

  el.innerHTML = `
    <div class="mgh-move-pair">
      <div class="mgh-move-stat">
        <div class="n up">${improved}</div>
        <div class="lbl">Improved</div>
      </div>
      <div class="mgh-move-stat">
        <div class="n down">${worsened}</div>
        <div class="lbl">Worsened</div>
      </div>
    </div>
    <div class="mgh-move-list">
      ${recentDown
        .map((m) => {
          const when = labelById.get(m.toPeriod) || m.toPeriod;
          return `
            <div class="mgh-move-item">
              <span class="org">${escapeHtml(m.org)}</span>
              <span class="chg down">${m.from[0]}→${m.to[0]} · ${when}</span>
            </div>`;
        })
        .join('')}
    </div>`;
}

function escapeHtml(s: string) {
  return (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
