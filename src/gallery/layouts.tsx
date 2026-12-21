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
// client function does, so the accessibility check sees an overlay. ?brand=1 gives the look a brand (a mark, a title and
// its header colours) and breakpoints, and asks the shell's navigation to draw it; ?portal=1 draws the page as a portal
// (the intake, the case list and the chart as its pages, the notes as its hero, the help as its footer) with the brand.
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
import type { LookAndFeel } from '../generated/look';

const q = new URLSearchParams(location.search);
const portal = q.get('portal') === '1';
const branded = portal || q.get('brand') === '1';
/** The brand (look-and-feel version 2) the checks see: a mark drawn as an image, a title, and the header's colours. */
const BRANDED = (look: LookAndFeel): LookAndFeel => ({ ...look, schemaVersion: 2,
  brand: { title: 'Harbour Claims', mark: { src: '/gallery-mark.svg', alt: 'Harbour Claims mark', mediaType: 'image/svg+xml' }, colors: { header: '#0B3D5C', headerInk: '#FFFFFF' } },
  breakpoints: { mobile: { density: 'compact', scale: [12, 13, 15, 18, 24], radius: 8 }, desktop: { density: 'comfortable', radius: 4 } } });
const BASE = builtInLook(q.get('look')) ?? DEFAULT_LOOK;
const LOOK = branded ? BRANDED(BASE) : BASE;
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
        <h1 className="as-layouts-title">{portal ? 'The portal' : 'The composable shell'}</h1>
        {portal ? (
          <Pages surfaces={Object.keys(SURFACES)} render={render} title="Report a claim"
            layout={{ kind: 'portal', brand: true, maxWidth: 880, hero: 'notes', footer: 'help', kicker: 'Open every day',
              pages: [{ page: 'intake', label: 'Report', icon: 'list' }, { page: 'caseList', label: 'Your claims', icon: 'window' }, { page: 'byPeril', label: 'By peril', icon: 'chart' }] }} />
        ) : <Pages surfaces={Object.keys(SURFACES)} render={render}
          shell={{ nav: { kind, brand: branded, pages: [{ page: 'intake', title: 'Intake', icon: 'list' }, { page: 'cases', title: 'Cases', icon: 'window' }, { page: 'analytics', title: 'Analytics', icon: 'chart' }] },
            urlState: { keys: ['selectedId'] } }}
          layout={appGrid ? ANALYTICS : undefined}
          pageLayouts={{
            cases: { kind: 'master-detail', master: 'caseList', detail: 'caseDossier', mode: mdMode, masterLabel: 'Case list', detailLabel: 'Case', emptyDetail: 'Select a case to see it here.' },
            ...(appGrid ? {} : { analytics: ANALYTICS }),
          }} />}
        <OpenOverlay />
      </main>
    </LookAndFeelProvider>
  );
}

createRoot(document.getElementById('layouts')!).render(<StrictMode><Page /></StrictMode>);
