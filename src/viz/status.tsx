/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The state of a view's source, in words. A host that serves rows at a path may write how they stand beside them, at
// <rows>Status: {offline, stale, age, asOf, error, code, source}, and for rows read in pages for one person, complete
// and cut. DataTable, Visualize, Stat, Board and Calendar each read it beside their rows and say, in one polite line,
// that the source is offline or has not answered lately and how old the rows are, that it could not answer and why, or
// that the rows are still arriving or were cut. A healthy source, or none written, says nothing.
import { useData, type Ctx } from '../renderer/implementation';

export interface SourceStatus {
  offline?: boolean;
  stale?: boolean;
  /** Seconds since asOf, written when the rows are stale or offline. */
  age?: number | null;
  asOf?: string | null;
  error?: string | null;
  code?: string | null;
  source?: string;
  /** Rows read in pages for one person: every page has been read. */
  complete?: boolean;
  /** The most rows read, when the reading stopped there. */
  cut?: number | null;
}

/** Where a view's source status lives: beside its rows, at <rows>Status; none for rows that are no data model path. */
export function statusPathOf(rows: unknown): string | undefined {
  return typeof rows === 'string' && /^\/[^]*[^/]$/.test(rows) && !rows.startsWith('/_page/') ? rows + 'Status' : undefined;
}

/** A span of seconds in words: "a moment ago", "40 seconds ago", "5 minutes ago", "3 hours ago", "2 days ago". */
export function ago(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 2) return 'a moment ago';
  if (s < 60) return `${s} seconds ago`;
  const m = Math.round(s / 60);
  if (m < 60) return m === 1 ? '1 minute ago' : `${m} minutes ago`;
  const h = Math.round(s / 3600);
  if (h < 48) return h === 1 ? '1 hour ago' : `${h} hours ago`;
  return `${Math.round(s / 86400)} days ago`;
}

/** What a source status says, and whether it is a warning (offline or failed); undefined for a healthy source. */
export function statusWords(value: unknown, now: number = Date.now()): { text: string; warn: boolean } | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const s = value as SourceStatus;
  const asOf = typeof s.asOf === 'string' ? Date.parse(s.asOf) : NaN;
  const age = typeof s.age === 'number' && Number.isFinite(s.age) ? s.age : Number.isFinite(asOf) ? (now - asOf) / 1000 : undefined;
  const from = age !== undefined ? ` Showing the rows it sent ${ago(age)}.` : '';
  if (s.offline === true || s.source === 'offline') return { text: `Source offline.${from || ' Showing the last rows it sent.'}`, warn: true };
  if (typeof s.error === 'string' && s.error) return { text: `The source could not answer: ${s.error.replace(/\.$/, '')}.`, warn: true };
  if (s.stale === true || s.source === 'stale') return { text: `The source has not answered lately.${from}`, warn: false };
  const parts: string[] = [];
  if (s.complete === false) parts.push('Still reading: these are the rows read so far.');
  if (typeof s.cut === 'number' && s.cut > 0) parts.push(`Showing the first ${s.cut.toLocaleString()} rows read; the rest are not shown.`);
  return parts.length ? { text: parts.join(' '), warn: false } : undefined;
}

/** The line a view draws for its source's status, read beside its rows; nothing for a healthy source. */
export function SourceNote({ ctx, rows }: { ctx: Ctx; rows: unknown }) {
  const value = useData<unknown>(ctx, statusPathOf(rows));
  const words = statusWords(value);
  return words ? <p className={'as-source-status' + (words.warn ? ' warn' : '')} role="status" data-source={(value as SourceStatus).source ?? undefined}>{words.text}</p> : null;
}
