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
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { GOLDENS } from '../generated/goldens';
import '../blocks';
import { Pages } from '../frame/Pages';
import type { ShellNav } from '../frame/Shell';
import { Surfaces } from '../renderer/surfaces';
import { LookAndFeelProvider } from '../look/provider';
import { DEFAULT_LOOK } from '../look/css';
import { builtInLook } from '../look/themes';

const q = new URLSearchParams(location.search);
const LOOK = builtInLook(q.get('look')) ?? DEFAULT_LOOK;
const mode = q.get('mode') === 'dark' ? 'dark' : 'light';
const kinds = ['tabs', 'rail', 'topbar', 'bottom-bar'] as const;
const kind = (kinds as readonly string[]).includes(q.get('nav') ?? '') ? q.get('nav') as ShellNav['kind'] : 'rail';
const mdMode = q.get('md') === 'split' || q.get('md') === 'drawer' ? q.get('md') as 'split' | 'drawer' : 'auto';
const appGrid = q.get('app') === 'grid';

/** Each page of the shell drawn by one golden surface. */
const SURFACES: Record<string, string> = { intake: 'Form', caseList: 'DataTable', caseDossier: 'KeyValue', kpis: 'Stat', byPeril: 'Visualize', byRegion: 'Timeline', notes: 'Notice' };
const golden = (name: string) => GOLDENS.find(g => g.name === name && !g.state) ?? GOLDENS.find(g => g.name === name);

/** A table's bulk selection, added to the golden table of the case list. */
const BULK = { key: 'id', actions: [{ action: 'close', label: 'Close' }, { action: 'assign', label: 'Assign to me' }] };
type Envelope = { updateComponents?: { components: Array<Record<string, unknown>> } } & Record<string, unknown>;
const withBulk = (envelopes: readonly unknown[]) => (envelopes as Envelope[]).map(e => (e.updateComponents
  ? { ...e, updateComponents: { ...e.updateComponents, components: e.updateComponents.components.map(c => (c.component === 'DataTable' ? { ...c, bulk: BULK } : c)) } } : e));

function render(page: string) {
  const g = golden(SURFACES[page] ?? 'Text');
  const envelopes = g?.envelopes ?? [];
  return <Surfaces envelopes={page === 'caseList' ? withBulk(envelopes) as typeof envelopes : envelopes} look={LOOK} mode={mode} />;
}

const ANALYTICS = { kind: 'grid' as const, gap: 'md' as const, areas: [
  { surface: 'kpis', label: 'Key figures', colSpan: 4, mdSpan: 6 }, { surface: 'byPeril', label: 'By peril', colSpan: 8, mdSpan: 6 },
  { surface: 'byRegion', label: 'Events', colSpan: 8, mdSpan: 6 }, { surface: 'notes', label: 'Notes', colSpan: 4, mdSpan: 6 }] };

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
      </main>
    </LookAndFeelProvider>
  );
}

createRoot(document.getElementById('layouts')!).render(<StrictMode><Page /></StrictMode>);
