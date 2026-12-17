/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The layouts page of the gallery: the composable shell over golden surfaces, for the accessibility check and the
// narrow-screen check. ?nav=rail|tabs|topbar|bottom-bar picks the navigation, ?mode=dark the mode, ?md=split|drawer|auto
// the master-detail's mode, #page= the page (intake, cases, analytics), and #selectedId= the selected case (URL state).
// ?app=grid draws analytics through an app-level grid (the layout of every page without one of its own) in place of its
// own. The case list's table offers bulk selection, so the check can see its bar. ?look=<id> draws it in a built-in
// look (light, metal, clean; the default when absent), so the check and the theme screenshots see every theme.
// The case list is one page of a server-paged binding (its pager) whose source is offline, and the chart's source is
// stale, so the check sees the pager and the source status lines a feed's <rows>Page and <rows>Status draw. Its first
// column opens a case (activateAction), the case list and the chart offer their Export menus, and the analytics grid holds
// a filter bar, so the checks open the menus and measure a row's open link and the filter chips. ?overlay=drawer|modal opens the help surface over the page as the openOverlay
// client function does, so the accessibility check sees an overlay.
import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { GOLDENS } from '../generated/goldens';
import '../blocks';
import { Pages } from '../frame/Pages';
import type { ShellNav } from '../frame/Shell';
import { Surfaces } from '../renderer/surfaces';
import { LookAndFeelProvider } from '../look/provider';
import { CLIENT_FUNCTIONS } from '../renderer/functions';
import { DEFAULT_LOOK } from '../look/css';
import { builtInLook } from '../look/themes';

const q = new URLSearchParams(location.search);
const LOOK = builtInLook(q.get('look')) ?? DEFAULT_LOOK;
const mode = q.get('mode') === 'dark' ? 'dark' : 'light';
const kinds = ['tabs', 'rail', 'topbar', 'bottom-bar'] as const;
const kind = (kinds as readonly string[]).includes(q.get('nav') ?? '') ? q.get('nav') as ShellNav['kind'] : 'rail';
const mdMode = q.get('md') === 'split' || q.get('md') === 'drawer' ? q.get('md') as 'split' | 'drawer' : 'auto';
const appGrid = q.get('app') === 'grid';
const overlay = q.get('overlay') === 'drawer' || q.get('overlay') === 'modal' ? q.get('overlay') as 'drawer' | 'modal' : undefined;

/** Each page of the shell drawn by one golden surface. */
const SURFACES: Record<string, string> = { intake: 'Form', caseList: 'DataTable', caseDossier: 'KeyValue', kpis: 'Stat', byPeril: 'Visualize', byRegion: 'Timeline', notes: 'Notice',
  filters: 'FilterBar', help: 'Prose' };
const golden = (name: string) => GOLDENS.find(g => g.name === name && !g.state) ?? GOLDENS.find(g => g.name === name);

/** A table's bulk selection, added to the golden table of the case list. */
const BULK = { key: 'id', actions: [{ action: 'close', label: 'Close' }, { action: 'assign', label: 'Assign to me' }] };
/** A row's open link: its first cell selects the case, as a generated case list does. */
const OPEN_CASE = { functionCall: { '@call': 'setValue', args: { path: '/_page/selectedId', value: { '@path': 'id' } } } };
type Envelope = { updateComponents?: { components: Array<Record<string, unknown>> } } & Record<string, unknown>;
const withBulk = (envelopes: readonly unknown[]) => (envelopes as Envelope[]).map(e => (e.updateComponents
  ? { ...e, updateComponents: { ...e.updateComponents, components: e.updateComponents.components.map(c => (c.component === 'DataTable' ? { ...c, bulk: BULK, activateAction: OPEN_CASE, export: ['csv'] } : c)) } } : e));

/** The chart's Export menu (CSV and PNG), so the check can open it. */
const withExport = (envelopes: readonly unknown[]) => (envelopes as Envelope[]).map(e => (e.updateComponents
  ? { ...e, updateComponents: { ...e.updateComponents, components: e.updateComponents.components.map(c => (c.component === 'Visualize' ? { ...c, export: ['csv', 'png'] } : c)) } } : e));

