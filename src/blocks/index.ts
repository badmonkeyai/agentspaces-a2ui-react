/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The packs this renderer draws, registered by their fence languages with the most bytes each takes. The libraries
// (highlight.js, Mermaid, DOMPurify) load the first time a block asks for them.
import { registerBlockRenderer } from './registry';
import { CodePack } from './code';
import { DiagramPack } from './mermaid';
import { GraphPack } from './graph';
import { ChartPack } from './chart';
import { TablePack } from './table';

const KIB = 1024;
registerBlockRenderer(['code'], { Component: CodePack, maxBytes: 200 * KIB, pack: 'CodeBlock' });
registerBlockRenderer(['mermaid'], { Component: DiagramPack, maxBytes: 20 * KIB, pack: 'Diagram' });
registerBlockRenderer(['deps', 'graph'], { Component: GraphPack, maxBytes: 512 * KIB, pack: 'DependencyGraph' });
registerBlockRenderer(['chart'], { Component: ChartPack, maxBytes: 2048 * KIB, pack: 'ChartBlock' });
registerBlockRenderer(['csv', 'table'], { Component: TablePack, maxBytes: 4096 * KIB, pack: 'TableBlock' });

export { CodePack, DiagramPack, GraphPack, ChartPack, TablePack };
