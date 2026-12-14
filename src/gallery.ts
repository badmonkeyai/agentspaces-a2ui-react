/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// @agentspaces/a2ui-react/gallery: the golden surfaces of the open catalogs, one per component and state. They are
// data for a gallery and for conformance tests, about 100 KB minified, so they live here and not in the main entry
// (audit F8). The Gallery component in the main entry loads them on first use when a page passes none.
export { GOLDENS, type GoldenSurface } from './generated/goldens';
