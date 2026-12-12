/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-blocks/DependencyGraph: drawn on its own from its source, as the matching fenced block of an answer draws.
import { createElement } from 'react';
import { define } from '../../renderer/implementation';
import type { DependencyGraphProps } from '../../generated/props';
import { BlockFence, BlocksContext, AsCode } from '../../blocks/registry';

export const DependencyGraph = define<DependencyGraphProps>('DependencyGraph', ({ props }) => {
  const code = String(props.source ?? '');
  const lang = props.format === 'graph' ? 'graph' : 'deps';
  return createElement('div', { 'data-component': 'DependencyGraph' },
    createElement(BlocksContext.Provider, { value: { enabled: new Set([lang]) } }, createElement(BlockFence, { code, lang, fallback: createElement(AsCode, { code }) })));
});
