/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The gallery page of the open renderer: every golden surface of the open catalogs with its code, in the
// default look (or a built-in one from ?look=light|metal|clean), light or dark from ?mode=dark or the switch, and the
// command palette on Ctrl or Cmd and K.
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Gallery } from '../frame/Gallery';
import { GOLDENS } from '../generated/goldens';
// the blocks register their renderers as a side effect: without it the gallery drew every block as plain code (audit F7)
import '../blocks';
// the work catalog's components, a bundle entry of their own, join the gallery the same way
import '../components/work';
import { CommandPalette } from '../frame/CommandPalette';
import { LookAndFeelProvider } from '../look/provider';
import { DEFAULT_LOOK } from '../look/css';
import { validateLook } from '../look/palette';
import { builtInLook } from '../look/themes';

const LOOK = builtInLook(new URLSearchParams(location.search).get('look')) ?? DEFAULT_LOOK;

function Page() {
  const [mode, setMode] = useState<'light' | 'dark'>(() => (new URLSearchParams(location.search).get('mode') === 'dark' ? 'dark' : 'light'));
  const report = validateLook(LOOK);
  return (
    <LookAndFeelProvider look={LOOK} mode={mode}>
      <main className="as-gallery-page" data-mode={mode}>
        <header className="as-titlebar">
          <span className="as-titlebar-title" role="heading" aria-level={1}>The open components</span>
          <span className="as-titlebar-subtitle">@agentspaces/a2ui-react, {LOOK.name ?? LOOK.id}, {mode} mode</span>
          <span className="as-titlebar-actions">
            <button type="button" className="bma-btn" onClick={() => setMode(m => (m === 'dark' ? 'light' : 'dark'))}>{mode === 'dark' ? 'Light mode' : 'Dark mode'}</button>
          </span>
        </header>
        <Gallery mode={mode} look={LOOK} goldens={GOLDENS} note={`Each golden surface of agentspaces-viz and agentspaces-work, drawn with the ${LOOK === DEFAULT_LOOK ? 'default' : (LOOK.name ?? LOOK.id)} look. Palette: ${report.ok ? 'passes the six checks' : 'FAILS a check'}. Press Ctrl+K or Cmd+K for the commands.`} />
        <CommandPalette />
      </main>
    </LookAndFeelProvider>
  );
}

createRoot(document.getElementById('gallery')!).render(<StrictMode><Page /></StrictMode>);
