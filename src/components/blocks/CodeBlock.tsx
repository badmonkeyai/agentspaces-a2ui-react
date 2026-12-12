/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-blocks/CodeBlock: code with its syntax highlighted, on its own from its source (the code pack).
import { createElement } from 'react';
import { define } from '../../renderer/implementation';
import type { CodeBlockProps } from '../../generated/props';
import { AsCode, BlocksContext } from '../../blocks/registry';
import { CodePack } from '../../blocks/code';

export const CodeBlock = define<CodeBlockProps>('CodeBlock', ({ props }) => {
  const code = String(props.source ?? '');
  return createElement('div', { 'data-component': 'CodeBlock' }, code.length > 200 * 1024
    ? createElement(AsCode, { code, why: 'This block is too large to highlight.' })
    : createElement(BlocksContext.Provider, { value: { enabled: new Set(['code']) } }, createElement(CodePack, { code, lang: String(props.lang ?? '') })));
});
