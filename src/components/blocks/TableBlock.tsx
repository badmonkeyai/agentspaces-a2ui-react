/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-blocks/TableBlock: drawn on its own from its source, as the matching fenced block of an answer draws.
import { createElement } from 'react';
import { define } from '../../renderer/implementation';
import type { TableBlockProps } from '../../generated/props';
import { BlockFence, BlocksContext, AsCode } from '../../blocks/registry';

export const TableBlock = define<TableBlockProps>('TableBlock', ({ props }) => {
  const code = String(props.source ?? '');
  const lang = props.format === 'table' ? 'table' : 'csv';
  return createElement('div', { 'data-component': 'TableBlock' },
    createElement(BlocksContext.Provider, { value: { enabled: new Set([lang]) } }, createElement(BlockFence, { code, lang, fallback: createElement(AsCode, { code }) })));
});
