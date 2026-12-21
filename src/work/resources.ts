/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The resources of agentspaces-work/Calendar's resource view (RMX-K-11): which rows it draws, in which order. The work
// entry's own (the Move control lists them), so the view's chunk loads only when a person opens the view.

type Row = Record<string, unknown>;
export interface Resource { value: string; label: string }

/** The label of the row of events that name no resource. */
export const UNASSIGNED = 'Unassigned';

/**
 * The resource view's rows: the declared resources in their order, then any other value the rows name, sorted, then
 * Unassigned (value '') when a row names none.
 */
export function resourcesOf(rows: readonly Row[], field: string, declared: readonly { value: string; label?: string }[] | undefined): Resource[] {
  const out: Resource[] = (declared ?? []).filter(r => r && typeof r.value === 'string' && r.value).map(r => ({ value: r.value, label: r.label || r.value }));
  const known = new Set(out.map(r => r.value));
  const more = new Set<string>();
  let none = false;
  for (const r of rows) {
    const v = r?.[field];
    if (v === undefined || v === null || v === '') { none = true; continue; }
    if (!known.has(String(v))) more.add(String(v));
  }
  for (const v of [...more].sort((a, b) => a.localeCompare(b))) out.push({ value: v, label: v });
  if (none) out.push({ value: '', label: UNASSIGNED });
  return out;
}
