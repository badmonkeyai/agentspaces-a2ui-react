/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
/**
 * Mermaid ships an ELK layout (elkjs, EPL-2.0 or GPL-3.0) it loads only for a diagram that asks for it; no bundle this
 * package builds carries it, so such a diagram draws with Mermaid's default layout or as code with the reason.
 */
export const noElk = { name: 'no-elk', setup(b) {
  b.onResolve({ filter: /^elkjs(\/.*)?$/ }, a => ({ path: a.path, namespace: 'no-elk' }));
  b.onLoad({ filter: /.*/, namespace: 'no-elk' }, () => ({ loader: 'js',
    // Mermaid builds an ELK when it sets up its layouts, for every diagram; the stub refuses only a layout asked of it
    contents: 'export default class ELK { layout() { return Promise.reject(new Error("the ELK layout is not shipped with this renderer; use Mermaid\'s default layout")); } knownLayoutOptions() { return Promise.resolve([]); } }' }));
} };
