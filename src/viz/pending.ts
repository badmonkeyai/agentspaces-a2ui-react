/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// A press that waits for its answer (the Kismet demo audit, 2026-12-16): an action a person presses goes to the agents,
// and its answer comes back as a change to the page's data, a second or more later. Until then the component shows the
// press as pending: it ends when the surface's data changes (the renderer's own state, keys that start with _, and the
// forms' outcomes at /form left out, since the host writes an outcome when it has merely passed the action on), when
// the component stops it (a refusal), or after PENDING_MS. Any change to the page's data ends it: the page has moved, so
// the person sees what the agents made of it.
import { useEffect, useState } from 'react';
import type { Ctx } from '../renderer/implementation';

/** The longest a press stays pending with no change to the page's data. */
export const PENDING_MS = 15_000;

/** What the surface's data shows, the renderer's own state and the forms' outcomes left out; changes when the agents answer. */
export function dataSignature(root: unknown): string {
  if (!root || typeof root !== 'object') return '';
  const kept: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(root as Record<string, unknown>)) if (!k.startsWith('_') && k !== 'form') kept[k] = v;
  try { return JSON.stringify(kept); } catch { return String(Date.now()); }
}

/**
 * The press that waits, by a key the component chooses (a button's index, a row and its action), and start and stop.
 * Only one press waits at a time in a component; a new one replaces it.
 */
export function usePending(ctx: Ctx): { pendingKey: string | null; start(key: string): void; stop(): void } {
  const [pending, setPending] = useState<{ key: string; sig: string; at: number } | null>(null);
  useEffect(() => {
    if (!pending) return undefined;
    const changed = (root: unknown) => { if (dataSignature(root) !== pending.sig) setPending(p => (p === pending ? null : p)); };
    changed(ctx.get('/'));   // an answer that came between the press and this effect
    const off = ctx.subscribe('/', changed);
    const t = setTimeout(() => setPending(p => (p === pending ? null : p)), Math.max(0, pending.at + PENDING_MS - Date.now()));
    return () => { off(); clearTimeout(t); };
  }, [ctx, pending]);
  return {
    pendingKey: pending?.key ?? null,
    start: (key: string) => setPending({ key, sig: dataSignature(ctx.get('/')), at: Date.now() }),
    stop: () => setPending(null),
  };
}
