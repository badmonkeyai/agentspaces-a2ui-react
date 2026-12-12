/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The chart pack: a ```chart block of JSON {mark, x, y, color, aggregate, sort, title, unit, rows} drawn as Visualize
// draws its spec, with its table a toggle away. At most 10,000 rows; a source that does not read draws as code.
import { createElement } from 'react';
import { VisualizeView } from '../components/viz/Visualize';
import { specOf } from '../viz/visualize';
import { useLook } from '../look/provider';
import { AsCode, BlockError, type BlockProps } from './registry';

export const MAX_ROWS = 10000;

/** The spec and rows of a chart source; a BlockError says why a source does not read. */
export function parseChart(code: string): { spec: ReturnType<typeof specOf>; rows: Record<string, unknown>[]; title?: string; unit?: string } {
  let doc: Record<string, unknown>;
  try { doc = JSON.parse(code); } catch (e) { throw new BlockError('the chart is not JSON: ' + (e as Error).message); }
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.rows)) throw new BlockError('the chart has no rows');
  if (doc.rows.length > MAX_ROWS) throw new BlockError(`the chart has ${doc.rows.length} rows; at most ${MAX_ROWS} draw`);
  if (typeof doc.x !== 'string' || !doc.x) throw new BlockError('the chart names no x column');
  return { spec: specOf(doc), rows: doc.rows as Record<string, unknown>[], title: typeof doc.title === 'string' ? doc.title : undefined, unit: typeof doc.unit === 'string' ? doc.unit : undefined };
}

export function ChartPack({ code }: BlockProps) {
  const { tokens } = useLook();
  let c: ReturnType<typeof parseChart>;
  try { c = parseChart(code); } catch (e) { return createElement(AsCode, { code, why: 'This chart could not be drawn: ' + (e as Error).message }); }
  return createElement('figure', { className: 'as-block as-block-chart' },
    createElement(VisualizeView, { spec: c.spec, rows: c.rows, hues: tokens.color.categorical, title: c.title, unit: c.unit }));
}
