/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// Cross-filtering: the page's filters (/_page/filters/<field>, which toggleFilter and a FilterBar write) as a view
// follows them. A view names the fields it follows (filterBy); a row whose value on such a field a filter does not admit
// is out: a chart dims its mark, a table, a board, a calendar and a figure leave it out. One subscription per view to the
// filters, and a snapshot that keeps its identity while the filters a view follows stay the same, so a change to an
// unrelated filter draws nothing again.
import { useEffect, useMemo, useState } from 'react';
import { pageGet, pageSubscribe } from '../renderer/implementation';

const FILTERS = '/_page/filters';
export type Filters = Readonly<Record<string, readonly unknown[]>>;
type Row = Record<string, unknown>;

/** Whether two filter values are the same: equal, or the same text when neither is an object (a lane's '3' and 3). */
export const same = (a: unknown, b: unknown) => a === b || (typeof a !== 'object' && typeof b !== 'object' && String(a) === String(b));

/** The page's filters on the fields named, each a list of admitted values (a field with no filter is left out). */
export function filtersOn(fields: readonly string[] | undefined): Filters {
  const out: Record<string, readonly unknown[]> = {};
  for (const f of fields ?? []) {
    const v = pageGet<unknown>(`${FILTERS}/${f}`);
    const list = Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v];
    if (list.length) out[f] = list;
  }
  return out;
}

/** Whether a row passes the filters: every filtered field holds one of its admitted values. */
export function admits(filters: Filters, row: Row | undefined): boolean {
  for (const [f, values] of Object.entries(filters)) {
    const v = row?.[f];
    if (Array.isArray(v) ? !v.some(x => values.some(w => same(x, w))) : !values.some(w => same(v, w))) return false;
  }
  return true;
}

/** Whether a value passes the filter on one field (true when the field has no filter). */
export function admitsValue(filters: Filters, field: string | undefined, value: unknown): boolean {
  if (!field || !filters[field]) return true;
  return filters[field].some(w => same(value, w));
}

/** Whether any filter applies. */
export const filtering = (filters: Filters) => Object.keys(filters).length > 0;

/**
 * The page's filters on the fields a view follows, drawn again only when those change. Fields not given follow none,
 * and the view subscribes to nothing.
 */
export function useFilters(fields: readonly string[] | undefined): Filters {
  const names = (Array.isArray(fields) ? fields : []).filter(f => typeof f === 'string' && f).join('\u0000');
  const [snap, setSnap] = useState(() => ({ key: JSON.stringify(filtersOn(names ? names.split('\u0000') : [])), filters: filtersOn(names ? names.split('\u0000') : []) }));
  useEffect(() => {
    if (!names) return undefined;
    const list = names.split('\u0000');
    const read = () => {
      const filters = filtersOn(list);
      const key = JSON.stringify(filters);
      setSnap(prev => (prev.key === key ? prev : { key, filters }));
    };
    read();
    return pageSubscribe(FILTERS, read);
  }, [names]);
  return snap.filters;
}

/** The rows a view keeps after the filters it follows (the same array while nothing filters). */
export function useFilteredRows<T extends Row>(rows: readonly T[], fields: readonly string[] | undefined): readonly T[] {
  const filters = useFilters(fields);
  return useMemo(() => (filtering(filters) ? rows.filter(r => admits(filters, r)) : rows), [rows, filters]);
}
