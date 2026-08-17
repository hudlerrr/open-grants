// @ts-nocheck

type PeriodSnapshot = {
  rag: string;
  officerNotes: string;
  progressExcerpt: string;
  status: string;
};

type Project = {
  id: string;
  grantId: string;
  org: string;
  projectName: string;
  shortTitle: string;
  priorityId: number;
  serviceArea: string;
  annualGrantGbp: number | null;
  charityNumber: string;
  snapshots: Record<string, PeriodSnapshot>;
};

type Priority = { priorityId: number; label: string; shortLabel: string };
type PrioritySummaryRow = {
  priorityId: number;
  label: string;
  green: number;
  amber: number;
  red: number;
  total: number;
};
type PeriodMeta = { id: string; label: string; shortLabel?: string };

const RAG_CLASS: Record<string, string> = { GREEN: 'green', AMBER: 'amber', RED: 'red' };
const RAG_LABEL: Record<string, string> = { GREEN: 'Green', AMBER: 'Amber', RED: 'Red' };
const RAG_RANK: Record<string, number> = { GREEN: 0, AMBER: 1, RED: 2 };

function formatGbp(n: number | null) {
  if (!n) return '—';
  return `£${n.toLocaleString('en-GB')}`;
}

function formatGbpShort(n: number) {
  if (n >= 1_000_000) return `£${(n / 1_000_000).toFixed(1)}m`;
  if (n >= 1_000) return `£${Math.round(n / 1000)}k`;
  return `£${n}`;
}

