/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-viz/FilterBar: the page's filters as chips. Each value of each field is a toggle button (aria-pressed)
// that toggles its filter in /_page/filters/<field>, as the toggleFilter client function does, and every view on the
// page that follows the field (filterBy) dims or leaves out what the filter does not admit. A field's values are those
// it lists, else those of the rows. Clear empties the filters the bar shows.
import { useMemo } from 'react';
import { define, useRows } from '../../renderer/implementation';
import type { FilterBarProps } from '../../generated/props';
import { useFilters } from '../../viz/crossfilter';

export const FilterBar = define<FilterBarProps>('FilterBar', ({ props, ctx }) => {
  const fields = Array.isArray(props.fields) ? props.fields.filter(f => f && typeof f.field === 'string' && f.field) : [];
  const rows = useRows<Record<string, unknown>>(ctx, typeof props.rows === 'string' ? props.rows : undefined);
  const filters = useFilters(fields.map(f => f.field));
  const options = useMemo(() => Object.fromEntries(fields.map(f => [f.field, Array.isArray(f.options) && f.options.length ? f.options.map(String)
    : [...new Set(rows.map(r => r?.[f.field]).filter(v => v !== undefined && v !== null && v !== '').map(String))].sort().slice(0, 50)])), [JSON.stringify(fields), rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const active = Object.values(filters).reduce((n, v) => n + v.length, 0);
  const toggle = (field: string, value: string) => void ctx.act({ functionCall: { '@call': 'toggleFilter', args: { field, value } } });
  return (
    <div className="as-filterbar" role="group" aria-label={props.title || 'Filters'} data-component="FilterBar">
      {props.title ? <span className="as-filterbar-title">{props.title}</span> : null}
      {fields.map(f => (
        <div key={f.field} className="as-filterbar-field" role="group" aria-label={f.label || f.field}>
          <span className="as-filterbar-label" aria-hidden="true">{f.label || f.field}</span>
          {options[f.field].map(v => {
            const on = (filters[f.field] ?? []).some(x => String(x) === v);
            return <button key={v} type="button" className={'as-chip' + (on ? ' on' : '')} aria-pressed={on} onClick={() => toggle(f.field, v)}>{v}</button>;
          })}
        </div>
      ))}
      <button type="button" className="bma-btn as-filterbar-clear" disabled={!active}
        onClick={() => void ctx.act({ functionCall: { '@call': 'clearFilters', args: { fields: fields.map(f => f.field) } } })}>Clear{active ? ` (${active})` : ''}</button>
      <span className="as-visually-hidden" role="status">{active ? `${active} filter${active > 1 ? 's' : ''} on` : 'No filter on'}</span>
    </div>
  );
});