/** A feed's page and status of the first component that reads rows: the case list paged and offline, the chart stale. */
const SERVED: Record<string, { page?: Record<string, unknown>; status: Record<string, unknown> }> = {
  caseList: { page: { after: 'C-1002', more: true, total: 42, afterPath: '/_page/after' }, status: { offline: true, stale: false, age: 300, asOf: null, error: null, code: null, source: 'offline' } },
  byPeril: { status: { offline: false, stale: true, age: 5400, asOf: null, error: null, code: null, source: 'stale' } },
};
const withServed = (page: string, envelopes: readonly unknown[]) => {
  const served = SERVED[page];
  if (!served) return envelopes;
  const list = envelopes as Envelope[];
  const rows = list.flatMap(e => e.updateComponents?.components ?? []).find(c => typeof c.rows === 'string')?.rows as string | undefined;
  const surfaceId = (list.find(e => e.createSurface)?.createSurface as { surfaceId?: string } | undefined)?.surfaceId;
  if (!rows || !surfaceId) return envelopes;
  const paged = list.map(e => (served.page && e.updateComponents ? { ...e, updateComponents: { ...e.updateComponents,
    components: e.updateComponents.components.map(c => (c.rows === rows ? { ...c, pageInfo: rows + 'Page', afterPath: '/_page/after' } : c)) } } : e));
  return [...paged, ...(served.page ? [{ version: '1.0', updateDataModel: { surfaceId, path: rows + 'Page', value: served.page } }] : []),
    { version: '1.0', updateDataModel: { surfaceId, path: rows + 'Status', value: served.status } }];
};

function render(page: string) {
  const g = golden(SURFACES[page] ?? 'Text');
  const envelopes = withServed(page, g?.envelopes ?? []);
  return <Surfaces envelopes={(page === 'caseList' ? withBulk(envelopes) : page === 'byPeril' ? withExport(envelopes) : envelopes) as typeof envelopes} look={LOOK} mode={mode} />;
}

const ANALYTICS = { kind: 'grid' as const, gap: 'md' as const, areas: [
  { surface: 'kpis', label: 'Key figures', colSpan: 4, mdSpan: 6 }, { surface: 'byPeril', label: 'By peril', colSpan: 8, mdSpan: 6 },
  { surface: 'byRegion', label: 'Events', colSpan: 8, mdSpan: 6 }, { surface: 'notes', label: 'Notes', colSpan: 4, mdSpan: 6 },
  { surface: 'filters', label: 'Filters', colSpan: 12, mdSpan: 6 }] };

/** ?overlay=: the help surface over the page, opened by the openOverlay client function once the shell has drawn. */
function OpenOverlay() {
  useEffect(() => {
    if (!overlay) return undefined;
    const t = setTimeout(() => { void CLIENT_FUNCTIONS.find(f => f.name === 'openOverlay')?.execute({ surface: 'help', as: overlay, title: 'Help' } as never, {} as never, undefined as never); }, 200);
    return () => clearTimeout(t);
  }, []);
  return null;
}

function Page() {
  return (
    <LookAndFeelProvider look={LOOK} mode={mode}>
      <main className="as-layouts-page" data-mode={mode}>
        {/* the page's host names it: the shell draws no title of its own in this release */}
        <h1 className="as-layouts-title">The composable shell</h1>
        <Pages surfaces={Object.keys(SURFACES)} render={render}
          shell={{ nav: { kind, pages: [{ page: 'intake', title: 'Intake', icon: 'list' }, { page: 'cases', title: 'Cases', icon: 'window' }, { page: 'analytics', title: 'Analytics', icon: 'chart' }] },
            urlState: { keys: ['selectedId'] } }}
          layout={appGrid ? ANALYTICS : undefined}
          pageLayouts={{
            cases: { kind: 'master-detail', master: 'caseList', detail: 'caseDossier', mode: mdMode, masterLabel: 'Case list', detailLabel: 'Case', emptyDetail: 'Select a case to see it here.' },
            ...(appGrid ? {} : { analytics: ANALYTICS }),
          }} />
        <OpenOverlay />
      </main>
    </LookAndFeelProvider>
  );
}

createRoot(document.getElementById('layouts')!).render(<StrictMode><Page /></StrictMode>);