function escapeHtml(s: string) {
  return (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function ogFlag(title: string) {
  return `<span class="og-flag" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}"><svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M8 1.2 15.2 14.2H.8L8 1.2z"/><path fill="#fff" d="M7.35 6.1h1.3v4.1h-1.3zM7.35 11.1h1.3v1.3h-1.3z"/></svg></span>`;
}

function periodLabel(p: PeriodMeta) {
  return p.shortLabel || p.label;
}

function displayOrg(p: Project) {
  return p.org || p.shortTitle || p.projectName || `Project ${p.id}`;
}

function displayTitle(p: Project) {
  return p.shortTitle || p.projectName || displayOrg(p);
}

export async function initLcGrants() {
  const [projects, meta, prioritySummary] = await Promise.all([
    fetch('/data/london-councils/lc-projects.json').then((r) => r.json()) as Promise<Project[]>,
    fetch('/data/london-councils/meta.json').then((r) => r.json()),
    fetch('/data/london-councils/lc-priority-summary.json').then((r) => r.json()) as Promise<
      Record<string, PrioritySummaryRow[]>
    >,
  ]);

  const priorities: Priority[] = meta.priorities;
  const periods = meta.periods as PeriodMeta[];

  initViewToggle();
  initExplorer(projects, priorities, periods, prioritySummary);
  initInsights(projects, priorities, periods);
}

function initViewToggle() {
  const tabs = document.querySelectorAll<HTMLButtonElement>(
    '.mgh-view-toggle [data-view], .mgh-insights-cta[data-view]'
  );
  const explorer = document.getElementById('lc-panel-explorer');
  const insights = document.getElementById('lc-panel-insights');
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
  }

  tabs.forEach((tab) => {
    tab.addEventListener('click', (e) => {
      e.preventDefault();
      setView(tab.getAttribute('data-view') || 'explorer');
    });
  });

  setView(currentView(), false);
  requestAnimationFrame(() => setView(currentView(), false));
  window.addEventListener('hashchange', () => setView(currentView(), false));
}

function initExplorer(
  projects: Project[],
  priorities: Priority[],
  periods: PeriodMeta[],
  prioritySummary: Record<string, PrioritySummaryRow[]>
) {
  let periodId = periods[periods.length - 1]?.id ?? '2025-11';
  let priorityFilter: number | null = null;
  let ragFilter: string | null = null;
  let selectedId: string | null = null;
  let cardExpanded = false;

  const stripEl = document.getElementById('lc-priority-strip');
  const listEl = document.getElementById('lc-project-list');
  const listTitle = document.getElementById('lc-project-list-title');
  const cardPanel = document.getElementById('lc-card-panel');
  const periodGroup = document.getElementById('lc-period-btns');
  const priorityBtns = document.querySelectorAll('[data-priority-filter]');
  const ragBtns = document.querySelectorAll('#lc-panel-explorer [data-rag-filter]');

  if (periodGroup) {
    for (const p of periods) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mgh-btn';
      btn.setAttribute('data-period', p.id);
      btn.textContent = periodLabel(p);
      periodGroup.appendChild(btn);
    }
  }
  const periodBtns = document.querySelectorAll('#lc-period-btns [data-period]');

  function getSnapshot(p: Project) {
    return p.snapshots[periodId];
  }

  function filteredProjects() {
    return projects
      .filter((p) => {
        const snap = getSnapshot(p);
        if (!snap) return false;
        if (priorityFilter && p.priorityId !== priorityFilter) return false;
        if (ragFilter && snap.rag !== ragFilter) return false;
        return true;
      })
      .sort((a, b) => {
        const ra = RAG_RANK[getSnapshot(a)?.rag ?? 'GREEN'] ?? 0;
        const rb = RAG_RANK[getSnapshot(b)?.rag ?? 'GREEN'] ?? 0;
        if (rb !== ra) return rb - ra;
        return displayTitle(a).localeCompare(displayTitle(b));
      });
  }

  function prioritySpendMap() {
    const spend = new Map<number, number>();
    for (const p of projects) {
      if (!p.snapshots[periodId]) continue;
      spend.set(p.priorityId, (spend.get(p.priorityId) ?? 0) + (p.annualGrantGbp ?? 0));
    }
    return spend;
  }

  function renderPriorityStrip() {
    if (!stripEl) return;
    const rows = prioritySummary[periodId] ?? [];
    const spend = prioritySpendMap();
    stripEl.innerHTML = rows
      .map((row) => {
        const total = row.total || 1;
        const g = (row.green / total) * 100;
        const a = (row.amber / total) * 100;
        const r = (row.red / total) * 100;
        const gbp = spend.get(row.priorityId) ?? 0;
        return `
          <div class="mgh-theme-bar">
            <div class="mgh-theme-bar-title">${escapeHtml(row.label)}</div>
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

  function renderList() {
    if (!listEl) return;
    const list = filteredProjects();
    if (listTitle) listTitle.textContent = `Projects (${list.length})`;

    if (!list.length) {
      listEl.innerHTML = `<div class="mgh-card-empty" style="padding:1rem">No projects match these filters.</div>`;
      return;
    }

    listEl.innerHTML = list
      .map((p) => {
        const snap = getSnapshot(p)!;
        const cls = RAG_CLASS[snap.rag] ?? 'green';
        const active = p.id === selectedId ? ' selected' : '';
        const pri = priorities.find((x) => x.priorityId === p.priorityId);
        const name = displayTitle(p);
        const label = name.length > 32 ? name.slice(0, 32) + '…' : name;
        return `<button type="button" class="mgh-bw-item${active}" data-project-id="${p.id}" title="${escapeHtml(name)} · ${escapeHtml(pri?.shortLabel || '')} · ${formatGbpShort(p.annualGrantGbp || 0)}">
          <span class="mgh-bw-dot mgh-bw-dot-${cls}" aria-hidden="true"></span>
          <span class="mgh-bw-label">${escapeHtml(label)}</span>
          <span class="mgh-bw-tag">${escapeHtml(pri?.shortLabel || '')}</span>
        </button>`;
      })
      .join('');

    listEl.querySelectorAll('[data-project-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedId = btn.getAttribute('data-project-id');
        cardExpanded = false;
        renderList();
        renderCard();
      });
    });

    if (selectedId && !list.some((p) => p.id === selectedId)) {
      selectedId = null;
      renderCard();
    }
  }

  function renderCard() {
    if (!cardPanel) return;
    const p = projects.find((x) => x.id === selectedId);
    if (!p) {
      cardPanel.innerHTML = `<div class="mgh-card-empty">Select a project from the list</div>`;
      return;
    }

    const snap = getSnapshot(p);
    const pri = priorities.find((x) => x.priorityId === p.priorityId);
    const note = snap?.officerNotes || snap?.progressExcerpt || '';
    const body = cardExpanded ? note : note.slice(0, 320);

    cardPanel.innerHTML = `
      <div class="mgh-card-org">${escapeHtml(displayOrg(p))}</div>
      <h3 class="mgh-card-title">${escapeHtml(p.projectName || displayTitle(p))}</h3>
      <div class="mgh-card-meta">
        <span class="mgh-meta-tag">ID ${escapeHtml(p.id)}</span>
        ${p.grantId ? `<span class="mgh-meta-tag">${escapeHtml(p.grantId)}</span>` : ''}
        ${p.charityNumber ? `<span class="mgh-meta-tag">Charity ${escapeHtml(p.charityNumber)}</span>` : ''}
        <span class="mgh-meta-tag">${escapeHtml(pri?.label || `Priority ${p.priorityId}`)}</span>
        ${p.serviceArea ? `<span class="mgh-meta-tag">Area ${escapeHtml(p.serviceArea)}</span>` : ''}
        <span class="mgh-meta-tag">${formatGbp(p.annualGrantGbp)} / yr</span>
      </div>
      <div class="mgh-rag-row">
        ${periods.map((per) => periodRagPill(periodLabel(per), p.snapshots[per.id]?.rag)).join('')}
        ${ogFlag('RAG human-checked from committee papers. Later packs have no stable Table 2.')}
      </div>
      ${
        note
          ? `<p class="mgh-card-notes">${escapeHtml(body)}${!cardExpanded && note.length > 320 ? '…' : ''} ${ogFlag('Narrative auto-extracted from the pack. May be truncated or include neighbouring lines.')}</p>`
          : `<p class="mgh-card-body">No narrative excerpt for this pack.</p>`
      }
      ${
        note.length > 320
          ? `<button type="button" class="mgh-card-expand" id="lc-card-toggle">${
              cardExpanded ? '↑ Show less' : '↓ Full officer update'
            }</button>`
          : ''
      }`;

    document.getElementById('lc-card-toggle')?.addEventListener('click', () => {
      cardExpanded = !cardExpanded;
      renderCard();
    });
  }

  function periodRagPill(label: string, rag?: string) {
    if (!rag) return `<span class="mgh-rag-pill missing">${label}: —</span>`;
    const cls = RAG_CLASS[rag] ?? '';
    return `<span class="mgh-rag-pill ${cls}">${label}: ${RAG_LABEL[rag] ?? rag}</span>`;
  }

  function syncControls() {
    periodBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-period') === periodId);
    });
    priorityBtns.forEach((btn) => {
      const v = btn.getAttribute('data-priority-filter');
      btn.classList.toggle('active', v === 'all' ? !priorityFilter : Number(v) === priorityFilter);
    });
    ragBtns.forEach((btn) => {
      const v = btn.getAttribute('data-rag-filter');
      btn.classList.toggle('active', v === 'all' ? !ragFilter : v === ragFilter);
    });
  }

  function refresh() {
    renderPriorityStrip();
    renderList();
    renderCard();
    syncControls();
  }

  periodBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      periodId = btn.getAttribute('data-period')!;
      refresh();
    });
  });

  priorityBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = btn.getAttribute('data-priority-filter');
      priorityFilter = v === 'all' ? null : Number(v);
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
}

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
      out.push({
        id: p.id,
        org: displayOrg(p),
        from,
        to,
        fromPeriod: fromId,
        toPeriod: toId,
        dir: RAG_RANK[to] < RAG_RANK[from] ? 'up' : 'down',
      });
    }
  }
  return out;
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

function initInsights(projects: Project[], priorities: Priority[], periods: PeriodMeta[]) {
  const movements = buildMovements(projects, periods);
  const stuckCount = projects.filter((p) => longestRiskStretch(p, periods)).length;

  renderKpis(projects, periods, movements, stuckCount);
  renderPortfolioChart(projects, periods);
  renderPriorityRisk(projects, priorities, periods);
  renderArcs(projects, periods);
  renderStuckList(projects, priorities, periods);
  renderMovement(periods, movements);
}

function renderKpis(
  projects: Project[],
  periods: PeriodMeta[],
  movements: Movement[],
  stuckCount: number
) {
  const el = document.getElementById('lc-kpi-strip');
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
      <div class="mgh-kpi-label">Committee packs</div>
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
      <div class="mgh-kpi-label">Stuck (≥2 packs at risk)</div>
    </div>`;
}

function renderPortfolioChart(projects: Project[], periods: PeriodMeta[]) {
  const el = document.getElementById('lc-portfolio-chart');
  const foot = document.getElementById('lc-portfolio-foot');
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

function renderPriorityRisk(projects: Project[], priorities: Priority[], periods: PeriodMeta[]) {
  const el = document.getElementById('lc-priority-risk');
  if (!el) return;

  const latest = periods[periods.length - 1]?.id;
  const rows = priorities
    .map((pri) => {
      const inPri = projects.filter((p) => p.priorityId === pri.priorityId);
      const everRisk = inPri.filter((p) =>
        Object.values(p.snapshots).some((s) => s.rag === 'AMBER' || s.rag === 'RED')
      ).length;
      const latestRisk = inPri.filter((p) => {
        const rag = p.snapshots[latest]?.rag;
        return rag === 'AMBER' || rag === 'RED';
      }).length;
      const pct = inPri.length ? Math.round((100 * everRisk) / inPri.length) : 0;
      return { pri, n: inPri.length, everRisk, latestRisk, pct };
    })
    .sort((a, b) => b.pct - a.pct || b.everRisk - a.everRisk);

  el.innerHTML = rows
    .map((r) => {
      const hot = r.pct >= 40;
      return `
        <div class="mgh-theme-risk-row" title="${r.everRisk}/${r.n} ever at risk · ${r.latestRisk} now">
          <div class="mgh-theme-risk-label">${escapeHtml(r.pri.shortLabel)}</div>
          <div class="mgh-theme-risk-track">
            <div class="mgh-theme-risk-fill${hot ? ' hot' : ''}" style="width:${r.pct}%"></div>
          </div>
          <div class="mgh-theme-risk-pct">${r.pct}%</div>
        </div>`;
    })
    .join('');
}

function renderArcs(projects: Project[], periods: PeriodMeta[]) {
  const el = document.getElementById('lc-arcs');
  if (!el) return;

  const byId = new Map(projects.map((p) => [p.id, p]));
  const arcs = [
    { id: '01', kind: 'Steady', kindClass: 'steady', quoteKey: '2024-07' },
    { id: '03', kind: 'Recovery', kindClass: 'bounce', quoteKey: '2025-07' },
    { id: '14', kind: 'Late drop', kindClass: 'fail', quoteKey: '2025-07' },
  ];

  el.innerHTML = arcs
    .map((arc) => {
      const p = byId.get(arc.id);
      if (!p) return '';
      const snap = p.snapshots[arc.quoteKey] || Object.values(p.snapshots).at(-1);
      const quote = (snap?.officerNotes || snap?.progressExcerpt || '').slice(0, 140);
      return `
        <article class="mgh-arc-card ${arc.kindClass}">
          <div class="mgh-arc-kind">${arc.kind}</div>
          <h4 class="mgh-arc-org">${escapeHtml(displayOrg(p))}</h4>
          <p class="mgh-arc-title">${escapeHtml(displayTitle(p))}</p>
          <div class="mgh-mini-rag-row">${miniRagRow(p, periods)}</div>
          ${quote ? `<p class="mgh-arc-quote">${escapeHtml(quote)}</p>` : ''}
        </article>`;
    })
    .join('');
}

function renderStuckList(projects: Project[], priorities: Priority[], periods: PeriodMeta[]) {
  const el = document.getElementById('lc-stuck-list');
  if (!el) return;

  const labelById = new Map(periods.map((p) => [p.id, periodLabel(p)]));
  const rows = projects
    .map((p) => ({ p, stretch: longestRiskStretch(p, periods) }))
    .filter((x): x is { p: Project; stretch: NonNullable<ReturnType<typeof longestRiskStretch>> } => !!x.stretch)
    .sort((a, b) => b.stretch.len - a.stretch.len || displayOrg(a.p).localeCompare(displayOrg(b.p)));

  if (!rows.length) {
    el.innerHTML = `<p class="mgh-stuck-empty">No projects with two consecutive amber/red packs.</p>`;
    return;
  }

  el.innerHTML = `
    <div class="mgh-stuck-head">
      <span>${rows.length} projects</span>
      <span>Longest run</span>
    </div>
    ${rows
      .map(({ p, stretch }) => {
        const pri = priorities.find((t) => t.priorityId === p.priorityId);
        const from = labelById.get(stretch.from) || stretch.from;
        const to = labelById.get(stretch.to) || stretch.to;
        return `
          <div class="mgh-stuck-row">
            <div class="mgh-stuck-main">
              <div class="mgh-stuck-org">${escapeHtml(displayTitle(p))}</div>
              <div class="mgh-stuck-sub">${escapeHtml(pri?.shortLabel || '')} · ${from}→${to}</div>
            </div>
            <div class="mgh-mini-rag-row">${miniRagRow(p, periods)}</div>
            <div class="mgh-stuck-badge">${stretch.len}p</div>
          </div>`;
      })
      .join('')}`;
}

function renderMovement(periods: PeriodMeta[], movements: Movement[]) {
  const el = document.getElementById('lc-movement');
  if (!el) return;

  const improved = movements.filter((m) => m.dir === 'up').length;
  const worsened = movements.filter((m) => m.dir === 'down').length;
  const labelById = new Map(periods.map((p) => [p.id, periodLabel(p)]));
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
      ${
        recentDown.length
          ? recentDown
              .map((m) => {
                const when = labelById.get(m.toPeriod) || m.toPeriod;
                return `
                  <div class="mgh-move-item">
                    <span class="org">${escapeHtml(m.org)}</span>
                    <span class="chg down">${m.from[0]}→${m.to[0]} · ${when}</span>
                  </div>`;
              })
              .join('')
          : `<div class="mgh-move-item"><span class="org">No deteriorations in this window</span></div>`
      }
    </div>`;
}
