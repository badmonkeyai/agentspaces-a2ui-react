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
import { HostScreen } from './host-screen';

const KIB = 1024;
registerBlockRenderer(['code'], { Component: CodePack, maxBytes: 200 * KIB, pack: 'CodeBlock' });
registerBlockRenderer(['mermaid'], { Component: DiagramPack, maxBytes: 20 * KIB, pack: 'Diagram' });
registerBlockRenderer(['deps', 'graph'], { Component: GraphPack, maxBytes: 512 * KIB, pack: 'DependencyGraph' });
registerBlockRenderer(['chart'], { Component: ChartPack, maxBytes: 2048 * KIB, pack: 'ChartBlock' });
registerBlockRenderer(['csv', 'table'], { Component: TablePack, maxBytes: 4096 * KIB, pack: 'TableBlock' });
// a2ui: an agent's A2UI Express block is a screen its host compiles and checks; a host that draws none registers nothing,
// and this note stands in, so a page never shows the block's markup (a host's registration replaces it)
registerBlockRenderer(['a2ui'], { Component: HostScreen, maxBytes: Number.MAX_SAFE_INTEGER, pack: 'host' });

export { CodePack, DiagramPack, GraphPack, ChartPack, TablePack, HostScreen };
